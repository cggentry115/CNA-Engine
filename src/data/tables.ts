import fs from "node:fs";
import path from "node:path";
import { defaultTablesDir } from "./paths.js";
import {
  SchemaError,
  expectArray,
  expectBoolean,
  expectNumber,
  expectRecord,
  expectString,
  expectTableMeta,
} from "./validate.js";
import type { TableMeta, TerrainId } from "../core/types.js";
import { validateRuleTablesShape } from "../core/schema.js";

export interface TerrainCost {
  nonMotCp: number;
  motCp: number;
  stacking: number;
  barrageShift: number;
  antiArmorShift: number;
  closeAssaultShift: number;
  breakdown: number;
  impassable?: boolean;
  overlay?: boolean;
  sameAsHexTerrain?: boolean;
}

export interface TerrainTable extends TableMeta {
  hexTerrain: Record<string, TerrainCost>;
  road: { nonMotCp: number; motCp: number; stacking: number };
  track: { halvesHexCost: boolean; stacking: number };
  hexside: Record<
    string,
    {
      nonMotCp: number;
      motCp: number | null;
      antiArmorShift: number;
      closeAssaultShift: number;
      motProhibited?: boolean;
      motRequiresTrack?: boolean;
    }
  >;
}

export interface MovementTable extends TableMeta {
  zocStopsMovement: boolean;
  enemyHexImpassable: boolean;
  roadStackingAppliesToMotorized: boolean;
  fuelCpGroupSize: number;
  gunCpaZeroTreatedAs: number;
}

export interface ConsumptionTable extends TableMeta {
  stores: {
    perToePerGameTurn: number;
    hqOrEngineerPerGameTurn: number;
    halfRationPerToe: number;
  };
  water: {
    infantryBattalionPerOpStage: number;
    vehicleToeIfSpentCpa: number;
    truckPointIfSpentCpa: number;
    hotWeatherMultiplier: number;
  };
  fuel: {
    defaultConsumptionPerToePerCpGroup: number;
    truckFuelPerPointPerCpGroup: number;
    recceFuelPerToePerCpGroup: number;
  };
  ammo: {
    barragePerToe: number;
    antiArmorPerToe: number;
    closeAssaultArmorGunMgHvyPerToe: number;
    closeAssaultInfPerToe: number;
    infantryAmmoPerToe: number;
    antiAirPerToe: number;
    barrageStoresOrAmmoPerRawPoint: number;
    closeAssaultAmmoPerToe: number;
  };
}

export type EvapRates = Record<string, number>;

export interface EvaporationTable extends TableMeta {
  round: "down";
  appliesTo: string[];
  exemptStorage: string[];
  perGameTurn: {
    default: EvapRates;
    commonwealthEarlyWar: {
      from: { year: number; month: number };
      through: { year: number; month: number };
      rates: EvapRates;
    };
  };
  hotWeatherExtra: EvapRates;
}

export interface PastaTable extends TableMeta {
  appliesToNationality: string;
  appliesToUnitSizes: string[];
  extraWaterWhenReceivingStores: number;
  unmetMayNotExceedCpa: boolean;
  disorganizeIfCohesionAtOrWorse: number;
  disorganizedCohesionEquivalent: number;
}

export interface AttritionTable extends TableMeta {
  water: {
    vehicleWithoutWaterMayNotMove: boolean;
    vehicleWithoutWaterMayNotOffensiveAssault: boolean;
    infantryWithoutWaterMayNotExceedCpa: boolean;
    infantryWithoutWaterMayNotOffensiveAssault: boolean;
    defenseRawStrengthMultiplier: number;
    infantryToeLossAfterConsecutiveStagesGreaterThan: number;
  };
  stores: {
    disorganizationPointsIfShort: number;
    halfRationMayNotExceedCpa: boolean;
    infantryToeLossPercentPerTwoTurns: number;
  };
  fuel: {
    armorWithoutFuelMayNotCloseAssault: boolean;
    motorizedInfantryWithoutFuelMayNotCloseAssault: boolean;
    defendingArmorWithoutFuelColumnShift: number;
  };
  cohesion: {
    disorganizedAtOrWorse: number;
    maxCohesion: number;
    restReorganizationPoints: number;
  };
}

export interface TruckTypeStats {
  fuelCapacity: number;
  waterCapacity: number;
  storesCapacity: number;
  ammoCapacity: number;
  fuelTankCapacity: number;
  cpa: number;
  convoyCpa: number;
}

export interface TrucksTable extends TableMeta {
  types: Record<string, TruckTypeStats>;
  mixedCargoUsesLargestCapacityPool: boolean;
  loadUnloadFreeDuringSupplyDistribution: boolean;
}

export interface StackingTable extends TableMeta {
  defaultUnitStacking: Record<string, number>;
  trucksIgnoreCombatStacking: boolean;
  enforceAtEndOfMovement: boolean;
}

export interface CpaTable extends TableMeta {
  costs: {
    drawWater: number;
    phasingCombat: number;
    nonPhasingCombat: number;
    probe: number;
    loadOrUnload: number;
    loadOrUnloadOrganization: number;
    drawWaterOrganization: number;
    breakContact: number;
    disengage: number;
  };
  disorganizationPerCpOverCpa: number;
  mayVoluntarilyExceedCpa: boolean;
  nonMotorizedVoluntaryCpaPercent: number;
}

export interface WeatherSeason {
  gameTurns: Array<[number, number]>;
  normal: string | null;
  hot: string | null;
  sandstorm: string | null;
  rain: string | null;
}

export interface WeatherTable extends TableMeta {
  dice: string;
  seasons: Record<string, WeatherSeason>;
  foulWeatherLocation: Record<string, string[]>;
}

export interface InitiativeTable extends TableMeta {
  die: string;
  commonwealthByGameTurn: Array<{ minGameTurn: number; maxGameTurn: number; rating: number }>;
  axis: {
    rommelOnMaps: number;
    germanCombatNoRommel: number;
    noGermanCombatOrRommel: number;
  };
  ratings: Record<string, number>;
}

export interface BarrageResult {
  toeLoss: number;
  pin: boolean;
  truckLoss: number;
}

export interface BarrageCrt extends TableMeta {
  dice: string;
  targetClasses: string[];
  columns: Array<{
    id: string;
    minPoints: number;
    maxPoints: number;
    resultsByClass: Record<string, Record<string, BarrageResult & { code: string | number }>>;
  }>;
}

export interface AntiArmorCrt extends TableMeta {
  dice: string;
  zeroStarRawMax: number;
  rows: Array<{
    dice: string;
    keys: string[];
    damageByPoints: Record<string, number>;
  }>;
}

export interface CloseAssaultSideCell {
  lossPct: number;
}

export interface CloseAssaultColumn {
  attacker: Record<string, CloseAssaultSideCell>;
  defender: Record<string, CloseAssaultSideCell>;
  attackerCaptSum: string | null;
  attackerEngagedSum: string | null;
  defenderCaptSum: string | null;
  defenderRetreat1Sum: string | null;
  defenderRetreat2Sum: string | null;
  defenderRetreat3Sum: string | null;
}

export interface CloseAssaultCrt extends TableMeta {
  dice: string;
  minDifferential: number;
  maxDifferential: number;
  columnGroups: Record<string, [number, number]>;
  columns: Record<string, CloseAssaultColumn>;
}

export interface MoraleTable extends TableMeta {
  dice: string;
  maxAdjusted: number;
  minAdjusted: number;
  highCohesionRow: number;
  lowCohesionRow: number;
  surrenderIgnoredAsModifier: number;
  surrenderIgnoreUnlessCohesionAtOrWorse: number;
  surrenderIgnoreUnlessEnemyRawRatio: number;
  rows: Record<string, Record<string, string | null>>;
}

export interface PrisonersTable extends TableMeta {
  capturePercentByDie: Record<string, number>;
  infantryToeToPrisonerPoints: number;
  maxPrisonersPerHex: number;
  freeMoveHexesOnCapture: number;
  prisonerCpa: number;
  storesPerFivePrisonersPerOpStage: number;
  guardStoresPerGameTurn: number;
  guardsPerDetentionCamp: number;
  prisonersPerGuardWhenMoving: number;
  guardCpa: number;
  guardAssaultOff: number;
  guardAssaultDef: number;
  escapeeWaterLossPercentPerDryOpStage: number;
  escapeeJoinFriendlyWithinCpa: number;
  prisonerWaterPerOpStage: number | null;
  prisonerWaterVerified: boolean;
}

export interface WellsTable extends TableMeta {
  drawCp: number;
  depleteOnSecondDie: number;
  villageYieldByDie: Record<string, number>;
  villageDepletionCheckDice: number[];
  birYieldByDie: Record<string, number>;
  birDepletionCheckDice: number[];
  unlimitedWells: string[];
  poisonSucceedsOn: number;
  poisonCp: number;
  sweetenSucceedsOn: number[];
  sweetenCp: number;
}

export interface DumpCapacity {
  ammo: number | null;
  fuel: number | null;
  stores: number | null;
  water: number | null;
}

export interface DumpsTable extends TableMeta {
  capacity: Record<string, DumpCapacity>;
  constructCp: number;
  constructStores: number;
  blowCpaNumerator: number;
  blowCpaDenominator: number;
  blowMaxExtraThirds: number;
  demolitionPercentByModifiedDie: Record<string, number>;
  capturedStoresUsableFraction: number;
  capturedAmmoUsableNumerator: number;
  capturedAmmoUsableDenominator: number;
  recapturedAmmoUsableNumerator: number;
  recapturedAmmoUsableDenominator: number;
  capturedFuelUsableFraction: number;
  capturedWaterUsableFraction: number;
  capturedFuelVerified: boolean;
  capturedWaterVerified: boolean;
  gunUnitsMayBlow: boolean;
}

export interface RuleTables {
  manifest: TableMeta & { title: string; tables: string[] };
  terrain: TerrainTable;
  movement: MovementTable;
  consumption: ConsumptionTable;
  evaporation: EvaporationTable;
  pasta: PastaTable;
  attrition: AttritionTable;
  trucks: TrucksTable;
  stacking: StackingTable;
  cpa: CpaTable;
  weather: WeatherTable;
  initiative: InitiativeTable;
  barrage: BarrageCrt;
  antiArmor: AntiArmorCrt;
  closeAssault: CloseAssaultCrt;
  morale: MoraleTable;
  prisoners: PrisonersTable;
  wells: WellsTable;
  dumps: DumpsTable;
}

function readJson(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
}

function numMap(value: unknown, pathLabel: string): Record<string, number> {
  const rec = expectRecord(value, pathLabel);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec)) {
    out[k] = expectNumber(v, `${pathLabel}.${k}`);
  }
  return out;
}

function loadTerrain(raw: unknown): TerrainTable {
  const meta = expectTableMeta(raw, "terrain");
  const rec = expectRecord(raw, "terrain");
  const hexTerrainRaw = expectRecord(rec.hexTerrain, "terrain.hexTerrain");
  const hexTerrain: Record<string, TerrainCost> = {};
  for (const [id, entry] of Object.entries(hexTerrainRaw)) {
    const e = expectRecord(entry, `terrain.hexTerrain.${id}`);
    hexTerrain[id] = {
      nonMotCp: expectNumber(e.nonMotCp, `${id}.nonMotCp`),
      motCp: expectNumber(e.motCp, `${id}.motCp`),
      stacking: expectNumber(e.stacking, `${id}.stacking`),
      barrageShift: expectNumber(e.barrageShift, `${id}.barrageShift`),
      antiArmorShift: expectNumber(e.antiArmorShift, `${id}.antiArmorShift`),
      closeAssaultShift: expectNumber(e.closeAssaultShift, `${id}.closeAssaultShift`),
      breakdown: expectNumber(e.breakdown, `${id}.breakdown`),
      impassable: e.impassable === true,
      overlay: e.overlay === true,
      sameAsHexTerrain: e.sameAsHexTerrain === true,
    };
  }
  const road = expectRecord(rec.road, "terrain.road");
  const track = expectRecord(rec.track, "terrain.track");
  const hexsideRaw = expectRecord(rec.hexside, "terrain.hexside");
  const hexside: TerrainTable["hexside"] = {};
  for (const [id, entry] of Object.entries(hexsideRaw)) {
    const e = expectRecord(entry, `terrain.hexside.${id}`);
    hexside[id] = {
      nonMotCp: expectNumber(e.nonMotCp, `${id}.nonMotCp`),
      motCp: e.motCp === null ? null : expectNumber(e.motCp, `${id}.motCp`),
      antiArmorShift: expectNumber(e.antiArmorShift, `${id}.antiArmorShift`),
      closeAssaultShift: expectNumber(e.closeAssaultShift, `${id}.closeAssaultShift`),
      motProhibited: e.motProhibited === true,
      motRequiresTrack: e.motRequiresTrack === true,
    };
  }
  return {
    ...meta,
    hexTerrain,
    road: {
      nonMotCp: expectNumber(road.nonMotCp, "terrain.road.nonMotCp"),
      motCp: expectNumber(road.motCp, "terrain.road.motCp"),
      stacking: expectNumber(road.stacking, "terrain.road.stacking"),
    },
    track: {
      halvesHexCost: expectBoolean(track.halvesHexCost, "terrain.track.halvesHexCost"),
      stacking: expectNumber(track.stacking, "terrain.track.stacking"),
    },
    hexside,
  };
}

function optionalRange(value: unknown, pathLabel: string): string | null {
  if (value === null || value === undefined) return null;
  return expectString(value, pathLabel);
}

function loadBarrage(raw: unknown): BarrageCrt {
  const meta = expectTableMeta(raw, "crt-barrage");
  const rec = expectRecord(raw, "crt-barrage");
  const columns = expectArray(rec.columns, "crt-barrage.columns").map((col, i) => {
    const c = expectRecord(col, `crt-barrage.columns[${i}]`);
    const byClassRaw = expectRecord(c.resultsByClass, `crt-barrage.columns[${i}].resultsByClass`);
    const resultsByClass: BarrageCrt["columns"][number]["resultsByClass"] = {};
    for (const [target, resultsRaw] of Object.entries(byClassRaw)) {
      const resultsRec = expectRecord(resultsRaw, `barrage.${target}`);
      const results: Record<string, BarrageResult & { code: string | number }> = {};
      for (const [key, val] of Object.entries(resultsRec)) {
        const r = expectRecord(val, `barrage.${target}.${key}`);
        const code = r.code;
        if (typeof code !== "string" && typeof code !== "number") {
          throw new SchemaError(`barrage.${target}.${key}.code must be a string or number`);
        }
        results[key] = {
          code,
          toeLoss: expectNumber(r.toeLoss, `${key}.toeLoss`),
          pin: expectBoolean(r.pin, `${key}.pin`),
          truckLoss: expectNumber(r.truckLoss, `${key}.truckLoss`),
        };
      }
      resultsByClass[target] = results;
    }
    return {
      id: expectString(c.id, `column.id`),
      minPoints: expectNumber(c.minPoints, "minPoints"),
      maxPoints: expectNumber(c.maxPoints, "maxPoints"),
      resultsByClass,
    };
  });
  return {
    ...meta,
    dice: expectString(rec.dice, "crt-barrage.dice"),
    targetClasses: expectArray(rec.targetClasses, "crt-barrage.targetClasses").map((x, i) =>
      expectString(x, `targetClasses[${i}]`),
    ),
    columns,
  };
}

function loadAntiArmor(raw: unknown): AntiArmorCrt {
  const meta = expectTableMeta(raw, "crt-anti-armor");
  const rec = expectRecord(raw, "crt-anti-armor");
  const rows = expectArray(rec.rows, "crt-anti-armor.rows").map((row, i) => {
    const r = expectRecord(row, `aa.rows[${i}]`);
    return {
      dice: expectString(r.dice, "dice"),
      keys: expectArray(r.keys, "keys").map((k, j) => expectString(k, `keys[${j}]`)),
      damageByPoints: numMap(r.damageByPoints, "damageByPoints"),
    };
  });
  return {
    ...meta,
    dice: expectString(rec.dice, "dice"),
    zeroStarRawMax: expectNumber(rec.zeroStarRawMax, "zeroStarRawMax"),
    rows,
  };
}

function loadCloseAssault(raw: unknown): CloseAssaultCrt {
  const meta = expectTableMeta(raw, "crt-close-assault");
  const rec = expectRecord(raw, "crt-close-assault");
  const groupsRaw = expectRecord(rec.columnGroups, "columnGroups");
  const columnGroups: Record<string, [number, number]> = {};
  for (const [id, span] of Object.entries(groupsRaw)) {
    const pair = expectArray(span, `columnGroups.${id}`);
    columnGroups[id] = [
      expectNumber(pair[0], `columnGroups.${id}[0]`),
      expectNumber(pair[1], `columnGroups.${id}[1]`),
    ];
  }
  const columnsRaw = expectRecord(rec.columns, "columns");
  const columns: CloseAssaultCrt["columns"] = {};
  for (const [diff, col] of Object.entries(columnsRaw)) {
    const c = expectRecord(col, `close.${diff}`);
    const attackerRaw = expectRecord(c.attacker, `close.${diff}.attacker`);
    const defenderRaw = expectRecord(c.defender, `close.${diff}.defender`);
    const attacker: Record<string, { lossPct: number }> = {};
    const defender: Record<string, { lossPct: number }> = {};
    for (const [key, cell] of Object.entries(attackerRaw)) {
      attacker[key] = { lossPct: expectNumber(expectRecord(cell, key).lossPct, `${key}.lossPct`) };
    }
    for (const [key, cell] of Object.entries(defenderRaw)) {
      defender[key] = { lossPct: expectNumber(expectRecord(cell, key).lossPct, `${key}.lossPct`) };
    }
    columns[diff] = {
      attacker,
      defender,
      attackerCaptSum: optionalRange(c.attackerCaptSum, "attackerCaptSum"),
      attackerEngagedSum: optionalRange(c.attackerEngagedSum, "attackerEngagedSum"),
      defenderCaptSum: optionalRange(c.defenderCaptSum, "defenderCaptSum"),
      defenderRetreat1Sum: optionalRange(c.defenderRetreat1Sum, "defenderRetreat1Sum"),
      defenderRetreat2Sum: optionalRange(c.defenderRetreat2Sum, "defenderRetreat2Sum"),
      defenderRetreat3Sum: optionalRange(c.defenderRetreat3Sum, "defenderRetreat3Sum"),
    };
  }
  return {
    ...meta,
    dice: expectString(rec.dice, "dice"),
    minDifferential: expectNumber(rec.minDifferential, "minDifferential"),
    maxDifferential: expectNumber(rec.maxDifferential, "maxDifferential"),
    columnGroups,
    columns,
  };
}

export function loadRuleTables(tablesDir = defaultTablesDir()): RuleTables {
  const manifestRaw = readJson(path.join(tablesDir, "manifest.json"));
  const manifestMeta = expectTableMeta(manifestRaw, "manifest");
  const manifestRec = expectRecord(manifestRaw, "manifest");
  const tables = expectArray(manifestRec.tables, "manifest.tables").map((t, i) =>
    expectString(t, `manifest.tables[${i}]`),
  );
  for (const file of tables) {
    const full = path.join(tablesDir, file);
    if (!fs.existsSync(full)) {
      throw new SchemaError(`Missing table file listed in manifest: ${file}`);
    }
  }

  const terrain = loadTerrain(readJson(path.join(tablesDir, "terrain.json")));
  const movementRec = expectRecord(readJson(path.join(tablesDir, "movement.json")), "movement");
  const movementMeta = expectTableMeta(movementRec, "movement");
  const consumptionRec = expectRecord(
    readJson(path.join(tablesDir, "consumption.json")),
    "consumption",
  );
  const consumptionMeta = expectTableMeta(consumptionRec, "consumption");
  const stores = expectRecord(consumptionRec.stores, "consumption.stores");
  const water = expectRecord(consumptionRec.water, "consumption.water");
  const fuel = expectRecord(consumptionRec.fuel, "consumption.fuel");
  const ammo = expectRecord(consumptionRec.ammo, "consumption.ammo");

  const evapRec = expectRecord(readJson(path.join(tablesDir, "evaporation.json")), "evaporation");
  const evapMeta = expectTableMeta(evapRec, "evaporation");
  const perGameTurn = expectRecord(evapRec.perGameTurn, "evaporation.perGameTurn");
  const early = expectRecord(perGameTurn.commonwealthEarlyWar, "commonwealthEarlyWar");
  const pastaRec = expectRecord(readJson(path.join(tablesDir, "pasta.json")), "pasta");
  const pastaMeta = expectTableMeta(pastaRec, "pasta");
  const attrRec = expectRecord(readJson(path.join(tablesDir, "attrition.json")), "attrition");
  const attrMeta = expectTableMeta(attrRec, "attrition");
  const attrWater = expectRecord(attrRec.water, "attrition.water");
  const attrStores = expectRecord(attrRec.stores, "attrition.stores");
  const attrCoh = expectRecord(attrRec.cohesion, "attrition.cohesion");
  const trucksRec = expectRecord(readJson(path.join(tablesDir, "trucks.json")), "trucks");
  const trucksMeta = expectTableMeta(trucksRec, "trucks");
  const truckTypesRaw = expectRecord(trucksRec.types, "trucks.types");
  const truckTypes: Record<string, TruckTypeStats> = {};
  for (const [id, stats] of Object.entries(truckTypesRaw)) {
    const s = expectRecord(stats, `trucks.types.${id}`);
    truckTypes[id] = {
      fuelCapacity: expectNumber(s.fuelCapacity, `${id}.fuelCapacity`),
      waterCapacity: expectNumber(s.waterCapacity, `${id}.waterCapacity`),
      storesCapacity: expectNumber(s.storesCapacity, `${id}.storesCapacity`),
      ammoCapacity: expectNumber(s.ammoCapacity, `${id}.ammoCapacity`),
      fuelTankCapacity: expectNumber(s.fuelTankCapacity ?? 0, `${id}.fuelTankCapacity`),
      cpa: expectNumber(s.cpa, `${id}.cpa`),
      convoyCpa: expectNumber(s.convoyCpa, `${id}.convoyCpa`),
    };
  }
  const stackingRec = expectRecord(readJson(path.join(tablesDir, "stacking.json")), "stacking");
  const stackingMeta = expectTableMeta(stackingRec, "stacking");
  const cpaRec = expectRecord(readJson(path.join(tablesDir, "cpa.json")), "cpa");
  const cpaMeta = expectTableMeta(cpaRec, "cpa");
  const cpaCosts = expectRecord(cpaRec.costs, "cpa.costs");
  const weatherRec = expectRecord(readJson(path.join(tablesDir, "weather.json")), "weather");
  const weatherMeta = expectTableMeta(weatherRec, "weather");
  const seasonsRaw = expectRecord(weatherRec.seasons, "weather.seasons");
  const seasons: WeatherTable["seasons"] = {};
  for (const [season, entry] of Object.entries(seasonsRaw)) {
    const s = expectRecord(entry, `weather.seasons.${season}`);
    seasons[season] = {
      gameTurns: expectArray(s.gameTurns, `${season}.gameTurns`).map((pair, i) => {
        const p = expectArray(pair, `${season}.gameTurns[${i}]`);
        return [expectNumber(p[0], "gt0"), expectNumber(p[1], "gt1")] as [number, number];
      }),
      normal: s.normal === null ? null : expectString(s.normal, `${season}.normal`),
      hot: s.hot === null ? null : expectString(s.hot, `${season}.hot`),
      sandstorm: s.sandstorm === null ? null : expectString(s.sandstorm, `${season}.sandstorm`),
      rain: s.rain === null ? null : expectString(s.rain, `${season}.rain`),
    };
  }
  const locationRaw = expectRecord(weatherRec.foulWeatherLocation, "weather.foulWeatherLocation");
  const foulWeatherLocation: Record<string, string[]> = {};
  for (const [die, maps] of Object.entries(locationRaw)) {
    foulWeatherLocation[die] = expectArray(maps, `foulWeatherLocation.${die}`).map((m, i) =>
      expectString(m, `foulWeatherLocation.${die}[${i}]`),
    );
  }
  const initRec = expectRecord(readJson(path.join(tablesDir, "initiative.json")), "initiative");
  const initMeta = expectTableMeta(initRec, "initiative");

  const requiredTerrain: TerrainId[] = [
    "clear",
    "gravel",
    "salt_marsh",
    "rough",
    "mountain",
    "desert",
    "delta",
    "major_city",
    "village",
    "oasis",
    "sea",
  ];
  for (const t of requiredTerrain) {
    if (!terrain.hexTerrain[t]) {
      throw new SchemaError(`terrain.hexTerrain missing ${t}`);
    }
  }

  return {
    manifest: {
      ...manifestMeta,
      title: expectString(manifestRec.title, "manifest.title"),
      tables,
    },
    terrain,
    movement: {
      ...movementMeta,
      zocStopsMovement: expectBoolean(movementRec.zocStopsMovement, "zocStopsMovement"),
      enemyHexImpassable: expectBoolean(movementRec.enemyHexImpassable, "enemyHexImpassable"),
      roadStackingAppliesToMotorized: expectBoolean(
        movementRec.roadStackingAppliesToMotorized,
        "roadStackingAppliesToMotorized",
      ),
      fuelCpGroupSize: expectNumber(movementRec.fuelCpGroupSize, "fuelCpGroupSize"),
      gunCpaZeroTreatedAs: expectNumber(movementRec.gunCpaZeroTreatedAs, "gunCpaZeroTreatedAs"),
    },
    consumption: {
      ...consumptionMeta,
      stores: {
        perToePerGameTurn: expectNumber(stores.perToePerGameTurn, "perToePerGameTurn"),
        hqOrEngineerPerGameTurn: expectNumber(
          stores.hqOrEngineerPerGameTurn,
          "hqOrEngineerPerGameTurn",
        ),
        halfRationPerToe: expectNumber(stores.halfRationPerToe, "halfRationPerToe"),
      },
      water: {
        infantryBattalionPerOpStage: expectNumber(
          water.infantryBattalionPerOpStage,
          "infantryBattalionPerOpStage",
        ),
        vehicleToeIfSpentCpa: expectNumber(water.vehicleToeIfSpentCpa, "vehicleToeIfSpentCpa"),
        truckPointIfSpentCpa: expectNumber(water.truckPointIfSpentCpa, "truckPointIfSpentCpa"),
        hotWeatherMultiplier: expectNumber(water.hotWeatherMultiplier, "hotWeatherMultiplier"),
      },
      fuel: {
        defaultConsumptionPerToePerCpGroup: expectNumber(
          fuel.defaultConsumptionPerToePerCpGroup,
          "defaultConsumptionPerToePerCpGroup",
        ),
        truckFuelPerPointPerCpGroup: expectNumber(
          fuel.truckFuelPerPointPerCpGroup,
          "truckFuelPerPointPerCpGroup",
        ),
        recceFuelPerToePerCpGroup: expectNumber(
          fuel.recceFuelPerToePerCpGroup ?? 1,
          "recceFuelPerToePerCpGroup",
        ),
      },
      ammo: {
        barragePerToe: expectNumber(ammo.barragePerToe, "barragePerToe"),
        antiArmorPerToe: expectNumber(ammo.antiArmorPerToe, "antiArmorPerToe"),
        closeAssaultArmorGunMgHvyPerToe: expectNumber(
          ammo.closeAssaultArmorGunMgHvyPerToe,
          "closeAssaultArmorGunMgHvyPerToe",
        ),
        closeAssaultInfPerToe: expectNumber(ammo.closeAssaultInfPerToe, "closeAssaultInfPerToe"),
        infantryAmmoPerToe: expectNumber(ammo.infantryAmmoPerToe ?? 1, "infantryAmmoPerToe"),
        antiAirPerToe: expectNumber(ammo.antiAirPerToe ?? 2, "antiAirPerToe"),
        barrageStoresOrAmmoPerRawPoint: expectNumber(
          ammo.barrageStoresOrAmmoPerRawPoint ?? 0,
          "barrageStoresOrAmmoPerRawPoint",
        ),
        closeAssaultAmmoPerToe: expectNumber(
          ammo.closeAssaultAmmoPerToe ?? ammo.closeAssaultInfPerToe,
          "closeAssaultAmmoPerToe",
        ),
      },
    },
    evaporation: {
      ...evapMeta,
      round: "down",
      appliesTo: expectArray(evapRec.appliesTo, "appliesTo").map((x, i) =>
        expectString(x, `appliesTo[${i}]`),
      ),
      exemptStorage: expectArray(evapRec.exemptStorage, "exemptStorage").map((x, i) =>
        expectString(x, `exemptStorage[${i}]`),
      ),
      perGameTurn: {
        default: numMap(perGameTurn.default, "perGameTurn.default"),
        commonwealthEarlyWar: {
          from: {
            year: expectNumber(expectRecord(early.from, "from").year, "from.year"),
            month: expectNumber(expectRecord(early.from, "from").month, "from.month"),
          },
          through: {
            year: expectNumber(expectRecord(early.through, "through").year, "through.year"),
            month: expectNumber(expectRecord(early.through, "through").month, "through.month"),
          },
          rates: numMap(early.rates, "early.rates"),
        },
      },
      hotWeatherExtra: numMap(evapRec.hotWeatherExtra, "hotWeatherExtra"),
    },
    pasta: {
      ...pastaMeta,
      appliesToNationality: expectString(pastaRec.appliesToNationality, "appliesToNationality"),
      appliesToUnitSizes: expectArray(pastaRec.appliesToUnitSizes, "appliesToUnitSizes").map(
        (x, i) => expectString(x, `appliesToUnitSizes[${i}]`),
      ),
      extraWaterWhenReceivingStores: expectNumber(
        pastaRec.extraWaterWhenReceivingStores,
        "extraWaterWhenReceivingStores",
      ),
      unmetMayNotExceedCpa: expectBoolean(pastaRec.unmetMayNotExceedCpa, "unmetMayNotExceedCpa"),
      disorganizeIfCohesionAtOrWorse: expectNumber(
        pastaRec.disorganizeIfCohesionAtOrWorse,
        "disorganizeIfCohesionAtOrWorse",
      ),
      disorganizedCohesionEquivalent: expectNumber(
        pastaRec.disorganizedCohesionEquivalent,
        "disorganizedCohesionEquivalent",
      ),
    },
    attrition: {
      ...attrMeta,
      water: {
        vehicleWithoutWaterMayNotMove: expectBoolean(
          attrWater.vehicleWithoutWaterMayNotMove,
          "vehicleWithoutWaterMayNotMove",
        ),
        vehicleWithoutWaterMayNotOffensiveAssault: expectBoolean(
          attrWater.vehicleWithoutWaterMayNotOffensiveAssault,
          "vehicleWithoutWaterMayNotOffensiveAssault",
        ),
        infantryWithoutWaterMayNotExceedCpa: expectBoolean(
          attrWater.infantryWithoutWaterMayNotExceedCpa,
          "infantryWithoutWaterMayNotExceedCpa",
        ),
        infantryWithoutWaterMayNotOffensiveAssault: expectBoolean(
          attrWater.infantryWithoutWaterMayNotOffensiveAssault,
          "infantryWithoutWaterMayNotOffensiveAssault",
        ),
        defenseRawStrengthMultiplier: expectNumber(
          attrWater.defenseRawStrengthMultiplier,
          "defenseRawStrengthMultiplier",
        ),
        infantryToeLossAfterConsecutiveStagesGreaterThan: expectNumber(
          attrWater.infantryToeLossAfterConsecutiveStagesGreaterThan,
          "infantryToeLossAfterConsecutiveStagesGreaterThan",
        ),
      },
      stores: {
        disorganizationPointsIfShort: expectNumber(
          attrStores.disorganizationPointsIfShort,
          "disorganizationPointsIfShort",
        ),
        halfRationMayNotExceedCpa: expectBoolean(
          attrStores.halfRationMayNotExceedCpa,
          "halfRationMayNotExceedCpa",
        ),
        infantryToeLossPercentPerTwoTurns: expectNumber(
          attrStores.infantryToeLossPercentPerTwoTurns,
          "infantryToeLossPercentPerTwoTurns",
        ),
      },
      fuel: {
        armorWithoutFuelMayNotCloseAssault: expectBoolean(
          expectRecord(attrRec.fuel, "attrition.fuel").armorWithoutFuelMayNotCloseAssault,
          "armorWithoutFuelMayNotCloseAssault",
        ),
        motorizedInfantryWithoutFuelMayNotCloseAssault: expectBoolean(
          expectRecord(attrRec.fuel, "attrition.fuel").motorizedInfantryWithoutFuelMayNotCloseAssault,
          "motorizedInfantryWithoutFuelMayNotCloseAssault",
        ),
        defendingArmorWithoutFuelColumnShift: expectNumber(
          expectRecord(attrRec.fuel, "attrition.fuel").defendingArmorWithoutFuelColumnShift,
          "defendingArmorWithoutFuelColumnShift",
        ),
      },
      cohesion: {
        disorganizedAtOrWorse: expectNumber(attrCoh.disorganizedAtOrWorse, "disorganizedAtOrWorse"),
        maxCohesion: expectNumber(attrCoh.maxCohesion, "maxCohesion"),
        restReorganizationPoints: expectNumber(
          attrCoh.restReorganizationPoints,
          "restReorganizationPoints",
        ),
      },
    },
    trucks: {
      ...trucksMeta,
      types: truckTypes,
      mixedCargoUsesLargestCapacityPool: expectBoolean(
        trucksRec.mixedCargoUsesLargestCapacityPool,
        "mixedCargoUsesLargestCapacityPool",
      ),
      loadUnloadFreeDuringSupplyDistribution: expectBoolean(
        trucksRec.loadUnloadFreeDuringSupplyDistribution,
        "loadUnloadFreeDuringSupplyDistribution",
      ),
    },
    stacking: {
      ...stackingMeta,
      defaultUnitStacking: numMap(stackingRec.defaultUnitStacking, "defaultUnitStacking"),
      trucksIgnoreCombatStacking: expectBoolean(
        stackingRec.trucksIgnoreCombatStacking,
        "trucksIgnoreCombatStacking",
      ),
      enforceAtEndOfMovement: expectBoolean(
        stackingRec.enforceAtEndOfMovement,
        "enforceAtEndOfMovement",
      ),
    },
    cpa: {
      ...cpaMeta,
      costs: {
        drawWater: expectNumber(cpaCosts.drawWater, "drawWater"),
        phasingCombat: expectNumber(cpaCosts.phasingCombat, "phasingCombat"),
        nonPhasingCombat: expectNumber(cpaCosts.nonPhasingCombat, "nonPhasingCombat"),
        probe: expectNumber(cpaCosts.probe, "probe"),
        loadOrUnload: expectNumber(cpaCosts.loadOrUnload, "loadOrUnload"),
        loadOrUnloadOrganization: expectNumber(
          cpaCosts.loadOrUnloadOrganization ?? 0,
          "loadOrUnloadOrganization",
        ),
        drawWaterOrganization: expectNumber(cpaCosts.drawWaterOrganization ?? 0, "drawWaterOrganization"),
        breakContact: expectNumber(cpaCosts.breakContact, "breakContact"),
        disengage: expectNumber(cpaCosts.disengage, "disengage"),
      },
      disorganizationPerCpOverCpa: expectNumber(
        cpaRec.disorganizationPerCpOverCpa,
        "disorganizationPerCpOverCpa",
      ),
      mayVoluntarilyExceedCpa: expectBoolean(
        cpaRec.mayVoluntarilyExceedCpa,
        "mayVoluntarilyExceedCpa",
      ),
      nonMotorizedVoluntaryCpaPercent: expectNumber(
        cpaRec.nonMotorizedVoluntaryCpaPercent ?? 150,
        "nonMotorizedVoluntaryCpaPercent",
      ),
    },
    weather: {
      ...weatherMeta,
      dice: expectString(weatherRec.dice, "weather.dice"),
      seasons,
      foulWeatherLocation,
    },
    initiative: {
      ...initMeta,
      die: expectString(initRec.die, "initiative.die"),
      commonwealthByGameTurn: expectArray(
        initRec.commonwealthByGameTurn,
        "initiative.commonwealthByGameTurn",
      ).map((row, i) => {
        const r = expectRecord(row, `commonwealthByGameTurn[${i}]`);
        return {
          minGameTurn: expectNumber(r.minGameTurn, "minGameTurn"),
          maxGameTurn: expectNumber(r.maxGameTurn, "maxGameTurn"),
          rating: expectNumber(r.rating, "rating"),
        };
      }),
      axis: {
        rommelOnMaps: expectNumber(expectRecord(initRec.axis, "initiative.axis").rommelOnMaps, "rommelOnMaps"),
        germanCombatNoRommel: expectNumber(
          expectRecord(initRec.axis, "initiative.axis").germanCombatNoRommel,
          "germanCombatNoRommel",
        ),
        noGermanCombatOrRommel: expectNumber(
          expectRecord(initRec.axis, "initiative.axis").noGermanCombatOrRommel,
          "noGermanCombatOrRommel",
        ),
      },
      ratings: numMap(initRec.ratings ?? { commonwealth: 3, axis: 3 }, "initiative.ratings"),
    },
    barrage: loadBarrage(readJson(path.join(tablesDir, "crt-barrage.json"))),
    antiArmor: loadAntiArmor(readJson(path.join(tablesDir, "crt-anti-armor.json"))),
    closeAssault: loadCloseAssault(readJson(path.join(tablesDir, "crt-close-assault.json"))),
    morale: loadMorale(readJson(path.join(tablesDir, "morale.json"))),
    prisoners: loadPrisoners(readJson(path.join(tablesDir, "prisoners.json"))),
    wells: loadWells(readJson(path.join(tablesDir, "wells.json"))),
    dumps: loadDumps(readJson(path.join(tablesDir, "dumps.json"))),
  };
}

function optionalRangeOrNull(value: unknown, pathLabel: string): string | null {
  if (value === null || value === undefined) return null;
  return expectString(value, pathLabel);
}

function loadMorale(raw: unknown): MoraleTable {
  const meta = expectTableMeta(raw, "morale");
  const rec = expectRecord(raw, "morale");
  const rowsRaw = expectRecord(rec.rows, "morale.rows");
  const rows: MoraleTable["rows"] = {};
  for (const [level, row] of Object.entries(rowsRaw)) {
    const r = expectRecord(row, `morale.rows.${level}`);
    const out: Record<string, string | null> = {};
    for (const [mod, spec] of Object.entries(r)) {
      out[mod] = optionalRangeOrNull(spec, `morale.rows.${level}.${mod}`);
    }
    rows[level] = out;
  }
  return {
    ...meta,
    dice: expectString(rec.dice, "morale.dice"),
    maxAdjusted: expectNumber(rec.maxAdjusted, "morale.maxAdjusted"),
    minAdjusted: expectNumber(rec.minAdjusted, "morale.minAdjusted"),
    highCohesionRow: expectNumber(rec.highCohesionRow, "morale.highCohesionRow"),
    lowCohesionRow: expectNumber(rec.lowCohesionRow, "morale.lowCohesionRow"),
    surrenderIgnoredAsModifier: expectNumber(
      rec.surrenderIgnoredAsModifier,
      "morale.surrenderIgnoredAsModifier",
    ),
    surrenderIgnoreUnlessCohesionAtOrWorse: expectNumber(
      rec.surrenderIgnoreUnlessCohesionAtOrWorse,
      "morale.surrenderIgnoreUnlessCohesionAtOrWorse",
    ),
    surrenderIgnoreUnlessEnemyRawRatio: expectNumber(
      rec.surrenderIgnoreUnlessEnemyRawRatio,
      "morale.surrenderIgnoreUnlessEnemyRawRatio",
    ),
    rows,
  };
}

function loadPrisoners(raw: unknown): PrisonersTable {
  const meta = expectTableMeta(raw, "prisoners");
  const rec = expectRecord(raw, "prisoners");
  return {
    ...meta,
    capturePercentByDie: numMap(rec.capturePercentByDie, "prisoners.capturePercentByDie"),
    infantryToeToPrisonerPoints: expectNumber(
      rec.infantryToeToPrisonerPoints,
      "infantryToeToPrisonerPoints",
    ),
    maxPrisonersPerHex: expectNumber(rec.maxPrisonersPerHex, "maxPrisonersPerHex"),
    freeMoveHexesOnCapture: expectNumber(rec.freeMoveHexesOnCapture, "freeMoveHexesOnCapture"),
    prisonerCpa: expectNumber(rec.prisonerCpa, "prisonerCpa"),
    storesPerFivePrisonersPerOpStage: expectNumber(
      rec.storesPerFivePrisonersPerOpStage,
      "storesPerFivePrisonersPerOpStage",
    ),
    guardStoresPerGameTurn: expectNumber(rec.guardStoresPerGameTurn, "guardStoresPerGameTurn"),
    guardsPerDetentionCamp: expectNumber(rec.guardsPerDetentionCamp, "guardsPerDetentionCamp"),
    prisonersPerGuardWhenMoving: expectNumber(
      rec.prisonersPerGuardWhenMoving,
      "prisonersPerGuardWhenMoving",
    ),
    guardCpa: expectNumber(rec.guardCpa, "guardCpa"),
    guardAssaultOff: expectNumber(rec.guardAssaultOff, "guardAssaultOff"),
    guardAssaultDef: expectNumber(rec.guardAssaultDef, "guardAssaultDef"),
    escapeeWaterLossPercentPerDryOpStage: expectNumber(
      rec.escapeeWaterLossPercentPerDryOpStage,
      "escapeeWaterLossPercentPerDryOpStage",
    ),
    escapeeJoinFriendlyWithinCpa: expectNumber(
      rec.escapeeJoinFriendlyWithinCpa,
      "escapeeJoinFriendlyWithinCpa",
    ),
    prisonerWaterPerOpStage:
      rec.prisonerWaterPerOpStage === null
        ? null
        : expectNumber(rec.prisonerWaterPerOpStage, "prisonerWaterPerOpStage"),
    prisonerWaterVerified: expectBoolean(rec.prisonerWaterVerified, "prisonerWaterVerified"),
  };
}

function dieMap(value: unknown, pathLabel: string): Record<string, number> {
  return numMap(value, pathLabel);
}

function loadWells(raw: unknown): WellsTable {
  const meta = expectTableMeta(raw, "wells");
  const rec = expectRecord(raw, "wells");
  return {
    ...meta,
    drawCp: expectNumber(rec.drawCp, "drawCp"),
    depleteOnSecondDie: expectNumber(rec.depleteOnSecondDie, "depleteOnSecondDie"),
    villageYieldByDie: dieMap(rec.villageYieldByDie, "villageYieldByDie"),
    villageDepletionCheckDice: expectArray(rec.villageDepletionCheckDice, "villageDepletionCheckDice").map(
      (n, i) => expectNumber(n, `villageDepletionCheckDice[${i}]`),
    ),
    birYieldByDie: dieMap(rec.birYieldByDie, "birYieldByDie"),
    birDepletionCheckDice: expectArray(rec.birDepletionCheckDice, "birDepletionCheckDice").map((n, i) =>
      expectNumber(n, `birDepletionCheckDice[${i}]`),
    ),
    unlimitedWells: expectArray(rec.unlimitedWells, "unlimitedWells").map((x, i) =>
      expectString(x, `unlimitedWells[${i}]`),
    ),
    poisonSucceedsOn: expectNumber(rec.poisonSucceedsOn, "poisonSucceedsOn"),
    poisonCp: expectNumber(rec.poisonCp, "poisonCp"),
    sweetenSucceedsOn: expectArray(rec.sweetenSucceedsOn, "sweetenSucceedsOn").map((n, i) =>
      expectNumber(n, `sweetenSucceedsOn[${i}]`),
    ),
    sweetenCp: expectNumber(rec.sweetenCp, "sweetenCp"),
  };
}

function capValue(value: unknown, pathLabel: string): number | null {
  if (value === null) return null;
  return expectNumber(value, pathLabel);
}

function loadDumps(raw: unknown): DumpsTable {
  const meta = expectTableMeta(raw, "dumps");
  const rec = expectRecord(raw, "dumps");
  const capRaw = expectRecord(rec.capacity, "dumps.capacity");
  const capacity: Record<string, DumpCapacity> = {};
  for (const [loc, entry] of Object.entries(capRaw)) {
    const e = expectRecord(entry, `dumps.capacity.${loc}`);
    capacity[loc] = {
      ammo: capValue(e.ammo, `${loc}.ammo`),
      fuel: capValue(e.fuel, `${loc}.fuel`),
      stores: capValue(e.stores, `${loc}.stores`),
      water: capValue(e.water, `${loc}.water`),
    };
  }
  return {
    ...meta,
    capacity,
    constructCp: expectNumber(rec.constructCp, "constructCp"),
    constructStores: expectNumber(rec.constructStores, "constructStores"),
    blowCpaNumerator: expectNumber(rec.blowCpaNumerator, "blowCpaNumerator"),
    blowCpaDenominator: expectNumber(rec.blowCpaDenominator, "blowCpaDenominator"),
    blowMaxExtraThirds: expectNumber(rec.blowMaxExtraThirds, "blowMaxExtraThirds"),
    demolitionPercentByModifiedDie: numMap(
      rec.demolitionPercentByModifiedDie,
      "demolitionPercentByModifiedDie",
    ),
    capturedStoresUsableFraction: expectNumber(
      rec.capturedStoresUsableFraction,
      "capturedStoresUsableFraction",
    ),
    capturedAmmoUsableNumerator: expectNumber(
      rec.capturedAmmoUsableNumerator,
      "capturedAmmoUsableNumerator",
    ),
    capturedAmmoUsableDenominator: expectNumber(
      rec.capturedAmmoUsableDenominator,
      "capturedAmmoUsableDenominator",
    ),
    recapturedAmmoUsableNumerator: expectNumber(
      rec.recapturedAmmoUsableNumerator,
      "recapturedAmmoUsableNumerator",
    ),
    recapturedAmmoUsableDenominator: expectNumber(
      rec.recapturedAmmoUsableDenominator,
      "recapturedAmmoUsableDenominator",
    ),
    capturedFuelUsableFraction: expectNumber(rec.capturedFuelUsableFraction, "capturedFuelUsableFraction"),
    capturedWaterUsableFraction: expectNumber(
      rec.capturedWaterUsableFraction,
      "capturedWaterUsableFraction",
    ),
    capturedFuelVerified: expectBoolean(rec.capturedFuelVerified, "capturedFuelVerified"),
    capturedWaterVerified: expectBoolean(rec.capturedWaterVerified, "capturedWaterVerified"),
    gunUnitsMayBlow: expectBoolean(rec.gunUnitsMayBlow, "gunUnitsMayBlow"),
  };
}

export function validateLoadedRuleTables(tables: RuleTables): { ok: boolean; errors: string[] } {
  return validateRuleTablesShape(tables);
}

export function listUnverifiedTables(tables: RuleTables): string[] {
  const entries: Array<[string, TableMeta]> = [
    ["manifest", tables.manifest],
    ["terrain", tables.terrain],
    ["movement", tables.movement],
    ["consumption", tables.consumption],
    ["evaporation", tables.evaporation],
    ["pasta", tables.pasta],
    ["attrition", tables.attrition],
    ["trucks", tables.trucks],
    ["stacking", tables.stacking],
    ["cpa", tables.cpa],
    ["weather", tables.weather],
    ["initiative", tables.initiative],
    ["crt-barrage", tables.barrage],
    ["crt-anti-armor", tables.antiArmor],
    ["crt-close-assault", tables.closeAssault],
    ["morale", tables.morale],
    ["prisoners", tables.prisoners],
    ["wells", tables.wells],
    ["dumps", tables.dumps],
  ];
  return entries.filter(([, meta]) => !meta.verified).map(([id]) => id);
}
