export type {
  Faction,
  GameState,
  Order,
  ValidationResult,
  FactionView,
  LogisticsNeed,
  Phase,
} from "./core/types.js";
export { createRng, rollDie, roll2d6Sequential, roll2d6Sum, roll2d6LargeFirst } from "./core/rng.js";
export {
  lookupBarrage,
  lookupAntiArmor,
  lookupCloseAssault,
  lookupWeather,
} from "./combat/charts.js";
export { serializeState, deserializeState, cloneState } from "./core/clone.js";
export { loadRuleTables, listUnverifiedTables, validateLoadedRuleTables } from "./data/tables.js";
export { loadScenarioFile, createGameFromScenario } from "./scenario/load.js";
export {
  createGame,
  getFactionView,
  validateOrders,
  applyOrders,
  advanceOpStage,
  submitOrders,
  stepOpStage,
  advanceUntilOrders,
  inspectLogistics,
  parseOrders,
  getTables,
  parseGameState,
  validateGameState,
  validateOrderList,
  validateRuleTablesShape,
  parseReplayLog,
  replayGame,
  replayEquals,
  phaseSummary,
  legalActions,
  formatPhaseSummary,
  formatLegalActions,
  formatLogisticsSummary,
} from "./api/index.js";
export { findPath, pathCost, stepCost } from "./map/movement.js";
export { hexDistance, hexNeighbors, areAdjacent } from "./map/hex.js";
export {
  computeLogisticsNeeds,
  waterNeed,
  storesNeed,
  pastaWaterNeed,
  fuelForMovement,
} from "./logistics/consumption.js";
export { evaporateAmount, evaporationRate, applyPerTurnEvaporation } from "./logistics/evaporation.js";
export {
  setCombatResolver,
  resetCombatResolver,
  defaultCombatResolver,
  actualPoints,
  actualFromRaw,
} from "./combat/resolver.js";
export type { ReplayLog, ReplayStep, ReplayResult } from "./core/replay.js";
export type { PhaseSummary, LegalActionsView, LegalAction } from "./api/observe.js";
