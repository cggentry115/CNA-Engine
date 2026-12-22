import { describe, expect, it } from "vitest";
import { applyOrders, replayEquals, replayGame, serializeState } from "../src/index.js";
import type { Faction, GameState, Order } from "../src/core/types.js";
import type { ReplayLog } from "../src/core/replay.js";
import { fresh, step } from "./helpers.js";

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

function stepUntilRecord(
  state: GameState,
  phase: GameState["phase"],
  log: ReplayLog,
  max = 30,
): GameState {
  let current = state;
  for (let i = 0; i < max; i += 1) {
    if (current.phase === phase) return current;
    current = step(current);
    log.steps.push({ op: "step" });
  }
  throw new Error(`Did not reach phase ${phase}; stopped at ${current.phase}`);
}

describe("deterministic replay", () => {
  it("replays a scenario seed plus order log to identical state and events", () => {
    const seed = 194103;
    let live = fresh(seed);
    const log: ReplayLog = { scenarioId: "starter-oasis", seed, steps: [] };

    live = stepUntilRecord(live, "stores_expenditure", log);

    const cwStores = storesOrders("commonwealth");
    live = applyOrders(live, "commonwealth", cwStores);
    log.steps.push({ op: "orders", faction: "commonwealth", orders: cwStores });
    const axStores = storesOrders("axis");
    live = applyOrders(live, "axis", axStores);
    log.steps.push({ op: "orders", faction: "axis", orders: axStores });

    live = stepUntilRecord(live, "organization", log);
    const water: Order[] = [{ type: "distribute_water", unitId: "cw-rnf", amount: 2 }];
    live = applyOrders(live, "commonwealth", water);
    log.steps.push({ op: "orders", faction: "commonwealth", orders: water });

    live = stepUntilRecord(live, "movement_a", log);
    const faction = live.activeFaction!;
    const mover = faction === "commonwealth" ? "cw-hussars" : "ax-panzer";
    const from = live.units[mover]!.hexId;
    const dest = faction === "commonwealth" ? "2,0" : "3,0";
    const move: Order[] = [{ type: "move_unit", unitId: mover, path: [from, dest] }];
    live = applyOrders(live, faction, move);
    log.steps.push({ op: "orders", faction, orders: move });

    const first = replayGame(log);
    const second = replayGame(log);
    expect(replayEquals(first, second)).toBe(true);
    expect(first.serialized).toBe(serializeState(live));
    expect(JSON.stringify(first.events)).toBe(JSON.stringify(live.events));
    expect(first.serialized).toBe(second.serialized);
    expect(first.state.events.length).toBeGreaterThan(5);
  });
});
