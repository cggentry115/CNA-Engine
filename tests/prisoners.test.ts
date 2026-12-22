import { describe, expect, it } from "vitest";
import { getTables } from "../src/index.js";
import { addPrisoners, consumePrisonerStores, prisonerStoresNeed, surrenderUnits } from "../src/logistics/prisoners.js";
import { cloneState } from "../src/core/clone.js";
import { fresh } from "./helpers.js";

describe("prisoner capture and logistics", () => {
  it("uses the official [15.89] capture percentages", () => {
    const tables = getTables();
    expect(tables.prisoners.capturePercentByDie["1"]).toBe(10);
    expect(tables.prisoners.capturePercentByDie["2"]).toBe(25);
    expect(tables.prisoners.capturePercentByDie["3"]).toBe(33);
    expect(tables.prisoners.capturePercentByDie["4"]).toBe(50);
    expect(tables.prisoners.capturePercentByDie["5"]).toBe(50);
    expect(tables.prisoners.capturePercentByDie["6"]).toBe(75);
  });

  it("turns surrendered infantry TOE into prisoner points [28.11]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    const unit = state.units["ax-brescia"]!;
    const toe = unit.toe;
    surrenderUnits(state, tables, [unit], "commonwealth");
    expect(unit.toe).toBe(0);
    const pool = Object.values(state.prisoners)[0];
    expect(pool?.points).toBe(toe);
    expect(pool?.captor).toBe("commonwealth");
  });

  it("charges one Stores Point per five prisoners each Op-Stage [28.15] [51.12]", () => {
    const tables = getTables();
    expect(prisonerStoresNeed(1, tables)).toBe(1);
    expect(prisonerStoresNeed(5, tables)).toBe(1);
    expect(prisonerStoresNeed(6, tables)).toBe(2);
    const state = cloneState(fresh());
    addPrisoners(state, tables, "commonwealth", "axis", "0,0", 6);
    const before = state.dumps["cw-oasis-dump"]!.stores;
    consumePrisonerStores(state, tables);
    expect(state.dumps["cw-oasis-dump"]!.stores).toBe(before - 2);
  });

  it("does not invent prisoner water consumption", () => {
    const tables = getTables();
    expect(tables.prisoners.prisonerWaterPerOpStage).toBeNull();
    expect(tables.prisoners.prisonerWaterVerified).toBe(false);
  });
});
