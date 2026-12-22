import type { GameState, UnitState } from "../core/types.js";
import type { RuleTables } from "../data/tables.js";
import { appendEvent } from "../core/events.js";
import { hexDistance, parseHexId } from "../map/hex.js";
import { neighborsOnMap, stepCost, enemyOccupies, enemyZocHexes } from "../map/movement.js";
import { stackingLimit, stackingUsed } from "../map/stacking.js";
import { spendCp } from "../core/cpa.js";

export interface UnitRetreat {
  unitId: string;
  moved: number;
  shortfall: number;
}

function nearestFriendlyGoal(state: GameState, unit: UnitState): string | null {
  const origin = parseHexId(unit.hexId);
  let best: { hexId: string; dist: number } | null = null;
  for (const dump of Object.values(state.dumps)) {
    if (dump.faction !== unit.faction) continue;
    const dist = hexDistance(origin, parseHexId(dump.hexId));
    if (!best || dist < best.dist) best = { hexId: dump.hexId, dist };
  }
  for (const hex of Object.values(state.hexes)) {
    if (hex.terrain !== "major_city" && hex.well !== "major_city") continue;
    const dist = hexDistance(origin, parseHexId(hex.id));
    if (!best || dist < best.dist) best = { hexId: hex.id, dist };
  }
  return best?.hexId ?? null;
}

function inMajorCity(state: GameState, hexId: string): boolean {
  const hex = state.hexes[hexId];
  return Boolean(hex && (hex.terrain === "major_city" || hex.well === "major_city"));
}

function friendlyCombatPresent(
  state: GameState,
  hexId: string,
  faction: string,
  exceptId: string,
): boolean {
  return Object.values(state.units).some(
    (u) =>
      u.id !== exceptId &&
      u.hexId === hexId &&
      u.faction === faction &&
      u.toe > 0 &&
      u.kind !== "hq",
  );
}

/** [15.82] Extra 10% of that unit's raw per hex it could not retreat. */
export function retreatShortfallRaw(unitRaw: number, shortfall: number, roundUp: boolean): number {
  if (shortfall <= 0 || unitRaw <= 0) return 0;
  const fraction = (10 * shortfall) / 100;
  return roundUp ? Math.ceil(fraction * unitRaw) : Math.floor(fraction * unitRaw);
}

export function retreatUnitsAfterAssault(
  state: GameState,
  tables: RuleTables,
  units: UnitState[],
  hexes: number,
  enemyHexId: string,
): { results: UnitRetreat[] } {
  const results: UnitRetreat[] = [];
  if (hexes <= 0) {
    for (const unit of units) results.push({ unitId: unit.id, moved: 0, shortfall: 0 });
    return { results };
  }
  const enemyZoc = enemyZocHexes(state, units[0]?.faction ?? "");
  for (const unit of units) {
    if (unit.toe <= 0) {
      results.push({ unitId: unit.id, moved: 0, shortfall: 0 });
      continue;
    }
    if (inMajorCity(state, unit.hexId)) {
      appendEvent(state, "retreat_ignored_city", { unitId: unit.id, hexId: unit.hexId });
      results.push({ unitId: unit.id, moved: hexes, shortfall: 0 });
      continue;
    }
    const goal = nearestFriendlyGoal(state, unit);
    let moved = 0;
    for (let step = 0; step < hexes; step += 1) {
      const fromEnemy = hexDistance(parseHexId(unit.hexId), parseHexId(enemyHexId));
      const options = neighborsOnMap(state, unit.hexId).filter((hexId) => {
        if (enemyOccupies(state, hexId, unit.faction)) return false;
        if (hexDistance(parseHexId(hexId), parseHexId(enemyHexId)) <= fromEnemy) return false;
        if (enemyZoc.has(hexId) && !friendlyCombatPresent(state, hexId, unit.faction, unit.id)) {
          return false;
        }
        try {
          stepCost(state, tables, unit.hexId, hexId, unit.motorized);
        } catch {
          return false;
        }
        if (stackingUsed(state, hexId) + unit.stacking > stackingLimit(state, hexId, tables)) {
          return false;
        }
        return true;
      });
      if (options.length === 0) break;
      options.sort((a, b) => {
        if (goal) {
          const ga = hexDistance(parseHexId(a), parseHexId(goal));
          const gb = hexDistance(parseHexId(b), parseHexId(goal));
          if (ga !== gb) return ga - gb;
        }
        try {
          const cost =
            stepCost(state, tables, unit.hexId, a, unit.motorized) -
            stepCost(state, tables, unit.hexId, b, unit.motorized);
          if (cost !== 0) return cost;
        } catch {
          // both options were already costed
        }
        const da = hexDistance(parseHexId(a), parseHexId(enemyHexId));
        const db = hexDistance(parseHexId(b), parseHexId(enemyHexId));
        return db - da;
      });
      const dest = options[0];
      if (!dest) break;
      const cost = stepCost(state, tables, unit.hexId, dest, unit.motorized);
      try {
        spendCp(state, unit, cost, tables, "retreat");
      } catch {
        break;
      }
      const from = unit.hexId;
      unit.hexId = dest;
      moved += 1;
      appendEvent(state, "unit_retreated", { unitId: unit.id, from, dest, cost, remaining: hexes - moved });
      if (inMajorCity(state, dest)) {
        moved = hexes;
        break;
      }
    }
    results.push({ unitId: unit.id, moved, shortfall: hexes - moved });
  }
  return { results };
}
