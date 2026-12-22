import type { GameState, UnitState } from "../core/types.js";
import type { RuleTables } from "../data/tables.js";
import { appendEvent } from "../core/events.js";
import { waterNeed } from "./consumption.js";
import { dumpsInHex, hexHasWell } from "./supply.js";

export function hexWaterAvailable(state: GameState, unit: UnitState): number {
  let total = unit.water;
  for (const dump of dumpsInHex(state, unit.hexId, unit.faction)) total += dump.water;
  const well = state.hexes[unit.hexId]?.well;
  if (well === "oasis" || well === "major_city") total += 9999;
  return total;
}

export function consumeWaterForStage(state: GameState, tables: RuleTables): void {
  for (const unit of Object.values(state.units)) {
    const need = waterNeed(unit, state, tables);
    if (need <= 0) {
      unit.wateredThisStage = true;
      unit.stagesWithoutWater = 0;
      continue;
    }
    let remaining = need;
    const fromUnit = Math.min(unit.water, remaining);
    unit.water -= fromUnit;
    remaining -= fromUnit;
    if (remaining > 0) {
      for (const dump of dumpsInHex(state, unit.hexId, unit.faction)) {
        const take = Math.min(dump.water, remaining);
        dump.water -= take;
        remaining -= take;
        if (remaining <= 0) break;
      }
    }
    const well = state.hexes[unit.hexId]?.well;
    if (remaining > 0 && (well === "oasis" || well === "major_city")) {
      remaining = 0;
    }
    if (remaining > 0) {
      unit.wateredThisStage = false;
      unit.stagesWithoutWater += 1;
      appendEvent(state, "water_shortage", {
        unitId: unit.id,
        need,
        shortfall: remaining,
        stagesWithoutWater: unit.stagesWithoutWater,
      });
      if (
        unit.kind === "infantry" &&
        unit.stagesWithoutWater > tables.attrition.water.infantryToeLossAfterConsecutiveStagesGreaterThan
      ) {
        unit.toe = Math.max(0, unit.toe - 1);
        appendEvent(state, "water_attrition", { unitId: unit.id, toe: unit.toe });
      }
    } else {
      unit.wateredThisStage = true;
      unit.stagesWithoutWater = 0;
      appendEvent(state, "water_consumed", { unitId: unit.id, need, remainingOnUnit: unit.water });
    }
  }
}

export function applyStoresShortage(state: GameState, tables: RuleTables): void {
  for (const unit of Object.values(state.units)) {
    if (unit.toe <= 0) continue;
    if (unit.storesReceivedThisTurn) {
      unit.turnsWithoutStores = 0;
      continue;
    }
    unit.turnsWithoutStores += 1;
    unit.cohesion -= tables.attrition.stores.disorganizationPointsIfShort;
    appendEvent(state, "stores_shortage", {
      unitId: unit.id,
      turnsWithoutStores: unit.turnsWithoutStores,
      cohesion: unit.cohesion,
    });
  }
  const byHex = new Map<string, UnitState[]>();
  for (const unit of Object.values(state.units)) {
    if (unit.toe <= 0) continue;
    const list = byHex.get(unit.hexId) ?? [];
    list.push(unit);
    byHex.set(unit.hexId, list);
  }
  for (const [hexId, units] of byHex) {
    const infantry = units.filter(
      (u) => u.kind === "infantry" && u.turnsWithoutStores >= 2 && u.turnsWithoutStores % 2 === 0,
    );
    if (infantry.length === 0) continue;
    const turns = Math.min(...infantry.map((u) => u.turnsWithoutStores));
    const pct = (turns / 2) * tables.attrition.stores.infantryToeLossPercentPerTwoTurns;
    const hexToe = units.reduce((sum, u) => sum + u.toe, 0);
    let loss = Math.round((hexToe * pct) / 100);
    if (loss <= 0) continue;
    const ordered = [...infantry].sort((a, b) => b.toe - a.toe);
    for (const unit of ordered) {
      if (loss <= 0) break;
      const take = Math.min(unit.toe, loss);
      unit.toe -= take;
      loss -= take;
      appendEvent(state, "stores_attrition", { unitId: unit.id, hexId, pct, loss: take, toe: unit.toe });
    }
  }
}

export function unitIsVehicle(unit: UnitState): boolean {
  return unit.motorized || unit.kind === "armor" || unit.kind === "artillery" || unit.kind === "recon";
}
