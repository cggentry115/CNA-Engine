# CNA-Engine

Deterministic TypeScript rules and logistics engine for *Campaign for North Africa*. The player chooses actions; the engine does the calculations. A later AI team can drive the same JSON interface. Contributor design notes are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Rule tables that could be read from the July 2021 PDFs, incorporated errata, and the official Charts and Tables PNGs are marked `"verified": true`. See [docs/RULES_IMPORT.md](docs/RULES_IMPORT.md).

Verified tables include evaporation, pasta, attrition, terrain [8.37], CPA [6.3], stacking [9.4], trucks [54.2], weather [29.61]/[29.7], initiative [7.2], morale [17.4], prisoners [15.89], wells [52.7]/[52.8], and the barrage, anti-armor, and close-assault CRTs.

Still unverified: `consumption.json` default vehicle fuel rate, `movement.json` `gunCpaZeroTreatedAs`, `dumps.json` captured fuel/water fractions, prisoner water consumption, Operation Brevity unit stats and Map C terrain, and the invented starter fixture.

## Architecture

```
data/tables/          Data-driven CRTs, TEC, consumption, evaporation
data/scenarios/       starter-oasis engine fixture; Operation Brevity OOB
src/core/             GameState, seeded RNG, event log, Op-Stage machine, orders
src/logistics/        Water, stores, fuel, pasta, evaporation, dumps, trucks, attrition
src/map/              Axial hexes, pathfinding, stacking, movement cost
src/combat/           Pluggable barrage / anti-armor / close-assault resolver
src/api/              getFactionView, validateOrders, applyOrders, advanceOpStage
src/cli/              Inspect, logistics, validate/apply orders, step phases
```

`GameState` is plain JSON: game turn, Op-Stage, weather, hexes, units, dumps, truck pools, prisoner pools, captured equipment, fuel/water/stores/ammo, air/naval placeholders, RNG state, and an append-only event log.

The Op-Stage machine follows the Logistics Game outline in simplified form:

1. Initiative
2. Stores expenditure (once per Game-Turn)
3. For each of three Op-Stages: initiative declaration, weather, organization, naval/air placeholders, Player A then Player B movement → combat → truck convoy, Op-Stage end
4. Game-Turn end (stores shortage + per-turn evaporation)

All dice go through a seeded Mulberry32 RNG. Replaying the same seed and orders reproduces the same events.

## Setup

```bash
npm install
npm test
npm run build
```

## CLI

```bash
npm run build
node dist/cli/index.js new --scenario starter-oasis --seed 194103 --out saves/game.json
node dist/cli/index.js new --scenario operation-brevity --seed 194105 --out saves/brevity.json
node dist/cli/index.js load --state saves/game.json
node dist/cli/index.js step --state saves/game.json --out saves/game.json --until-orders
node dist/cli/index.js phase --state saves/game.json
node dist/cli/index.js legal --state saves/game.json --faction commonwealth
node dist/cli/index.js inspect --state saves/game.json
node dist/cli/index.js inspect --state saves/game.json --faction axis
node dist/cli/index.js logistics --state saves/game.json
node dist/cli/index.js summary --state saves/game.json
node dist/cli/index.js validate --state saves/game.json --faction commonwealth --orders orders.json
node dist/cli/index.js apply --state saves/game.json --faction commonwealth --orders orders.json --out saves/game.json
node dist/cli/index.js tables
```

Example stores orders (`orders.json`):

```json
[
  { "type": "distribute_stores", "unitId": "cw-rnf", "amount": 24 },
  { "type": "distribute_stores", "unitId": "cw-hussars", "amount": 20 }
]
```

## Programmatic API (Phase 2)

```ts
import {
  createGame,
  getFactionView,
  validateOrders,
  applyOrders,
  advanceOpStage,
} from "./dist/index.js";

let state = createGame("starter-oasis", 194103);
state = advanceOpStage(state);
const view = getFactionView(state, "axis"); // fog-of-war filtered
const orders = [{ type: "distribute_stores", unitId: "ax-panzer", amount: 20 }];
const check = validateOrders(state, "axis", orders);
if (check.ok) state = applyOrders(state, "axis", orders);
```

Phase 2 agents should:

1. Read only `getFactionView(state, faction)` — never the hidden `GameState`.
2. Emit JSON orders from the same schema the CLI accepts.
3. Call `validateOrders` before `applyOrders`.
4. Call `advanceOpStage` when the current phase is automatic or both sides have passed.
5. Treat any table with `verified: false` as non-authoritative.

The same functions are MCP-friendly: they take and return JSON-serializable objects and do not hide math inside prompts.

## Tests

Vitest covers table validation, verified rulebook calculations, RNG replay, logistics math, evaporation, the pasta rule, movement/CPA/stacking, combat CRT resolution, fog-of-war, the Op-Stage machine, schema checks, end-to-end deterministic replay, CLI/session commands, observation helpers, the starter oasis fixture, the Operation Brevity OOB load, and the archive OA check.

## Limitations

- Air and naval phases are placeholders.
- Breakdown, rail, construction, patrols, and full secret combat plotting are not implemented.
- Official CRTs, TEC, weather, and initiative ratings are imported from the Charts and Tables PNGs.
- Fog of war is adjacency-based spotting, not the full CNA patrol/recon system.
- Well draws from villages/birs use a fixed starter yield; oasis and major-city wells are unlimited.
- Operation Brevity unit TOE/CPA/combat ratings remain unverified. The 1979 scan OCR gives a readable OA line for 2 RTR only; 4 RTR and the other Brevity units stay unverified because the OCR is noisy. Map C terrain is unverified.
- Close-assault morale and full prisoner-table resolution are not implemented.
