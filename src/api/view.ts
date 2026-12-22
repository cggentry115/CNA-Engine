import type { DumpState, Faction, FactionView, FactionViewUnit, GameState, TruckPoolState } from "../core/types.js";
import { areAdjacent } from "../map/hex.js";

function friendlyHexes(state: GameState, faction: Faction): Set<string> {
  const hexes = new Set<string>();
  for (const unit of Object.values(state.units)) {
    if (unit.faction === faction && unit.toe > 0) hexes.add(unit.hexId);
  }
  for (const truck of Object.values(state.trucks)) {
    if (truck.faction === faction && truck.points > 0) hexes.add(truck.hexId);
  }
  return hexes;
}

function isSpotted(hexId: string, friendly: Set<string>): boolean {
  if (friendly.has(hexId)) return true;
  for (const own of friendly) {
    if (areAdjacent(own, hexId)) return true;
  }
  return false;
}

export function getFactionView(state: GameState, faction: Faction): FactionView {
  const friendly = friendlyHexes(state, faction);
  const units: FactionViewUnit[] = [];
  const visibleEnemyIds: string[] = [];
  const ownUnitIds: string[] = [];
  for (const unit of Object.values(state.units)) {
    if (unit.toe <= 0) continue;
    if (unit.faction === faction) {
      ownUnitIds.push(unit.id);
      units.push({
        id: unit.id,
        name: unit.name,
        faction: unit.faction,
        hexId: unit.hexId,
        kind: unit.kind,
        toe: unit.toe,
        cpa: unit.cpa,
        cpaSpent: unit.cpaSpent,
        cohesion: unit.cohesion,
        fuel: unit.fuel,
        water: unit.water,
        stores: unit.stores,
        ammo: unit.ammo,
        motorized: unit.motorized,
        spotted: true,
      });
      continue;
    }
    if (isSpotted(unit.hexId, friendly)) {
      visibleEnemyIds.push(unit.id);
      units.push({
        id: unit.id,
        faction: unit.faction,
        hexId: unit.hexId,
        kind: unit.kind,
        toe: unit.toe,
        spotted: true,
      });
    }
  }
  const dumps: DumpState[] = Object.values(state.dumps).filter(
    (d) => d.faction === faction || isSpotted(d.hexId, friendly),
  );
  const trucks: TruckPoolState[] = Object.values(state.trucks).filter(
    (t) => t.faction === faction || isSpotted(t.hexId, friendly),
  );
  return {
    faction,
    gameTurn: state.gameTurn,
    opStage: state.opStage,
    phase: state.phase,
    date: state.date,
    weather: state.weather,
    initiativeHolder: state.initiativeHolder,
    playerA: state.playerA,
    activeFaction: state.activeFaction,
    hexes: state.hexes,
    units,
    dumps: dumps.map((d) =>
      d.faction === faction
        ? d
        : { ...d, fuel: -1, water: -1, stores: -1, ammo: -1 },
    ),
    trucks: trucks.map((t) =>
      t.faction === faction
        ? t
        : {
            ...t,
            fuel: -1,
            water: -1,
            stores: -1,
            ammo: -1,
            cargoFuel: -1,
            cargoWater: -1,
            cargoStores: -1,
            cargoAmmo: -1,
          },
    ),
    ownUnitIds,
    visibleEnemyIds,
  };
}
