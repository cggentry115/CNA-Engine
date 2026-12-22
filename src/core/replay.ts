import type { Faction, GameEvent, GameState, Order } from "./types.js";
import { applyOrders } from "./orders.js";
import { advanceUntilOrders, getTables, stepOpStage } from "./engine.js";
import { parseOrdersStrict, parseGameState } from "./schema.js";
import { serializeState } from "./clone.js";
import { loadScenarioFile } from "../scenario/load.js";

export type ReplayStep =
  | { op: "step" }
  | { op: "advanceUntilOrders" }
  | { op: "orders"; faction: Faction; orders: Order[] };

export interface ReplayLog {
  scenarioId: string;
  seed: number;
  steps: ReplayStep[];
}

export interface ReplayResult {
  state: GameState;
  events: GameEvent[];
  serialized: string;
}

export function parseReplayLog(raw: unknown): ReplayLog {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Replay log must be an object with scenarioId, seed, and steps");
  }
  const rec = raw as Record<string, unknown>;
  if (typeof rec.scenarioId !== "string" || rec.scenarioId.length === 0) {
    throw new Error("Replay log scenarioId must be a non-empty string");
  }
  if (typeof rec.seed !== "number" || !Number.isFinite(rec.seed)) {
    throw new Error("Replay log seed must be a finite number");
  }
  if (!Array.isArray(rec.steps)) {
    throw new Error("Replay log steps must be an array");
  }
  const steps: ReplayStep[] = rec.steps.map((step, i) => {
    if (!step || typeof step !== "object" || Array.isArray(step)) {
      throw new Error(`Replay log steps[${i}] must be an object`);
    }
    const s = step as Record<string, unknown>;
    if (s.op === "step" || s.op === "advanceUntilOrders") return { op: s.op };
    if (s.op === "orders") {
      if (s.faction !== "commonwealth" && s.faction !== "axis") {
        throw new Error(`Replay log steps[${i}].faction must be commonwealth or axis`);
      }
      return { op: "orders", faction: s.faction, orders: parseOrdersStrict(s.orders) };
    }
    throw new Error(`Replay log steps[${i}].op must be step, advanceUntilOrders, or orders`);
  });
  return { scenarioId: rec.scenarioId, seed: rec.seed, steps };
}

export function replayGame(log: ReplayLog): ReplayResult {
  const tables = getTables();
  let state = loadScenarioFile(log.scenarioId, log.seed);
  for (const [i, step] of log.steps.entries()) {
    try {
      if (step.op === "step") state = stepOpStage(state, tables);
      else if (step.op === "advanceUntilOrders") state = advanceUntilOrders(state, tables);
      else state = applyOrders(state, step.faction, step.orders, tables);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Replay failed at steps[${i}] (${step.op}): ${message}`);
    }
  }
  parseGameState(state);
  return { state, events: state.events, serialized: serializeState(state) };
}

export function replayEquals(a: ReplayResult, b: ReplayResult): boolean {
  return a.serialized === b.serialized && JSON.stringify(a.events) === JSON.stringify(b.events);
}
