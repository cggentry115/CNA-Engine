import { describe, expect, it } from "vitest";
import { areAdjacent, hexDistance, hexNeighbors } from "../src/map/hex.js";
import { findPath, pathCost, stepCost } from "../src/map/movement.js";
import { getTables } from "../src/index.js";
import { fresh } from "./helpers.js";

describe("hex map and movement costs", () => {
  it("uses axial distance and adjacency", () => {
    expect(hexDistance({ q: 0, r: 0 }, { q: 2, r: 0 })).toBe(2);
    expect(areAdjacent("0,0", "1,0")).toBe(true);
    expect(hexNeighbors("0,0")).toContain("1,-1");
  });

  it("charges road cost below desert cost", () => {
    const state = fresh();
    const tables = getTables();
    const road = stepCost(state, tables, "1,0", "2,0", true);
    const desert = stepCost(state, tables, "0,0", "0,1", true);
    expect(road).toBe(tables.terrain.road.motCp);
    expect(desert).toBe(tables.terrain.hexTerrain.desert?.motCp);
    expect(road).toBeLessThan(desert);
  });

  it("adds wadi hexside cost and finds a path", () => {
    const state = fresh();
    const tables = getTables();
    const wadi = stepCost(state, tables, "1,1", "2,1", true);
    expect(wadi).toBeGreaterThan(tables.terrain.hexTerrain.gravel?.motCp ?? 0);
    const found = findPath(state, tables, "0,0", "5,0", true);
    expect(found).not.toBeNull();
    expect(found?.path[0]).toBe("0,0");
    expect(found?.path.at(-1)).toBe("5,0");
    expect(pathCost(state, tables, found!.path, true)).toBe(found?.cost);
  });
});
