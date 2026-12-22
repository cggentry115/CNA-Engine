import type { Faction, GameState, Order, Phase } from "./types.js";
import type { RuleTables } from "../data/tables.js";
import { loadRuleTables } from "../data/tables.js";
import { appendEvent } from "./events.js";
import { cloneState } from "./clone.js";
import { rollDie, roll2d6Sequential } from "./rng.js";
import {
  axisInitiativeRating,
  commonwealthInitiativeRating,
  lookupWeather,
} from "../combat/charts.js";
import { applyOrders, validateOrders } from "./orders.js";
import { applyHotWeatherEvaporation, applyPerTurnEvaporation } from "../logistics/evaporation.js";
import { applyStoresShortage, consumeWaterForStage } from "../logistics/attrition.js";
import { resolvePastaForTurn } from "../logistics/pasta.js";
import { computeLogisticsNeeds } from "../logistics/consumption.js";
import {
  consumeGuardStores,
  consumePrisonerStores,
  resolveEscapeeRejoin,
  resolveEscapeeWater,
  resolvePrisonerGuards,
} from "../logistics/prisoners.js";
import { replenishWellsAfterRain } from "../logistics/wells.js";

const ORDER_PHASES = new Set<Phase>([
  "initiative_declaration",
  "stores_expenditure",
  "organization",
  "movement_a",
  "combat_a",
  "trucks_a",
  "movement_b",
  "combat_b",
  "trucks_b",
]);

let cachedTables: RuleTables | null = null;

export function getTables(): RuleTables {
  if (!cachedTables) cachedTables = loadRuleTables();
  return cachedTables;
}

export function setTablesForTest(tables: RuleTables | null): void {
  cachedTables = tables;
}

function other(faction: Faction): Faction {
  return faction === "commonwealth" ? "axis" : "commonwealth";
}

function resetStageFlags(state: GameState): void {
  for (const unit of Object.values(state.units)) {
    unit.cpaSpent = 0;
    unit.movedThisStage = false;
    unit.pinned = false;
    unit.engaged = false;
    unit.wateredThisStage = true;
  }
  for (const hex of Object.values(state.hexes)) {
    hex.poisonFailedThisStage = false;
  }
  for (const truck of Object.values(state.trucks)) {
    truck.cpaSpent = 0;
  }
}

function restReorganization(state: GameState, tables: RuleTables): void {
  for (const unit of Object.values(state.units)) {
    if (unit.cpaSpent === 0 && unit.cohesion < 0) {
      const gain = Math.min(
        tables.attrition.cohesion.restReorganizationPoints,
        -unit.cohesion,
      );
      unit.cohesion += gain;
      appendEvent(state, "reorganization", { unitId: unit.id, gain, cohesion: unit.cohesion });
    }
  }
}

function germanCombatOnMaps(state: GameState): boolean {
  return Object.values(state.units).some(
    (u) => u.faction === "axis" && u.nationality === "german" && u.kind !== "hq" && u.toe > 0,
  );
}

function resolveInitiative(state: GameState, tables: RuleTables): void {
  const cwRating = commonwealthInitiativeRating(tables.initiative, state.gameTurn);
  const axRating = axisInitiativeRating(
    tables.initiative,
    germanCombatOnMaps(state),
    state.rommelOnMaps === true,
  );
  const cwDie = rollDie(state.rng, 6);
  const axDie = rollDie(state.rng, 6);
  let cwTotal = cwDie + cwRating;
  let axTotal = axDie + axRating;
  let guard = 0;
  while (cwTotal === axTotal && guard < 20) {
    cwTotal = rollDie(state.rng, 6) + cwRating;
    axTotal = rollDie(state.rng, 6) + axRating;
    guard += 1;
  }
  const holder: Faction = cwTotal >= axTotal ? "commonwealth" : "axis";
  state.initiativeHolder = holder;
  appendEvent(state, "initiative_resolved", {
    commonwealth: cwTotal,
    axis: axTotal,
    commonwealthRating: cwRating,
    axisRating: axRating,
    holder,
  });
}

function resolveWeather(state: GameState, tables: RuleTables): void {
  const roll = roll2d6Sequential(state.rng);
  const looked = lookupWeather(tables.weather, state.gameTurn, roll.key);
  let kind = looked.kind;
  let locationRoll: number | undefined;
  let affectedMaps: string[] | undefined;
  if (kind === "sandstorm" || kind === "rain") {
    locationRoll = rollDie(state.rng, 6);
    affectedMaps = tables.weather.foulWeatherLocation[String(locationRoll)] ?? [];
    if (state.mapSection && !affectedMaps.includes(state.mapSection)) {
      kind = "normal";
    }
  }
  state.weather = {
    current: kind,
    hot: kind === "hot",
    roll: roll.key,
    season: looked.season,
    locationRoll,
    affectedMaps,
  };
  appendEvent(state, "weather_resolved", {
    roll: roll.key,
    season: looked.season,
    weather: kind,
    locationRoll,
    affectedMaps,
  });
  if (state.weather.hot) applyHotWeatherEvaporation(state, tables);
  if (kind === "rain") replenishWellsAfterRain(state);
}

function defaultPlayerRoles(state: GameState): void {
  if (state.playerA && state.playerB) return;
  const holder = state.initiativeHolder ?? "commonwealth";
  // Default: initiative holder is Player A in odd stages, Player B in even stages.
  if (state.opStage % 2 === 1) {
    state.playerA = holder;
    state.playerB = other(holder);
  } else {
    state.playerB = holder;
    state.playerA = other(holder);
  }
  appendEvent(state, "initiative_defaulted", {
    playerA: state.playerA,
    playerB: state.playerB,
  });
}

function nextPhase(state: GameState): Phase {
  switch (state.phase) {
    case "initiative":
      return "stores_expenditure";
    case "stores_expenditure":
      return "initiative_declaration";
    case "initiative_declaration":
      return "weather";
    case "weather":
      return "organization";
    case "organization":
      return "naval";
    case "naval":
      return "air";
    case "air":
      return "movement_a";
    case "movement_a":
      return "combat_a";
    case "combat_a":
      return "trucks_a";
    case "trucks_a":
      return "movement_b";
    case "movement_b":
      return "combat_b";
    case "combat_b":
      return "trucks_b";
    case "trucks_b":
      return "opstage_end";
    case "opstage_end":
      return state.opStage >= 3 ? "game_turn_end" : "initiative_declaration";
    case "game_turn_end":
      return "initiative";
    default:
      return "initiative";
  }
}

function enterPhase(state: GameState, tables: RuleTables): void {
  appendEvent(state, "phase_entered", { phase: state.phase });
  if (state.phase === "initiative") {
    resolveInitiative(state, tables);
  } else if (state.phase === "weather") {
    resolveWeather(state, tables);
  } else if (state.phase === "naval") {
    appendEvent(state, "naval_placeholder", { note: state.naval.note });
  } else if (state.phase === "air") {
    appendEvent(state, "air_placeholder", { note: state.air.note });
  } else if (state.phase === "movement_a") {
    defaultPlayerRoles(state);
    state.activeFaction = state.playerA;
  } else if (state.phase === "movement_b") {
    defaultPlayerRoles(state);
    state.activeFaction = state.playerB;
  } else if (state.phase === "organization") {
    state.activeFaction = null;
    consumePrisonerStores(state, tables);
  } else if (state.phase === "stores_expenditure") {
    state.activeFaction = null;
    for (const unit of Object.values(state.units)) {
      unit.storesReceivedThisTurn = false;
      unit.pastaReceivedThisTurn = unit.nationality !== "italian";
      unit.halfRation = false;
    }
  } else if (state.phase === "combat_a" || state.phase === "combat_b") {
    defaultPlayerRoles(state);
    state.activeFaction = state.phase === "combat_a" ? state.playerA : state.playerB;
  } else if (state.phase === "trucks_a" || state.phase === "trucks_b") {
    defaultPlayerRoles(state);
    state.activeFaction = state.phase === "trucks_a" ? state.playerA : state.playerB;
  } else if (state.phase === "opstage_end") {
    resolvePrisonerGuards(state, tables);
    resolveEscapeeRejoin(state, tables);
    resolveEscapeeWater(state, tables);
    consumeWaterForStage(state, tables);
    restReorganization(state, tables);
    resetStageFlags(state);
    appendEvent(state, "opstage_ended", { gameTurn: state.gameTurn, opStage: state.opStage });
  } else if (state.phase === "game_turn_end") {
    consumeGuardStores(state, tables);
    applyStoresShortage(state, tables);
    applyPerTurnEvaporation(state, tables);
    resolvePastaForTurn(state, tables);
    appendEvent(state, "game_turn_ended", { gameTurn: state.gameTurn });
  }
}

export function phaseAcceptsOrders(phase: Phase): boolean {
  return ORDER_PHASES.has(phase);
}

export function submitOrders(
  state: GameState,
  faction: Faction,
  orders: Order[],
  tables: RuleTables = getTables(),
): GameState {
  if (!phaseAcceptsOrders(state.phase)) {
    throw new Error(`Phase ${state.phase} does not accept orders; call stepOpStage`);
  }
  return applyOrders(state, faction, orders, tables);
}

export function stepOpStage(state: GameState, tables: RuleTables = getTables()): GameState {
  const next = cloneState(state);
  if (next.phase === "initiative" && next.initiativeHolder === null) {
    enterPhase(next, tables);
  }
  if (next.phase === "stores_expenditure") {
    resolvePastaForTurn(next, tables);
  }
  if (next.phase === "initiative_declaration") {
    defaultPlayerRoles(next);
  }
  const upcoming = nextPhase(next);
  if (next.phase === "combat_a" || next.phase === "combat_b") {
    for (const unit of Object.values(next.units)) unit.pinned = false;
  }
  if (next.phase === "opstage_end" && next.opStage < 3) {
    next.opStage += 1;
    next.playerA = null;
    next.playerB = null;
  }
  if (next.phase === "game_turn_end") {
    next.gameTurn += 1;
    next.opStage = 1;
    next.date.week += 1;
    if (next.date.week > 4) {
      next.date.week = 1;
      next.date.month += 1;
      if (next.date.month > 12) {
        next.date.month = 1;
        next.date.year += 1;
      }
    }
    next.playerA = null;
    next.playerB = null;
    next.initiativeHolder = null;
  }
  next.phase = upcoming;
  enterPhase(next, tables);
  appendEvent(next, "opstage_stepped", { phase: next.phase, gameTurn: next.gameTurn, opStage: next.opStage });
  return next;
}

export function advanceUntilOrders(
  state: GameState,
  tables: RuleTables = getTables(),
  maxSteps = 20,
): GameState {
  let current = state;
  let steps = 0;
  while (!phaseAcceptsOrders(current.phase) && steps < maxSteps) {
    current = stepOpStage(current, tables);
    steps += 1;
  }
  return current;
}

export function inspectLogistics(state: GameState, tables: RuleTables = getTables()) {
  return {
    needs: computeLogisticsNeeds(state, tables),
    dumps: Object.values(state.dumps),
    trucks: Object.values(state.trucks),
    weather: state.weather,
  };
}

export { validateOrders, applyOrders };
