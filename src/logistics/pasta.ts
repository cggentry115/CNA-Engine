import type { GameState, UnitState } from "../core/types.js";
import type { RuleTables } from "../data/tables.js";
import { appendEvent } from "../core/events.js";
import { pastaWaterNeed } from "./consumption.js";
import { dumpsInHex, hexHasWell } from "./supply.js";

export function unitNeedsPasta(unit: UnitState, tables: RuleTables): boolean {
  return pastaWaterNeed(unit, tables) > 0;
}

export function availableWaterInHex(state: GameState, unit: UnitState): number {
  let total = unit.water;
  for (const dump of dumpsInHex(state, unit.hexId, unit.faction)) {
    total += dump.water;
  }
  if (hexHasWell(state, unit.hexId)) {
    const well = state.hexes[unit.hexId]?.well;
    if (well === "oasis" || well === "major_city") total += 9999;
  }
  return total;
}

export function applyPastaPenalty(state: GameState, unit: UnitState, tables: RuleTables): void {
  if (!unitNeedsPasta(unit, tables)) {
    unit.pastaPenaltyActive = false;
    return;
  }
  if (unit.pastaReceivedThisTurn) {
    if (unit.pastaPenaltyActive && unit.cohesionBeforePasta !== null) {
      unit.cohesion = unit.cohesionBeforePasta;
    }
    unit.pastaPenaltyActive = false;
    unit.cohesionBeforePasta = null;
    return;
  }
  unit.pastaPenaltyActive = true;
  if (unit.cohesion <= tables.pasta.disorganizeIfCohesionAtOrWorse) {
    if (unit.cohesionBeforePasta === null) {
      unit.cohesionBeforePasta = unit.cohesion;
    }
    unit.cohesion = tables.pasta.disorganizedCohesionEquivalent;
    appendEvent(state, "pasta_disorganized", {
      unitId: unit.id,
      previousCohesion: unit.cohesionBeforePasta,
      cohesion: unit.cohesion,
    });
  } else {
    appendEvent(state, "pasta_unmet", {
      unitId: unit.id,
      cohesion: unit.cohesion,
      mayNotExceedCpa: tables.pasta.unmetMayNotExceedCpa,
    });
  }
}

export function resolvePastaForTurn(state: GameState, tables: RuleTables): void {
  for (const unit of Object.values(state.units)) {
    applyPastaPenalty(state, unit, tables);
  }
}
