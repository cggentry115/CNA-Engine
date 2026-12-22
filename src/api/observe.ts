import type { Faction, GameState, Order, Phase } from "../core/types.js";
import { getTables, inspectLogistics, phaseAcceptsOrders } from "../core/engine.js";
import { validateOrders } from "../core/orders.js";
import { storesNeed, pastaWaterNeed } from "../logistics/consumption.js";
import { neighborsOnMap } from "../map/movement.js";
import { getFactionView } from "./view.js";

export interface PhaseSummary {
  scenarioId: string;
  gameTurn: number;
  opStage: number;
  phase: Phase;
  date: GameState["date"];
  weather: GameState["weather"];
  acceptsOrders: boolean;
  automatic: boolean;
  initiativeHolder: Faction | null;
  playerA: Faction | null;
  playerB: Faction | null;
  activeFaction: Faction | null;
  actingFactions: Faction[];
  instruction: string;
}

export interface LegalAction {
  label: string;
  order: Order;
}

export interface LegalActionsView {
  faction: Faction;
  phase: Phase;
  acceptsOrders: boolean;
  canAct: boolean;
  reason: string | null;
  orderTypes: string[];
  actions: LegalAction[];
}

function other(faction: Faction): Faction {
  return faction === "commonwealth" ? "axis" : "commonwealth";
}

function actingFactions(state: GameState): Faction[] {
  if (!phaseAcceptsOrders(state.phase)) return [];
  if (state.phase === "stores_expenditure" || state.phase === "organization") {
    return ["commonwealth", "axis"];
  }
  if (state.phase === "initiative_declaration") {
    return state.initiativeHolder ? [state.initiativeHolder] : [];
  }
  if (state.activeFaction) return [state.activeFaction];
  return [];
}

export function phaseSummary(state: GameState): PhaseSummary {
  const accepts = phaseAcceptsOrders(state.phase);
  const actors = actingFactions(state);
  let instruction = "This phase is automatic. Call advance or `cna step`.";
  if (accepts && actors.length === 2) {
    instruction = "Both sides submit logistics orders, then advance the phase.";
  } else if (accepts && actors.length === 1) {
    instruction = `${actors[0]} submits orders, or pass, then advance the phase.`;
  } else if (accepts) {
    instruction = "This phase accepts orders, but no acting faction is set yet.";
  }
  return {
    scenarioId: state.scenarioId,
    gameTurn: state.gameTurn,
    opStage: state.opStage,
    phase: state.phase,
    date: state.date,
    weather: state.weather,
    acceptsOrders: accepts,
    automatic: !accepts,
    initiativeHolder: state.initiativeHolder,
    playerA: state.playerA,
    playerB: state.playerB,
    activeFaction: state.activeFaction,
    actingFactions: actors,
    instruction,
  };
}

function orderTypesFor(phase: Phase): string[] {
  if (phase === "initiative_declaration") return ["declare_initiative", "pass"];
  if (phase === "stores_expenditure") {
    return ["distribute_stores", "distribute_pasta_water", "pass"];
  }
  if (phase === "organization") {
    return [
      "distribute_water",
      "draw_well",
      "poison_well",
      "sweeten_well",
      "blow_dump",
      "assign_guards",
      "transfer_supply",
      "create_dump",
      "load_truck",
      "unload_truck",
      "pass",
    ];
  }
  if (phase === "movement_a" || phase === "movement_b") {
    return ["move_unit", "poison_well", "sweeten_well", "blow_dump", "pass"];
  }
  if (phase === "combat_a" || phase === "combat_b") {
    return ["barrage", "anti_armor", "close_assault", "blow_dump", "pass"];
  }
  if (phase === "trucks_a" || phase === "trucks_b") {
    return ["move_trucks", "blow_dump", "assign_guards", "pass"];
  }
  return [];
}

function pushSpecialOrders(
  state: GameState,
  faction: Faction,
  actions: LegalAction[],
): void {
  for (const unit of Object.values(state.units)) {
    if (unit.faction !== faction || unit.toe <= 0) continue;
    const hex = state.hexes[unit.hexId];
    if (hex && (hex.well === "village" || hex.well === "bir") && !hex.wellPoisoned && !hex.poisonFailedThisStage) {
      pushIfLegal(
        state,
        faction,
        { type: "poison_well", unitId: unit.id },
        `Poison the well at ${unit.hexId} with ${unit.id}`,
        actions,
      );
    }
    if (hex?.wellPoisoned) {
      pushIfLegal(
        state,
        faction,
        { type: "sweeten_well", unitId: unit.id },
        `Sweeten the well at ${unit.hexId} with ${unit.id}`,
        actions,
      );
    }
    if (unit.kind !== "artillery") {
      for (const dump of Object.values(state.dumps)) {
        if (dump.hexId !== unit.hexId) continue;
        pushIfLegal(
          state,
          faction,
          { type: "blow_dump", unitId: unit.id, dumpId: dump.id },
          `Blow dump ${dump.id} with ${unit.id}`,
          actions,
        );
      }
    }
    if (unit.kind === "infantry" || unit.targetClass === "infantry") {
      for (const pool of Object.values(state.prisoners)) {
        if (pool.hexId !== unit.hexId || pool.captor !== faction || pool.points <= 0) continue;
        pushIfLegal(
          state,
          faction,
          { type: "assign_guards", unitId: unit.id, prisonerId: pool.id, toe: 1 },
          `Assign 1 guard TOE from ${unit.id} to ${pool.id}`,
          actions,
        );
      }
    }
  }
}

function pushIfLegal(
  state: GameState,
  faction: Faction,
  order: Order,
  label: string,
  out: LegalAction[],
): void {
  const check = validateOrders(state, faction, [order], getTables());
  if (check.ok) out.push({ label, order });
}

export function legalActions(state: GameState, faction: Faction): LegalActionsView {
  const tables = getTables();
  const summary = phaseSummary(state);
  const canAct = summary.actingFactions.includes(faction);
  const actions: LegalAction[] = [];
  if (!summary.acceptsOrders) {
    return {
      faction,
      phase: state.phase,
      acceptsOrders: false,
      canAct: false,
      reason: `Phase ${state.phase} is automatic`,
      orderTypes: [],
      actions: [],
    };
  }
  if (!canAct) {
    return {
      faction,
      phase: state.phase,
      acceptsOrders: true,
      canAct: false,
      reason: `It is not ${faction}'s opportunity to submit orders`,
      orderTypes: orderTypesFor(state.phase),
      actions: [],
    };
  }

  pushIfLegal(state, faction, { type: "pass" }, "Pass", actions);

  if (state.phase === "initiative_declaration") {
    pushIfLegal(
      state,
      faction,
      { type: "declare_initiative", role: "A" },
      "Declare as Player A",
      actions,
    );
    pushIfLegal(
      state,
      faction,
      { type: "declare_initiative", role: "B" },
      "Declare as Player B",
      actions,
    );
  }

  if (state.phase === "stores_expenditure") {
    for (const unit of Object.values(state.units)) {
      if (unit.faction !== faction || unit.toe <= 0) continue;
      const amount = storesNeed(unit, tables);
      pushIfLegal(
        state,
        faction,
        { type: "distribute_stores", unitId: unit.id, amount },
        `Issue ${amount} stores to ${unit.id}`,
        actions,
      );
      const pasta = pastaWaterNeed(unit, tables);
      if (pasta > 0) {
        pushIfLegal(
          state,
          faction,
          { type: "distribute_pasta_water", unitId: unit.id, amount: pasta },
          `Issue ${pasta} pasta water to ${unit.id}`,
          actions,
        );
      }
    }
  }

  if (state.phase === "organization") {
    pushSpecialOrders(state, faction, actions);
    for (const unit of Object.values(state.units)) {
      if (unit.faction !== faction || unit.toe <= 0) continue;
      const space = Math.max(0, unit.waterCapacity - unit.water);
      if (space > 0) {
        pushIfLegal(
          state,
          faction,
          { type: "distribute_water", unitId: unit.id, amount: space },
          `Fill water for ${unit.id} (${space})`,
          actions,
        );
      }
      if (state.hexes[unit.hexId]?.well && state.hexes[unit.hexId]?.well !== "none") {
        pushIfLegal(
          state,
          faction,
          { type: "draw_well", unitId: unit.id },
          `Draw well with ${unit.id}`,
          actions,
        );
      }
    }
  }

  if (state.phase === "movement_a" || state.phase === "movement_b") {
    pushSpecialOrders(state, faction, actions);
    for (const unit of Object.values(state.units)) {
      if (unit.faction !== faction || unit.toe <= 0) continue;
      for (const dest of neighborsOnMap(state, unit.hexId)) {
        pushIfLegal(
          state,
          faction,
          { type: "move_unit", unitId: unit.id, path: [unit.hexId, dest] },
          `Move ${unit.id} to ${dest}`,
          actions,
        );
      }
    }
  }

  if (state.phase === "trucks_a" || state.phase === "trucks_b") {
    pushSpecialOrders(state, faction, actions);
    for (const truck of Object.values(state.trucks)) {
      if (truck.faction !== faction || truck.points <= 0) continue;
      for (const dest of neighborsOnMap(state, truck.hexId)) {
        pushIfLegal(
          state,
          faction,
          { type: "move_trucks", truckId: truck.id, path: [truck.hexId, dest] },
          `Move trucks ${truck.id} to ${dest}`,
          actions,
        );
      }
    }
  }

  if (state.phase === "combat_a" || state.phase === "combat_b") {
    pushSpecialOrders(state, faction, actions);
    const enemyHexes = new Set<string>();
    for (const unit of Object.values(state.units)) {
      if (unit.faction !== faction && unit.toe > 0) enemyHexes.add(unit.hexId);
    }
    for (const targetHexId of enemyHexes) {
      const firers = Object.values(state.units)
        .filter(
          (u) =>
            u.faction === faction &&
            u.toe > 0 &&
            neighborsOnMap(state, u.hexId).includes(targetHexId),
        )
        .map((u) => u.id);
      if (firers.length === 0) continue;
      pushIfLegal(
        state,
        faction,
        { type: "barrage", firerIds: firers, targetHexId },
        `Barrage ${targetHexId} with ${firers.join(", ")}`,
        actions,
      );
      pushIfLegal(
        state,
        faction,
        { type: "anti_armor", firerIds: firers, targetHexId },
        `Anti-armor fire at ${targetHexId}`,
        actions,
      );
      pushIfLegal(
        state,
        faction,
        { type: "close_assault", attackerIds: firers, targetHexId },
        `Close assault ${targetHexId}`,
        actions,
      );
    }
  }

  return {
    faction,
    phase: state.phase,
    acceptsOrders: true,
    canAct: true,
    reason: null,
    orderTypes: orderTypesFor(state.phase),
    actions,
  };
}

export function formatPhaseSummary(state: GameState): string {
  const s = phaseSummary(state);
  const lines = [
    `Scenario ${s.scenarioId}`,
    `Game-Turn ${s.gameTurn}, Op-Stage ${s.opStage}, phase ${s.phase}`,
    `Date ${s.date.year}-${String(s.date.month).padStart(2, "0")} week ${s.date.week}`,
    `Weather ${s.weather.current}${s.weather.hot ? " (hot)" : ""}`,
    `Initiative ${s.initiativeHolder ?? "unresolved"}; Player A ${s.playerA ?? "-"}; active ${s.activeFaction ?? "-"}`,
    s.instruction,
  ];
  return `${lines.join("\n")}\n`;
}

export function formatLogisticsSummary(state: GameState, faction?: Faction): string {
  const tables = getTables();
  const logistics = inspectLogistics(state, tables);
  const lines = [formatPhaseSummary(state).trimEnd(), "", "Logistics needs:"];
  const needs = faction
    ? logistics.needs.filter((n) => state.units[n.unitId]?.faction === faction)
    : logistics.needs;
  if (needs.length === 0) lines.push("  (none)");
  for (const need of needs) {
    const unit = state.units[need.unitId];
    lines.push(
      `  ${need.unitId} @ ${unit?.hexId ?? "?"}: water ${need.water}, stores ${need.stores}, pasta ${need.pastaWater}; fuel ${unit?.fuel ?? "?"}/${unit?.fuelCapacity ?? "?"}`,
    );
  }
  lines.push("", "Dumps:");
  const dumps = faction ? logistics.dumps.filter((d) => d.faction === faction) : logistics.dumps;
  if (dumps.length === 0) lines.push("  (none)");
  for (const dump of dumps) {
    lines.push(
      `  ${dump.id} ${dump.faction} @ ${dump.hexId}: fuel ${dump.fuel}, water ${dump.water}, stores ${dump.stores}, ammo ${dump.ammo}`,
    );
  }
  lines.push("", "Recent events:");
  const recent = state.events.slice(-12);
  if (recent.length === 0) lines.push("  (none)");
  for (const event of recent) {
    lines.push(
      `  #${event.seq} GT${event.gameTurn} OS${event.opStage} ${event.phase} ${event.type} ${JSON.stringify(event.payload)}`,
    );
  }
  if (faction) {
    const view = getFactionView(state, faction);
    lines.push("", `Faction view ${faction}: own ${view.ownUnitIds.length}, spotted enemy ${view.visibleEnemyIds.length}`);
  }
  return `${lines.join("\n")}\n`;
}

export function formatLegalActions(view: LegalActionsView): string {
  const lines = [
    `Legal actions for ${view.faction} in ${view.phase}`,
    view.canAct ? "You may submit orders now." : view.reason ?? "Cannot act",
    `Order types: ${view.orderTypes.join(", ") || "(none)"}`,
  ];
  if (view.actions.length === 0) lines.push("No concrete legal orders listed.");
  for (const [i, action] of view.actions.entries()) {
    lines.push(`  ${i + 1}. ${action.label}`);
    lines.push(`     ${JSON.stringify(action.order)}`);
  }
  return `${lines.join("\n")}\n`;
}

export { other };
