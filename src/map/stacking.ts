import type { GameState } from "../core/types.js";
import type { RuleTables } from "../data/tables.js";

export function stackingUsed(state: GameState, hexId: string, faction?: string): number {
  return Object.values(state.units)
    .filter((u) => u.hexId === hexId && (faction === undefined || u.faction === faction) && u.toe > 0)
    .reduce((sum, u) => sum + u.stacking, 0);
}

export function stackingLimit(state: GameState, hexId: string, tables: RuleTables): number {
  const hex = state.hexes[hexId];
  if (!hex) return 0;
  const terrainId = hex.underlyingTerrain ?? hex.terrain;
  return tables.terrain.hexTerrain[terrainId]?.stacking ?? tables.terrain.hexTerrain[hex.terrain]?.stacking ?? 0;
}

export function wouldOverstack(
  state: GameState,
  hexId: string,
  tables: RuleTables,
  extra = 0,
): boolean {
  return stackingUsed(state, hexId) + extra > stackingLimit(state, hexId, tables);
}
