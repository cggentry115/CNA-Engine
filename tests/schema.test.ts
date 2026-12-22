import { describe, expect, it } from "vitest";
import {
  deserializeState,
  getTables,
  parseOrders,
  serializeState,
  validateGameState,
  validateLoadedRuleTables,
  validateOrderList,
  validateRuleTablesShape,
} from "../src/index.js";
import { loadRuleTables } from "../src/data/tables.js";
import { fresh } from "./helpers.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("schema validation", () => {
  it("accepts a freshly created GameState", () => {
    const state = fresh(7);
    expect(validateGameState(state).ok).toBe(true);
    expect(deserializeState(serializeState(state)).seed).toBe(7);
  });

  it("rejects a GameState with a named field error", () => {
    const broken = { ...fresh(), phase: "not-a-phase" };
    const check = validateGameState(broken);
    expect(check.ok).toBe(false);
    expect(check.errors.join("\n")).toMatch(/GameState\.phase/);
  });

  it("rejects orders that are missing required fields", () => {
    const check = validateOrderList([{ type: "move_unit", unitId: "cw-hussars" }]);
    expect(check.ok).toBe(false);
    expect(check.errors.join("\n")).toMatch(/orders\[0\]\.path/);
    expect(() => parseOrders([{ type: "distribute_stores", amount: 4 }])).toThrow(/unitId/);
  });

  it("accepts the loaded rule tables and rejects a tables object missing verified", () => {
    const tables = getTables();
    expect(validateLoadedRuleTables(tables).ok).toBe(true);
    expect(validateRuleTablesShape(tables).ok).toBe(true);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cna-schema-"));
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
