import type { Commodity, DumpState, Faction, GameState, UnitState } from "../core/types.js";
import type { RuleTables } from "../data/tables.js";
import { appendEvent } from "../core/events.js";
import { rollDie } from "../core/rng.js";
import { spendCp } from "../core/cpa.js";
import { findPath } from "../map/movement.js";

export function dumpLocationKey(state: GameState, hexId: string): string {
  const hex = state.hexes[hexId];
  if (!hex) return "other";
  if (hex.terrain === "major_city" || hex.well === "major_city") return "major_city";
  if (hex.terrain === "village" || hex.well === "village") return "village";
  return "other";
}

export function dumpCapacity(
  state: GameState,
  tables: RuleTables,
  hexId: string,
  commodity: Commodity,
): number | null {
  const key = dumpLocationKey(state, hexId);
  return tables.dumps.capacity[key]?.[commodity] ?? tables.dumps.capacity.other?.[commodity] ?? null;
}

export function assertDumpCapacity(
  state: GameState,
  tables: RuleTables,
  dump: DumpState,
  commodity: Commodity,
  nextValue: number,
): void {
  const cap = dumpCapacity(state, tables, dump.hexId, commodity);
  if (cap !== null && nextValue > cap) {
    throw new Error(`Dump ${dump.id} exceeds ${commodity} capacity ${cap} [54.12]`);
  }
}

function dumpTotal(dump: DumpState): number {
  return dump.fuel + dump.water + dump.stores + dump.ammo;
}

/**
 * Distance in motorized CP from the nearest enemy combat unit to the dump.
 * [54.17] uses a medium truck, whose movement is motorized. No enemy is farther than any finite cost.
 */
export function nearestEnemyMediumTruckCp(
  state: GameState,
  tables: RuleTables,
  hexId: string,
  faction: Faction,
): number {
  let best = Number.POSITIVE_INFINITY;
  for (const unit of Object.values(state.units)) {
    if (unit.faction === faction || unit.toe <= 0 || unit.kind === "hq") continue;
    if (unit.hexId === hexId) return 0;
    const path = findPath(state, tables, unit.hexId, hexId, true);
    if (path && path.cost < best) best = path.cost;
  }
  return best;
}

export function captureDumpsInHex(state: GameState, tables: RuleTables, hexId: string, captor: Faction): void {
  for (const dump of Object.values(state.dumps)) {
    if (dump.hexId !== hexId || dump.faction === captor) continue;
    const previous = dump.faction;
    const original = dump.originalFaction ?? previous;
    const recapture = original === captor;
    if (recapture) {
      dump.ammo = Math.ceil(
        (dump.ammo * tables.dumps.recapturedAmmoUsableNumerator) /
          tables.dumps.recapturedAmmoUsableDenominator,
      );
    } else {
      dump.stores = Math.floor(dump.stores * tables.dumps.capturedStoresUsableFraction);
      dump.ammo = Math.ceil(
        (dump.ammo * tables.dumps.capturedAmmoUsableNumerator) / tables.dumps.capturedAmmoUsableDenominator,
      );
    }
    dump.faction = captor;
    dump.justCapturedBy = captor;
    dump.justCapturedGameTurn = state.gameTurn;
    appendEvent(state, "dump_captured", {
      dumpId: dump.id,
      hexId,
      previous,
      captor,
      recapture,
      stores: dump.stores,
      ammo: dump.ammo,
      fuel: dump.fuel,
      water: dump.water,
      fuelCaptureVerified: tables.dumps.capturedFuelVerified,
      waterCaptureVerified: tables.dumps.capturedWaterVerified,
    });
  }
}

export function blowDump(
  state: GameState,
  tables: RuleTables,
  unit: UnitState,
  dump: DumpState,
  extraThirds = 0,
): void {
  if (!tables.dumps.gunUnitsMayBlow && unit.kind === "artillery") {
    throw new Error("Only non-gun units may attempt to blow dumps [54.14]");
  }
  if (unit.hexId !== dump.hexId) throw new Error("Unit must occupy the dump hex to blow it");
  if (extraThirds < 0 || extraThirds > tables.dumps.blowMaxExtraThirds) {
    throw new Error("At most two extra thirds of CPA may be spent to blow a dump [54.14]");
  }
  if (dump.demolitionGameTurn === state.gameTurn) {
    throw new Error(`Dump ${dump.id} was already demolished this Game-Turn [54.14]`);
  }
  const thirds = extraThirds;
  const base = Math.ceil((unit.cpa * tables.dumps.blowCpaNumerator) / tables.dumps.blowCpaDenominator);
  const extra = thirds * base;
  const cost = base + extra;
  if (cost > unit.cpa) throw new Error("A unit may not exceed its CPA to blow a dump [54.14]");
  dump.demolitionGameTurn = state.gameTurn;
  spendCp(state, unit, cost, tables, "blow_dump");
  const justCaptured =
    dump.justCapturedBy === unit.faction && dump.justCapturedGameTurn === state.gameTurn;
  const enemyCp = nearestEnemyMediumTruckCp(state, tables, dump.hexId, unit.faction);
  const enemyFar = !justCaptured && enemyCp >= 20;
  let modifier = rollDie(state.rng, 6) + thirds;
  if (unit.size === "division") modifier += 1;
  if (unit.stacking <= 1) modifier -= 1;
  const hex = state.hexes[dump.hexId];
  if (hex?.terrain === "major_city" || hex?.well === "major_city") modifier -= 2;
  else if (dumpTotal(dump) <= 500) modifier += 1;
  else if (dumpTotal(dump) >= 4000) modifier -= 1;
  if (justCaptured) modifier += 1;
  else if (enemyFar) modifier -= 1;
  const clamped = Math.max(-2, Math.min(8, modifier));
  const pct = tables.dumps.demolitionPercentByModifiedDie[String(clamped)] ?? (clamped >= 8 ? 100 : 0);
  const destroy = (amount: number) => amount - Math.floor((amount * (100 - pct)) / 100);
  const lost = {
    fuel: destroy(dump.fuel),
    water: destroy(dump.water),
    stores: destroy(dump.stores),
    ammo: destroy(dump.ammo),
  };
  dump.fuel -= lost.fuel;
  dump.water -= lost.water;
  dump.stores -= lost.stores;
  dump.ammo -= lost.ammo;
  appendEvent(state, "dump_blown", {
    dumpId: dump.id,
    unitId: unit.id,
    modifiedDie: clamped,
    percent: pct,
    justCaptured,
    enemyFar,
    enemyCp: Number.isFinite(enemyCp) ? enemyCp : null,
    lost,
  });
}
