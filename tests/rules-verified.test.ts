import { describe, expect, it } from "vitest";
import { actualFromRaw, actualPoints, createGame, getTables } from "../src/index.js";
import { fuelForMovement, pastaWaterNeed, storesNeed, waterNeed } from "../src/logistics/consumption.js";
import { evaporateAmount, evaporationRate } from "../src/logistics/evaporation.js";
import { applyPastaPenalty } from "../src/logistics/pasta.js";
import { spendCp } from "../src/core/cpa.js";
import { stepCost } from "../src/map/movement.js";
import { cloneState } from "../src/core/clone.js";
import { fresh } from "./helpers.js";

describe("verified rulebook calculations", () => {
  it("computes Actual Strength from [11.32] and [11.33]", () => {
    expect(actualFromRaw(108)).toBe(11);
    expect(actualFromRaw(4)).toBe(0);
    expect(actualFromRaw(5)).toBe(1);
    expect(actualPoints(9, 3)).toBe(3);
    expect(actualPoints(18, 3)).toBe(5);
  });

  it("charges fuel from the [49.13] example: rate 4, 12 CP, 1 TOE = 12 Fuel", () => {
    const tables = getTables();
    const state = fresh();
    const armor = { ...state.units["cw-hussars"]!, toe: 1, fuelUse: 4, motorized: true, kind: "armor" as const };
    expect(fuelForMovement(armor, 12, tables)).toBe(12);
    expect(fuelForMovement(armor, 5, tables)).toBe(4);
    expect(fuelForMovement(armor, 6, tables)).toBe(8);
    const recce = { ...armor, kind: "recon" as const, fuelUse: 9 };
    expect(fuelForMovement(recce, 12, tables)).toBe(3);
  });

  it("uses official stores and water rates, including hot-weather doubling [29.35]", () => {
    const tables = getTables();
    const state = fresh();
    const inf = state.units["cw-rnf"]!;
    const armor = state.units["cw-hussars"]!;
    expect(storesNeed(inf, tables)).toBe(inf.toe * 4);
    expect(storesNeed(inf, tables, true)).toBe(inf.toe * 2);
    expect(waterNeed(inf, state, tables)).toBe(1);
    armor.cpaSpent = 1;
    expect(waterNeed(armor, state, tables)).toBe(armor.toe);
    state.weather.hot = true;
    expect(waterNeed(inf, state, tables)).toBe(2);
    expect(waterNeed(armor, state, tables)).toBe(armor.toe * 2);
  });

  it("evaporates 6% / 9% / extra hot 5%, rounding down [49.3] [29.34]", () => {
    const tables = getTables();
    expect(evaporateAmount(100, 0.06)).toBe(6);
    expect(evaporateAmount(75, 0.09)).toBe(6);
    expect(evaporateAmount(75, 0.06)).toBe(4);
    const state = fresh();
    expect(evaporationRate(tables, "commonwealth", { year: 1941, month: 3, week: 3 }, "dump", "per_turn")).toBe(0.09);
    expect(evaporationRate(tables, "axis", { year: 1941, month: 3, week: 3 }, "dump", "per_turn")).toBe(0.06);
    expect(evaporationRate(tables, "axis", { year: 1941, month: 9, week: 1 }, "dump", "per_turn")).toBe(0.06);
    expect(evaporationRate(tables, "commonwealth", { year: 1941, month: 9, week: 1 }, "dump", "per_turn")).toBe(0.06);
    expect(evaporationRate(tables, "commonwealth", state.date, "unit_tank", "hot")).toBe(0);
    expect(evaporationRate(tables, "commonwealth", state.date, "dump", "hot")).toBe(0.05);
  });

  it("applies the Italian pasta rule only to battalions [52.6]", () => {
    const tables = getTables();
    const state = fresh();
    const italian = state.units["ax-brescia"]!;
    expect(pastaWaterNeed(italian, tables)).toBe(1);
    const company = { ...italian, size: "company" as const };
    expect(pastaWaterNeed(company, tables)).toBe(0);
    italian.pastaReceivedThisTurn = false;
    italian.cohesion = -10;
    applyPastaPenalty(state, italian, tables);
    expect(italian.cohesion).toBe(-26);
  });

  it("charges 1 DP per CP over CPA [6.21] and blocks non-motorized units past 150% [8.17]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    const inf = state.units["cw-rnf"]!;
    inf.cpa = 8;
    inf.motorized = false;
    inf.wateredThisStage = true;
    inf.pastaPenaltyActive = false;
    inf.halfRation = false;
    spendCp(state, inf, 8, tables, "move");
    expect(inf.cohesion).toBe(0);
    spendCp(state, inf, 2, tables, "move");
    expect(inf.cohesion).toBe(-2);
    expect(() => spendCp(state, inf, 3, tables, "move")).toThrow(/150%/);
  });

  it("charges 1/2 CP for motorized road movement [8.31]", () => {
    const tables = getTables();
    const state = fresh();
    expect(stepCost(state, tables, "1,0", "2,0", true)).toBe(0.5);
  });

  it("loads Operation Brevity with verified OOB names and GT32", () => {
    const state = createGame("operation-brevity", 1);
    expect(state.gameTurn).toBe(32);
    expect(state.opStage).toBe(1);
    expect(state.date.year).toBe(1941);
    expect(state.date.month).toBe(5);
    expect(state.units["cw-2rtr"]?.name).toBe("2 RTR");
    expect(state.units["cw-2rtr"]?.hexId).toBe("C3521");
    expect(state.units["cw-3cldgds"]?.hexId).toBe("C3723");
    expect(state.units["cw-8fa"]?.hexId).toBe("C3824");
    expect(state.units["ax-ii62"]?.hexId).toBe("Bardia");
    expect(state.units["ax-i8pz"]?.cohesion).toBe(-11);
    expect(state.units["ax-ii62"]?.nationality).toBe("italian");
  });
});
