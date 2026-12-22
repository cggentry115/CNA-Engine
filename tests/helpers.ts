import { createGame, getTables, stepOpStage } from "../src/index.js";
import type { GameState } from "../src/core/types.js";

export function fresh(seed = 194103): GameState {
  return createGame("starter-oasis", seed);
}

export function step(state: GameState): GameState {
  return stepOpStage(state, getTables());
}

export function stepUntil(state: GameState, phase: GameState["phase"], max = 30): GameState {
  let current = state;
  for (let i = 0; i < max; i += 1) {
    if (current.phase === phase) return current;
    current = step(current);
  }
  throw new Error(`Did not reach phase ${phase}; stopped at ${current.phase}`);
}
