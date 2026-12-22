import { describe, expect, it } from "vitest";
import {
  applyOrders,
  deserializeState,
  getTables,
  legalActions,
  serializeState,
  stepOpStage,
  validateOrders,
} from "../src/index.js";
import { attributeCapturedRaw, defaultCombatResolver } from "../src/combat/resolver.js";
import { resolveSideMorale } from "../src/combat/morale.js";
import { retreatShortfallRaw, retreatUnitsAfterAssault } from "../src/combat/retreat.js";
import { cloneState } from "../src/core/clone.js";
import { applyStoresShortage } from "../src/logistics/attrition.js";
import { blowDump, captureDumpsInHex } from "../src/logistics/dumps.js";
import {
  addPrisoners,
  resolveEscapeeRejoin,
  resolvePrisonerGuards,
  surrenderUnits,
} from "../src/logistics/prisoners.js";
import { poisonWell } from "../src/logistics/wells.js";
import { fresh } from "./helpers.js";

function combatReady(seed = 194103) {
  const state = cloneState(fresh(seed));
  state.phase = "combat_a";
  state.playerA = "commonwealth";
  state.activeFaction = "commonwealth";
  for (const unit of Object.values(state.units)) {
    unit.cohesion = 8;
    unit.morale = 3;
    unit.ammo = 80;
    unit.wateredThisStage = true;
  }
  return state;
}

describe("phase 4 review fixes", () => {
  it("surrenders out-of-ammo defenders only when every defender is out of ammo [15.15]", () => {
    const tables = getTables();
    const mixed = combatReady();
    mixed.units["cw-rnf"]!.hexId = "3,0";
    mixed.units["ax-panzer"]!.hexId = "4,0";
    mixed.units["ax-panzer"]!.ammo = 0;
    mixed.units["ax-brescia"]!.hexId = "4,0";
    defaultCombatResolver.resolveCloseAssault(mixed, tables, ["cw-rnf"], "4,0");
    expect(mixed.events.some((e) => e.type === "close_assault_roll")).toBe(true);
    expect(
      mixed.events.some(
        (e) => e.type === "unit_surrendered" && e.payload.unitId === "ax-panzer",
      ),
    ).toBe(false);

    const allDry = combatReady();
    allDry.units["cw-rnf"]!.hexId = "3,0";
    allDry.units["ax-panzer"]!.hexId = "4,0";
    allDry.units["ax-panzer"]!.ammo = 0;
    allDry.units["ax-brescia"]!.hexId = "4,0";
    allDry.units["ax-brescia"]!.ammo = 0;
    defaultCombatResolver.resolveCloseAssault(allDry, tables, ["cw-rnf"], "4,0");
    expect(allDry.units["ax-panzer"]!.toe).toBe(0);
    expect(allDry.units["ax-brescia"]!.toe).toBe(0);
    expect(allDry.events.some((e) => e.type === "close_assault_roll")).toBe(false);
    const surrender = allDry.events.find((e) => e.type === "close_assault_surrender");
    expect(surrender?.payload.reason).toBe("all_out_of_ammo");
  });

  it("defends at strength 0 when every defender is pinned [15.56]", () => {
    const tables = getTables();
    const state = combatReady();
    state.units["cw-rnf"]!.hexId = "3,0";
    state.units["ax-panzer"]!.hexId = "4,0";
    state.units["ax-panzer"]!.pinned = true;
    state.units["ax-brescia"]!.hexId = "5,1";
    state.units["ax-guns"]!.hexId = "5,1";
    defaultCombatResolver.resolveCloseAssault(state, tables, ["cw-rnf"], "4,0");
    const roll = state.events.find((e) => e.type === "close_assault_roll");
    expect(roll?.payload.defPts).toBe(0);
    expect(roll?.payload.defRaw).toBe(0);
  });

  it("will not retreat into an enemy ZOC unless a friendly combat unit is already there [10.23] [10.26]", () => {
    const tables = getTables();
    const blocked = cloneState(fresh());
    blocked.units["ax-panzer"]!.hexId = "3,0";
    blocked.units["ax-brescia"]!.hexId = "5,0";
    blocked.units["ax-guns"]!.hexId = "5,0";
    blocked.units["cw-rnf"]!.hexId = "2,1";
    blocked.units["cw-hussars"]!.hexId = "4,-1";
    blocked.units["cw-guns"]!.hexId = "1,-1";
    const stopped = retreatUnitsAfterAssault(blocked, tables, [blocked.units["ax-panzer"]!], 1, "5,0");
    expect(stopped.results[0]?.shortfall).toBe(1);
    expect(blocked.units["ax-panzer"]!.hexId).toBe("3,0");

    const open = cloneState(fresh());
    open.units["ax-panzer"]!.hexId = "3,0";
    open.units["ax-brescia"]!.hexId = "2,0";
    open.units["ax-guns"]!.hexId = "5,0";
    open.units["cw-rnf"]!.hexId = "2,1";
    open.units["cw-hussars"]!.hexId = "4,-1";
    open.units["cw-guns"]!.hexId = "1,-1";
    const moved = retreatUnitsAfterAssault(open, tables, [open.units["ax-panzer"]!], 1, "5,0");
    expect(moved.results[0]?.shortfall).toBe(0);
    expect(open.units["ax-panzer"]!.hexId).toBe("2,0");
  });

  it("charges the retreat shortfall only to the units that could not finish [15.82]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    const brescia = state.units["ax-brescia"]!;
    const panzer = state.units["ax-panzer"]!;
    brescia.hexId = "3,0";
    panzer.hexId = "3,0";
    brescia.cpaSpent = 12;
    state.units["cw-rnf"]!.hexId = "0,0";
    state.units["cw-hussars"]!.hexId = "0,1";
    state.units["cw-guns"]!.hexId = "1,1";
    const retreat = retreatUnitsAfterAssault(state, tables, [brescia, panzer], 1, "2,0");
    const infantry = retreat.results.find((r) => r.unitId === "ax-brescia");
    const armor = retreat.results.find((r) => r.unitId === "ax-panzer");
    expect(infantry?.shortfall).toBe(1);
    expect(brescia.hexId).toBe("3,0");
    expect(armor?.shortfall).toBe(0);
    expect(panzer.hexId).not.toBe("3,0");
    expect(retreatShortfallRaw(40, 1, false)).toBe(4);
    expect(retreatShortfallRaw(40, 0, false)).toBe(0);

    let found = false;
    for (let seed = 1; seed <= 40 && !found; seed += 1) {
      const fight = combatReady(seed);
      fight.units["cw-rnf"]!.hexId = "2,0";
      fight.units["ax-brescia"]!.hexId = "3,0";
      fight.units["ax-brescia"]!.cpaSpent = 12;
      fight.units["ax-panzer"]!.hexId = "3,0";
      fight.units["ax-guns"]!.hexId = "5,0";
      fight.units["cw-hussars"]!.hexId = "0,1";
      fight.units["cw-guns"]!.hexId = "0,1";
      try {
        defaultCombatResolver.resolveCloseAssault(fight, tables, ["cw-rnf"], "3,0");
      } catch {
        // A unit already at its voluntary CPA cap can still have taken the retreat loss.
      }
      const roll = fight.events.find((e) => e.type === "close_assault_roll");
      const cell = roll?.payload.defCell as { defRetreat?: number } | undefined;
      const retreatHexes = cell?.defRetreat ?? 0;
      if (!roll || retreatHexes <= 0) continue;
      if (fight.units["ax-brescia"]!.hexId !== "3,0") continue;
      if (fight.units["ax-panzer"]!.hexId === "3,0") continue;
      const failed = fight.events.filter(
        (e) => e.type === "toe_loss" && e.payload.cause === "retreat_failure",
      );
      if (failed.length === 0) continue;
      expect(failed.every((e) => e.payload.unitId === "ax-brescia")).toBe(true);
      found = true;
    }
    expect(found).toBe(true);
  });

  it("needs one guard for a stationary camp and one per five only while moving [28.17]", () => {
    const tables = getTables();
    const standing = cloneState(fresh());
    const camp = addPrisoners(standing, tables, "commonwealth", "axis", "0,0", 20);
    expect(camp).not.toBeNull();
    camp!.guards = 1;
    camp!.moving = false;
    resolvePrisonerGuards(standing, tables);
    expect(camp!.escaped).toBe(false);
    expect(camp!.points).toBe(20);

    const marching = cloneState(fresh());
    const column = addPrisoners(marching, tables, "commonwealth", "axis", "0,0", 20);
    column!.guards = 1;
    column!.moving = true;
    resolvePrisonerGuards(marching, tables);
    expect(column!.points).toBe(5);
    expect(Object.values(marching.prisoners).some((p) => p.escaped && p.points === 15)).toBe(true);
  });

  it("applies captured stores once and recaptured ammo without a second stores cut [51.16] [50.16]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    const dump = state.dumps["ax-city-dump"]!;
    dump.stores = 100;
    dump.ammo = 30;
    dump.fuel = 70;
    dump.water = 40;
    captureDumpsInHex(state, tables, "5,0", "commonwealth");
    expect(dump.faction).toBe("commonwealth");
    expect(dump.stores).toBe(50);
    expect(dump.ammo).toBe(10);
    expect(dump.fuel).toBe(70);
    expect(dump.water).toBe(40);
    captureDumpsInHex(state, tables, "5,0", "axis");
    expect(dump.faction).toBe("axis");
    expect(dump.stores).toBe(50);
    expect(dump.ammo).toBe(4);
    expect(dump.fuel).toBe(70);
  });

  it("captures a dump on a hex the unit passes through", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    state.phase = "movement_a";
    state.playerA = "commonwealth";
    state.activeFaction = "commonwealth";
    state.dumps["ax-way-dump"] = {
      id: "ax-way-dump",
      hexId: "2,0",
      faction: "axis",
      originalFaction: "axis",
      justCapturedBy: null,
      justCapturedGameTurn: -1,
      demolitionGameTurn: -1,
      storageType: "dump",
      fuel: 10,
      water: 10,
      stores: 40,
      ammo: 9,
    };
    const next = applyOrders(state, "commonwealth", [
      { type: "move_unit", unitId: "cw-hussars", path: ["1,0", "2,0", "3,0"] },
    ]);
    expect(next.units["cw-hussars"]!.hexId).toBe("3,0");
    expect(next.dumps["ax-way-dump"]!.faction).toBe("commonwealth");
    expect(next.dumps["ax-way-dump"]!.stores).toBe(20);
  });

  it("limits demolition to one attempt, two extra thirds, and the printed capture and distance modifiers [54.14] [54.17]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    state.phase = "organization";
    const rejected = validateOrders(
      state,
      "commonwealth",
      [{ type: "blow_dump", unitId: "cw-rnf", dumpId: "cw-oasis-dump", extraThirds: 3 }],
      tables,
    );
    expect(rejected.ok).toBe(false);

    const dump = state.dumps["cw-oasis-dump"]!;
    dump.justCapturedBy = "commonwealth";
    dump.justCapturedGameTurn = state.gameTurn;
    blowDump(state, tables, state.units["cw-rnf"]!, dump, 0);
    const blown = state.events.find((e) => e.type === "dump_blown");
    expect(blown?.payload.justCaptured).toBe(true);
    expect(() => blowDump(state, tables, state.units["cw-rnf"]!, dump, 0)).toThrow(/already demolished/i);

    const far = cloneState(fresh());
    for (const unit of Object.values(far.units)) {
      if (unit.faction === "axis") unit.toe = 0;
    }
    blowDump(far, tables, far.units["cw-rnf"]!, far.dumps["cw-oasis-dump"]!, 0);
    const farEvent = far.events.find((e) => e.type === "dump_blown");
    expect(farEvent?.payload.justCaptured).toBe(false);
    expect(farEvent?.payload.enemyFar).toBe(true);
  });

  it("blocks only mechanized and tank-type assaults for lack of fuel and shifts two columns [49.4]", () => {
    const tables = getTables();
    expect(tables.attrition.fuel.motorizedInfantryWithoutFuelMayNotCloseAssault).toBe(false);
    expect(tables.attrition.fuel.defendingArmorWithoutFuelColumnShift).toBe(2);

    const armor = combatReady();
    armor.units["cw-hussars"]!.hexId = "3,0";
    armor.units["cw-hussars"]!.fuel = 0;
    armor.units["ax-panzer"]!.hexId = "4,0";
    expect(() => defaultCombatResolver.resolveCloseAssault(armor, tables, ["cw-hussars"], "4,0")).toThrow(
      /fuel/,
    );

    const guns = combatReady();
    guns.units["cw-guns"]!.hexId = "3,0";
    guns.units["cw-guns"]!.fuel = 0;
    guns.units["ax-brescia"]!.hexId = "4,0";
    guns.units["ax-panzer"]!.hexId = "5,1";
    expect(() => defaultCombatResolver.resolveCloseAssault(guns, tables, ["cw-guns"], "4,0")).not.toThrow();

    const infantry = combatReady();
    infantry.units["cw-rnf"]!.hexId = "3,0";
    infantry.units["cw-rnf"]!.motorized = true;
    infantry.units["cw-rnf"]!.fuel = 0;
    infantry.units["ax-brescia"]!.hexId = "4,0";
    infantry.units["ax-panzer"]!.hexId = "5,1";
    expect(() => defaultCombatResolver.resolveCloseAssault(infantry, tables, ["cw-rnf"], "4,0")).not.toThrow();

    const fueled = combatReady();
    fueled.units["cw-rnf"]!.hexId = "3,0";
    fueled.units["ax-panzer"]!.hexId = "4,0";
    fueled.units["ax-brescia"]!.hexId = "5,1";
    fueled.units["ax-guns"]!.hexId = "5,1";
    const dry = cloneState(fueled);
    dry.units["ax-panzer"]!.fuel = 0;
    defaultCombatResolver.resolveCloseAssault(fueled, tables, ["cw-rnf"], "4,0");
    defaultCombatResolver.resolveCloseAssault(dry, tables, ["cw-rnf"], "4,0");
    const fueledDiff = Number(fueled.events.find((e) => e.type === "close_assault_roll")?.payload.differential);
    const dryDiff = Number(dry.events.find((e) => e.type === "close_assault_roll")?.payload.differential);
    expect(dryDiff - fueledDiff).toBe(2);
  });

  it("removes stores attrition from infantry only, as a percentage of the hex total [51.22]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    const inf = state.units["cw-rnf"]!;
    const recon = state.units["cw-hussars"]!;
    const guns = state.units["cw-guns"]!;
    inf.hexId = "1,0";
    recon.hexId = "1,0";
    guns.hexId = "1,0";
    recon.kind = "recon";
    inf.toe = 40;
    recon.toe = 60;
    guns.toe = 10;
    inf.turnsWithoutStores = 1;
    recon.turnsWithoutStores = 1;
    guns.turnsWithoutStores = 1;
    inf.storesReceivedThisTurn = false;
    recon.storesReceivedThisTurn = false;
    guns.storesReceivedThisTurn = false;
    state.units["ax-brescia"]!.storesReceivedThisTurn = true;
    state.units["ax-panzer"]!.storesReceivedThisTurn = true;
    state.units["ax-guns"]!.storesReceivedThisTurn = true;
    applyStoresShortage(state, tables);
    expect(inf.toe).toBe(38);
    expect(recon.toe).toBe(60);
    expect(guns.toe).toBe(10);
  });

  it("clears attacker pins at the end of the combat segment [12.44]", () => {
    let state = fresh();
    state.phase = "movement_a";
    state.playerA = "commonwealth";
    state.units["cw-rnf"]!.pinned = true;
    state = stepOpStage(state);
    expect(state.phase).toBe("combat_a");
    expect(state.units["cw-rnf"]!.pinned).toBe(true);
    state = stepOpStage(state);
    expect(state.phase).toBe("trucks_a");
    expect(state.units["cw-rnf"]!.pinned).toBe(false);
  });

  it("blocks another poison attempt after a failure in the same Op-Stage [52.16]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    const unit = state.units["cw-rnf"]!;
    unit.hexId = "3,0";
    poisonWell(state, tables, unit);
    if (!state.hexes["3,0"]!.wellPoisoned) {
      expect(state.hexes["3,0"]!.poisonFailedThisStage).toBe(true);
    }
    expect(() => poisonWell(state, tables, unit)).toThrow(/Op-Stage|already poisoned/i);
    state.phase = "trucks_b";
    state.playerB = "axis";
    const ended = stepOpStage(state);
    expect(ended.phase).toBe("opstage_end");
    expect(ended.hexes["3,0"]!.poisonFailedThisStage).toBe(false);
  });

  it("enforces dump capacity when a truck unloads [54.12]", () => {
    const state = cloneState(fresh());
    state.phase = "organization";
    state.dumps["cw-oasis-dump"]!.water = 1000;
    expect(() =>
      applyOrders(state, "commonwealth", [
        {
          type: "unload_truck",
          truckId: "cw-trucks-1",
          to: { kind: "dump", id: "cw-oasis-dump" },
          commodity: "water",
          amount: 1,
        },
      ]),
    ).toThrow(/capacity/i);
  });

  it("charges an engaged unit 4 CP to break off [8.66]", () => {
    const state = cloneState(fresh());
    state.phase = "movement_a";
    state.playerA = "commonwealth";
    state.activeFaction = "commonwealth";
    state.units["cw-rnf"]!.engaged = true;
    const next = applyOrders(state, "commonwealth", [
      { type: "move_unit", unitId: "cw-rnf", path: ["0,0", "1,0"] },
    ]);
    expect(next.units["cw-rnf"]!.cpaSpent).toBe(5);
    expect(next.units["cw-rnf"]!.engaged).toBe(false);
    expect(next.events.some((e) => e.type === "cpa_spent" && e.payload.reason === "break_off")).toBe(true);
  });

  it("caps a hex at 40 prisoners, moves them three hexes, and rejoins nearby escapees [28.12] [28.14] [28.24]", () => {
    const tables = getTables();
    const capped = cloneState(fresh());
    addPrisoners(capped, tables, "commonwealth", "axis", "0,0", 45);
    for (const pool of Object.values(capped.prisoners)) {
      expect(pool.points).toBeLessThanOrEqual(40);
    }
    expect(Object.values(capped.prisoners).reduce((sum, p) => sum + p.points, 0)).toBe(45);

    const moved = cloneState(fresh());
    for (const unit of Object.values(moved.units)) {
      if (unit.faction === "axis" && unit.id !== "ax-brescia") unit.toe = 0;
    }
    moved.hexes["5,0"]!.terrain = "clear";
    moved.hexes["5,0"]!.well = "none";
    moved.units["ax-brescia"]!.hexId = "3,0";
    surrenderUnits(moved, tables, [moved.units["ax-brescia"]!], "commonwealth");
    const pool = Object.values(moved.prisoners).find((p) => !p.escaped);
    const movedEvents = moved.events.filter((e) => e.type === "prisoners_moved");
    expect(pool?.hexId).toBe("0,0");
    expect(pool?.points).toBe(6);
    expect(movedEvents.length).toBe(tables.prisoners.freeMoveHexesOnCapture);
    expect(tables.prisoners.freeMoveHexesOnCapture).toBe(3);

    const escape = cloneState(fresh());
    const refugees = addPrisoners(escape, tables, "axis", "commonwealth", "1,0", 4);
    refugees!.escaped = true;
    resolveEscapeeRejoin(escape, tables);
    expect(escape.prisoners[refugees!.id]).toBeUndefined();
    expect(escape.replacementsDue[0]?.faction).toBe("commonwealth");
    expect(escape.replacementsDue[0]?.points).toBe(4);
    expect(escape.replacementsDue[0]?.availableGameTurn).toBe(escape.gameTurn + 4);
  });

  it("awards 3 RP when a surrender empties the hex and counts captured raw, not TOE [6.24] [15.86]", () => {
    const tables = getTables();
    const state = combatReady();
    state.units["cw-rnf"]!.hexId = "3,0";
    state.units["cw-rnf"]!.cohesion = 0;
    state.units["ax-panzer"]!.hexId = "4,0";
    state.units["ax-panzer"]!.cohesion = -17;
    state.units["ax-brescia"]!.hexId = "5,1";
    state.units["ax-guns"]!.hexId = "5,1";
    defaultCombatResolver.resolveCloseAssault(state, tables, ["cw-rnf"], "4,0");
    expect(state.units["cw-rnf"]!.cohesion).toBe(3);
    expect(state.events.some((e) => e.type === "assault_hex_vacated")).toBe(true);
    expect(
      attributeCapturedRaw(
        [
          { rating: 2, infantry: true },
          { rating: 2, infantry: true },
          { rating: 2, infantry: false },
        ],
        4,
      ),
    ).toEqual({ infantryToe: 2, otherToe: 0 });
  });

  it("adds Rommel's morale only when his hex is stacked with the Axis unit [17.28]", () => {
    const tables = getTables();
    const base = cloneState(fresh());
    const panzer = base.units["ax-panzer"]!;
    panzer.cohesion = 8;
    panzer.morale = 3;
    const stacked = cloneState(base);
    stacked.rommelHexId = panzer.hexId;
    stacked.rommelOnMaps = true;
    const absent = cloneState(base);
    absent.rommelOnMaps = true;
    absent.rommelHexId = null;
    const withRommel = resolveSideMorale(stacked, tables, [stacked.units["ax-panzer"]!], 20, 20);
    const mapsOnly = resolveSideMorale(absent, tables, [absent.units["ax-panzer"]!], 20, 20);
    expect(withRommel.rommelBonus).toBe(1);
    expect(withRommel.adjusted).toBe(mapsOnly.adjusted + 1);
    expect(mapsOnly.rommelBonus).toBe(0);
  });

  it("lists poison, sweeten, demolition, and guard orders and loads older saves", () => {
    let state = fresh();
    state = stepOpStage(state);
    while (state.phase !== "organization") state = stepOpStage(state);
    const actions = legalActions(state, "commonwealth");
    expect(actions.orderTypes).toEqual(expect.arrayContaining(["poison_well", "sweeten_well", "blow_dump", "assign_guards"]));
    expect(actions.actions.some((a) => a.order.type === "blow_dump")).toBe(true);

    const saved = JSON.parse(serializeState(fresh())) as Record<string, unknown>;
    const units = saved.units as Record<string, Record<string, unknown>>;
    const hexes = saved.hexes as Record<string, Record<string, unknown>>;
    const dumps = saved.dumps as Record<string, Record<string, unknown>>;
    delete units["cw-rnf"]!.engaged;
    delete hexes["0,0"]!.wellDepleted;
    delete hexes["0,0"]!.wellPoisoned;
    delete hexes["0,0"]!.poisonFailedThisStage;
    delete dumps["cw-oasis-dump"]!.originalFaction;
    delete saved.prisoners;
    delete saved.capturedEquipment;
    delete saved.replacementsDue;
    const loaded = deserializeState(JSON.stringify(saved));
    expect(loaded.units["cw-rnf"]!.engaged).toBe(false);
    expect(loaded.hexes["0,0"]!.wellDepleted).toBe(false);
    expect(loaded.hexes["0,0"]!.wellPoisoned).toBe(false);
    expect(loaded.dumps["cw-oasis-dump"]!.originalFaction).toBe("commonwealth");
    expect(loaded.prisoners).toEqual({});
    expect(loaded.capturedEquipment).toEqual({ commonwealth: 0, axis: 0 });
    expect(loaded.replacementsDue).toEqual([]);
  });
});
