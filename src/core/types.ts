export type Faction = "commonwealth" | "axis";
export type Nationality =
  | "british"
  | "australian"
  | "indian"
  | "south_african"
  | "new_zealand"
  | "italian"
  | "german";
export type UnitKind = "infantry" | "armor" | "artillery" | "recon" | "hq" | "engineer";
export type UnitSize = "company" | "battalion" | "brigade" | "division" | "hq";
export type TargetClass = "gun" | "armor" | "infantry" | "truck";
export type Commodity = "fuel" | "water" | "stores" | "ammo";
export type StorageType =
  | "dump"
  | "truck"
  | "unit_tank"
  | "jerry_can"
  | "drum"
  | "open"
  | "well"
  | "pipeline"
  | "sea_convoy";
export type WeatherKind = "normal" | "hot" | "sandstorm" | "rain";
export type TruckType = "light" | "medium" | "heavy";
export type TruckLine = "first" | "second" | "third";
export type WellKind = "none" | "bir" | "village" | "major_city" | "oasis";
export type TerrainId =
  | "clear"
  | "gravel"
  | "salt_marsh"
  | "heavy_vegetation"
  | "rough"
  | "mountain"
  | "desert"
  | "delta"
  | "major_city"
  | "swamp"
  | "village"
  | "oasis"
  | "sea";
export type HexsideType =
  | "ridge"
  | "wadi"
  | "up_slope"
  | "down_slope"
  | "up_escarpment"
  | "down_escarpment"
  | "major_river"
  | "minor_river";

export type Phase =
  | "initiative"
  | "stores_expenditure"
  | "initiative_declaration"
  | "weather"
  | "organization"
  | "naval"
  | "air"
  | "movement_a"
  | "combat_a"
  | "trucks_a"
  | "movement_b"
  | "combat_b"
  | "trucks_b"
  | "opstage_end"
  | "game_turn_end";

export interface GameDate {
  year: number;
  month: number;
  week: number;
}

export interface HexState {
  id: string;
  q: number;
  r: number;
  terrain: TerrainId;
  well: WellKind;
  wellDepleted: boolean;
  wellPoisoned: boolean;
  /** [52.16] A failed poison attempt blocks further attempts that Op-Stage. */
  poisonFailedThisStage: boolean;
  roadTo: string[];
  trackTo: string[];
  underlyingTerrain?: TerrainId;
}

export interface HexsideState {
  a: string;
  b: string;
  type: HexsideType;
}

export interface UnitState {
  id: string;
  name: string;
  faction: Faction;
  nationality: Nationality;
  kind: UnitKind;
  size: UnitSize;
  hexId: string;
  toe: number;
  maxToe: number;
  cpa: number;
  cpaSpent: number;
  stacking: number;
  motorized: boolean;
  cohesion: number;
  morale: number;
  fuel: number;
  water: number;
  stores: number;
  ammo: number;
  fuelCapacity: number;
  waterCapacity: number;
  storesCapacity: number;
  ammoCapacity: number;
  fuelUse: number;
  barrage: number;
  antiArmor: number;
  armorProtection: number;
  closeAssaultOff: number;
  closeAssaultDef: number;
  targetClass: TargetClass;
  wateredThisStage: boolean;
  storesReceivedThisTurn: boolean;
  pastaReceivedThisTurn: boolean;
  pastaPenaltyActive: boolean;
  cohesionBeforePasta: number | null;
  halfRation: boolean;
  stagesWithoutWater: number;
  turnsWithoutStores: number;
  pinned: boolean;
  engaged: boolean;
  movedThisStage: boolean;
}

export interface PrisonerPoolState {
  id: string;
  captor: Faction;
  originalFaction: Faction;
  hexId: string;
  points: number;
  guards: number;
  escaped: boolean;
  /** [28.17] True only while the pool is being marched. Stationary camps need one guard. */
  moving: boolean;
  stagesWithoutWater: number;
}

export interface ReplacementDue {
  faction: Faction;
  points: number;
  availableGameTurn: number;
}

export interface DumpState {
  id: string;
  hexId: string;
  faction: Faction;
  originalFaction: Faction;
  /** Faction that captured this dump on justCapturedGameTurn, if that capture is still "just". */
  justCapturedBy: Faction | null;
  justCapturedGameTurn: number;
  /** Game-Turn of the last demolition attempt. -1 if never. [54.14] one attempt per turn. */
  demolitionGameTurn: number;
  storageType: StorageType;
  fuel: number;
  water: number;
  stores: number;
  ammo: number;
}

export interface TruckPoolState {
  id: string;
  faction: Faction;
  hexId: string;
  line: TruckLine;
  truckType: TruckType;
  points: number;
  fuel: number;
  water: number;
  stores: number;
  ammo: number;
  cargoFuel: number;
  cargoWater: number;
  cargoStores: number;
  cargoAmmo: number;
  cpaSpent: number;
}

export interface WeatherState {
  current: WeatherKind;
  hot: boolean;
  roll?: string;
  season?: string;
  locationRoll?: number;
  affectedMaps?: string[];
}

export interface AirPlaceholder {
  implemented: false;
  note: string;
}

export interface NavalPlaceholder {
  implemented: false;
  note: string;
}

export interface GameEvent {
  seq: number;
  gameTurn: number;
  opStage: number;
  phase: Phase;
  type: string;
  payload: Record<string, unknown>;
}

export interface RngState {
  seed: number;
  state: number;
  draws: number;
}

export interface GameState {
  schemaVersion: 1;
  scenarioId: string;
  rulesetId: string;
  seed: number;
  rng: RngState;
  gameTurn: number;
  opStage: number;
  phase: Phase;
  date: GameDate;
  weather: WeatherState;
  mapSection?: string;
  rommelOnMaps?: boolean;
  /**
   * Hex occupied by Rommel. [17.28] adds +1 morale only to Axis units stacked in this hex.
   * rommelOnMaps alone does not mean he is stacked with a unit.
   */
  rommelHexId?: string | null;
  initiativeHolder: Faction | null;
  playerA: Faction | null;
  playerB: Faction | null;
  activeFaction: Faction | null;
  hexes: Record<string, HexState>;
  hexsides: HexsideState[];
  units: Record<string, UnitState>;
  dumps: Record<string, DumpState>;
  trucks: Record<string, TruckPoolState>;
  prisoners: Record<string, PrisonerPoolState>;
  capturedEquipment: Record<Faction, number>;
  replacementsDue: ReplacementDue[];
  air: AirPlaceholder;
  naval: NavalPlaceholder;
  events: GameEvent[];
  nextEventSeq: number;
}

export interface SupplyHolderRef {
  kind: "unit" | "dump" | "truck";
  id: string;
}

export type Order =
  | { type: "pass" }
  | { type: "declare_initiative"; role: "A" | "B" }
  | { type: "distribute_stores"; unitId: string; amount: number; halfRation?: boolean }
  | { type: "distribute_pasta_water"; unitId: string; amount: number }
  | { type: "distribute_water"; unitId: string; amount: number }
  | { type: "draw_well"; unitId: string; dumpId?: string }
  | {
      type: "transfer_supply";
      from: SupplyHolderRef;
      to: SupplyHolderRef;
      commodity: Commodity;
      amount: number;
    }
  | { type: "create_dump"; dumpId: string; hexId: string; storageType?: StorageType }
  | {
      type: "load_truck";
      truckId: string;
      from: SupplyHolderRef;
      commodity: Commodity;
      amount: number;
    }
  | {
      type: "unload_truck";
      truckId: string;
      to: SupplyHolderRef;
      commodity: Commodity;
      amount: number;
    }
  | { type: "move_unit"; unitId: string; path: string[] }
  | { type: "move_trucks"; truckId: string; path: string[] }
  | { type: "barrage"; firerIds: string[]; targetHexId: string }
  | { type: "anti_armor"; firerIds: string[]; targetHexId: string }
  | { type: "close_assault"; attackerIds: string[]; targetHexId: string }
  | { type: "assign_guards"; unitId: string; prisonerId: string; toe: number }
  | { type: "poison_well"; unitId: string }
  | { type: "sweeten_well"; unitId: string }
  | { type: "blow_dump"; unitId: string; dumpId: string; extraThirds?: number };

export interface OrderIssue {
  index: number;
  code: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: OrderIssue[];
}

export interface FactionViewUnit {
  id: string;
  name?: string;
  faction: Faction;
  hexId: string;
  kind?: UnitKind;
  toe?: number;
  cpa?: number;
  cpaSpent?: number;
  cohesion?: number;
  fuel?: number;
  water?: number;
  stores?: number;
  ammo?: number;
  motorized?: boolean;
  spotted: boolean;
}

export interface FactionView {
  faction: Faction;
  gameTurn: number;
  opStage: number;
  phase: Phase;
  date: GameDate;
  weather: WeatherState;
  initiativeHolder: Faction | null;
  playerA: Faction | null;
  activeFaction: Faction | null;
  hexes: Record<string, HexState>;
  units: FactionViewUnit[];
  dumps: DumpState[];
  trucks: TruckPoolState[];
  ownUnitIds: string[];
  visibleEnemyIds: string[];
}

export interface LogisticsNeed {
  unitId: string;
  water: number;
  stores: number;
  pastaWater: number;
  fuelNote: string;
}

export interface TableMeta {
  id: string;
  verified: boolean;
  sourceNote: string;
}
