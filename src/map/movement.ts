import type { GameState, UnitState } from "../core/types.js";
import type { RuleTables } from "../data/tables.js";
import { areAdjacent, hexsideKey } from "./hex.js";

export function hexsideBetween(state: GameState, a: string, b: string) {
  const key = hexsideKey(a, b);
  return state.hexsides.find((h) => hexsideKey(h.a, h.b) === key);
}

export function hasRoad(state: GameState, a: string, b: string): boolean {
  const ha = state.hexes[a];
  const hb = state.hexes[b];
  return Boolean(ha?.roadTo.includes(b) || hb?.roadTo.includes(a));
}

export function hasTrack(state: GameState, a: string, b: string): boolean {
  const ha = state.hexes[a];
  const hb = state.hexes[b];
  return Boolean(ha?.trackTo.includes(b) || hb?.trackTo.includes(a));
}

export function enemyZocHexes(state: GameState, faction: string): Set<string> {
  const zoc = new Set<string>();
  for (const unit of Object.values(state.units)) {
    if (unit.faction === faction || unit.toe <= 0) continue;
    if (unit.kind === "hq") continue;
    zoc.add(unit.hexId);
    for (const n of neighborsOnMap(state, unit.hexId)) zoc.add(n);
  }
  return zoc;
}

export function neighborsOnMap(state: GameState, hexId: string): string[] {
  const hex = state.hexes[hexId];
  if (!hex) return [];
  const dirs = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ] as const;
  const out: string[] = [];
  for (const [dq, dr] of dirs) {
    const id = `${hex.q + dq},${hex.r + dr}`;
    if (state.hexes[id]) out.push(id);
  }
  return out;
}

export function stepCost(
  state: GameState,
  tables: RuleTables,
  from: string,
  to: string,
  motorized: boolean,
): number {
  if (!areAdjacent(from, to)) {
    throw new Error(`Hexes ${from} and ${to} are not adjacent`);
  }
  const dest = state.hexes[to];
  if (!dest) throw new Error(`Unknown hex ${to}`);
  const overlay = tables.terrain.hexTerrain[dest.terrain];
  const terrainId =
    overlay?.overlay && dest.underlyingTerrain ? dest.underlyingTerrain : dest.terrain;
  const terrain = tables.terrain.hexTerrain[terrainId] ?? overlay;
  if (!terrain || terrain.impassable) {
    throw new Error(`Hex ${to} is impassable`);
  }
  let cost = motorized ? terrain.motCp : terrain.nonMotCp;
  if (hasRoad(state, from, to)) {
    cost = motorized ? tables.terrain.road.motCp : tables.terrain.road.nonMotCp;
  } else if (hasTrack(state, from, to) && tables.terrain.track.halvesHexCost) {
    cost = Math.max(1, Math.ceil(cost / 2));
  }
  const side = hexsideBetween(state, from, to);
  if (side) {
    const hs = tables.terrain.hexside[side.type];
    if (hs) {
      if (motorized && (hs.motProhibited || hs.motCp === null)) {
        throw new Error(`Motorized units cannot cross ${side.type} between ${from} and ${to}`);
      }
      if (motorized && hs.motRequiresTrack && !hasTrack(state, from, to) && !hasRoad(state, from, to)) {
        throw new Error(`Motorized units need a track to cross ${side.type} between ${from} and ${to}`);
      }
      cost += motorized ? (hs.motCp ?? 0) : hs.nonMotCp;
    }
  }
  return cost;
}

export function pathCost(
  state: GameState,
  tables: RuleTables,
  path: string[],
  motorized: boolean,
): number {
  if (path.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < path.length - 1; i += 1) {
    const from = path[i];
    const to = path[i + 1];
    if (!from || !to) throw new Error("Invalid path");
    total += stepCost(state, tables, from, to, motorized);
  }
  return total;
}

export function findPath(
  state: GameState,
  tables: RuleTables,
  start: string,
  goal: string,
  motorized: boolean,
): { path: string[]; cost: number } | null {
  if (!state.hexes[start] || !state.hexes[goal]) return null;
  const dist = new Map<string, number>();
  const prev = new Map<string, string>();
  const pending = new Set<string>(Object.keys(state.hexes));
  dist.set(start, 0);
  while (pending.size > 0) {
    let current: string | null = null;
    let best = Infinity;
    for (const id of pending) {
      const d = dist.get(id) ?? Infinity;
      if (d < best) {
        best = d;
        current = id;
      }
    }
    if (current === null || best === Infinity) break;
    pending.delete(current);
    if (current === goal) break;
    for (const next of neighborsOnMap(state, current)) {
      if (!pending.has(next)) continue;
      try {
        const step = stepCost(state, tables, current, next, motorized);
        const cand = best + step;
        if (cand < (dist.get(next) ?? Infinity)) {
          dist.set(next, cand);
          prev.set(next, current);
        }
      } catch {
        // impassable step
      }
    }
  }
  if (!dist.has(goal) || (goal !== start && !prev.has(goal))) return null;
  const path = [goal];
  let walk = goal;
  while (walk !== start) {
    const p = prev.get(walk);
    if (!p) return null;
    path.push(p);
    walk = p;
  }
  path.reverse();
  return { path, cost: dist.get(goal) ?? 0 };
}

export function enemyOccupies(state: GameState, hexId: string, faction: string): boolean {
  return Object.values(state.units).some((u) => u.hexId === hexId && u.faction !== faction && u.toe > 0);
}

export function unitCanEnter(
  state: GameState,
  tables: RuleTables,
  unit: UnitState,
  hexId: string,
): string | null {
  if (!state.hexes[hexId]) return `Unknown hex ${hexId}`;
  if (tables.movement.enemyHexImpassable && enemyOccupies(state, hexId, unit.faction)) {
    return `Enemy units occupy ${hexId}`;
  }
  return null;
}
