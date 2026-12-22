import { describe, expect, it } from "vitest";
import { applyOrders, getTables } from "../src/index.js";
import { defaultCombatResolver } from "../src/combat/resolver.js";
import { cloneState } from "../src/core/clone.js";
import { fresh, stepUntil } from "./helpers.js";

describe("ground combat resolver", () => {
  it("resolves barrage, anti-armor, and close assault from CRT tables", () => {
    let state = fresh();
    state = stepUntil(state, "combat_a");
    const tables = getTables();
    const working = cloneState(state);
    working.units["cw-guns"]!.hexId = "3,0";
    working.units["cw-hussars"]!.hexId = "3,0";
    working.units["cw-rnf"]!.hexId = "3,0";
    working.units["ax-panzer"]!.hexId = "4,0";
    working.activeFaction = "commonwealth";
    working.phase = "combat_a";
    const eventsBefore = working.events.length;
    defaultCombatResolver.resolveBarrage(working, tables, ["cw-guns"], "4,0");
    defaultCombatResolver.resolveAntiArmor(working, tables, ["cw-hussars"], "4,0");
    defaultCombatResolver.resolveCloseAssault(working, tables, ["cw-rnf", "cw-hussars"], "4,0");
    expect(working.events.length).toBeGreaterThan(eventsBefore);
    expect(working.events.some((e) => e.type === "barrage_roll")).toBe(true);
    expect(working.events.some((e) => e.type === "anti_armor_roll")).toBe(true);
    expect(working.events.some((e) => e.type === "close_assault_roll")).toBe(true);
    expect(working.events.some((e) => e.type === "close_assault_morale")).toBe(true);
  });

  it("rejects combat orders outside a combat phase", () => {
    const state = fresh();
    expect(() =>
      applyOrders(state, "commonwealth", [
        { type: "barrage", firerIds: ["cw-guns"], targetHexId: "1,0" },
      ]),
    ).toThrow(/Combat phase|Invalid orders/);
  });
});
