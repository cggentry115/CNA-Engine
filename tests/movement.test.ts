import { describe, expect, it } from "vitest";
import { applyOrders, validateOrders } from "../src/index.js";
import { stackingLimit, stackingUsed } from "../src/map/stacking.js";
import { getTables } from "../src/index.js";
import { fresh, stepUntil } from "./helpers.js";

describe("movement, stacking, and CPA", () => {
  it("moves a motorized unit along the road and spends CPA and fuel", () => {
    let state = fresh();
    state = stepUntil(state, "movement_a");
    const faction = state.activeFaction!;
    const unitId = faction === "commonwealth" ? "cw-hussars" : "ax-panzer";
    const unit = state.units[unitId]!;
    const dest = faction === "commonwealth" ? "2,0" : "3,0";
    const fuelBefore = unit.fuel;
    state = applyOrders(state, faction, [{ type: "move_unit", unitId, path: [unit.hexId, dest] }]);
    const moved = state.units[unitId]!;
    expect(moved.hexId).toBe(dest);
    expect(moved.cpaSpent).toBeGreaterThan(0);
    expect(moved.fuel).toBeLessThan(fuelBefore);
  });

  it("rejects a move that does not start at the unit hex", () => {
    let state = fresh();
    state = stepUntil(state, "movement_a");
    const faction = state.activeFaction!;
    const unitId = faction === "commonwealth" ? "cw-hussars" : "ax-panzer";
    const result = validateOrders(state, faction, [
      { type: "move_unit", unitId, path: ["0,0", "1,0"] },
    ]);
    expect(result.ok).toBe(false);
  });

  it("tracks stacking against terrain limits", () => {
    const state = fresh();
    const tables = getTables();
    expect(stackingUsed(state, "0,0")).toBe(2);
    expect(stackingLimit(state, "0,0", tables)).toBe(tables.terrain.hexTerrain.oasis?.stacking);
    expect(stackingLimit(state, "1,-1", tables)).toBe(tables.terrain.hexTerrain.mountain?.stacking);
  });
});
