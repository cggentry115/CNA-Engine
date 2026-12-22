import { describe, expect, it } from "vitest";
import { applyOrders, getTables } from "../src/index.js";
import { applyStoresShortage } from "../src/logistics/attrition.js";
import { captureDumpsInHex } from "../src/logistics/dumps.js";
import { drawWellWater } from "../src/logistics/wells.js";
import { cloneState } from "../src/core/clone.js";
import { fresh, stepUntil } from "./helpers.js";

describe("supply and logistics edge cases", () => {
  it("draws unlimited water in an oasis and records village/bir yields from [52.7]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    const inf = state.units["cw-rnf"]!;
    inf.water = 0;
    const oasis = drawWellWater(state, tables, inf);
    expect(oasis.die).toBeNull();
    expect(oasis.drawn).toBe(inf.waterCapacity);
    inf.hexId = "3,0";
    inf.water = 0;
    const village = drawWellWater(state, tables, inf);
    expect(village.die).toBeGreaterThanOrEqual(1);
    expect(Object.values(tables.wells.villageYieldByDie)).toContain(village.yield);
    expect(tables.wells.villageYieldByDie["1"]).toBe(100);
    expect(tables.wells.birYieldByDie["6"]).toBe(400);
    expect(tables.wells.depleteOnSecondDie).toBe(1);
  });

  it("applies progressive infantry stores attrition every two dry turns [51.22]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    const inf = state.units["cw-rnf"]!;
    inf.storesReceivedThisTurn = false;
    inf.turnsWithoutStores = 1;
    inf.toe = 50;
    applyStoresShortage(state, tables);
    expect(inf.turnsWithoutStores).toBe(2);
    expect(inf.toe).toBe(49);
    inf.storesReceivedThisTurn = false;
    applyStoresShortage(state, tables);
    expect(inf.turnsWithoutStores).toBe(3);
    expect(inf.toe).toBe(49);
    inf.storesReceivedThisTurn = false;
    applyStoresShortage(state, tables);
    expect(inf.turnsWithoutStores).toBe(4);
    expect(inf.toe).toBe(47);
  });

  it("captures a dump and keeps half the stores and one-third of the ammo [51.16] [50.16]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    const dump = state.dumps["ax-city-dump"]!;
    dump.stores = 50;
    dump.ammo = 30;
    captureDumpsInHex(state, tables, "5,0", "commonwealth");
    expect(dump.faction).toBe("commonwealth");
    expect(dump.stores).toBe(25);
    expect(dump.ammo).toBe(10);
  });

  it("lets a unit blow a dump from the official demolition table [54.14] [54.17]", () => {
    let state = fresh();
    state = stepUntil(state, "organization");
    const before = state.dumps["cw-oasis-dump"]!.fuel;
    state = applyOrders(state, "commonwealth", [
      { type: "blow_dump", unitId: "cw-rnf", dumpId: "cw-oasis-dump" },
    ]);
    expect(state.dumps["cw-oasis-dump"]!.fuel).toBeLessThanOrEqual(before);
    expect(state.events.some((e) => e.type === "dump_blown")).toBe(true);
    expect(getTables().dumps.demolitionPercentByModifiedDie["-1"]).toBe(0);
    expect(getTables().dumps.demolitionPercentByModifiedDie["7"]).toBe(100);
  });
});
