import type { GameState, LogisticsNeed, TruckPoolState, UnitState } from "../core/types.js";
import type { RuleTables } from "../data/tables.js";

export function storesNeed(unit: UnitState, tables: RuleTables, halfRation = false): number {
  if (unit.kind === "hq" || unit.kind === "engineer") {
    return tables.consumption.stores.hqOrEngineerPerGameTurn;
  }
  const per = halfRation
    ? tables.consumption.stores.halfRationPerToe
    : tables.consumption.stores.perToePerGameTurn;
  return unit.toe * per;
}

export function waterNeed(unit: UnitState, state: GameState, tables: RuleTables): number {
  const hot = state.weather.hot ? tables.consumption.water.hotWeatherMultiplier : 1;
  if (!unit.motorized || unit.kind === "infantry") {
    // [52.41] Each infantry battalion or company, regardless of TOE, requires 1 Water Point per Op-Stage.
    return tables.consumption.water.infantryBattalionPerOpStage * hot;
  }
  if (unit.cpaSpent <= 0 && !unit.movedThisStage) {
    return 0;
  }
  return unit.toe * tables.consumption.water.vehicleToeIfSpentCpa * hot;
}

export function truckWaterNeed(truck: TruckPoolState, state: GameState, tables: RuleTables): number {
  if (truck.cpaSpent <= 0) return 0;
  const hot = state.weather.hot ? tables.consumption.water.hotWeatherMultiplier : 1;
  return truck.points * tables.consumption.water.truckPointIfSpentCpa * hot;
}

export function pastaWaterNeed(unit: UnitState, tables: RuleTables): number {
  if (unit.nationality !== tables.pasta.appliesToNationality) return 0;
  if (!tables.pasta.appliesToUnitSizes.includes(unit.size)) return 0;
  return tables.pasta.extraWaterWhenReceivingStores;
}

export function fuelForMovement(
  unit: UnitState,
  movementCp: number,
  tables: RuleTables,
): number {
  if (!unit.motorized || movementCp <= 0) return 0;
  const group = tables.movement.fuelCpGroupSize;
  const groups = Math.ceil(movementCp / group);
  const recceRate = tables.consumption.fuel.recceFuelPerToePerCpGroup;
  const rate =
    unit.kind === "recon"
      ? recceRate
      : unit.fuelUse || tables.consumption.fuel.defaultConsumptionPerToePerCpGroup;
  return unit.toe * rate * groups;
}

export function truckFuelForMovement(
  truck: TruckPoolState,
  movementCp: number,
  tables: RuleTables,
): number {
  if (movementCp <= 0) return 0;
  const groups = Math.ceil(movementCp / tables.movement.fuelCpGroupSize);
  return truck.points * tables.consumption.fuel.truckFuelPerPointPerCpGroup * groups;
}

export function computeLogisticsNeeds(state: GameState, tables: RuleTables): LogisticsNeed[] {
  return Object.values(state.units).map((unit) => ({
    unitId: unit.id,
    water: waterNeed(unit, state, tables),
    stores: storesNeed(unit, tables, unit.halfRation),
    pastaWater: pastaWaterNeed(unit, tables),
    fuelNote: unit.motorized
      ? `Fuel is charged on movement: toe * fuelUse * ceil(moveCp / ${tables.movement.fuelCpGroupSize})`
      : "Non-motorized units do not burn fuel for movement",
  }));
}
