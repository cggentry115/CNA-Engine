import type { Faction, GameDate, GameState, StorageType } from "../core/types.js";
import type { EvaporationTable, RuleTables } from "../data/tables.js";
import { appendEvent } from "../core/events.js";

function yearMonthValue(year: number, month: number): number {
  return year * 12 + month;
}

export function commonwealthEarlyWarApplies(
  faction: Faction,
  date: GameDate,
  table: EvaporationTable,
): boolean {
  if (faction !== "commonwealth") return false;
  const now = yearMonthValue(date.year, date.month);
  const from = yearMonthValue(
    table.perGameTurn.commonwealthEarlyWar.from.year,
    table.perGameTurn.commonwealthEarlyWar.from.month,
  );
  const through = yearMonthValue(
    table.perGameTurn.commonwealthEarlyWar.through.year,
    table.perGameTurn.commonwealthEarlyWar.through.month,
  );
  return now >= from && now <= through;
}

export function evaporationRate(
  tables: RuleTables,
  faction: Faction,
  date: GameDate,
  storage: StorageType,
  kind: "per_turn" | "hot",
): number {
  if (tables.evaporation.exemptStorage.includes(storage)) return 0;
  if (kind === "hot") {
    return tables.evaporation.hotWeatherExtra[storage] ?? 0;
  }
  if (commonwealthEarlyWarApplies(faction, date, tables.evaporation)) {
    return tables.evaporation.perGameTurn.commonwealthEarlyWar.rates[storage] ?? 0;
  }
  return tables.evaporation.perGameTurn.default[storage] ?? 0;
}

export function evaporateAmount(stock: number, rate: number): number {
  if (stock <= 0 || rate <= 0) return 0;
  return Math.floor(stock * rate);
}

function applyLoss(
  state: GameState,
  holder: { id: string; fuel: number; water: number },
  storage: StorageType,
  faction: Faction,
  kind: "per_turn" | "hot",
  tables: RuleTables,
): void {
  for (const commodity of ["fuel", "water"] as const) {
    if (!tables.evaporation.appliesTo.includes(commodity)) continue;
    const rate = evaporationRate(tables, faction, state.date, storage, kind);
    const loss = evaporateAmount(holder[commodity], rate);
    if (loss <= 0) continue;
    holder[commodity] -= loss;
    appendEvent(state, "evaporation", {
      holderId: holder.id,
      commodity,
      storage,
      kind,
      rate,
      loss,
      remaining: holder[commodity],
    });
  }
}

function evaporateAll(state: GameState, tables: RuleTables, kind: "per_turn" | "hot"): void {
  for (const dump of Object.values(state.dumps)) {
    applyLoss(state, dump, dump.storageType, dump.faction, kind, tables);
  }
  for (const truck of Object.values(state.trucks)) {
    applyLoss(state, truck, "truck", truck.faction, kind, tables);
    const cargo = { id: `${truck.id}:cargo`, fuel: truck.cargoFuel, water: truck.cargoWater };
    applyLoss(state, cargo, "truck", truck.faction, kind, tables);
    truck.cargoFuel = cargo.fuel;
    truck.cargoWater = cargo.water;
  }
  for (const unit of Object.values(state.units)) {
    applyLoss(state, unit, "unit_tank", unit.faction, kind, tables);
  }
}

export function applyPerTurnEvaporation(state: GameState, tables: RuleTables): void {
  evaporateAll(state, tables, "per_turn");
}

export function applyHotWeatherEvaporation(state: GameState, tables: RuleTables): void {
  if (!state.weather.hot) return;
  evaporateAll(state, tables, "hot");
}
