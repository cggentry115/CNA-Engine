import type { GameState } from "./types.js";
import { parseGameState } from "./schema.js";

export function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

export function serializeState(state: GameState): string {
  return `${JSON.stringify(state, null, 2)}\n`;
}

export function deserializeState(json: string): GameState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Save file is not valid JSON: ${message}`);
  }
  return parseGameState(parsed);
}
