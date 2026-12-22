import type { GameState, UnitState } from "../core/types.js";
import type { RuleTables } from "../data/tables.js";
import { appendEvent } from "../core/events.js";
import { rollDie } from "../core/rng.js";
import { spendCp } from "../core/cpa.js";

export function wellIsUnlimited(well: string, tables: RuleTables): boolean {
  return tables.wells.unlimitedWells.includes(well);
}

export function drawWellWater(
  state: GameState,
  tables: RuleTables,
  unit: UnitState,
): { drawn: number; die: number | null; depleted: boolean; yield: number } {
  const hex = state.hexes[unit.hexId];
  if (!hex || hex.well === "none") throw new Error("Unit is not on a well hex");
  if (hex.wellDepleted) throw new Error(`Well in ${hex.id} is depleted [52.14]`);
  if (hex.wellPoisoned) throw new Error(`Well in ${hex.id} is poisoned [52.16]`);
  const space = Math.max(0, unit.waterCapacity - unit.water);
  if (wellIsUnlimited(hex.well, tables)) {
    return { drawn: space, die: null, depleted: false, yield: space };
  }
  const die = rollDie(state.rng, 6);
  const village = hex.well === "village";
  const yields = village ? tables.wells.villageYieldByDie : tables.wells.birYieldByDie;
  const starred = village ? tables.wells.villageDepletionCheckDice : tables.wells.birDepletionCheckDice;
  const yieldPts = yields[String(die)] ?? 0;
  let depleted = false;
  if (starred.includes(die)) {
    const check = rollDie(state.rng, 6);
    depleted = check === tables.wells.depleteOnSecondDie;
    if (depleted) hex.wellDepleted = true;
    appendEvent(state, "well_depletion_check", { hexId: hex.id, die, check, depleted });
  }
  const drawn = Math.min(space, yieldPts);
  return { drawn, die, depleted, yield: yieldPts };
}

export function poisonWell(state: GameState, tables: RuleTables, unit: UnitState): void {
  const hex = state.hexes[unit.hexId];
  if (!hex || (hex.well !== "village" && hex.well !== "bir")) {
    throw new Error("Only village or bir wells may be poisoned [52.16]");
  }
  if (hex.wellPoisoned) throw new Error(`Well in ${hex.id} is already poisoned [52.16]`);
  if (hex.poisonFailedThisStage) {
    throw new Error(`Well in ${hex.id} already failed a poison attempt this Op-Stage [52.16]`);
  }
  spendCp(state, unit, tables.wells.poisonCp, tables, "poison_well");
  const die = rollDie(state.rng, 6);
  const poisoned = die === tables.wells.poisonSucceedsOn;
  if (poisoned) hex.wellPoisoned = true;
  else hex.poisonFailedThisStage = true;
  appendEvent(state, "well_poison_attempt", { unitId: unit.id, hexId: hex.id, die, poisoned });
}

export function sweetenWell(state: GameState, tables: RuleTables, unit: UnitState): void {
  const hex = state.hexes[unit.hexId];
  if (!hex || !hex.wellPoisoned) throw new Error("No poisoned well in this hex");
  spendCp(state, unit, tables.wells.sweetenCp, tables, "sweeten_well");
  const die = rollDie(state.rng, 6);
  const sweetened = tables.wells.sweetenSucceedsOn.includes(die);
  if (sweetened) hex.wellPoisoned = false;
  appendEvent(state, "well_sweeten_attempt", { unitId: unit.id, hexId: hex.id, die, sweetened });
}

export function replenishWellsAfterRain(state: GameState): void {
  for (const hex of Object.values(state.hexes)) {
    if (hex.wellDepleted) {
      hex.wellDepleted = false;
      appendEvent(state, "well_replenished", { hexId: hex.id, reason: "rain" });
    }
  }
}
