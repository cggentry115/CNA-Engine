#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  advanceUntilOrders,
  applyOrders,
  createGame,
  deserializeState,
  formatLegalActions,
  formatLogisticsSummary,
  formatPhaseSummary,
  getFactionView,
  getTables,
  inspectLogistics,
  legalActions,
  listUnverifiedTables,
  parseOrders,
  serializeState,
  stepOpStage,
  validateGameState,
  validateOrders,
} from "../index.js";
import type { Faction, GameState } from "../core/types.js";

function usage(): string {
  return `CNA-Engine rules engine

The player chooses orders. The engine does the calculations.

Usage:
  cna new [--scenario starter-oasis|operation-brevity] [--seed N] --out save.json
  cna load --state save.json
  cna phase --state save.json
  cna legal --state save.json --faction commonwealth|axis
  cna inspect --state save.json [--faction commonwealth|axis]
  cna logistics --state save.json
  cna summary --state save.json [--faction commonwealth|axis]
  cna validate --state save.json --faction commonwealth --orders orders.json
  cna apply --state save.json --faction commonwealth --orders orders.json [--out save.json]
  cna step --state save.json [--out save.json] [--until-orders]
  cna tables
  cna help
`;
}

function arg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  return argv[i + 1];
}

function has(argv: string[], name: string): boolean {
  return argv.includes(name);
}

function readState(file: string): GameState {
  return deserializeState(fs.readFileSync(file, "utf8"));
}

function writeState(file: string, state: GameState): void {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, serializeState(state));
}

function asFaction(value: string | undefined): Faction {
  if (value === "commonwealth" || value === "axis") return value;
  throw new Error("Expected --faction commonwealth|axis");
}

export function runCli(argv: string[]): number {
  const cmd = argv[0] ?? "help";
  try {
    if (cmd === "help" || cmd === "--help" || cmd === "-h") {
      process.stdout.write(usage());
      return 0;
    }
    if (cmd === "tables") {
      const tables = getTables();
      process.stdout.write(
        `${JSON.stringify(
          {
            rulesetId: tables.manifest.id,
            verified: tables.manifest.verified,
            unverified: listUnverifiedTables(tables),
            sourceNote: tables.manifest.sourceNote,
          },
          null,
          2,
        )}\n`,
      );
      return 0;
    }
    if (cmd === "new") {
      const scenario = arg(argv, "--scenario") ?? "starter-oasis";
      const seedRaw = arg(argv, "--seed");
      const out = arg(argv, "--out");
      if (!out) throw new Error("cna new requires --out");
      const state = createGame(scenario, seedRaw ? Number(seedRaw) : undefined);
      writeState(out, state);
      process.stdout.write(`Wrote ${out} (${state.scenarioId}, seed ${state.seed}, phase ${state.phase})\n`);
      process.stdout.write(formatPhaseSummary(state));
      return 0;
    }
    const statePath = arg(argv, "--state");
    if (!statePath && cmd !== "help") throw new Error("This command requires --state");
    const state = readState(statePath!);
    const schema = validateGameState(state);
    if (!schema.ok) throw new Error(`Save failed validation:\n- ${schema.errors.join("\n- ")}`);
    if (cmd === "load") {
      process.stdout.write(`Loaded ${statePath} (${state.scenarioId}, seed ${state.seed})\n`);
      process.stdout.write(formatPhaseSummary(state));
      return 0;
    }
    if (cmd === "phase") {
      process.stdout.write(formatPhaseSummary(state));
      return 0;
    }
    if (cmd === "legal") {
      const faction = asFaction(arg(argv, "--faction"));
      process.stdout.write(formatLegalActions(legalActions(state, faction)));
      return 0;
    }
    if (cmd === "summary") {
      const factionRaw = arg(argv, "--faction");
      process.stdout.write(formatLogisticsSummary(state, factionRaw ? asFaction(factionRaw) : undefined));
      return 0;
    }
    if (cmd === "inspect") {
      const faction = arg(argv, "--faction");
      if (faction) {
        process.stdout.write(`${JSON.stringify(getFactionView(state, asFaction(faction)), null, 2)}\n`);
      } else {
        process.stdout.write(
          `${JSON.stringify(
            {
              scenarioId: state.scenarioId,
              gameTurn: state.gameTurn,
              opStage: state.opStage,
              phase: state.phase,
              date: state.date,
              weather: state.weather,
              initiativeHolder: state.initiativeHolder,
              playerA: state.playerA,
              activeFaction: state.activeFaction,
              units: Object.values(state.units).map((u) => ({
                id: u.id,
                faction: u.faction,
                hexId: u.hexId,
                toe: u.toe,
                cpaSpent: u.cpaSpent,
                fuel: u.fuel,
                water: u.water,
                cohesion: u.cohesion,
              })),
              dumps: Object.values(state.dumps),
              trucks: Object.values(state.trucks).map((t) => ({
                id: t.id,
                hexId: t.hexId,
                points: t.points,
                cargoFuel: t.cargoFuel,
              })),
              events: state.events.length,
            },
            null,
            2,
          )}\n`,
        );
      }
      return 0;
    }
    if (cmd === "logistics") {
      process.stdout.write(`${JSON.stringify(inspectLogistics(state), null, 2)}\n`);
      return 0;
    }
    if (cmd === "validate" || cmd === "apply") {
      const faction = asFaction(arg(argv, "--faction"));
      const ordersPath = arg(argv, "--orders");
      if (!ordersPath) throw new Error(`${cmd} requires --orders`);
      const orders = parseOrders(JSON.parse(fs.readFileSync(ordersPath, "utf8")) as unknown);
      if (cmd === "validate") {
        const result = validateOrders(state, faction, orders);
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return result.ok ? 0 : 2;
      }
      const next = applyOrders(state, faction, orders);
      const out = arg(argv, "--out") ?? statePath!;
      writeState(out, next);
      process.stdout.write(`Applied ${orders.length} order(s); wrote ${out} (phase ${next.phase})\n`);
      process.stdout.write(formatPhaseSummary(next));
      return 0;
    }
    if (cmd === "step") {
      const next = has(argv, "--until-orders") ? advanceUntilOrders(stepOpStage(state)) : stepOpStage(state);
      const out = arg(argv, "--out") ?? statePath!;
      writeState(out, next);
      process.stdout.write(
        `Stepped to GT${next.gameTurn} OS${next.opStage} ${next.phase}; wrote ${out}\n`,
      );
      process.stdout.write(formatPhaseSummary(next));
      return 0;
    }
    throw new Error(`Unknown command ${cmd}\n${usage()}`);
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("cli/index.js") || entry.endsWith("cli/index.ts")) {
  process.exit(runCli(process.argv.slice(2)));
}
