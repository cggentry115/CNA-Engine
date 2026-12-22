import type { GameState, TargetClass, UnitState } from "../core/types.js";
import type { RuleTables } from "../data/tables.js";
import { appendEvent } from "../core/events.js";
import { roll2d6LargeFirst, roll2d6Sequential } from "../core/rng.js";
import { spendCp, isDisorganized } from "../core/cpa.js";
import { areAdjacent } from "../map/hex.js";
import { hexsideBetween } from "../map/movement.js";
import { unitIsVehicle } from "../logistics/attrition.js";
import { finalMoraleShift, resolveSideMorale } from "./morale.js";
import { retreatShortfallRaw, retreatUnitsAfterAssault } from "./retreat.js";
import { addPrisoners, surrenderUnits } from "../logistics/prisoners.js";
import { rollDie } from "../core/rng.js";
import {
  closeAssaultAmmoPerToe,
  lookupAntiArmor,
  lookupBarrage,
  lookupCloseAssault,
} from "./charts.js";

export interface CombatResolver {
  resolveBarrage(state: GameState, tables: RuleTables, firerIds: string[], targetHexId: string): void;
  resolveAntiArmor(state: GameState, tables: RuleTables, firerIds: string[], targetHexId: string): void;
  resolveCloseAssault(
    state: GameState,
    tables: RuleTables,
    attackerIds: string[],
    targetHexId: string,
  ): void;
}

/** [11.32] Actual = round(rating × TOE / 10); [11.33] 4 or fewer Raw Points → 0. */
export function rawPoints(rating: number, toe: number): number {
  return rating * toe;
}

export function actualPoints(rating: number, toe: number): number {
  const raw = rawPoints(rating, toe);
  if (raw <= 4) return 0;
  return Math.round(raw / 10);
}

export function actualFromRaw(raw: number): number {
  if (raw <= 4) return 0;
  return Math.round(raw / 10);
}

function requireUnits(state: GameState, ids: string[]): UnitState[] {
  return ids.map((id) => {
    const unit = state.units[id];
    if (!unit) throw new Error(`Unknown unit ${id}`);
    return unit;
  });
}

function livingInHex(state: GameState, hexId: string, faction?: string): UnitState[] {
  return Object.values(state.units).filter(
    (u) => u.hexId === hexId && u.toe > 0 && (faction === undefined || u.faction === faction),
  );
}

function applyToeLoss(state: GameState, units: UnitState[], loss: number, cause: string): void {
  let remaining = loss;
  const ordered = [...units].sort((a, b) => b.toe - a.toe);
  for (const unit of ordered) {
    if (remaining <= 0) break;
    const take = Math.min(unit.toe, remaining);
    unit.toe -= take;
    remaining -= take;
    appendEvent(state, "toe_loss", { unitId: unit.id, loss: take, toe: unit.toe, cause });
  }
}

function chargeCombatCp(
  state: GameState,
  tables: RuleTables,
  units: UnitState[],
  phasing: boolean,
): void {
  const cost = phasing ? tables.cpa.costs.phasingCombat : tables.cpa.costs.nonPhasingCombat;
  for (const unit of units) {
    spendCp(state, unit, cost, tables, phasing ? "combat_phasing" : "combat_nonphasing");
  }
}

function spendAmmo(units: UnitState[], need: number, label: string): void {
  const have = units.reduce((sum, u) => sum + u.ammo, 0);
  if (have < need) throw new Error(`Insufficient ammunition for ${label}`);
  let left = need;
  for (const unit of units) {
    const take = Math.min(unit.ammo, left);
    unit.ammo -= take;
    left -= take;
  }
}

function closeAssaultRating(unit: UnitState, offensive: boolean): number {
  return offensive ? unit.closeAssaultOff : unit.closeAssaultDef;
}

function applyRawLosses(
  state: GameState,
  units: UnitState[],
  rawLoss: number,
  offensive: boolean,
  cause: string,
): {
  toeLost: number;
  infantryToeLost: number;
  otherToeLost: number;
  steps: Array<{ rating: number; infantry: boolean }>;
} {
  let remaining = rawLoss;
  let toeLost = 0;
  let infantryToeLost = 0;
  let otherToeLost = 0;
  const steps: Array<{ rating: number; infantry: boolean }> = [];
  const ordered = [...units].sort((a, b) => closeAssaultRating(b, offensive) - closeAssaultRating(a, offensive));
  for (const unit of ordered) {
    const rating = Math.max(1, closeAssaultRating(unit, offensive));
    const infantry = unit.kind === "infantry" || unit.targetClass === "infantry";
    while (remaining > 0 && unit.toe > 0) {
      unit.toe -= 1;
      remaining -= rating;
      toeLost += 1;
      if (infantry) infantryToeLost += 1;
      else otherToeLost += 1;
      steps.push({ rating, infantry });
      appendEvent(state, "toe_loss", { unitId: unit.id, loss: 1, toe: unit.toe, cause, rawAbsorbed: rating });
    }
  }
  return { toeLost, infantryToeLost, otherToeLost, steps };
}

/** [15.86] The capture percentage is taken from raw points lost, then satisfied by the TOE that absorbed those points. */
export function attributeCapturedRaw(
  steps: Array<{ rating: number; infantry: boolean }>,
  capturedRaw: number,
): { infantryToe: number; otherToe: number } {
  let remaining = capturedRaw;
  let infantryToe = 0;
  let otherToe = 0;
  for (const step of steps) {
    if (remaining <= 0) break;
    remaining -= step.rating;
    if (step.infantry) infantryToe += 1;
    else otherToe += 1;
  }
  return { infantryToe, otherToe };
}

function defenderHasAmmo(unit: UnitState, tables: RuleTables): boolean {
  return unit.ammo >= closeAssaultAmmoPerToe(tables, unit.targetClass, unit.kind) * Math.max(1, unit.toe);
}

function unitHasFuelForAssault(unit: UnitState, tables: RuleTables): boolean {
  if (unit.fuel > 0) return true;
  if (unit.kind === "artillery") return true;
  if (unit.kind === "armor" || unit.kind === "recon") {
    return !tables.attrition.fuel.armorWithoutFuelMayNotCloseAssault;
  }
  if (unit.motorized && unit.kind === "infantry") {
    return !tables.attrition.fuel.motorizedInfantryWithoutFuelMayNotCloseAssault;
  }
  return true;
}

function terrainOf(state: GameState, tables: RuleTables, hexId: string) {
  const hex = state.hexes[hexId];
  const terrainId = hex?.underlyingTerrain ?? hex?.terrain ?? "clear";
  const terrain = tables.terrain.hexTerrain[terrainId] ?? tables.terrain.hexTerrain[hex?.terrain ?? "clear"];
  if (terrain?.overlay && hex?.underlyingTerrain) {
    return tables.terrain.hexTerrain[hex.underlyingTerrain] ?? terrain;
  }
  return terrain;
}

function applyAntiArmorLosses(state: GameState, armor: UnitState[], damage: number): number {
  let remaining = damage;
  let toeLoss = 0;
  const ordered = [...armor].sort((a, b) => a.armorProtection - b.armorProtection);
  for (const unit of ordered) {
    while (remaining > 0 && unit.toe > 0) {
      const absorb = Math.max(1, unit.armorProtection);
      unit.toe -= 1;
      toeLoss += 1;
      remaining -= absorb;
      appendEvent(state, "toe_loss", { unitId: unit.id, loss: 1, toe: unit.toe, cause: "anti_armor" });
    }
  }
  return toeLoss;
}

export const defaultCombatResolver: CombatResolver = {
  resolveBarrage(state, tables, firerIds, targetHexId) {
    const firers = requireUnits(state, firerIds);
    if (firers.length === 0) throw new Error("Barrage requires firers");
    const faction = firers[0]?.faction;
    if (!faction) throw new Error("Barrage requires firers");
    for (const firer of firers) {
      if (firer.faction !== faction) throw new Error("Barrage firers must share a faction");
      if (firer.barrage <= 0) throw new Error(`${firer.id} has no barrage rating`);
      if (isDisorganized(firer, tables)) throw new Error(`${firer.id} is disorganized`);
      if (!areAdjacent(firer.hexId, targetHexId) && firer.hexId !== targetHexId) {
        throw new Error(`${firer.id} is not adjacent to ${targetHexId}`);
      }
    }
    const raw = firers.reduce((sum, u) => sum + u.barrage * u.toe, 0);
    const points = actualFromRaw(raw);
    if (points <= 0) throw new Error("Barrage actual points round to zero");
    const toe = firers.reduce((sum, u) => sum + u.toe, 0);
    spendAmmo(firers, toe * tables.consumption.ammo.barragePerToe, "barrage");
    const targets = livingInHex(state, targetHexId).filter((u) => u.faction !== faction);
    if (targets.length === 0) throw new Error(`No enemy units in ${targetHexId}`);
    const terrain = terrainOf(state, tables, targetHexId);
    const shift = terrain?.barrageShift ?? 0;
    const effective = Math.max(1, points + shift);
    const byClass = new Map<TargetClass, UnitState[]>();
    for (const target of targets) {
      const list = byClass.get(target.targetClass) ?? [];
      list.push(target);
      byClass.set(target.targetClass, list);
    }
    const rolls: unknown[] = [];
    for (const [targetClass, group] of byClass) {
      const roll = roll2d6Sequential(state.rng);
      const lookup = lookupBarrage(tables.barrage, effective, targetClass, roll.key);
      rolls.push({ targetClass, dice: roll, lookup });
      applyToeLoss(state, group, lookup.result.toeLoss, "barrage");
      if (lookup.result.pin) {
        for (const t of group) t.pinned = true;
      }
    }
    const trucks = Object.values(state.trucks).filter(
      (t) => t.hexId === targetHexId && t.faction !== faction && t.points > 0,
    );
    if (trucks.length > 0) {
      const truckRoll = roll2d6Sequential(state.rng);
      const truckLookup = lookupBarrage(tables.barrage, effective, "truck", truckRoll.key);
      rolls.push({ targetClass: "truck", dice: truckRoll, lookup: truckLookup });
      let loss = truckLookup.result.truckLoss || truckLookup.result.toeLoss;
      for (const truck of trucks) {
        const take = Math.min(truck.points, loss);
        truck.points -= take;
        loss -= take;
      }
    }
    appendEvent(state, "barrage_roll", {
      firerIds,
      targetHexId,
      raw,
      points: effective,
      rolls,
    });
    const phasing = state.activeFaction === faction;
    chargeCombatCp(state, tables, firers, phasing);
  },

  resolveAntiArmor(state, tables, firerIds, targetHexId) {
    const firers = requireUnits(state, firerIds);
    const faction = firers[0]?.faction;
    if (!faction) throw new Error("Anti-armor fire requires firers");
    for (const firer of firers) {
      if (firer.antiArmor <= 0) throw new Error(`${firer.id} has no anti-armor rating`);
      if (!areAdjacent(firer.hexId, targetHexId)) {
        throw new Error(`${firer.id} is not adjacent to ${targetHexId}`);
      }
    }
    const armor = livingInHex(state, targetHexId).filter(
      (u) => u.faction !== faction && u.armorProtection > 0,
    );
    if (armor.length === 0) throw new Error(`No armored targets in ${targetHexId}`);
    const raw = firers.reduce((sum, u) => sum + u.antiArmor * u.toe, 0);
    const toe = firers.reduce((sum, u) => sum + u.toe, 0);
    spendAmmo(firers, toe * tables.consumption.ammo.antiArmorPerToe, "anti-armor");
    const actual = actualFromRaw(raw);
    const phasing = state.activeFaction === faction;
    let shift = 0;
    if (phasing) {
      const terrain = terrainOf(state, tables, targetHexId);
      shift += terrain?.antiArmorShift ?? 0;
      const side = firers[0] ? hexsideBetween(state, firers[0].hexId, targetHexId) : undefined;
      if (side) {
        shift += tables.terrain.hexside[side.type]?.antiArmorShift ?? 0;
      }
    }
    const roll = roll2d6Sequential(state.rng);
    const lookup = lookupAntiArmor(tables.antiArmor, raw, Math.max(0, actual), roll.key, phasing, shift);
    const toeLoss = applyAntiArmorLosses(state, armor, lookup.damage);
    appendEvent(state, "anti_armor_roll", {
      firerIds,
      targetHexId,
      raw,
      points: actual,
      shift,
      dice: roll,
      lookup,
      toeLoss,
    });
    chargeCombatCp(state, tables, firers, phasing);
  },

  resolveCloseAssault(state, tables, attackerIds, targetHexId) {
    const attackers = requireUnits(state, attackerIds);
    const faction = attackers[0]?.faction;
    if (!faction) throw new Error("Close assault requires attackers");
    for (const att of attackers) {
      if (isDisorganized(att, tables)) throw new Error(`${att.id} is disorganized`);
      if (att.pinned) throw new Error(`${att.id} is pinned and cannot close assault`);
      if (!unitHasFuelForAssault(att, tables)) {
        throw new Error(`${att.id} has no fuel and cannot close assault [49.4]`);
      }
      if (!att.wateredThisStage) {
        const vehicle = unitIsVehicle(att);
        if (vehicle && tables.attrition.water.vehicleWithoutWaterMayNotOffensiveAssault) {
          throw new Error(`${att.id} has no water and cannot close assault`);
        }
        if (!vehicle && tables.attrition.water.infantryWithoutWaterMayNotOffensiveAssault) {
          throw new Error(`${att.id} has no water and cannot close assault`);
        }
      }
      if (!areAdjacent(att.hexId, targetHexId)) {
        throw new Error(`${att.id} is not adjacent to ${targetHexId}`);
      }
      const need = closeAssaultAmmoPerToe(tables, att.targetClass, att.kind) * att.toe;
      if (att.ammo < need) {
        throw new Error(`${att.id} lacks ammunition for close assault`);
      }
    }
    const hexDefenders = livingInHex(state, targetHexId).filter((u) => u.faction !== faction);
    if (hexDefenders.length === 0) throw new Error(`No defenders in ${targetHexId}`);
    const awardIfVacated = () => {
      const vacated = livingInHex(state, targetHexId).filter((u) => u.faction !== faction).length === 0;
      if (!vacated) return;
      for (const att of attackers) {
        if (att.toe > 0) {
          att.cohesion = Math.min(tables.attrition.cohesion.maxCohesion, att.cohesion + 3);
        }
      }
      appendEvent(state, "assault_hex_vacated", { targetHexId, rp: 3 });
    };
    const cohesionSurrender = hexDefenders.filter((d) => d.cohesion <= -17);
    if (cohesionSurrender.length === hexDefenders.length) {
      surrenderUnits(state, tables, hexDefenders, faction);
      appendEvent(state, "close_assault_surrender", {
        reason: "cohesion",
        targetHexId,
        defenderIds: hexDefenders.map((d) => d.id),
      });
      awardIfVacated();
      chargeCombatCp(state, tables, attackers, true);
      return;
    }
    for (const unit of cohesionSurrender) {
      surrenderUnits(state, tables, [unit], faction);
    }
    let defenders = livingInHex(state, targetHexId).filter((u) => u.faction !== faction);
    if (defenders.length > 0 && defenders.every((d) => !defenderHasAmmo(d, tables))) {
      surrenderUnits(state, tables, defenders, faction);
      appendEvent(state, "close_assault_surrender", {
        reason: "all_out_of_ammo",
        targetHexId,
        defenderIds: defenders.map((d) => d.id),
      });
      awardIfVacated();
      chargeCombatCp(state, tables, attackers, true);
      return;
    }
    defenders = livingInHex(state, targetHexId).filter((u) => u.faction !== faction);
    if (defenders.length === 0) {
      awardIfVacated();
      chargeCombatCp(state, tables, attackers, true);
      return;
    }
    for (const att of attackers) {
      att.ammo -= closeAssaultAmmoPerToe(tables, att.targetClass, att.kind) * att.toe;
    }
    const fightingDefenders = defenders.filter((d) => !d.pinned && defenderHasAmmo(d, tables));
    const allPinned = defenders.every((d) => d.pinned);
    let attRaw = attackers.reduce((sum, u) => sum + u.closeAssaultOff * u.toe, 0);
    let defRaw = fightingDefenders.reduce((sum, u) => sum + u.closeAssaultDef * u.toe, 0);
    const casualtyDefenders = defenders;
    let defCasualtyRaw = casualtyDefenders.reduce((sum, u) => sum + u.closeAssaultDef * u.toe, 0);
    if (allPinned) {
      defRaw = 0;
      defCasualtyRaw = casualtyDefenders.reduce((sum, u) => sum + u.closeAssaultDef * u.toe, 0);
    }
    if (defenders.some((d) => !d.wateredThisStage)) {
      defRaw *= tables.attrition.water.defenseRawStrengthMultiplier;
      defCasualtyRaw *= tables.attrition.water.defenseRawStrengthMultiplier;
    }
    const attMorale = resolveSideMorale(state, tables, attackers, attRaw, defRaw);
    const defMorale = resolveSideMorale(state, tables, defenders, defRaw, attRaw);
    appendEvent(state, "close_assault_morale", { attacker: attMorale, defender: defMorale });
    if (attMorale.surrendered && defMorale.surrendered) {
      for (const unit of [...attackers, ...defenders]) unit.engaged = true;
      appendEvent(state, "engaged", { attackerIds, targetHexId, reason: "both_surrender_morale" });
      chargeCombatCp(state, tables, attackers, true);
      chargeCombatCp(state, tables, defenders, false);
      return;
    }
    if (defMorale.surrendered) {
      surrenderUnits(state, tables, defenders, faction);
      awardIfVacated();
      chargeCombatCp(state, tables, attackers, true);
      return;
    }
    if (attMorale.surrendered) {
      const defenderFaction = defenders[0]?.faction;
      if (defenderFaction) surrenderUnits(state, tables, attackers, defenderFaction);
      chargeCombatCp(state, tables, defenders, false);
      return;
    }
    const bothUnderTen = attRaw < 10 && defRaw < 10;
    const attPts = bothUnderTen ? attRaw : actualFromRaw(attRaw);
    const defPts = defRaw === 0 ? 0 : bothUnderTen ? defRaw : actualFromRaw(defRaw);
    let differential = attPts - defPts;
    const terrain = terrainOf(state, tables, targetHexId);
    differential += terrain?.closeAssaultShift ?? 0;
    const first = attackers[0];
    if (first) {
      const side = hexsideBetween(state, first.hexId, targetHexId);
      if (side) differential += tables.terrain.hexside[side.type]?.closeAssaultShift ?? 0;
    }
    differential += finalMoraleShift(attMorale, defMorale);
    if (allPinned) differential += 2;
    if (
      defenders.some(
        (d) => (d.kind === "armor" || d.kind === "recon") && d.fuel <= 0,
      )
    ) {
      differential += tables.attrition.fuel.defendingArmorWithoutFuelColumnShift;
    }
    const attRoll = roll2d6LargeFirst(state.rng);
    const defRoll = roll2d6LargeFirst(state.rng);
    const attLookup = lookupCloseAssault(tables.closeAssault, differential, attRoll.key, attRoll.sum);
    const defLookup = lookupCloseAssault(tables.closeAssault, differential, defRoll.key, defRoll.sum);
    const attToe = attackers.reduce((s, u) => s + u.toe, 0);
    const defToe = defenders.reduce((s, u) => s + u.toe, 0);
    let defLossPct = defLookup.defLossPct;
    const overrun = differential >= 11;
    let attLoss = Math.ceil((attLookup.attLossPct / 100) * attRaw);
    let defLoss = overrun
      ? Math.ceil((defLossPct / 100) * defCasualtyRaw)
      : Math.floor((defLossPct / 100) * defCasualtyRaw);
    appendEvent(state, "close_assault_roll", {
      attackerIds,
      targetHexId,
      attPts,
      defPts,
      attRaw,
      defRaw,
      differential,
      attackerDice: attRoll,
      defenderDice: defRoll,
      attCell: attLookup,
      defCell: defLookup,
      attLoss,
      defLoss,
      moraleShift: finalMoraleShift(attMorale, defMorale),
    });
    const attLost = applyRawLosses(state, attackers, attLoss, true, "close_assault");
    let defLost = applyRawLosses(state, casualtyDefenders, defLoss, false, "close_assault");
    if (defLookup.defRetreat > 0) {
      const retreat = retreatUnitsAfterAssault(
        state,
        tables,
        defenders.filter((d) => d.toe > 0),
        defLookup.defRetreat,
        attackers[0]?.hexId ?? targetHexId,
      );
      for (const result of retreat.results) {
        if (result.shortfall <= 0) continue;
        const unit = defenders.find((d) => d.id === result.unitId);
        if (!unit || unit.toe <= 0) continue;
        const unitRaw = unit.closeAssaultDef * unit.toe;
        const extraRaw = retreatShortfallRaw(unitRaw, result.shortfall, overrun);
        if (extraRaw <= 0) continue;
        const extra = applyRawLosses(state, [unit], extraRaw, false, "retreat_failure");
        defLost = {
          toeLost: defLost.toeLost + extra.toeLost,
          infantryToeLost: defLost.infantryToeLost + extra.infantryToeLost,
          otherToeLost: defLost.otherToeLost + extra.otherToeLost,
          steps: [...defLost.steps, ...extra.steps],
        };
        defLoss += extraRaw;
      }
    } else if (attLookup.engaged) {
      for (const unit of [...attackers, ...defenders]) {
        if (unit.toe > 0) unit.engaged = true;
      }
      appendEvent(state, "engaged", { attackerIds, targetHexId });
    }
    if (attLookup.attCapt && attLoss > 0) {
      const die = rollDie(state.rng, 6);
      const pct = tables.prisoners.capturePercentByDie[String(die)] ?? 0;
      const capturedRaw = Math.ceil((pct / 100) * attLoss);
      const taken = attributeCapturedRaw(attLost.steps, capturedRaw);
      if (taken.infantryToe > 0 && defenders[0]) {
        addPrisoners(
          state,
          tables,
          defenders[0].faction,
          faction,
          attackers[0]?.hexId ?? targetHexId,
          taken.infantryToe,
        );
      }
      if (taken.otherToe > 0 && defenders[0]) state.capturedEquipment[defenders[0].faction] += taken.otherToe;
      appendEvent(state, "prisoners_from_losses", {
        side: "attacker",
        die,
        pct,
        capturedRaw,
        infantryToe: taken.infantryToe,
        otherToe: taken.otherToe,
      });
    }
    if (defLookup.defCapt && defLoss > 0) {
      const die = rollDie(state.rng, 6);
      const pct = tables.prisoners.capturePercentByDie[String(die)] ?? 0;
      const capturedRaw = Math.ceil((pct / 100) * defLoss);
      const taken = attributeCapturedRaw(defLost.steps, capturedRaw);
      if (taken.infantryToe > 0) {
        addPrisoners(state, tables, faction, defenders[0]?.faction ?? faction, targetHexId, taken.infantryToe);
      }
      if (taken.otherToe > 0) state.capturedEquipment[faction] += taken.otherToe;
      appendEvent(state, "prisoners_from_losses", {
        side: "defender",
        die,
        pct,
        capturedRaw,
        infantryToe: taken.infantryToe,
        otherToe: taken.otherToe,
      });
    }
    if (attLost.toeLost / Math.max(1, attToe) >= 0.3) {
      for (const att of attackers) att.cohesion -= 3;
    }
    if (defLost.toeLost / Math.max(1, defToe) >= 0.3) {
      for (const def of defenders) def.cohesion -= 3;
    }
    awardIfVacated();
    chargeCombatCp(state, tables, attackers.filter((u) => u.toe > 0), true);
    chargeCombatCp(state, tables, defenders.filter((u) => u.toe > 0), false);
  },
};

let activeResolver: CombatResolver = defaultCombatResolver;

export function setCombatResolver(resolver: CombatResolver): void {
  activeResolver = resolver;
}

export function getCombatResolver(): CombatResolver {
  return activeResolver;
}

export function resetCombatResolver(): void {
  activeResolver = defaultCombatResolver;
}
