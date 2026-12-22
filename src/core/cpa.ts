import type { GameState, UnitState } from "./types.js";
import type { RuleTables } from "../data/tables.js";
import { appendEvent } from "./events.js";

export function effectiveCpa(unit: UnitState, tables: RuleTables): number {
  if (unit.kind === "artillery" && unit.cpa === 0) {
    return tables.movement.gunCpaZeroTreatedAs;
  }
  return unit.cpa;
}

export function isDisorganized(unit: UnitState, tables: RuleTables): boolean {
  if (unit.pastaPenaltyActive) return true;
  return unit.cohesion <= tables.attrition.cohesion.disorganizedAtOrWorse;
}

export function mayNotExceedCpa(unit: UnitState, tables: RuleTables): boolean {
  if (!unit.wateredThisStage && unit.kind === "infantry") {
    return tables.attrition.water.infantryWithoutWaterMayNotExceedCpa;
  }
  if (unit.pastaPenaltyActive && tables.pasta.unmetMayNotExceedCpa) return true;
  if (unit.halfRation && tables.attrition.stores.halfRationMayNotExceedCpa) return true;
  return false;
}

export function spendCp(
  state: GameState,
  unit: UnitState,
  amount: number,
  tables: RuleTables,
  reason: string,
): void {
  if (amount <= 0) return;
  const before = unit.cpaSpent;
  const allowance = effectiveCpa(unit, tables);
  const wouldExceed = before + amount > allowance;
  if (wouldExceed && mayNotExceedCpa(unit, tables)) {
    throw new Error(
      `${unit.id} may not exceed CPA (${allowance}) because of water, pasta, or half-ration restrictions`,
    );
  }
  if (!unit.motorized && unit.cpa > 0 && unit.cpa <= 10) {
    const cap = (allowance * tables.cpa.nonMotorizedVoluntaryCpaPercent) / 100;
    if (before + amount > cap) {
      throw new Error(
        `${unit.id} may not voluntarily exceed 150% of CPA (${cap}) [8.17]`,
      );
    }
  }
  unit.cpaSpent += amount;
  unit.movedThisStage = unit.movedThisStage || reason.startsWith("move");
  const over = Math.max(0, unit.cpaSpent - allowance) - Math.max(0, before - allowance);
  if (over > 0) {
    const dp = over * tables.cpa.disorganizationPerCpOverCpa;
    unit.cohesion -= dp;
    appendEvent(state, "cpa_exceeded", {
      unitId: unit.id,
      cp: amount,
      cpaSpent: unit.cpaSpent,
      allowance,
      disorganization: dp,
      cohesion: unit.cohesion,
      reason,
    });
  } else {
    appendEvent(state, "cpa_spent", {
      unitId: unit.id,
      cp: amount,
      cpaSpent: unit.cpaSpent,
      allowance,
      reason,
    });
  }
}
