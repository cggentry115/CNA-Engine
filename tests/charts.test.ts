import { describe, expect, it } from "vitest";
import { getTables } from "../src/index.js";
import {
  axisInitiativeRating,
  commonwealthInitiativeRating,
  lookupAntiArmor,
  lookupBarrage,
  lookupCloseAssault,
  lookupWeather,
} from "../src/combat/charts.js";

describe("verified chart lookups", () => {
  it("reads Close Assault [15.79] sequential losses, including the +3 / 34 example and defender +4 / 10% errata", () => {
    const tables = getTables();
    const example = lookupCloseAssault(tables.closeAssault, 3, "34", 7);
    expect(example.attLossPct).toBe(5);
    const def = lookupCloseAssault(tables.closeAssault, 4, "34", 7);
    expect(def.defLossPct).toBe(10);
    expect(lookupCloseAssault(tables.closeAssault, 4, "45", 9).defLossPct).toBe(10);
    expect(lookupCloseAssault(tables.closeAssault, 4, "46", 10).defLossPct).toBe(5);
    expect(lookupCloseAssault(tables.closeAssault, -11, "11", 2).attLossPct).toBe(50);
  });

  it("reads Barrage [12.6] by target class and sequential key", () => {
    const tables = getTables();
    expect(lookupBarrage(tables.barrage, 2, "infantry", "54").result.pin).toBe(true);
    expect(lookupBarrage(tables.barrage, 2, "infantry", "66").result.toeLoss).toBe(0);
    expect(lookupBarrage(tables.barrage, 6, "infantry", "66").result.toeLoss).toBe(1);
    expect(lookupBarrage(tables.barrage, 12, "gun", "65").result.toeLoss).toBe(2);
    expect(lookupBarrage(tables.barrage, 4, "truck", "65").result.truckLoss).toBe(1);
  });

  it("reads Anti-Armor [14.6], including the [14.23] roll-35 / 7-damage example", () => {
    const tables = getTables();
    const example = lookupAntiArmor(tables.antiArmor, 50, 5, "35", false, 0);
    expect(example.damage).toBe(7);
    const rough = lookupAntiArmor(tables.antiArmor, 90, 9, "35", false, -1);
    expect(rough.column).toBe("8");
    const zeroStar = lookupAntiArmor(tables.antiArmor, 4, 0, "51", false, 0);
    expect(zeroStar.column).toBe("0*");
    expect(zeroStar.damage).toBe(1);
  });

  it("reads Weather [29.61] by season and sequential roll, and Initiative [7.2] by Game-Turn", () => {
    const tables = getTables();
    expect(lookupWeather(tables.weather, 1, "43").kind).toBe("hot");
    expect(lookupWeather(tables.weather, 32, "36").kind).toBe("hot");
    expect(lookupWeather(tables.weather, 32, "35").kind).toBe("normal");
    expect(lookupWeather(tables.weather, 40, "53").kind).toBe("rain");
    expect(commonwealthInitiativeRating(tables.initiative, 32)).toBe(3);
    expect(commonwealthInitiativeRating(tables.initiative, 43)).toBe(4);
    expect(axisInitiativeRating(tables.initiative, true, false)).toBe(3);
    expect(axisInitiativeRating(tables.initiative, true, true)).toBe(6);
    expect(axisInitiativeRating(tables.initiative, false, false)).toBe(1);
  });
});
