import type {
  Commodity,
  DumpState,
  GameState,
  SupplyHolderRef,
  TruckPoolState,
  UnitState,
} from "../core/types.js";

export function commodityOf(
  holder: UnitState | DumpState | TruckPoolState,
  commodity: Commodity,
  cargo = false,
): number {
  if ("cargoFuel" in holder && cargo) {
    if (commodity === "fuel") return holder.cargoFuel;
    if (commodity === "water") return holder.cargoWater;
    if (commodity === "stores") return holder.cargoStores;
    return holder.cargoAmmo;
  }
  return holder[commodity];
}

export function setCommodity(
  holder: UnitState | DumpState | TruckPoolState,
  commodity: Commodity,
  value: number,
  cargo = false,
): void {
  if (value < -1e-9) {
    throw new Error(`Negative ${commodity} stock`);
  }
  const rounded = Math.max(0, value);
  if ("cargoFuel" in holder && cargo) {
    if (commodity === "fuel") holder.cargoFuel = rounded;
    else if (commodity === "water") holder.cargoWater = rounded;
    else if (commodity === "stores") holder.cargoStores = rounded;
    else holder.cargoAmmo = rounded;
    return;
  }
  holder[commodity] = rounded;
}

export function resolveHolder(
  state: GameState,
  ref: SupplyHolderRef,
): UnitState | DumpState | TruckPoolState {
  if (ref.kind === "unit") {
    const unit = state.units[ref.id];
    if (!unit) throw new Error(`Unknown unit ${ref.id}`);
    return unit;
  }
  if (ref.kind === "dump") {
    const dump = state.dumps[ref.id];
    if (!dump) throw new Error(`Unknown dump ${ref.id}`);
    return dump;
  }
  const truck = state.trucks[ref.id];
  if (!truck) throw new Error(`Unknown truck pool ${ref.id}`);
  return truck;
}

export function holderHex(holder: UnitState | DumpState | TruckPoolState): string {
  return holder.hexId;
}

export function holderFaction(holder: UnitState | DumpState | TruckPoolState): string {
  return holder.faction;
}

export function unitCapacity(unit: UnitState, commodity: Commodity): number {
  if (commodity === "fuel") return unit.fuelCapacity;
  if (commodity === "water") return unit.waterCapacity;
  if (commodity === "stores") return unit.storesCapacity;
  return unit.ammoCapacity;
}

export function hexHasWell(state: GameState, hexId: string): boolean {
  const hex = state.hexes[hexId];
  return Boolean(hex && hex.well !== "none");
}

export function dumpsInHex(state: GameState, hexId: string, faction?: string): DumpState[] {
  return Object.values(state.dumps).filter(
    (d) => d.hexId === hexId && (faction === undefined || d.faction === faction),
  );
}

export function takeFromHexWater(state: GameState, hexId: string, faction: string, amount: number): number {
  let remaining = amount;
  const dumps = dumpsInHex(state, hexId, faction);
  for (const dump of dumps) {
    const take = Math.min(dump.water, remaining);
    dump.water -= take;
    remaining -= take;
    if (remaining <= 0) return amount;
  }
  const hex = state.hexes[hexId];
  if (hex && (hex.well === "oasis" || hex.well === "major_city")) {
    return amount;
  }
  return amount - remaining;
}
