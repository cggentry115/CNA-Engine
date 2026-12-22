import type { GameEvent, GameState, Phase } from "./types.js";

export function appendEvent(
  state: GameState,
  type: string,
  payload: Record<string, unknown> = {},
  phase: Phase = state.phase,
): GameEvent {
  const event: GameEvent = {
    seq: state.nextEventSeq,
    gameTurn: state.gameTurn,
    opStage: state.opStage,
    phase,
    type,
    payload,
  };
  state.events.push(event);
  state.nextEventSeq += 1;
  return event;
}
