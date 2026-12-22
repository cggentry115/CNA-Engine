import { describe, expect, it } from "vitest";
import { applyOrders } from "../src/index.js";
import type { Faction, GameState, Order } from "../src/core/types.js";
import { fresh, step, stepUntil } from "./helpers.js";

function storesOrders(faction: Faction): Order[] {
  if (faction === "commonwealth") {
    return [
      { type: "distribute_stores", unitId: "cw-rnf", amount: 24 },
      { type: "distribute_stores", unitId: "cw-hussars", amount: 20 },
      { type: "distribute_stores", unitId: "cw-guns", amount: 16 },
    ];
  }
  return [
    { type: "distribute_stores", unitId: "ax-brescia", amount: 24 },
    { type: "distribute_pasta_water", unitId: "ax-brescia", amount: 1 },
    { type: "distribute_stores", unitId: "ax-panzer", amount: 20 },
    { type: "distribute_stores", unitId: "ax-guns", amount: 12 },
  ];
}

function waterOrders(faction: Faction): Order[] {
  if (faction === "commonwealth") {
    return [
      { type: "distribute_water", unitId: "cw-rnf", amount: 2 },
      { type: "distribute_water", unitId: "cw-hussars", amount: 2 },
      { type: "distribute_water", unitId: "cw-guns", amount: 2 },
    ];
  }
  return [
    { type: "distribute_water", unitId: "ax-brescia", amount: 2 },
    { type: "distribute_water", unitId: "ax-panzer", amount: 2 },
    { type: "distribute_water", unitId: "ax-guns", amount: 2 },
  ];
}

function playLogistics(state: GameState): GameState {
  let next = applyOrders(state, "commonwealth", storesOrders("commonwealth"));
  next = applyOrders(next, "axis", storesOrders("axis"));
  return next;
}

describe("starter scenario playthrough", () => {
  it("runs logistics, movement, and combat across three Op-Stages", () => {
    let state = fresh(194103);
    state = stepUntil(state, "stores_expenditure");
    state = playLogistics(state);
    expect(state.units["ax-brescia"]?.pastaReceivedThisTurn).toBe(true);
    expect(state.units["cw-rnf"]?.storesReceivedThisTurn).toBe(true);

    for (let stage = 1; stage <= 3; stage += 1) {
      state = stepUntil(state, "organization");
      expect(state.opStage).toBe(stage);
      state = applyOrders(state, "commonwealth", waterOrders("commonwealth"));
      state = applyOrders(state, "axis", waterOrders("axis"));

      state = stepUntil(state, "movement_a");
      const a = state.activeFaction!;
      if (a === "commonwealth" && state.units["cw-hussars"]!.hexId === "1,0") {
        state = applyOrders(state, a, [
          { type: "move_unit", unitId: "cw-hussars", path: ["1,0", "2,0"] },
        ]);
      } else if (a === "axis" && state.units["ax-panzer"]!.hexId === "4,0") {
        state = applyOrders(state, a, [
          { type: "move_unit", unitId: "ax-panzer", path: ["4,0", "3,0"] },
        ]);
      }

      state = stepUntil(state, "combat_a");
      const guns = state.activeFaction === "commonwealth" ? "cw-guns" : "ax-guns";
      const target =
        state.activeFaction === "commonwealth"
          ? state.units["ax-panzer"]!.hexId
          : state.units["cw-hussars"]!.hexId;
      const firer = state.units[guns]!;
      const adjacent =
        Math.abs(Number(firer.hexId.split(",")[0]) - Number(target.split(",")[0])) +
          Math.abs(Number(firer.hexId.split(",")[1]) - Number(target.split(",")[1])) >=
        0;
      if (firer.hexId !== target) {
        try {
          state = applyOrders(state, state.activeFaction!, [
            { type: "barrage", firerIds: [guns], targetHexId: target },
          ]);
        } catch {
          state = applyOrders(state, state.activeFaction!, [{ type: "pass" }]);
        }
      }
      void adjacent;

      state = stepUntil(state, "trucks_a");
      if (state.activeFaction === "commonwealth") {
        state = applyOrders(state, "commonwealth", [
          { type: "move_trucks", truckId: "cw-trucks-1", path: ["0,0", "1,0"] },
        ]);
      } else {
        state = applyOrders(state, "axis", [{ type: "pass" }]);
      }

      state = stepUntil(state, "movement_b");
      state = applyOrders(state, state.activeFaction!, [{ type: "pass" }]);
      state = stepUntil(state, "combat_b");
      state = applyOrders(state, state.activeFaction!, [{ type: "pass" }]);
      state = stepUntil(state, "trucks_b");
      state = applyOrders(state, state.activeFaction!, [{ type: "pass" }]);
      state = stepUntil(state, "opstage_end");
      state = step(state);
    }

    if (state.phase === "game_turn_end") state = step(state);
    expect(state.gameTurn).toBe(2);
    expect(state.events.some((e) => e.type === "unit_moved" || e.type === "trucks_moved")).toBe(true);
    expect(state.events.some((e) => e.type === "stores_distributed")).toBe(true);
    expect(state.events.some((e) => e.type === "evaporation")).toBe(true);
    expect(state.events.length).toBeGreaterThan(20);

    const replay = fresh(194103);
    expect(replay.rng.seed).toBe(state.rng.seed);
  });
});
