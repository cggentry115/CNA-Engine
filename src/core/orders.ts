import type {
  Commodity,
  Faction,
  GameState,
  Order,
  OrderIssue,
  SupplyHolderRef,
  TruckPoolState,
  UnitState,
  ValidationResult,
} from "./types.js";
import type { RuleTables } from "../data/tables.js";
import { appendEvent } from "./events.js";
import { cloneState } from "./clone.js";
import { isDisorganized, spendCp } from "./cpa.js";
import { pastaWaterNeed, storesNeed, fuelForMovement, truckFuelForMovement } from "../logistics/consumption.js";
import { dumpsInHex, resolveHolder, unitCapacity } from "../logistics/supply.js";
import { drawWellWater, poisonWell, sweetenWell } from "../logistics/wells.js";
import { assertDumpCapacity, blowDump, captureDumpsInHex } from "../logistics/dumps.js";
import { assignGuards } from "../logistics/prisoners.js";
import { surrenderUnits } from "../logistics/prisoners.js";
import { applyPastaPenalty } from "../logistics/pasta.js";
import { pathCost, enemyZocHexes, unitCanEnter } from "../map/movement.js";
import { stackingUsed, stackingLimit } from "../map/stacking.js";
import { areAdjacent } from "../map/hex.js";
import { getCombatResolver } from "../combat/resolver.js";
import { unitIsVehicle } from "../logistics/attrition.js";
import { parseOrdersStrict } from "./schema.js";

const LOGISTICS_PHASES = new Set(["stores_expenditure", "organization"]);
const WELL_PHASES = new Set(["organization", "movement_a", "movement_b"]);
const BLOW_PHASES = new Set([
  "organization",
  "movement_a",
  "combat_a",
  "trucks_a",
  "movement_b",
  "combat_b",
  "trucks_b",
]);
const MOVE_PHASES = new Set(["movement_a", "movement_b", "trucks_a", "trucks_b"]);
const COMBAT_PHASES = new Set(["combat_a", "combat_b"]);

function issue(index: number, code: string, message: string): OrderIssue {
  return { index, code, message };
}

function actingFaction(state: GameState): Faction | null {
  if (state.phase === "initiative_declaration") return state.initiativeHolder;
  if (state.phase === "movement_a" || state.phase === "combat_a" || state.phase === "trucks_a") {
    return state.playerA;
  }
  if (state.phase === "movement_b" || state.phase === "combat_b" || state.phase === "trucks_b") {
    return state.playerB;
  }
  return state.activeFaction;
}

function holderFaction(state: GameState, ref: SupplyHolderRef): Faction {
  return resolveHolder(state, ref).faction;
}

function sameHex(state: GameState, a: SupplyHolderRef, b: SupplyHolderRef): boolean {
  return resolveHolder(state, a).hexId === resolveHolder(state, b).hexId;
}

function truckCapacity(truck: TruckPoolState, tables: RuleTables, commodity: Commodity): number {
  const stats = tables.trucks.types[truck.truckType];
  if (!stats) return 0;
  const per =
    commodity === "fuel"
      ? stats.fuelCapacity
      : commodity === "water"
        ? stats.waterCapacity
        : commodity === "stores"
          ? stats.storesCapacity
          : stats.ammoCapacity;
  return per * truck.points;
}

function cargoAmount(truck: TruckPoolState, commodity: Commodity): number {
  if (commodity === "fuel") return truck.cargoFuel;
  if (commodity === "water") return truck.cargoWater;
  if (commodity === "stores") return truck.cargoStores;
  return truck.cargoAmmo;
}

function setCargo(truck: TruckPoolState, commodity: Commodity, value: number): void {
  if (commodity === "fuel") truck.cargoFuel = value;
  else if (commodity === "water") truck.cargoWater = value;
  else if (commodity === "stores") truck.cargoStores = value;
  else truck.cargoAmmo = value;
}

function chargeLoadUnload(
  state: GameState,
  faction: Faction,
  hexId: string,
  tables: RuleTables,
): void {
  const cost =
    state.phase === "organization"
      ? tables.cpa.costs.loadOrUnloadOrganization
      : tables.cpa.costs.loadOrUnload;
  if (cost <= 0) return;
  const unit = Object.values(state.units).find((u) => u.faction === faction && u.hexId === hexId && u.toe > 0);
  if (unit) spendCp(state, unit, cost, tables, "load_unload");
}

function cargoUsed(truck: TruckPoolState): number {
  return truck.cargoFuel + truck.cargoWater + truck.cargoStores + truck.cargoAmmo;
}

function cargoCapTotal(truck: TruckPoolState, tables: RuleTables): number {
  const stats = tables.trucks.types[truck.truckType];
  if (!stats) return 0;
  return (
    (stats.fuelCapacity + stats.waterCapacity + stats.storesCapacity + stats.ammoCapacity) *
    truck.points *
    0.25
  );
}

export function parseOrders(raw: unknown): Order[] {
  return parseOrdersStrict(raw);
}

export function validateOrders(
  state: GameState,
  faction: Faction,
  orders: Order[],
  tables: RuleTables,
): ValidationResult {
  const errors: OrderIssue[] = [];
  const actor = actingFaction(state);
  if (
    state.phase !== "stores_expenditure" &&
    state.phase !== "organization" &&
    actor !== null &&
    actor !== faction
  ) {
    errors.push(issue(-1, "wrong_faction", `It is not ${faction}'s opportunity to submit orders`));
    return { ok: false, errors };
  }
  orders.forEach((order, index) => {
    try {
      validateOne(state, faction, order, tables, index, errors);
    } catch (err) {
      errors.push(issue(index, "invalid", err instanceof Error ? err.message : String(err)));
    }
  });
  return { ok: errors.length === 0, errors };
}

function validateOne(
  state: GameState,
  faction: Faction,
  order: Order,
  tables: RuleTables,
  index: number,
  errors: OrderIssue[],
): void {
  if (!order || typeof order !== "object" || !("type" in order)) {
    errors.push(issue(index, "malformed", "Order must have a type"));
    return;
  }
  if (order.type === "pass") return;
  if (order.type === "declare_initiative") {
    if (state.phase !== "initiative_declaration") {
      errors.push(issue(index, "phase", "Initiative may only be declared in initiative_declaration"));
    }
    if (state.initiativeHolder !== faction) {
      errors.push(issue(index, "faction", "Only the initiative holder declares Player A/B"));
    }
    return;
  }
  if (
    order.type === "distribute_stores" ||
    order.type === "distribute_pasta_water" ||
    order.type === "distribute_water" ||
    order.type === "draw_well" ||
    order.type === "transfer_supply" ||
    order.type === "create_dump" ||
    order.type === "load_truck" ||
    order.type === "unload_truck"
  ) {
    if (!LOGISTICS_PHASES.has(state.phase)) {
      errors.push(issue(index, "phase", `${order.type} is not legal in ${state.phase}`));
    }
  }
  if (order.type === "distribute_stores") {
    if (state.phase !== "stores_expenditure") {
      errors.push(issue(index, "phase", "Stores are distributed in stores_expenditure"));
    }
    const unit = state.units[order.unitId];
    if (!unit || unit.faction !== faction) errors.push(issue(index, "unit", "Unknown or enemy unit"));
    if (order.amount < 0) errors.push(issue(index, "amount", "Amount must be >= 0"));
  }
  if (order.type === "distribute_pasta_water" || order.type === "distribute_water") {
    const unit = state.units[order.unitId];
    if (!unit || unit.faction !== faction) errors.push(issue(index, "unit", "Unknown or enemy unit"));
  }
  if (order.type === "draw_well") {
    const unit = state.units[order.unitId];
    if (!unit || unit.faction !== faction) errors.push(issue(index, "unit", "Unknown or enemy unit"));
    else if (state.hexes[unit.hexId]?.well === "none") {
      errors.push(issue(index, "well", "Unit is not on a well hex"));
    } else if (state.hexes[unit.hexId]?.wellDepleted) {
      errors.push(issue(index, "well", "Well is depleted"));
    } else if (state.hexes[unit.hexId]?.wellPoisoned) {
      errors.push(issue(index, "well", "Well is poisoned"));
    }
  }
  if (order.type === "poison_well" || order.type === "sweeten_well") {
    if (!WELL_PHASES.has(state.phase) && state.phase !== "organization") {
      errors.push(issue(index, "phase", `${order.type} is not legal in ${state.phase}`));
    }
    const unit = state.units[order.unitId];
    if (!unit || unit.faction !== faction) errors.push(issue(index, "unit", "Unknown or enemy unit"));
    else if (order.type === "poison_well" && state.hexes[unit.hexId]?.poisonFailedThisStage) {
      errors.push(issue(index, "well", "This well already failed a poison attempt this Op-Stage [52.16]"));
    }
  }
  if (order.type === "blow_dump") {
    if (!BLOW_PHASES.has(state.phase)) {
      errors.push(issue(index, "phase", "blow_dump is not legal in this phase"));
    }
    const unit = state.units[order.unitId];
    const dump = state.dumps[order.dumpId];
    if (!unit || unit.faction !== faction) errors.push(issue(index, "unit", "Unknown or enemy unit"));
    if (!dump) errors.push(issue(index, "dump", "Unknown dump"));
    if (
      order.extraThirds !== undefined &&
      (!Number.isInteger(order.extraThirds) || order.extraThirds < 0 || order.extraThirds > 2)
    ) {
      errors.push(issue(index, "extraThirds", "extraThirds must be 0, 1, or 2 [54.14]"));
    }
  }
  if (order.type === "assign_guards") {
    if (state.phase !== "organization" && state.phase !== "trucks_a" && state.phase !== "trucks_b") {
      errors.push(issue(index, "phase", "Guards are assigned in organization or truck convoy"));
    }
    const unit = state.units[order.unitId];
    const pool = state.prisoners[order.prisonerId];
    if (!unit || unit.faction !== faction) errors.push(issue(index, "unit", "Unknown or enemy unit"));
    if (!pool || pool.captor !== faction) errors.push(issue(index, "prisoner", "Unknown prisoner pool"));
  }
  if (order.type === "transfer_supply") {
    if (holderFaction(state, order.from) !== faction || holderFaction(state, order.to) !== faction) {
      errors.push(issue(index, "faction", "Transfers must use friendly holders"));
    }
    if (!sameHex(state, order.from, order.to)) {
      errors.push(issue(index, "hex", "Transfers require both holders in the same hex"));
    }
    if (order.amount <= 0) errors.push(issue(index, "amount", "Transfer amount must be > 0"));
  }
  if (order.type === "create_dump") {
    if (!state.hexes[order.hexId]) errors.push(issue(index, "hex", "Unknown hex"));
    if (state.dumps[order.dumpId]) errors.push(issue(index, "dump", "Dump id already exists"));
    if (state.phase !== "organization") {
      errors.push(issue(index, "phase", "Dumps are constructed in organization"));
    }
  }
  if (order.type === "load_truck" || order.type === "unload_truck") {
    const truck = state.trucks[order.truckId];
    if (!truck || truck.faction !== faction) errors.push(issue(index, "truck", "Unknown truck pool"));
  }
  if (order.type === "move_unit") {
    if (state.phase !== "movement_a" && state.phase !== "movement_b") {
      errors.push(issue(index, "phase", "Unit movement is only legal in a Movement phase"));
    }
    const unit = state.units[order.unitId];
    if (!unit || unit.faction !== faction) {
      errors.push(issue(index, "unit", "Unknown or enemy unit"));
      return;
    }
    if (isDisorganized(unit, tables)) errors.push(issue(index, "disorganized", `${unit.id} is disorganized`));
    if (!unit.wateredThisStage && unitIsVehicle(unit) && tables.attrition.water.vehicleWithoutWaterMayNotMove) {
      errors.push(issue(index, "water", `${unit.id} has no water and cannot move`));
    }
    if (!order.path.length || order.path[0] !== unit.hexId) {
      errors.push(issue(index, "path", "Path must start at the unit's current hex"));
    }
  }
  if (order.type === "move_trucks") {
    if (state.phase !== "trucks_a" && state.phase !== "trucks_b") {
      errors.push(issue(index, "phase", "Truck convoys move only in the Truck Convoy phase"));
    }
    const truck = state.trucks[order.truckId];
    if (!truck || truck.faction !== faction) errors.push(issue(index, "truck", "Unknown truck pool"));
    else if (!order.path.length || order.path[0] !== truck.hexId) {
      errors.push(issue(index, "path", "Path must start at the truck hex"));
    }
  }
  if (order.type === "barrage" || order.type === "anti_armor" || order.type === "close_assault") {
    if (!COMBAT_PHASES.has(state.phase)) {
      errors.push(issue(index, "phase", `${order.type} is only legal in a Combat phase`));
    }
    const ids = order.type === "close_assault" ? order.attackerIds : order.firerIds;
    for (const id of ids) {
      const unit = state.units[id];
      if (!unit || unit.faction !== faction) errors.push(issue(index, "unit", `Unknown firer ${id}`));
      else if (!areAdjacent(unit.hexId, order.targetHexId)) {
        errors.push(issue(index, "range", `${id} is not adjacent to ${order.targetHexId}`));
      }
    }
  }
}

function takeStoresFromHex(state: GameState, unit: UnitState, amount: number): number {
  let remaining = amount;
  const fromUnit = Math.min(unit.stores, remaining);
  unit.stores -= fromUnit;
  remaining -= fromUnit;
  for (const dump of dumpsInHex(state, unit.hexId, unit.faction)) {
    const take = Math.min(dump.stores, remaining);
    dump.stores -= take;
    remaining -= take;
    if (remaining <= 0) break;
  }
  return amount - remaining;
}

function drawWaterFromHexSources(state: GameState, unit: UnitState, amount: number): number {
  let remaining = amount;
  for (const dump of dumpsInHex(state, unit.hexId, unit.faction)) {
    const take = Math.min(dump.water, remaining);
    dump.water -= take;
    remaining -= take;
    if (remaining <= 0) break;
  }
  const well = state.hexes[unit.hexId]?.well;
  if (remaining > 0 && (well === "oasis" || well === "major_city")) remaining = 0;
  return amount - remaining;
}

function applyOne(state: GameState, faction: Faction, order: Order, tables: RuleTables): void {
  if (order.type === "pass") {
    appendEvent(state, "pass", { faction });
    return;
  }
  if (order.type === "declare_initiative") {
    if (order.role === "A") {
      state.playerA = faction;
      state.playerB = faction === "commonwealth" ? "axis" : "commonwealth";
    } else {
      state.playerB = faction;
      state.playerA = faction === "commonwealth" ? "axis" : "commonwealth";
    }
    appendEvent(state, "initiative_declared", {
      faction,
      role: order.role,
      playerA: state.playerA,
      playerB: state.playerB,
    });
    return;
  }
  if (order.type === "distribute_stores") {
    const unit = state.units[order.unitId];
    if (!unit) throw new Error("missing unit");
    const need = storesNeed(unit, tables, Boolean(order.halfRation));
    const want = Math.min(order.amount, need);
    const got = takeStoresFromHex(state, unit, want);
    unit.halfRation = Boolean(order.halfRation);
    unit.storesReceivedThisTurn = got >= need;
    unit.stores += 0;
    appendEvent(state, "stores_distributed", {
      unitId: unit.id,
      need,
      received: got,
      halfRation: unit.halfRation,
      satisfied: unit.storesReceivedThisTurn,
    });
    return;
  }
  if (order.type === "distribute_pasta_water") {
    const unit = state.units[order.unitId];
    if (!unit) throw new Error("missing unit");
    const need = pastaWaterNeed(unit, tables);
    let remaining = need;
    const fromUnit = Math.min(unit.water, remaining);
    unit.water -= fromUnit;
    remaining -= fromUnit;
    if (remaining > 0) {
      remaining -= drawWaterFromHexSources(state, unit, remaining);
    }
    const got = need - remaining;
    unit.pastaReceivedThisTurn = need === 0 || remaining <= 0;
    applyPastaPenalty(state, unit, tables);
    appendEvent(state, "pasta_water", { unitId: unit.id, need, received: got });
    return;
  }
  if (order.type === "distribute_water") {
    const unit = state.units[order.unitId];
    if (!unit) throw new Error("missing unit");
    const space = Math.max(0, unit.waterCapacity - unit.water);
    const want = Math.min(order.amount, space);
    const got = drawWaterFromHexSources(state, unit, want);
    unit.water += got;
    appendEvent(state, "water_distributed", { unitId: unit.id, received: got, water: unit.water });
    return;
  }
  if (order.type === "draw_well") {
    const unit = state.units[order.unitId];
    if (!unit) throw new Error("missing unit");
    const cost =
      state.phase === "organization" ? tables.cpa.costs.drawWaterOrganization : tables.cpa.costs.drawWater;
    spendCp(state, unit, cost, tables, "draw_water");
    const result = drawWellWater(state, tables, unit);
    unit.water += result.drawn;
    if (order.dumpId) {
      const dump = state.dumps[order.dumpId];
      if (dump && dump.hexId === unit.hexId) {
        assertDumpCapacity(state, tables, dump, "water", dump.water + result.drawn);
        dump.water += result.drawn;
        unit.water -= result.drawn;
      }
    }
    appendEvent(state, "well_drawn", {
      unitId: unit.id,
      drawn: result.drawn,
      well: state.hexes[unit.hexId]?.well,
      die: result.die,
      yield: result.yield,
      depleted: result.depleted,
    });
    return;
  }
  if (order.type === "poison_well") {
    const unit = state.units[order.unitId];
    if (!unit) throw new Error("missing unit");
    poisonWell(state, tables, unit);
    return;
  }
  if (order.type === "sweeten_well") {
    const unit = state.units[order.unitId];
    if (!unit) throw new Error("missing unit");
    sweetenWell(state, tables, unit);
    return;
  }
  if (order.type === "blow_dump") {
    const unit = state.units[order.unitId];
    const dump = state.dumps[order.dumpId];
    if (!unit || !dump) throw new Error("missing unit or dump");
    blowDump(state, tables, unit, dump, order.extraThirds ?? 0);
    return;
  }
  if (order.type === "assign_guards") {
    const unit = state.units[order.unitId];
    const pool = state.prisoners[order.prisonerId];
    if (!unit || !pool) throw new Error("missing unit or prisoner pool");
    assignGuards(state, tables, unit, pool, order.toe);
    return;
  }
  if (order.type === "create_dump") {
    const builder = Object.values(state.units).find(
      (u) => u.faction === faction && u.hexId === order.hexId && u.toe > 0,
    );
    if (!builder) throw new Error("A unit in the hex must construct the dump [24.9]");
    spendCp(state, builder, tables.dumps.constructCp, tables, "construct_dump");
    if (builder.stores < tables.dumps.constructStores) {
      const dumpStores = dumpsInHex(state, order.hexId, faction).reduce((s, d) => s + d.stores, 0);
      if (builder.stores + dumpStores < tables.dumps.constructStores) {
        throw new Error("Dump construction requires 20 Stores [24.9]");
      }
    }
    let need = tables.dumps.constructStores;
    const fromUnit = Math.min(builder.stores, need);
    builder.stores -= fromUnit;
    need -= fromUnit;
    for (const dump of dumpsInHex(state, order.hexId, faction)) {
      const take = Math.min(dump.stores, need);
      dump.stores -= take;
      need -= take;
    }
    state.dumps[order.dumpId] = {
      id: order.dumpId,
      hexId: order.hexId,
      faction,
      originalFaction: faction,
      justCapturedBy: null,
      justCapturedGameTurn: -1,
      demolitionGameTurn: -1,
      storageType: order.storageType ?? "dump",
      fuel: 0,
      water: 0,
      stores: 0,
      ammo: 0,
    };
    appendEvent(state, "dump_created", { dumpId: order.dumpId, hexId: order.hexId, faction });
    return;
  }
  if (order.type === "transfer_supply") {
    const from = resolveHolder(state, order.from);
    const to = resolveHolder(state, order.to);
    const available = from[order.commodity];
    if (available < order.amount) throw new Error("Insufficient stock for transfer");
    if ("waterCapacity" in to) {
      const cap = unitCapacity(to, order.commodity);
      if (to[order.commodity] + order.amount > cap) throw new Error("Transfer exceeds unit capacity");
    }
    if ("storageType" in to) {
      assertDumpCapacity(state, tables, to, order.commodity, to[order.commodity] + order.amount);
    }
    from[order.commodity] -= order.amount;
    to[order.commodity] += order.amount;
    appendEvent(state, "supply_transfer", {
      from: order.from,
      to: order.to,
      commodity: order.commodity,
      amount: order.amount,
    });
    return;
  }
  if (order.type === "load_truck") {
    const truck = state.trucks[order.truckId];
    if (!truck) throw new Error("missing truck");
    const from = resolveHolder(state, order.from);
    if (from.hexId !== truck.hexId) throw new Error("Load source must share the truck hex");
    if (from[order.commodity] < order.amount) throw new Error("Insufficient stock to load");
    const cap = truckCapacity(truck, tables, order.commodity);
    if (cargoAmount(truck, order.commodity) + order.amount > cap) {
      throw new Error("Truck cargo capacity exceeded");
    }
    from[order.commodity] -= order.amount;
    setCargo(truck, order.commodity, cargoAmount(truck, order.commodity) + order.amount);
    chargeLoadUnload(state, faction, truck.hexId, tables);
    appendEvent(state, "truck_loaded", {
      truckId: truck.id,
      commodity: order.commodity,
      amount: order.amount,
    });
    return;
  }
  if (order.type === "unload_truck") {
    const truck = state.trucks[order.truckId];
    if (!truck) throw new Error("missing truck");
    const to = resolveHolder(state, order.to);
    if (to.hexId !== truck.hexId) throw new Error("Unload target must share the truck hex");
    if (cargoAmount(truck, order.commodity) < order.amount) throw new Error("Truck cargo insufficient");
    if ("storageType" in to) {
      assertDumpCapacity(state, tables, to, order.commodity, to[order.commodity] + order.amount);
    }
    setCargo(truck, order.commodity, cargoAmount(truck, order.commodity) - order.amount);
    to[order.commodity] += order.amount;
    chargeLoadUnload(state, faction, truck.hexId, tables);
    appendEvent(state, "truck_unloaded", {
      truckId: truck.id,
      commodity: order.commodity,
      amount: order.amount,
    });
    return;
  }
  if (order.type === "move_unit") {
    applyMoveUnit(state, order.unitId, order.path, tables);
    return;
  }
  if (order.type === "move_trucks") {
    applyMoveTrucks(state, order.truckId, order.path, tables);
    return;
  }
  const resolver = getCombatResolver();
  if (order.type === "barrage") {
    resolver.resolveBarrage(state, tables, order.firerIds, order.targetHexId);
    return;
  }
  if (order.type === "anti_armor") {
    resolver.resolveAntiArmor(state, tables, order.firerIds, order.targetHexId);
    return;
  }
  if (order.type === "close_assault") {
    resolver.resolveCloseAssault(state, tables, order.attackerIds, order.targetHexId);
  }
}

function applyMoveUnit(state: GameState, unitId: string, path: string[], tables: RuleTables): void {
  const unit = state.units[unitId];
  if (!unit) throw new Error("missing unit");
  const cost = pathCost(state, tables, path, unit.motorized);
  const zoc = enemyZocHexes(state, unit.faction);
  for (let i = 1; i < path.length; i += 1) {
    const hex = path[i];
    if (!hex) throw new Error("bad path");
    const blocked = unitCanEnter(state, tables, unit, hex);
    if (blocked) throw new Error(blocked);
    if (tables.movement.zocStopsMovement && zoc.has(hex) && i !== path.length - 1) {
      throw new Error(`Must stop on entering enemy ZOC at ${hex}`);
    }
  }
  const dest = path[path.length - 1];
  if (!dest) throw new Error("empty path");
  const fuelNeed = fuelForMovement(unit, cost, tables);
  if (unit.fuel < fuelNeed) throw new Error(`${unit.id} lacks fuel for movement`);
  const previous = unit.hexId;
  unit.hexId = dest;
  if (stackingUsed(state, dest) > stackingLimit(state, dest, tables)) {
    unit.hexId = previous;
    throw new Error(`Stacking limit exceeded in ${dest}`);
  }
  unit.fuel -= fuelNeed;
  if (unit.engaged) {
    spendCp(state, unit, tables.cpa.costs.disengage, tables, "break_off");
    unit.engaged = false;
  }
  spendCp(state, unit, cost, tables, "move");
  unit.movedThisStage = true;
  for (const hex of path.slice(1)) {
    captureDumpsInHex(state, tables, hex, unit.faction);
  }
  for (const enemy of Object.values(state.units)) {
    if (enemy.faction !== unit.faction && enemy.toe > 0 && enemy.cohesion <= -26) {
      if (enemy.hexId === dest || areAdjacent(enemy.hexId, dest)) {
        surrenderUnits(state, tables, [enemy], unit.faction);
      }
    }
  }
  appendEvent(state, "unit_moved", {
    unitId,
    path,
    cost,
    fuelNeed,
    fuelRemaining: unit.fuel,
    dest,
  });
}

function applyMoveTrucks(state: GameState, truckId: string, path: string[], tables: RuleTables): void {
  const truck = state.trucks[truckId];
  if (!truck) throw new Error("missing truck");
  const cost = pathCost(state, tables, path, true);
  const stats = tables.trucks.types[truck.truckType];
  const allowance = stats?.convoyCpa ?? 30;
  if (truck.cpaSpent + cost > allowance) {
    throw new Error(`Truck convoy ${truckId} cannot exceed convoy CPA ${allowance}`);
  }
  const fuelNeed = truckFuelForMovement(truck, cost, tables);
  if (truck.fuel < fuelNeed) throw new Error(`${truckId} lacks fuel`);
  const dest = path[path.length - 1];
  if (!dest) throw new Error("empty path");
  truck.hexId = dest;
  truck.fuel -= fuelNeed;
  truck.cpaSpent += cost;
  appendEvent(state, "trucks_moved", { truckId, path, cost, fuelNeed, dest });
}

export function applyOrders(
  state: GameState,
  faction: Faction,
  orders: Order[],
  tables: RuleTables,
): GameState {
  const validation = validateOrders(state, faction, orders, tables);
  if (!validation.ok) {
    const msg = validation.errors.map((e) => `[${e.index}] ${e.message}`).join("; ");
    throw new Error(`Invalid orders: ${msg}`);
  }
  const next = cloneState(state);
  for (const order of orders) {
    applyOne(next, faction, order, tables);
  }
  appendEvent(next, "orders_applied", { faction, count: orders.length });
  return next;
}

export { cargoUsed, cargoCapTotal };
