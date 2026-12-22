import type { GameState, UnitState } from "../core/types.js";
import type { MoraleTable, RuleTables } from "../data/tables.js";
import { roll2d6Sequential } from "../core/rng.js";
import { sequentialInRange } from "./charts.js";

export interface SideMorale {
  cohesion: number;
  basicMorale: number;
  diceKey: string;
  modifier: number | "surrender";
  adjusted: number;
  surrendered: boolean;
  /** [17.28] +1 when Rommel is stacked in this side's hex. 0 when the state has no stack hex. */
  rommelBonus: number;
}

function roundNearest(n: number): number {
  return Math.round(n);
}

/** [6.27] Largest stacking units prevail; ties average and round to nearest. */
export function largestUnitCohesion(units: UnitState[]): number {
  if (units.length === 0) return 0;
  const maxStack = Math.max(...units.map((u) => u.stacking));
  const largest = units.filter((u) => u.stacking === maxStack);
  const avg = largest.reduce((sum, u) => sum + u.cohesion, 0) / largest.length;
  return roundNearest(avg);
}

/** [15.63], [15.64] Largest-unit morale; equal largest units are averaged. */
export function largestUnitMorale(units: UnitState[]): number {
  if (units.length === 0) return 0;
  const maxStack = Math.max(...units.map((u) => u.stacking));
  const largest = units.filter((u) => u.stacking === maxStack);
  const avg = largest.reduce((sum, u) => sum + u.morale, 0) / largest.length;
  return roundNearest(avg);
}

export function moraleRowId(tables: MoraleTable, cohesion: number): string {
  if (cohesion >= tables.highCohesionRow) return String(tables.highCohesionRow);
  if (cohesion <= tables.lowCohesionRow) return String(tables.lowCohesionRow);
  return String(cohesion);
}

export function lookupMoraleModifier(
  tables: MoraleTable,
  cohesion: number,
  key: string,
): number | "surrender" {
  const row = tables.rows[moraleRowId(tables, cohesion)];
  if (!row) throw new Error(`No morale row for cohesion ${cohesion}`);
  if (sequentialInRange(key, row.surrender ?? null)) return "surrender";
  for (const mod of ["+4", "+3", "+2", "+1", "0", "-1", "-2", "-3", "-4"]) {
    if (sequentialInRange(key, row[mod] ?? null)) return Number(mod);
  }
  throw new Error(`Morale table has no result for cohesion ${cohesion} roll ${key}`);
}

function clampAdjusted(tables: MoraleTable, value: number): number {
  return Math.max(tables.minAdjusted, Math.min(tables.maxAdjusted, value));
}

/**
 * [17.26] Basic morale +1 or better ignores Surrender as -4 unless
 * cohesion is -11 or worse, or the enemy has at least 3x raw strength.
 */
export function applySurrenderException(
  tables: MoraleTable,
  basicMorale: number,
  cohesion: number,
  modifier: number | "surrender",
  friendlyRaw: number,
  enemyRaw: number,
): number | "surrender" {
  if (modifier !== "surrender") return modifier;
  if (basicMorale < 1) return "surrender";
  if (cohesion <= tables.surrenderIgnoreUnlessCohesionAtOrWorse) return "surrender";
  if (friendlyRaw > 0 && enemyRaw >= friendlyRaw * tables.surrenderIgnoreUnlessEnemyRawRatio) {
    return "surrender";
  }
  if (friendlyRaw <= 0 && enemyRaw > 0) return "surrender";
  return tables.surrenderIgnoredAsModifier;
}

export function resolveSideMorale(
  state: GameState,
  tables: RuleTables,
  units: UnitState[],
  friendlyRaw: number,
  enemyRaw: number,
): SideMorale {
  const cohesion = largestUnitCohesion(units);
  const basicMorale = largestUnitMorale(units);
  const roll = roll2d6Sequential(state.rng);
  const rawMod = lookupMoraleModifier(tables.morale, cohesion, roll.key);
  const modifier = applySurrenderException(
    tables.morale,
    basicMorale,
    cohesion,
    rawMod,
    friendlyRaw,
    enemyRaw,
  );
  const rommelBonus =
    state.rommelHexId &&
    units.some((u) => u.faction === "axis" && u.hexId === state.rommelHexId)
      ? 1
      : 0;
  if (modifier === "surrender") {
    return {
      cohesion,
      basicMorale,
      diceKey: roll.key,
      modifier,
      adjusted: basicMorale,
      surrendered: true,
      rommelBonus: 0,
    };
  }
  return {
    cohesion,
    basicMorale,
    diceKey: roll.key,
    modifier,
    adjusted: clampAdjusted(tables.morale, basicMorale + modifier) + rommelBonus,
    surrendered: false,
    rommelBonus,
  };
}

/** [15.61] Final Adjusted Morale = attacker adjusted minus defender adjusted. */
export function finalMoraleShift(attacker: SideMorale, defender: SideMorale): number {
  return attacker.adjusted - defender.adjusted;
}
