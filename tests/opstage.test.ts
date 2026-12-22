import { describe, expect, it } from "vitest";
import { applyOrders, serializeState, deserializeState } from "../src/index.js";
import { fresh, step, stepUntil } from "./helpers.js";

describe("Op-Stage state machine", () => {
  it("starts by resolving initiative and opening stores expenditure", () => {
    let state = fresh();
    expect(state.phase).toBe("initiative");
    state = step(state);
    expect(state.initiativeHolder === "commonwealth" || state.initiativeHolder === "axis").toBe(true);
    expect(state.phase).toBe("stores_expenditure");
  });

  it("rejects movement orders during stores expenditure", () => {
    let state = fresh();
    state = stepUntil(state, "stores_expenditure");
    expect(() =>
      applyOrders(state, "commonwealth", [
        { type: "move_unit", unitId: "cw-hussars", path: ["1,0", "2,0"] },
      ]),
    ).toThrow(/Invalid orders/);
  });

  it("round-trips JSON state", () => {
    const state = fresh(99);
    const copy = deserializeState(serializeState(state));
    expect(copy.seed).toBe(99);
    expect(copy.units["ax-brescia"]?.nationality).toBe("italian");
  });
});
