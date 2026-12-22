import fs from "node:fs";
import path from "node:path";
import { defaultScenariosDir } from "../data/paths.js";
import {
  expectArray,
  expectBoolean,
  expectNumber,
  expectRecord,
  expectString,
} from "../data/validate.js";
import { createRng } from "../core/rng.js";
import { appendEvent } from "../core/events.js";
import type {
  DumpState,
  Faction,
  GameState,
  HexState,
  HexsideState,
  Nationality,
  StorageType,
  TargetClass,
  TerrainId,
  TruckLine,
  TruckPoolState,
  TruckType,
  UnitKind,
  UnitSize,
  UnitState,
  WellKind,
} from "../core/types.js";

export interface ScenarioFile {
  id: string;
  title: string;
  verified: boolean;
  sourceNote: string;
}

function asFaction(value: unknown, pathLabel: string): Faction {
  const s = expectString(value, pathLabel);
  if (s !== "commonwealth" && s !== "axis") throw new Error(`${pathLabel} must be a faction`);
  return s;
}

export function loadScenarioJson(filePath: string): Record<string, unknown> {
  return expectRecord(JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown, filePath);
}

export function createGameFromScenario(
  scenario: Record<string, unknown>,
  seed?: number,
): GameState {
  const id = expectString(scenario.id, "scenario.id");
  expectBoolean(scenario.verified, "scenario.verified");
  expectString(scenario.sourceNote, "scenario.sourceNote");
  const startDate = expectRecord(scenario.startDate, "startDate");
  const hexes: Record<string, HexState> = {};
  for (const [i, raw] of expectArray(scenario.hexes, "hexes").entries()) {
    const h = expectRecord(raw, `hexes[${i}]`);
    const hexId = expectString(h.id, `hexes[${i}].id`);
    hexes[hexId] = {
      id: hexId,
      q: expectNumber(h.q, `${hexId}.q`),
      r: expectNumber(h.r, `${hexId}.r`),
      terrain: expectString(h.terrain, `${hexId}.terrain`) as TerrainId,
      well: (typeof h.well === "string" ? h.well : "none") as WellKind,
      wellDepleted: h.wellDepleted === true,
      wellPoisoned: h.wellPoisoned === true,
      poisonFailedThisStage: false,
      roadTo: Array.isArray(h.road) ? h.road.map((x) => String(x)) : [],
      trackTo: Array.isArray(h.track) ? h.track.map((x) => String(x)) : [],
      underlyingTerrain:
        typeof h.underlyingTerrain === "string" ? (h.underlyingTerrain as TerrainId) : undefined,
    };
  }
  const hexsides: HexsideState[] = Array.isArray(scenario.hexsides)
    ? scenario.hexsides.map((raw, i) => {
        const h = expectRecord(raw, `hexsides[${i}]`);
        return {
          a: expectString(h.a, `hexsides[${i}].a`),
          b: expectString(h.b, `hexsides[${i}].b`),
          type: expectString(h.type, `hexsides[${i}].type`) as HexsideState["type"],
        };
      })
    : [];
  const units: Record<string, UnitState> = {};
  for (const [i, raw] of expectArray(scenario.units, "units").entries()) {
    const u = expectRecord(raw, `units[${i}]`);
    const unitId = expectString(u.id, `units[${i}].id`);
    units[unitId] = {
      id: unitId,
      name: expectString(u.name, `${unitId}.name`),
      faction: asFaction(u.faction, `${unitId}.faction`),
      nationality: expectString(u.nationality, `${unitId}.nationality`) as Nationality,
      kind: expectString(u.kind, `${unitId}.kind`) as UnitKind,
      size: expectString(u.size, `${unitId}.size`) as UnitSize,
      hexId: expectString(u.hexId, `${unitId}.hexId`),
      toe: expectNumber(u.toe, `${unitId}.toe`),
      maxToe: expectNumber(u.maxToe, `${unitId}.maxToe`),
      cpa: expectNumber(u.cpa, `${unitId}.cpa`),
      cpaSpent: 0,
      stacking: expectNumber(u.stacking, `${unitId}.stacking`),
      motorized: expectBoolean(u.motorized, `${unitId}.motorized`),
      cohesion: expectNumber(u.cohesion, `${unitId}.cohesion`),
      morale: expectNumber(u.morale, `${unitId}.morale`),
      fuel: expectNumber(u.fuel, `${unitId}.fuel`),
      water: expectNumber(u.water, `${unitId}.water`),
      stores: expectNumber(u.stores, `${unitId}.stores`),
      ammo: expectNumber(u.ammo, `${unitId}.ammo`),
      fuelCapacity: expectNumber(u.fuelCapacity, `${unitId}.fuelCapacity`),
      waterCapacity: expectNumber(u.waterCapacity, `${unitId}.waterCapacity`),
      storesCapacity: expectNumber(u.storesCapacity, `${unitId}.storesCapacity`),
      ammoCapacity: expectNumber(u.ammoCapacity, `${unitId}.ammoCapacity`),
      fuelUse: expectNumber(u.fuelUse, `${unitId}.fuelUse`),
      barrage: expectNumber(u.barrage, `${unitId}.barrage`),
      antiArmor: expectNumber(u.antiArmor, `${unitId}.antiArmor`),
      armorProtection: expectNumber(u.armorProtection, `${unitId}.armorProtection`),
      closeAssaultOff: expectNumber(u.closeAssaultOff, `${unitId}.closeAssaultOff`),
      closeAssaultDef: expectNumber(u.closeAssaultDef, `${unitId}.closeAssaultDef`),
      targetClass: expectString(u.targetClass, `${unitId}.targetClass`) as TargetClass,
      wateredThisStage: true,
      storesReceivedThisTurn: false,
      pastaReceivedThisTurn: false,
      pastaPenaltyActive: false,
      cohesionBeforePasta: null,
      halfRation: false,
      stagesWithoutWater: 0,
      turnsWithoutStores: 0,
      pinned: false,
      engaged: false,
      movedThisStage: false,
    };
  }
  const dumps: Record<string, DumpState> = {};
  for (const [i, raw] of expectArray(scenario.dumps, "dumps").entries()) {
    const d = expectRecord(raw, `dumps[${i}]`);
    const dumpId = expectString(d.id, `dumps[${i}].id`);
    const dumpFaction = asFaction(d.faction, `${dumpId}.faction`);
    dumps[dumpId] = {
      id: dumpId,
      hexId: expectString(d.hexId, `${dumpId}.hexId`),
      faction: dumpFaction,
      originalFaction: dumpFaction,
      justCapturedBy: null,
      justCapturedGameTurn: -1,
      demolitionGameTurn: -1,
      storageType: expectString(d.storageType, `${dumpId}.storageType`) as StorageType,
      fuel: expectNumber(d.fuel, `${dumpId}.fuel`),
      water: expectNumber(d.water, `${dumpId}.water`),
      stores: expectNumber(d.stores, `${dumpId}.stores`),
      ammo: expectNumber(d.ammo, `${dumpId}.ammo`),
    };
  }
  const trucks: Record<string, TruckPoolState> = {};
  for (const [i, raw] of expectArray(scenario.trucks, "trucks").entries()) {
    const t = expectRecord(raw, `trucks[${i}]`);
    const truckId = expectString(t.id, `trucks[${i}].id`);
    trucks[truckId] = {
      id: truckId,
      faction: asFaction(t.faction, `${truckId}.faction`),
      hexId: expectString(t.hexId, `${truckId}.hexId`),
      line: expectString(t.line, `${truckId}.line`) as TruckLine,
      truckType: expectString(t.truckType, `${truckId}.truckType`) as TruckType,
      points: expectNumber(t.points, `${truckId}.points`),
      fuel: expectNumber(t.fuel, `${truckId}.fuel`),
      water: expectNumber(t.water, `${truckId}.water`),
      stores: expectNumber(t.stores, `${truckId}.stores`),
      ammo: expectNumber(t.ammo, `${truckId}.ammo`),
      cargoFuel: expectNumber(t.cargoFuel, `${truckId}.cargoFuel`),
      cargoWater: expectNumber(t.cargoWater, `${truckId}.cargoWater`),
      cargoStores: expectNumber(t.cargoStores, `${truckId}.cargoStores`),
      cargoAmmo: expectNumber(t.cargoAmmo, `${truckId}.cargoAmmo`),
      cpaSpent: 0,
    };
  }
  const air = expectRecord(scenario.air ?? { implemented: false, note: "placeholder" }, "air");
  const naval = expectRecord(scenario.naval ?? { implemented: false, note: "placeholder" }, "naval");
  const gameSeed = seed ?? expectNumber(scenario.seed, "seed");
  const state: GameState = {
    schemaVersion: 1,
    scenarioId: id,
    rulesetId: "cna-phase1-starter",
    seed: gameSeed,
    rng: createRng(gameSeed),
    gameTurn: expectNumber(scenario.gameTurn, "gameTurn"),
    opStage: expectNumber(scenario.opStage, "opStage"),
    phase: "initiative",
    date: {
      year: expectNumber(startDate.year, "startDate.year"),
      month: expectNumber(startDate.month, "startDate.month"),
      week: expectNumber(startDate.week, "startDate.week"),
    },
    weather: { current: "normal", hot: false },
    mapSection: typeof scenario.map === "string" ? scenario.map : undefined,
    rommelOnMaps: scenario.rommelOnMaps === true,
    rommelHexId: typeof scenario.rommelHexId === "string" ? scenario.rommelHexId : null,
    initiativeHolder: null,
    playerA: null,
    playerB: null,
    activeFaction: null,
    hexes,
    hexsides,
    units,
    dumps,
    trucks,
    prisoners: {},
    capturedEquipment: { commonwealth: 0, axis: 0 },
    replacementsDue: [],
    air: { implemented: false, note: String(air.note ?? "Air placeholder") },
    naval: { implemented: false, note: String(naval.note ?? "Naval placeholder") },
    events: [],
    nextEventSeq: 1,
  };
  appendEvent(state, "game_created", { scenarioId: id, seed: gameSeed });
  return state;
}

export function loadScenarioFile(scenarioIdOrPath: string, seed?: number): GameState {
  const filePath = scenarioIdOrPath.endsWith(".json")
    ? scenarioIdOrPath
    : path.join(defaultScenariosDir(), `${scenarioIdOrPath}.json`);
  return createGameFromScenario(loadScenarioJson(filePath), seed);
}
