import type { Faction, GameState, PrisonerPoolState, UnitState } from "../core/types.js";
import type { RuleTables } from "../data/tables.js";
import { appendEvent } from "../core/events.js";
import { hexDistance, parseHexId } from "../map/hex.js";
import { enemyOccupies, enemyZocHexes, neighborsOnMap, stepCost } from "../map/movement.js";

export function prisonersInHex(state: GameState, hexId: string, captor?: Faction): PrisonerPoolState[] {
  return Object.values(state.prisoners).filter(
    (p) => p.hexId === hexId && p.points > 0 && (captor === undefined || p.captor === captor),
  );
}

export function prisonerStoresNeed(points: number, tables: RuleTables): number {
  if (points <= 0) return 0;
  return Math.ceil(points / 5) * tables.prisoners.storesPerFivePrisonersPerOpStage;
}

function nearestDump(state: GameState, hexId: string, faction: Faction) {
  const origin = parseHexId(hexId);
  let best: { id: string; dist: number } | null = null;
  for (const dump of Object.values(state.dumps)) {
    if (dump.faction !== faction) continue;
    const dist = hexDistance(origin, parseHexId(dump.hexId));
    if (!best || dist < best.dist) best = { id: dump.id, dist };
  }
  return best ? state.dumps[best.id] : undefined;
}

function takeStores(state: GameState, hexId: string, faction: Faction, need: number): number {
  let remaining = need;
  for (const dump of Object.values(state.dumps)) {
    if (dump.hexId !== hexId || dump.faction !== faction) continue;
    const take = Math.min(dump.stores, remaining);
    dump.stores -= take;
    remaining -= take;
    if (remaining <= 0) return need;
  }
  const remote = nearestDump(state, hexId, faction);
  if (remote) {
    const take = Math.min(remote.stores, remaining);
    remote.stores -= take;
    remaining -= take;
  }
  return need - remaining;
}

function hexRoom(state: GameState, tables: RuleTables, hexId: string, captor: Faction): number {
  const used = prisonersInHex(state, hexId, captor)
    .filter((p) => !p.escaped)
    .reduce((sum, p) => sum + p.points, 0);
  return Math.max(0, tables.prisoners.maxPrisonersPerHex - used);
}

function createPool(
  state: GameState,
  captor: Faction,
  originalFaction: Faction,
  hexId: string,
  points: number,
): PrisonerPoolState {
  const id = `pow-${captor}-${hexId}-${state.nextEventSeq}`;
  const pool: PrisonerPoolState = {
    id,
    captor,
    originalFaction,
    hexId,
    points,
    guards: 0,
    escaped: false,
    moving: false,
    stagesWithoutWater: 0,
  };
  state.prisoners[id] = pool;
  appendEvent(state, "prisoners_taken", { prisonerId: id, captor, originalFaction, hexId, points });
  return pool;
}

function legalPrisonerHex(state: GameState, tables: RuleTables, captor: Faction, from: string, to: string): boolean {
  if (enemyOccupies(state, to, captor)) return false;
  const zoc = enemyZocHexes(state, captor);
  const friendly = Object.values(state.units).some(
    (u) => u.hexId === to && u.faction === captor && u.toe > 0 && u.kind !== "hq",
  );
  if (zoc.has(to) && !friendly) return false;
  try {
    stepCost(state, tables, from, to, false);
  } catch {
    return false;
  }
  return true;
}

/**
 * [28.14] No hex holds more than 40 prisoner points. Overflow walks to a legal hex within the free-move radius.
 */
export function addPrisoners(
  state: GameState,
  tables: RuleTables,
  captor: Faction,
  originalFaction: Faction,
  hexId: string,
  infantryToe: number,
): PrisonerPoolState | null {
  let remaining = infantryToe * tables.prisoners.infantryToeToPrisonerPoints;
  if (remaining <= 0) return null;
  const limit = tables.prisoners.freeMoveHexesOnCapture;
  const queue = [hexId];
  const dist = new Map<string, number>([[hexId, 0]]);
  let first: PrisonerPoolState | null = null;
  while (queue.length > 0 && remaining > 0) {
    const hex = queue.shift();
    if (!hex) break;
    const room = hexRoom(state, tables, hex, captor);
    const take = Math.min(room, remaining);
    if (take > 0) {
      const existing = prisonersInHex(state, hex, captor).find(
        (p) => p.originalFaction === originalFaction && !p.escaped,
      );
      if (existing) {
        existing.points += take;
        appendEvent(state, "prisoners_added", {
          prisonerId: existing.id,
          points: take,
          total: existing.points,
          hexId: hex,
        });
        first = first ?? existing;
      } else {
        const pool = createPool(state, captor, originalFaction, hex, take);
        first = first ?? pool;
      }
      remaining -= take;
    }
    const steps = dist.get(hex) ?? 0;
    if (steps >= limit) continue;
    for (const next of neighborsOnMap(state, hex)) {
      if (dist.has(next)) continue;
      if (!legalPrisonerHex(state, tables, captor, hex, next)) continue;
      dist.set(next, steps + 1);
      queue.push(next);
    }
  }
  if (remaining > 0) {
    appendEvent(state, "prisoners_over_cap", { captor, hexId, unplaced: remaining });
  }
  return first;
}

function nearestCaptorGoal(state: GameState, hexId: string, captor: Faction): string | null {
  const origin = parseHexId(hexId);
  let best: { hexId: string; dist: number } | null = null;
  for (const dump of Object.values(state.dumps)) {
    if (dump.faction !== captor) continue;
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

/** [28.12] On surrender, the captor may move prisoners up to three hexes. */
export function marchPrisonersOnCapture(
  state: GameState,
  tables: RuleTables,
  pool: PrisonerPoolState,
  originHex: string,
): void {
  if (pool.escaped || pool.points <= 0) return;
  const goal = nearestCaptorGoal(state, originHex, pool.captor);
  const origin = parseHexId(originHex);
  for (let step = 0; step < tables.prisoners.freeMoveHexesOnCapture; step += 1) {
    if (hexDistance(parseHexId(pool.hexId), origin) >= tables.prisoners.freeMoveHexesOnCapture) break;
    const options = neighborsOnMap(state, pool.hexId).filter((hexId) => {
      if (!legalPrisonerHex(state, tables, pool.captor, pool.hexId, hexId)) return false;
      if (hexDistance(parseHexId(hexId), origin) > tables.prisoners.freeMoveHexesOnCapture) return false;
      if (hexRoom(state, tables, hexId, pool.captor) < pool.points) return false;
      return true;
    });
    if (options.length === 0 || !goal) break;
    options.sort((a, b) => hexDistance(parseHexId(a), parseHexId(goal)) - hexDistance(parseHexId(b), parseHexId(goal)));
    const dest = options[0];
    if (!dest) break;
    if (hexDistance(parseHexId(dest), parseHexId(goal)) >= hexDistance(parseHexId(pool.hexId), parseHexId(goal))) {
      break;
    }
    const from = pool.hexId;
    pool.hexId = dest;
    appendEvent(state, "prisoners_moved", { prisonerId: pool.id, from, dest, free: true });
  }
}

export function surrenderUnits(
  state: GameState,
  tables: RuleTables,
  units: UnitState[],
  captor: Faction,
): void {
  const marches: Array<{ pool: PrisonerPoolState; origin: string }> = [];
  for (const unit of units) {
    if (unit.toe <= 0) continue;
    const hexId = unit.hexId;
    const toe = unit.toe;
    if (unit.kind === "infantry" || unit.kind === "recon" || unit.targetClass === "infantry") {
      const pool = addPrisoners(state, tables, captor, unit.faction, hexId, toe);
      if (pool) marches.push({ pool, origin: hexId });
    } else {
      state.capturedEquipment[captor] += toe;
      appendEvent(state, "equipment_captured", {
        unitId: unit.id,
        captor,
        toe,
        kind: unit.kind,
      });
    }
    appendEvent(state, "unit_surrendered", { unitId: unit.id, toe, hexId, captor });
    unit.toe = 0;
    unit.pinned = false;
    unit.engaged = false;
  }
  for (const march of marches) {
    marchPrisonersOnCapture(state, tables, march.pool, march.origin);
  }
}

/** [28.15], [51.12] Prisoner stores are spent each Op-Stage, before other allocations. */
export function consumePrisonerStores(state: GameState, tables: RuleTables): void {
  for (const pool of Object.values(state.prisoners)) {
    if (pool.points <= 0 || pool.escaped) continue;
    const need = prisonerStoresNeed(pool.points, tables);
    const got = takeStores(state, pool.hexId, pool.captor, need);
    appendEvent(state, "prisoner_stores", {
      prisonerId: pool.id,
      need,
      received: got,
      shortfall: need - got,
    });
  }
}

/** [51.17] Guard points require two Stores each Game-Turn. */
export function consumeGuardStores(state: GameState, tables: RuleTables): void {
  for (const pool of Object.values(state.prisoners)) {
    if (pool.guards <= 0 || pool.escaped) continue;
    const need = pool.guards * tables.prisoners.guardStoresPerGameTurn;
    const got = takeStores(state, pool.hexId, pool.captor, need);
    appendEvent(state, "guard_stores", {
      prisonerId: pool.id,
      need,
      received: got,
      shortfall: need - got,
    });
  }
}

/**
 * [28.17], [28.23] A stationary camp needs one Guard Point in total.
 * The one-guard-per-five ratio applies only while the prisoners are moving.
 */
export function resolvePrisonerGuards(state: GameState, tables: RuleTables): void {
  for (const pool of Object.values(state.prisoners)) {
    if (pool.points <= 0 || pool.escaped) continue;
    if (!pool.moving) {
      if (pool.guards < tables.prisoners.guardsPerDetentionCamp) {
        pool.escaped = true;
        appendEvent(state, "prisoners_escaped", {
          prisonerId: pool.id,
          reason: "unguarded_camp",
          points: pool.points,
        });
      }
      continue;
    }
    const held = pool.guards * tables.prisoners.prisonersPerGuardWhenMoving;
    const escaped = pool.points - held;
    pool.moving = false;
    if (escaped <= 0) continue;
    pool.points = Math.max(0, held);
    const escapeId = `${pool.id}-escaped`;
    state.prisoners[escapeId] = {
      id: escapeId,
      captor: pool.captor,
      originalFaction: pool.originalFaction,
      hexId: pool.hexId,
      points: escaped,
      guards: 0,
      escaped: true,
      moving: false,
      stagesWithoutWater: 0,
    };
    appendEvent(state, "prisoners_escaped", {
      prisonerId: pool.id,
      escapedId: escapeId,
      escaped,
      remaining: pool.points,
    });
  }
}

export function assignGuards(
  state: GameState,
  tables: RuleTables,
  unit: UnitState,
  pool: PrisonerPoolState,
  toe: number,
): void {
  if (unit.kind !== "infantry" && unit.targetClass !== "infantry") {
    throw new Error(`${unit.id} is not infantry-type and cannot form guards [28.22]`);
  }
  if (unit.hexId !== pool.hexId) throw new Error("Guards must share the prisoner hex");
  if (unit.faction !== pool.captor) throw new Error("Only the capturing faction may assign guards");
  if (toe <= 0 || toe > unit.toe) throw new Error("Invalid guard TOE");
  unit.toe -= toe;
  pool.guards += toe;
  pool.escaped = false;
  appendEvent(state, "guards_assigned", {
    unitId: unit.id,
    prisonerId: pool.id,
    toe,
    guards: pool.guards,
    unitToe: unit.toe,
  });
}

function pathCpAvoidingEnemyZoc(
  state: GameState,
  tables: RuleTables,
  from: string,
  goal: string,
  movingFaction: Faction,
): number | null {
  if (from === goal) return 0;
  const zoc = enemyZocHexes(state, movingFaction);
  const dist = new Map<string, number>([[from, 0]]);
  const pending = new Set<string>([from]);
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
    if (current === goal) return best;
    for (const next of neighborsOnMap(state, current)) {
      if (next !== goal && (zoc.has(next) || enemyOccupies(state, next, movingFaction))) continue;
      if (next === goal && zoc.has(next)) continue;
      try {
        const step = stepCost(state, tables, current, next, false);
        const cand = best + step;
        if (cand < (dist.get(next) ?? Infinity)) {
          dist.set(next, cand);
          pending.add(next);
        }
      } catch {
        // impassable
      }
    }
  }
  return null;
}

/**
 * [28.24] Escapees within 8 CP of a friendly unit, not through an enemy ZOC, rejoin and are removed.
 * One month later they are replacement points. This calendar treats a month as four Game-Turns.
 */
export function resolveEscapeeRejoin(state: GameState, tables: RuleTables): void {
  for (const pool of Object.values(state.prisoners)) {
    if (!pool.escaped || pool.points <= 0) continue;
    const friends = Object.values(state.units).filter(
      (u) => u.faction === pool.originalFaction && u.toe > 0 && u.kind !== "hq",
    );
    let joined = false;
    for (const friend of friends) {
      const cost = pathCpAvoidingEnemyZoc(state, tables, pool.hexId, friend.hexId, pool.originalFaction);
      if (cost !== null && cost <= tables.prisoners.escapeeJoinFriendlyWithinCpa) {
        joined = true;
        break;
      }
    }
    if (!joined) continue;
    const points = pool.points;
    delete state.prisoners[pool.id];
    state.replacementsDue.push({
      faction: pool.originalFaction,
      points,
      availableGameTurn: state.gameTurn + 4,
    });
    appendEvent(state, "escapees_rejoined", {
      prisonerId: pool.id,
      faction: pool.originalFaction,
      points,
      availableGameTurn: state.gameTurn + 4,
    });
  }
}

/** [28.24] Escapees without water lose 10% rounded up each dry Op-Stage. Prisoner water use is unverified. */
export function resolveEscapeeWater(state: GameState, tables: RuleTables): void {
  for (const pool of Object.values(state.prisoners)) {
    if (!pool.escaped || pool.points <= 0) continue;
    const hex = state.hexes[pool.hexId];
    const watered =
      hex?.well === "oasis" ||
      hex?.well === "major_city" ||
      Object.values(state.dumps).some((d) => d.hexId === pool.hexId && d.water > 0);
    if (watered) {
      pool.stagesWithoutWater = 0;
      continue;
    }
    pool.stagesWithoutWater += 1;
    const loss = Math.ceil((pool.points * tables.prisoners.escapeeWaterLossPercentPerDryOpStage) / 100);
    pool.points = Math.max(0, pool.points - loss);
    appendEvent(state, "escapee_water_loss", { prisonerId: pool.id, loss, points: pool.points });
  }
}
