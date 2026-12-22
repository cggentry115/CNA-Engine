import { describe, expect, it } from "vitest";
import { legalActions, phaseSummary } from "../src/index.js";
import { fresh, stepUntil } from "./helpers.js";

describe("observation helpers", () => {
  it("summarizes an automatic opening phase and a stores decision", () => {
    const start = fresh();
    const opening = phaseSummary(start);
    expect(opening.automatic).toBe(true);
    expect(opening.phase).toBe("initiative");

    const stores = stepUntil(start, "stores_expenditure");
    const summary = phaseSummary(stores);
    expect(summary.acceptsOrders).toBe(true);
    expect(summary.actingFactions).toEqual(["commonwealth", "axis"]);
  });

  it("lists legal stores orders for the acting faction", () => {
    const state = stepUntil(fresh(), "stores_expenditure");
    const view = legalActions(state, "commonwealth");
    expect(view.canAct).toBe(true);
    expect(view.actions.some((a) => a.order.type === "pass")).toBe(true);
    expect(view.actions.some((a) => a.order.type === "distribute_stores")).toBe(true);
  });

  it("lists one-hex moves during movement", () => {
    const state = stepUntil(fresh(), "movement_a");
    const faction = state.activeFaction!;
    const view = legalActions(state, faction);
    expect(view.canAct).toBe(true);
    expect(view.actions.some((a) => a.order.type === "move_unit" || a.order.type === "pass")).toBe(
      true,
    );
  });
});
