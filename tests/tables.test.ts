import { describe, expect, it } from "vitest";
import { getTables, listUnverifiedTables } from "../src/index.js";
import { loadRuleTables } from "../src/data/tables.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("rule tables", () => {
  it("loads and validates every table", () => {
    const tables = getTables();
    expect(tables.manifest.id).toBe("cna-phase4-morale-prisoners-supply");
    expect(tables.terrain.hexTerrain.clear?.motCp).toBeGreaterThan(0);
    expect(tables.barrage.columns.length).toBeGreaterThan(0);
    expect(tables.closeAssault.columns["0"]?.attacker["34"]).toBeDefined();
  });

  it("marks chart-verified tables verified and leaves remaining gaps unverified", () => {
    const tables = getTables();
    expect(tables.evaporation.verified).toBe(true);
    expect(tables.pasta.verified).toBe(true);
    expect(tables.attrition.verified).toBe(true);
    expect(tables.terrain.verified).toBe(true);
    expect(tables.cpa.verified).toBe(true);
    expect(tables.stacking.verified).toBe(true);
    expect(tables.trucks.verified).toBe(true);
    expect(tables.weather.verified).toBe(true);
    expect(tables.initiative.verified).toBe(true);
    expect(tables.barrage.verified).toBe(true);
    expect(tables.antiArmor.verified).toBe(true);
    expect(tables.closeAssault.verified).toBe(true);
    const unverified = listUnverifiedTables(tables);
    expect(unverified).toContain("consumption");
    expect(unverified).toContain("movement");
    expect(unverified).toContain("dumps");
    expect(tables.morale.verified).toBe(true);
    expect(tables.prisoners.verified).toBe(true);
    expect(tables.wells.verified).toBe(true);
    expect(tables.dumps.verified).toBe(false);
    expect(tables.prisoners.prisonerWaterVerified).toBe(false);
    expect(unverified).not.toContain("terrain");
    expect(unverified).not.toContain("crt-barrage");
    expect(unverified).not.toContain("weather");
  });

  it("uses official evaporation, pasta, stores, and water numbers", () => {
    const tables = getTables();
    expect(tables.evaporation.perGameTurn.default.dump).toBe(0.06);
    expect(tables.evaporation.perGameTurn.commonwealthEarlyWar.rates.dump).toBe(0.09);
    expect(tables.evaporation.hotWeatherExtra.dump).toBe(0.05);
    expect(tables.evaporation.hotWeatherExtra.unit_tank).toBe(0);
    expect(tables.pasta.extraWaterWhenReceivingStores).toBe(1);
    expect(tables.pasta.appliesToUnitSizes).toEqual(["battalion"]);
    expect(tables.pasta.disorganizeIfCohesionAtOrWorse).toBe(-10);
    expect(tables.consumption.stores.perToePerGameTurn).toBe(4);
    expect(tables.consumption.stores.hqOrEngineerPerGameTurn).toBe(1);
    expect(tables.consumption.water.infantryBattalionPerOpStage).toBe(1);
    expect(tables.consumption.water.hotWeatherMultiplier).toBe(2);
    expect(tables.consumption.fuel.truckFuelPerPointPerCpGroup).toBe(1);
    expect(tables.cpa.costs.phasingCombat).toBe(5);
    expect(tables.cpa.costs.nonPhasingCombat).toBe(3);
    expect(tables.cpa.costs.drawWater).toBe(1);
    expect(tables.terrain.road.motCp).toBe(0.5);
    expect(tables.terrain.track.halvesHexCost).toBe(true);
    expect(tables.trucks.types.light?.convoyCpa).toBe(40);
    expect(tables.trucks.types.medium?.convoyCpa).toBe(30);
    expect(tables.trucks.types.light?.cpa).toBe(25);
    expect(tables.trucks.types.light?.waterCapacity).toBe(40);
    expect(tables.stacking.defaultUnitStacking.brigade).toBe(2);
    expect(tables.cpa.costs.loadOrUnload).toBe(2);
    expect(tables.cpa.costs.loadOrUnloadOrganization).toBe(0);
    expect(tables.consumption.ammo.barragePerToe).toBe(4);
    expect(tables.terrain.hexTerrain.salt_marsh?.motCp).toBe(2);
    expect(tables.terrain.hexTerrain.rough?.closeAssaultShift).toBe(-2);
    expect(tables.movement.fuelCpGroupSize).toBe(5);
  });

  it("rejects a table missing the verified flag", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cna-tables-"));
    const src = path.resolve("data/tables");
    for (const file of fs.readdirSync(src)) {
      fs.copyFileSync(path.join(src, file), path.join(dir, file));
    }
    const pasta = JSON.parse(fs.readFileSync(path.join(dir, "pasta.json"), "utf8")) as Record<
      string,
      unknown
    >;
    delete pasta.verified;
    fs.writeFileSync(path.join(dir, "pasta.json"), JSON.stringify(pasta));
    expect(() => loadRuleTables(dir)).toThrow(/verified/);
  });
});
