import type { Faction, GameState, Order, ValidationResult } from "../core/types.js";
import {
  advanceUntilOrders,
  getTables,
  inspectLogistics,
  phaseAcceptsOrders,
  stepOpStage,
  submitOrders,
} from "../core/engine.js";
import {
  applyOrders as applyOrdersInternal,
  parseOrders,
  validateOrders as validateOrdersInternal,
} from "../core/orders.js";
import { getFactionView } from "./view.js";
import { loadScenarioFile } from "../scenario/load.js";
import { deserializeState, serializeState } from "../core/clone.js";
import { listUnverifiedTables, validateLoadedRuleTables } from "../data/tables.js";
import {
  parseGameState,
  parseOrdersStrict,
  validateGameState,
  validateOrderList,
  validateRuleTablesShape,
} from "../core/schema.js";
import { parseReplayLog, replayEquals, replayGame } from "../core/replay.js";
import {
  formatLegalActions,
  formatLogisticsSummary,
  formatPhaseSummary,
  legalActions,
  phaseSummary,
} from "./observe.js";

export function createGame(scenarioId = "starter-oasis", seed?: number): GameState {
  getTables();
  return loadScenarioFile(scenarioId, seed);
}

export function validateOrders(
  state: GameState,
  faction: Faction,
  orders: Order[],
): ValidationResult {
  return validateOrdersInternal(state, faction, orders, getTables());
}

export function applyOrders(state: GameState, faction: Faction, orders: Order[]): GameState {
  return applyOrdersInternal(state, faction, orders, getTables());
}

export function advanceOpStage(state: GameState): GameState {
  return stepOpStage(state, getTables());
}

export {
  getFactionView,
  submitOrders,
  stepOpStage,
  advanceUntilOrders,
  inspectLogistics,
  phaseAcceptsOrders,
  parseOrders,
  serializeState,
  deserializeState,
  listUnverifiedTables,
  getTables,
  parseGameState,
  parseOrdersStrict,
  validateGameState,
  validateOrderList,
  validateRuleTablesShape,
  validateLoadedRuleTables,
  parseReplayLog,
  replayGame,
  replayEquals,
  phaseSummary,
  legalActions,
  formatPhaseSummary,
  formatLegalActions,
  formatLogisticsSummary,
};

export type { Faction, GameState, Order, ValidationResult };
