import type {
  Commodity,
  DumpState,
  Faction,
  GameEvent,
  GameState,
  HexState,
  HexsideState,
  Nationality,
  Order,
  Phase,
  RngState,
  StorageType,
  SupplyHolderRef,
  TargetClass,
  TerrainId,
  TruckLine,
  TruckPoolState,
  TruckType,
  UnitKind,
  UnitSize,
  UnitState,
  WeatherKind,
  WellKind,
} from "./types.js";
import {
  SchemaCollector,
  SchemaError,
  formatSchemaErrors,
  isRecord,
  type SchemaCheck,
} from "../data/validate.js";

const FACTIONS = new Set<Faction>(["commonwealth", "axis"]);
const NATIONALITIES = new Set<Nationality>([
  "british",
  "australian",
  "indian",
  "south_african",
  "new_zealand",
  "italian",
  "german",
]);
const UNIT_KINDS = new Set<UnitKind>(["infantry", "armor", "artillery", "recon", "hq", "engineer"]);
const UNIT_SIZES = new Set<UnitSize>(["company", "battalion", "brigade", "division", "hq"]);
const TARGET_CLASSES = new Set<TargetClass>(["gun", "armor", "infantry", "truck"]);
const COMMODITIES = new Set<Commodity>(["fuel", "water", "stores", "ammo"]);
const STORAGE_TYPES = new Set<StorageType>([
  "dump",
  "truck",
  "unit_tank",
  "jerry_can",
  "drum",
  "open",
  "well",
  "pipeline",
  "sea_convoy",
]);
const WEATHER = new Set<WeatherKind>(["normal", "hot", "sandstorm", "rain"]);
const TRUCK_TYPES = new Set<TruckType>(["light", "medium", "heavy"]);
const TRUCK_LINES = new Set<TruckLine>(["first", "second", "third"]);
const WELLS = new Set<WellKind>(["none", "bir", "village", "major_city", "oasis"]);
const TERRAIN = new Set<TerrainId>([
  "clear",
  "gravel",
  "salt_marsh",
  "heavy_vegetation",
  "rough",
  "mountain",
  "desert",
  "delta",
  "major_city",
  "swamp",
  "village",
  "oasis",
  "sea",
]);
const HEXSIDES = new Set([
  "ridge",
  "wadi",
  "up_slope",
  "down_slope",
  "up_escarpment",
  "down_escarpment",
  "major_river",
  "minor_river",
]);
const PHASES = new Set<Phase>([
  "initiative",
  "stores_expenditure",
  "initiative_declaration",
  "weather",
  "organization",
  "naval",
  "air",
  "movement_a",
  "combat_a",
  "trucks_a",
  "movement_b",
  "combat_b",
  "trucks_b",
  "opstage_end",
  "game_turn_end",
]);
const ORDER_TYPES = new Set([
  "pass",
  "declare_initiative",
  "distribute_stores",
  "distribute_pasta_water",
  "distribute_water",
  "draw_well",
  "transfer_supply",
  "create_dump",
  "load_truck",
  "unload_truck",
  "move_unit",
  "move_trucks",
  "barrage",
  "anti_armor",
  "close_assault",
  "assign_guards",
  "poison_well",
  "sweeten_well",
  "blow_dump",
]);

function readString(c: SchemaCollector, value: unknown, path: string): string | undefined {
  if (typeof value !== "string" || value.length === 0) {
    c.fail(path, "must be a non-empty string");
    return undefined;
  }
  return value;
}

function readNumber(c: SchemaCollector, value: unknown, path: string): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    c.fail(path, "must be a finite number");
    return undefined;
  }
  return value;
}

function readBoolean(c: SchemaCollector, value: unknown, path: string): boolean | undefined {
  if (typeof value !== "boolean") {
    c.fail(path, "must be a boolean");
    return undefined;
  }
  return value;
}

function readEnum<T extends string>(
  c: SchemaCollector,
  value: unknown,
  path: string,
  allowed: Set<T>,
): T | undefined {
  const s = readString(c, value, path);
  if (s === undefined) return undefined;
  if (!allowed.has(s as T)) {
    c.fail(path, `must be one of ${[...allowed].join(", ")}`);
    return undefined;
  }
  return s as T;
}

function readStringArray(c: SchemaCollector, value: unknown, path: string): string[] | undefined {
  if (!Array.isArray(value)) {
    c.fail(path, "must be an array of strings");
    return undefined;
  }
  const out: string[] = [];
  value.forEach((item, i) => {
    const s = readString(c, item, `${path}[${i}]`);
    if (s !== undefined) out.push(s);
  });
  return out;
}

function readFactionOrNull(c: SchemaCollector, value: unknown, path: string): Faction | null | undefined {
  if (value === null) return null;
  return readEnum(c, value, path, FACTIONS);
}

function readHolder(c: SchemaCollector, value: unknown, path: string): SupplyHolderRef | undefined {
  if (!isRecord(value)) {
    c.fail(path, "must be an object with kind and id");
    return undefined;
  }
  const kind = readString(c, value.kind, `${path}.kind`);
  const id = readString(c, value.id, `${path}.id`);
  if (kind !== "unit" && kind !== "dump" && kind !== "truck") {
    if (kind !== undefined) c.fail(`${path}.kind`, "must be unit, dump, or truck");
    return undefined;
  }
  if (!id) return undefined;
  return { kind, id };
}

function validateHex(c: SchemaCollector, value: unknown, path: string, expectedId: string): void {
  if (!isRecord(value)) {
    c.fail(path, "must be an object");
    return;
  }
  const id = readString(c, value.id, `${path}.id`);
  if (id && id !== expectedId) c.fail(`${path}.id`, `must match map key ${expectedId}`);
  readNumber(c, value.q, `${path}.q`);
  readNumber(c, value.r, `${path}.r`);
  readEnum(c, value.terrain, `${path}.terrain`, TERRAIN);
  readEnum(c, value.well, `${path}.well`, WELLS);
  readBoolean(c, value.wellDepleted, `${path}.wellDepleted`);
  readBoolean(c, value.wellPoisoned, `${path}.wellPoisoned`);
  readBoolean(c, value.poisonFailedThisStage, `${path}.poisonFailedThisStage`);
  readStringArray(c, value.roadTo, `${path}.roadTo`);
  readStringArray(c, value.trackTo, `${path}.trackTo`);
  if (value.underlyingTerrain !== undefined) {
    readEnum(c, value.underlyingTerrain, `${path}.underlyingTerrain`, TERRAIN);
  }
}

function validateUnit(c: SchemaCollector, value: unknown, path: string, expectedId: string): void {
  if (!isRecord(value)) {
    c.fail(path, "must be an object");
    return;
  }
  const id = readString(c, value.id, `${path}.id`);
  if (id && id !== expectedId) c.fail(`${path}.id`, `must match map key ${expectedId}`);
  readString(c, value.name, `${path}.name`);
  readEnum(c, value.faction, `${path}.faction`, FACTIONS);
  readEnum(c, value.nationality, `${path}.nationality`, NATIONALITIES);
  readEnum(c, value.kind, `${path}.kind`, UNIT_KINDS);
  readEnum(c, value.size, `${path}.size`, UNIT_SIZES);
  readString(c, value.hexId, `${path}.hexId`);
  for (const key of [
    "toe",
    "maxToe",
    "cpa",
    "cpaSpent",
    "stacking",
    "cohesion",
    "morale",
    "fuel",
    "water",
    "stores",
    "ammo",
    "fuelCapacity",
    "waterCapacity",
    "storesCapacity",
    "ammoCapacity",
    "fuelUse",
    "barrage",
    "antiArmor",
    "armorProtection",
    "closeAssaultOff",
    "closeAssaultDef",
    "stagesWithoutWater",
    "turnsWithoutStores",
  ]) {
    readNumber(c, value[key], `${path}.${key}`);
  }
  for (const key of [
    "motorized",
    "wateredThisStage",
    "storesReceivedThisTurn",
    "pastaReceivedThisTurn",
    "pastaPenaltyActive",
    "halfRation",
    "pinned",
    "engaged",
    "movedThisStage",
  ]) {
    readBoolean(c, value[key], `${path}.${key}`);
  }
  readEnum(c, value.targetClass, `${path}.targetClass`, TARGET_CLASSES);
  if (value.cohesionBeforePasta !== null) {
    readNumber(c, value.cohesionBeforePasta, `${path}.cohesionBeforePasta`);
  }
}

function validateDump(c: SchemaCollector, value: unknown, path: string, expectedId: string): void {
  if (!isRecord(value)) {
    c.fail(path, "must be an object");
    return;
  }
  const id = readString(c, value.id, `${path}.id`);
  if (id && id !== expectedId) c.fail(`${path}.id`, `must match map key ${expectedId}`);
  readString(c, value.hexId, `${path}.hexId`);
  readEnum(c, value.faction, `${path}.faction`, FACTIONS);
  readEnum(c, value.originalFaction, `${path}.originalFaction`, FACTIONS);
  if (value.justCapturedBy !== null) {
    readEnum(c, value.justCapturedBy, `${path}.justCapturedBy`, FACTIONS);
  }
  readNumber(c, value.justCapturedGameTurn, `${path}.justCapturedGameTurn`);
  readNumber(c, value.demolitionGameTurn, `${path}.demolitionGameTurn`);
  readEnum(c, value.storageType, `${path}.storageType`, STORAGE_TYPES);
  for (const key of ["fuel", "water", "stores", "ammo"]) {
    readNumber(c, value[key], `${path}.${key}`);
  }
}

function validateTruck(c: SchemaCollector, value: unknown, path: string, expectedId: string): void {
  if (!isRecord(value)) {
    c.fail(path, "must be an object");
    return;
  }
  const id = readString(c, value.id, `${path}.id`);
  if (id && id !== expectedId) c.fail(`${path}.id`, `must match map key ${expectedId}`);
  readEnum(c, value.faction, `${path}.faction`, FACTIONS);
  readString(c, value.hexId, `${path}.hexId`);
  readEnum(c, value.line, `${path}.line`, TRUCK_LINES);
  readEnum(c, value.truckType, `${path}.truckType`, TRUCK_TYPES);
  for (const key of [
    "points",
    "fuel",
    "water",
    "stores",
    "ammo",
    "cargoFuel",
    "cargoWater",
    "cargoStores",
    "cargoAmmo",
    "cpaSpent",
  ]) {
    readNumber(c, value[key], `${path}.${key}`);
  }
}

function validatePrisoner(c: SchemaCollector, value: unknown, path: string, expectedId: string): void {
  if (!isRecord(value)) {
    c.fail(path, "must be an object");
    return;
  }
  const id = readString(c, value.id, `${path}.id`);
  if (id && id !== expectedId) c.fail(`${path}.id`, `must match map key ${expectedId}`);
  readEnum(c, value.captor, `${path}.captor`, FACTIONS);
  readEnum(c, value.originalFaction, `${path}.originalFaction`, FACTIONS);
  readString(c, value.hexId, `${path}.hexId`);
  readNumber(c, value.points, `${path}.points`);
  readNumber(c, value.guards, `${path}.guards`);
  readBoolean(c, value.escaped, `${path}.escaped`);
  readBoolean(c, value.moving, `${path}.moving`);
  readNumber(c, value.stagesWithoutWater, `${path}.stagesWithoutWater`);
}

function validateEvent(c: SchemaCollector, value: unknown, path: string): void {
  if (!isRecord(value)) {
    c.fail(path, "must be an object");
    return;
  }
  readNumber(c, value.seq, `${path}.seq`);
  readNumber(c, value.gameTurn, `${path}.gameTurn`);
  readNumber(c, value.opStage, `${path}.opStage`);
  readEnum(c, value.phase, `${path}.phase`, PHASES);
  readString(c, value.type, `${path}.type`);
  if (!isRecord(value.payload)) c.fail(`${path}.payload`, "must be an object");
}

function validateRng(c: SchemaCollector, value: unknown, path: string): void {
  if (!isRecord(value)) {
    c.fail(path, "must be an object");
    return;
  }
  readNumber(c, value.seed, `${path}.seed`);
  readNumber(c, value.state, `${path}.state`);
  readNumber(c, value.draws, `${path}.draws`);
}

/** Fill fields added after the first saves so older JSON still loads. */
export function applySaveDefaults(raw: unknown): void {
  if (!isRecord(raw)) return;
  if (!isRecord(raw.prisoners)) raw.prisoners = {};
  if (!isRecord(raw.capturedEquipment)) {
    raw.capturedEquipment = { commonwealth: 0, axis: 0 };
  } else {
    if (typeof raw.capturedEquipment.commonwealth !== "number") raw.capturedEquipment.commonwealth = 0;
    if (typeof raw.capturedEquipment.axis !== "number") raw.capturedEquipment.axis = 0;
  }
  if (!Array.isArray(raw.replacementsDue)) raw.replacementsDue = [];
  if (isRecord(raw.hexes)) {
    for (const hex of Object.values(raw.hexes)) {
      if (!isRecord(hex)) continue;
      if (typeof hex.wellDepleted !== "boolean") hex.wellDepleted = false;
      if (typeof hex.wellPoisoned !== "boolean") hex.wellPoisoned = false;
      if (typeof hex.poisonFailedThisStage !== "boolean") hex.poisonFailedThisStage = false;
    }
  }
  if (isRecord(raw.units)) {
    for (const unit of Object.values(raw.units)) {
      if (!isRecord(unit)) continue;
      if (typeof unit.engaged !== "boolean") unit.engaged = false;
    }
  }
  if (isRecord(raw.dumps)) {
    for (const dump of Object.values(raw.dumps)) {
      if (!isRecord(dump)) continue;
      if (typeof dump.originalFaction !== "string") dump.originalFaction = dump.faction;
      if (dump.justCapturedBy === undefined) dump.justCapturedBy = null;
      if (typeof dump.justCapturedGameTurn !== "number") dump.justCapturedGameTurn = -1;
      if (typeof dump.demolitionGameTurn !== "number") dump.demolitionGameTurn = -1;
    }
  }
  if (isRecord(raw.prisoners)) {
    for (const pool of Object.values(raw.prisoners)) {
      if (!isRecord(pool)) continue;
      if (typeof pool.moving !== "boolean") pool.moving = false;
    }
  }
}

export function validateGameState(raw: unknown): SchemaCheck {
  applySaveDefaults(raw);
  const c = new SchemaCollector();
  if (!isRecord(raw)) {
    c.fail("GameState", "must be an object");
    return c.result();
  }
  if (raw.schemaVersion !== 1) {
    c.fail("GameState.schemaVersion", `must be 1, got ${String(raw.schemaVersion)}`);
  }
  readString(c, raw.scenarioId, "GameState.scenarioId");
  readString(c, raw.rulesetId, "GameState.rulesetId");
  readNumber(c, raw.seed, "GameState.seed");
  validateRng(c, raw.rng, "GameState.rng");
  readNumber(c, raw.gameTurn, "GameState.gameTurn");
  readNumber(c, raw.opStage, "GameState.opStage");
  readEnum(c, raw.phase, "GameState.phase", PHASES);
  if (!isRecord(raw.date)) c.fail("GameState.date", "must be an object");
  else {
    readNumber(c, raw.date.year, "GameState.date.year");
    readNumber(c, raw.date.month, "GameState.date.month");
    readNumber(c, raw.date.week, "GameState.date.week");
  }
  if (!isRecord(raw.weather)) c.fail("GameState.weather", "must be an object");
  else {
    readEnum(c, raw.weather.current, "GameState.weather.current", WEATHER);
    readBoolean(c, raw.weather.hot, "GameState.weather.hot");
  }
  readFactionOrNull(c, raw.initiativeHolder, "GameState.initiativeHolder");
  readFactionOrNull(c, raw.playerA, "GameState.playerA");
  readFactionOrNull(c, raw.playerB, "GameState.playerB");
  readFactionOrNull(c, raw.activeFaction, "GameState.activeFaction");
  if (!isRecord(raw.hexes)) c.fail("GameState.hexes", "must be an object keyed by hex id");
  else {
    for (const [id, hex] of Object.entries(raw.hexes)) validateHex(c, hex, `GameState.hexes.${id}`, id);
  }
  if (!Array.isArray(raw.hexsides)) c.fail("GameState.hexsides", "must be an array");
  else {
    raw.hexsides.forEach((side, i) => {
      if (!isRecord(side)) {
        c.fail(`GameState.hexsides[${i}]`, "must be an object");
        return;
      }
      readString(c, side.a, `GameState.hexsides[${i}].a`);
      readString(c, side.b, `GameState.hexsides[${i}].b`);
      const type = readString(c, side.type, `GameState.hexsides[${i}].type`);
      if (type && !HEXSIDES.has(type)) {
        c.fail(`GameState.hexsides[${i}].type`, `unknown hexside type ${type}`);
      }
    });
  }
  if (!isRecord(raw.units)) c.fail("GameState.units", "must be an object keyed by unit id");
  else {
    for (const [id, unit] of Object.entries(raw.units)) validateUnit(c, unit, `GameState.units.${id}`, id);
  }
  if (!isRecord(raw.dumps)) c.fail("GameState.dumps", "must be an object keyed by dump id");
  else {
    for (const [id, dump] of Object.entries(raw.dumps)) validateDump(c, dump, `GameState.dumps.${id}`, id);
  }
  if (!isRecord(raw.trucks)) c.fail("GameState.trucks", "must be an object keyed by truck id");
  else {
    for (const [id, truck] of Object.entries(raw.trucks)) {
      validateTruck(c, truck, `GameState.trucks.${id}`, id);
    }
  }
  if (!isRecord(raw.prisoners)) c.fail("GameState.prisoners", "must be an object keyed by prisoner pool id");
  else {
    for (const [id, pool] of Object.entries(raw.prisoners)) {
      validatePrisoner(c, pool, `GameState.prisoners.${id}`, id);
    }
  }
  if (!isRecord(raw.capturedEquipment)) {
    c.fail("GameState.capturedEquipment", "must be an object keyed by faction");
  } else {
    readNumber(c, raw.capturedEquipment.commonwealth, "GameState.capturedEquipment.commonwealth");
    readNumber(c, raw.capturedEquipment.axis, "GameState.capturedEquipment.axis");
  }
  if (!Array.isArray(raw.replacementsDue)) {
    c.fail("GameState.replacementsDue", "must be an array");
  } else {
    raw.replacementsDue.forEach((due, i) => {
      if (!isRecord(due)) {
        c.fail(`GameState.replacementsDue[${i}]`, "must be an object");
        return;
      }
      readEnum(c, due.faction, `GameState.replacementsDue[${i}].faction`, FACTIONS);
      readNumber(c, due.points, `GameState.replacementsDue[${i}].points`);
      readNumber(c, due.availableGameTurn, `GameState.replacementsDue[${i}].availableGameTurn`);
    });
  }
  if (raw.rommelHexId !== undefined && raw.rommelHexId !== null) {
    readString(c, raw.rommelHexId, "GameState.rommelHexId");
  }
  if (!isRecord(raw.air) || raw.air.implemented !== false) {
    c.fail("GameState.air", "must be a placeholder object with implemented: false");
  }
  if (!isRecord(raw.naval) || raw.naval.implemented !== false) {
    c.fail("GameState.naval", "must be a placeholder object with implemented: false");
  }
  if (!Array.isArray(raw.events)) c.fail("GameState.events", "must be an array");
  else raw.events.forEach((event, i) => validateEvent(c, event, `GameState.events[${i}]`));
  readNumber(c, raw.nextEventSeq, "GameState.nextEventSeq");
  return c.result();
}

export function parseGameState(raw: unknown): GameState {
  const check = validateGameState(raw);
  if (!check.ok) throw new SchemaError(`Invalid GameState: ${formatSchemaErrors(check.errors)}`);
  return raw as GameState;
}

function validateOneOrder(c: SchemaCollector, value: unknown, path: string): void {
  if (!isRecord(value)) {
    c.fail(path, "must be an object with a type field");
    return;
  }
  const type = readString(c, value.type, `${path}.type`);
  if (!type) return;
  if (!ORDER_TYPES.has(type)) {
    c.fail(`${path}.type`, `unknown order type ${type}`);
    return;
  }
  if (type === "pass") return;
  if (type === "declare_initiative") {
    if (value.role !== "A" && value.role !== "B") c.fail(`${path}.role`, "must be A or B");
    return;
  }
  if (type === "distribute_stores" || type === "distribute_pasta_water" || type === "distribute_water") {
    readString(c, value.unitId, `${path}.unitId`);
    readNumber(c, value.amount, `${path}.amount`);
    if (type === "distribute_stores" && value.halfRation !== undefined) {
      readBoolean(c, value.halfRation, `${path}.halfRation`);
    }
    return;
  }
  if (type === "draw_well") {
    readString(c, value.unitId, `${path}.unitId`);
    if (value.dumpId !== undefined) readString(c, value.dumpId, `${path}.dumpId`);
    return;
  }
  if (type === "transfer_supply") {
    readHolder(c, value.from, `${path}.from`);
    readHolder(c, value.to, `${path}.to`);
    readEnum(c, value.commodity, `${path}.commodity`, COMMODITIES);
    readNumber(c, value.amount, `${path}.amount`);
    return;
  }
  if (type === "create_dump") {
    readString(c, value.dumpId, `${path}.dumpId`);
    readString(c, value.hexId, `${path}.hexId`);
    if (value.storageType !== undefined) {
      readEnum(c, value.storageType, `${path}.storageType`, STORAGE_TYPES);
    }
    return;
  }
  if (type === "load_truck") {
    readString(c, value.truckId, `${path}.truckId`);
    readHolder(c, value.from, `${path}.from`);
    readEnum(c, value.commodity, `${path}.commodity`, COMMODITIES);
    readNumber(c, value.amount, `${path}.amount`);
    return;
  }
  if (type === "unload_truck") {
    readString(c, value.truckId, `${path}.truckId`);
    readHolder(c, value.to, `${path}.to`);
    readEnum(c, value.commodity, `${path}.commodity`, COMMODITIES);
    readNumber(c, value.amount, `${path}.amount`);
    return;
  }
  if (type === "move_unit") {
    readString(c, value.unitId, `${path}.unitId`);
    const pathIds = readStringArray(c, value.path, `${path}.path`);
    if (pathIds && pathIds.length < 2) c.fail(`${path}.path`, "must contain at least a start hex and a destination");
    return;
  }
  if (type === "move_trucks") {
    readString(c, value.truckId, `${path}.truckId`);
    const pathIds = readStringArray(c, value.path, `${path}.path`);
    if (pathIds && pathIds.length < 2) c.fail(`${path}.path`, "must contain at least a start hex and a destination");
    return;
  }
  if (type === "barrage" || type === "anti_armor") {
    const ids = readStringArray(c, value.firerIds, `${path}.firerIds`);
    if (ids && ids.length === 0) c.fail(`${path}.firerIds`, "must list at least one firer");
    readString(c, value.targetHexId, `${path}.targetHexId`);
    return;
  }
  if (type === "close_assault") {
    const ids = readStringArray(c, value.attackerIds, `${path}.attackerIds`);
    if (ids && ids.length === 0) c.fail(`${path}.attackerIds`, "must list at least one attacker");
    readString(c, value.targetHexId, `${path}.targetHexId`);
    return;
  }
  if (type === "assign_guards") {
    readString(c, value.unitId, `${path}.unitId`);
    readString(c, value.prisonerId, `${path}.prisonerId`);
    readNumber(c, value.toe, `${path}.toe`);
    return;
  }
  if (type === "poison_well" || type === "sweeten_well") {
    readString(c, value.unitId, `${path}.unitId`);
    return;
  }
  if (type === "blow_dump") {
    readString(c, value.unitId, `${path}.unitId`);
    readString(c, value.dumpId, `${path}.dumpId`);
    if (value.extraThirds !== undefined) readNumber(c, value.extraThirds, `${path}.extraThirds`);
  }
}

export function validateOrderList(raw: unknown): SchemaCheck & { orders: Order[] } {
  const c = new SchemaCollector();
  if (!Array.isArray(raw)) {
    c.fail("Order[]", "must be a JSON array");
    return { ...c.result(), orders: [] };
  }
  raw.forEach((order, i) => validateOneOrder(c, order, `orders[${i}]`));
  return { ...c.result(), orders: c.errors.length === 0 ? (raw as Order[]) : [] };
}

export function parseOrdersStrict(raw: unknown): Order[] {
  const check = validateOrderList(raw);
  if (!check.ok) throw new SchemaError(`Invalid Order[]: ${formatSchemaErrors(check.errors)}`);
  return check.orders;
}

export function validateRuleTablesShape(raw: unknown): SchemaCheck {
  const c = new SchemaCollector();
  if (!isRecord(raw)) {
    c.fail("RuleTables", "must be an object");
    return c.result();
  }
  if (!isRecord(raw.manifest)) c.fail("RuleTables.manifest", "must be an object");
  else {
    readString(c, raw.manifest.id, "RuleTables.manifest.id");
    readBoolean(c, raw.manifest.verified, "RuleTables.manifest.verified");
    readString(c, raw.manifest.sourceNote, "RuleTables.manifest.sourceNote");
  }
  for (const key of [
    "terrain",
    "movement",
    "consumption",
    "evaporation",
    "pasta",
    "attrition",
    "trucks",
    "stacking",
    "cpa",
    "weather",
    "initiative",
    "barrage",
    "antiArmor",
    "closeAssault",
    "morale",
    "prisoners",
    "wells",
    "dumps",
  ]) {
    if (!isRecord(raw[key])) c.fail(`RuleTables.${key}`, "must be an object");
    else {
      readString(c, raw[key].id, `RuleTables.${key}.id`);
      readBoolean(c, raw[key].verified, `RuleTables.${key}.verified`);
      readString(c, raw[key].sourceNote, `RuleTables.${key}.sourceNote`);
    }
  }
  return c.result();
}
