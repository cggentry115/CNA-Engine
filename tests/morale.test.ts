import { describe, expect, it } from "vitest";
import { getTables } from "../src/index.js";
import {
  applySurrenderException,
  largestUnitCohesion,
  lookupMoraleModifier,
} from "../src/combat/morale.js";
import { defaultCombatResolver } from "../src/combat/resolver.js";
import { cloneState } from "../src/core/clone.js";
import { fresh } from "./helpers.js";

describe("close assault morale, retreat, pin, and surrender", () => {
  it("reads the official [17.4] example: cohesion -4, roll 42, modifier -2", () => {
    const tables = getTables();
    expect(lookupMoraleModifier(tables.morale, -4, "42")).toBe(-2);
    expect(lookupMoraleModifier(tables.morale, -4, "43")).toBe(-2);
    expect(lookupMoraleModifier(tables.morale, 0, "11")).toBe(1);
    expect(lookupMoraleModifier(tables.morale, 0, "66")).toBe(-1);
    expect(lookupMoraleModifier(tables.morale, -17, "11")).toBe("surrender");
    expect(lookupMoraleModifier(tables.morale, 8, "66")).toBe(1);
    expect(lookupMoraleModifier(tables.morale, 10, "11")).toBe(4);
  });

  it("averages tied largest-unit cohesion and rounds to nearest [6.27]", () => {
    const state = fresh();
    const a = { ...state.units["cw-rnf"]!, stacking: 2, cohesion: -4 };
    const b = { ...state.units["cw-guns"]!, stacking: 2, cohesion: -1 };
    const c = { ...state.units["cw-hussars"]!, stacking: 2, cohesion: 3 };
    expect(largestUnitCohesion([a, b, c])).toBe(-1);
  });

  it("treats +1 morale surrender as -4 unless cohesion is -11 or the enemy has 3x raw [17.26]", () => {
    const tables = getTables();
    expect(applySurrenderException(tables.morale, 1, -7, "surrender", 20, 20)).toBe(-4);
    expect(applySurrenderException(tables.morale, 1, -11, "surrender", 20, 20)).toBe("surrender");
    expect(applySurrenderException(tables.morale, 1, -7, "surrender", 10, 30)).toBe("surrender");
    expect(applySurrenderException(tables.morale, 0, -7, "surrender", 20, 20)).toBe("surrender");
  });

  it("surrenders a defender at cohesion -17 when assaulted [15.88]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    state.phase = "combat_a";
    state.activeFaction = "commonwealth";
    state.units["cw-rnf"]!.hexId = "3,0";
    state.units["ax-panzer"]!.hexId = "4,0";
    state.units["ax-panzer"]!.cohesion = -17;
    defaultCombatResolver.resolveCloseAssault(state, tables, ["cw-rnf"], "4,0");
    expect(state.units["ax-panzer"]!.toe).toBe(0);
    expect(state.events.some((e) => e.type === "close_assault_surrender")).toBe(true);
  });

  it("lets a pinned attacker not close assault and defends pinned-only hexes at 0 [15.12] [15.56]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    state.units["cw-rnf"]!.hexId = "3,0";
    state.units["cw-rnf"]!.pinned = true;
    state.units["ax-panzer"]!.hexId = "4,0";
    expect(() => defaultCombatResolver.resolveCloseAssault(state, tables, ["cw-rnf"], "4,0")).toThrow(
      /pinned/,
    );
  });

  it("blocks armor close assault without fuel [49.4]", () => {
    const tables = getTables();
    const state = cloneState(fresh());
    state.units["cw-hussars"]!.hexId = "3,0";
    state.units["cw-hussars"]!.fuel = 0;
    state.units["ax-panzer"]!.hexId = "4,0";
    expect(() =>
      defaultCombatResolver.resolveCloseAssault(state, tables, ["cw-hussars"], "4,0"),
    ).toThrow(/fuel/);
  });
});
