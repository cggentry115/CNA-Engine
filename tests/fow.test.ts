import { describe, expect, it } from "vitest";
import { getFactionView } from "../src/index.js";
import { fresh } from "./helpers.js";

describe("fog of war views", () => {
  it("hides distant enemy units and redacts spotted enemy logistics", () => {
    const state = fresh();
    const cw = getFactionView(state, "commonwealth");
    expect(cw.ownUnitIds).toContain("cw-rnf");
    expect(cw.visibleEnemyIds).not.toContain("ax-brescia");
    expect(cw.units.find((u) => u.id === "ax-panzer")).toBeUndefined();
    expect(cw.dumps.every((d) => d.faction === "commonwealth" || d.fuel === -1)).toBe(true);

    state.units["cw-hussars"]!.hexId = "3,0";
    const closer = getFactionView(state, "commonwealth");
    expect(closer.visibleEnemyIds).toContain("ax-panzer");
    const spotted = closer.units.find((u) => u.id === "ax-panzer");
    expect(spotted?.fuel).toBeUndefined();
    expect(spotted?.toe).toBe(5);
  });
});
