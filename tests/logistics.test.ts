import { describe, expect, it } from "vitest";
import { applyOrders, getTables } from "../src/index.js";
import {
  fuelForMovement,
  pastaWaterNeed,
  storesNeed,
  waterNeed,
} from "../src/logistics/consumption.js";
import {
  applyHotWeatherEvaporation,
  applyPerTurnEvaporation,
  evaporateAmount,
  evaporationRate,
} from "../src/logistics/evaporation.js";
import { applyPastaPenalty } from "../src/logistics/pasta.js";
import { consumeWaterForStage } from "../src/logistics/attrition.js";
import { cloneState } from "../src/core/clone.js";
import { fresh, stepUntil } from "./helpers.js";

describe("logistics math", () => {
  it("computes stores, water, pasta, and fuel from tables", () => {
    const state = fresh();
    const tables = getTables();
    const inf = state.units["cw-rnf"]!;
    const armor = state.units["cw-hussars"]!;
    const italian = state.units["ax-brescia"]!;
    expect(storesNeed(inf, tables)).toBe(inf.toe * tables.consumption.stores.perToePerGameTurn);
    expect(waterNeed(inf, state, tables)).toBe(tables.consumption.water.infantryBattalionPerOpStage);
    armor.cpaSpent = 6;
    expect(waterNeed(armor, state, tables)).toBe(
      armor.toe * tables.consumption.water.vehicleToeIfSpentCpa,
    );
    state.weather.hot = true;
    expect(waterNeed(inf, state, tables)).toBe(
      tables.consumption.water.infantryBattalionPerOpStage *
        tables.consumption.water.hotWeatherMultiplier,
    );
    expect(pastaWaterNeed(italian, tables)).toBe(tables.pasta.extraWaterWhenReceivingStores);
    expect(pastaWaterNeed(inf, tables)).toBe(0);
    expect(fuelForMovement(armor, 12, tables)).toBe(
      armor.toe * armor.fuelUse * Math.ceil(12 / tables.movement.fuelCpGroupSize),
    );
  });

  it("evaporates by storage type, rounds down, and uses the Commonwealth early-war rate", () => {
    const tables = getTables();
    expect(evaporateAmount(75, 0.09)).toBe(6);
    expect(evaporateAmount(100, 0.06)).toBe(6);
    const state = fresh();
    const cwRate = evaporationRate(tables, "commonwealth", state.date, "dump", "per_turn");
    const axRate = evaporationRate(tables, "axis", state.date, "dump", "per_turn");
    expect(cwRate).toBe(0.09);
    expect(axRate).toBe(0.06);
    const drumRate = evaporationRate(tables, "axis", state.date, "drum", "per_turn");
    expect(drumRate).toBe(0.06);
    const before = state.dumps["cw-oasis-dump"]!.fuel;
    applyPerTurnEvaporation(state, tables);
    const loss = evaporateAmount(before, cwRate);
    expect(state.dumps["cw-oasis-dump"]!.fuel).toBe(before - loss);
  });

  it("applies extra hot-weather evaporation to dumps but not unit tanks", () => {
    const tables = getTables();
    const state = fresh();
    state.weather = { current: "hot", hot: true };
    const dumpBefore = state.dumps["ax-city-dump"]!.fuel;
    const tankBefore = state.units["cw-hussars"]!.fuel;
    applyHotWeatherEvaporation(state, tables);
    const dumpLoss = evaporateAmount(dumpBefore, 0.05);
    expect(state.dumps["ax-city-dump"]!.fuel).toBe(dumpBefore - dumpLoss);
    expect(state.units["cw-hussars"]!.fuel).toBe(tankBefore);
  });

  it("applies the Italian pasta penalty when the extra water is unmet", () => {
    const tables = getTables();
    const state = fresh();
    const italian = state.units["ax-brescia"]!;
    italian.pastaReceivedThisTurn = false;
    italian.cohesion = -10;
    applyPastaPenalty(state, italian, tables);
    expect(italian.pastaPenaltyActive).toBe(true);
    expect(italian.cohesion).toBe(tables.pasta.disorganizedCohesionEquivalent);
    italian.pastaReceivedThisTurn = true;
    applyPastaPenalty(state, italian, tables);
    expect(italian.pastaPenaltyActive).toBe(false);
    expect(italian.cohesion).toBe(-10);
  });

  it("creates dumps, transfers supply, and loads trucks within capacity", () => {
    let state = fresh();
    state = stepUntil(state, "organization");
    state = applyOrders(state, "commonwealth", [
      { type: "create_dump", dumpId: "cw-fwd", hexId: "0,0", storageType: "jerry_can" },
      {
        type: "transfer_supply",
        from: { kind: "dump", id: "cw-oasis-dump" },
        to: { kind: "unit", id: "cw-rnf" },
        commodity: "ammo",
        amount: 2,
      },
      {
        type: "load_truck",
        truckId: "cw-trucks-1",
        from: { kind: "dump", id: "cw-oasis-dump" },
        commodity: "fuel",
        amount: 5,
      },
    ]);
    expect(state.dumps["cw-fwd"]?.storageType).toBe("jerry_can");
    expect(state.units["cw-rnf"]!.ammo).toBe(14);
    expect(state.trucks["cw-trucks-1"]!.cargoFuel).toBe(15);
  });

  it("records water shortage attrition after consecutive dry stages", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    const inf = state.units["cw-rnf"]!;
    inf.water = 0;
    inf.hexId = "0,1";
    inf.stagesWithoutWater = 1;
    inf.cpaSpent = 0;
    state.dumps["cw-oasis-dump"]!.hexId = "5,1";
    consumeWaterForStage(state, tables);
    expect(inf.wateredThisStage).toBe(false);
    expect(inf.toe).toBe(5);
  });
});
