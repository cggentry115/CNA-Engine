# CNA-Engine architecture

This is the contributor guide for the human-playable engine. The player chooses actions. The engine validates those actions, does the calculations, and writes a new `GameState` plus an append-only event log. A later AI team uses the same JSON interface.

Rule numbers live in `data/tables/`. Anything tagged `"verified": false` is not an official 1979 SPI value. See [RULES_IMPORT.md](RULES_IMPORT.md).

## State-machine loop

Every play step is:

```
GameState + Order[]  →  validate  →  apply  →  new GameState + EventLog
```

1. Load or create a `GameState`. Saves are plain JSON. `deserializeState` rejects a save that fails schema checks and prints the field path.
2. Read the current phase with `phaseSummary(state)`.
3. If the phase accepts orders, the acting faction submits `Order[]`. `parseOrders` checks the JSON shape. `validateOrders` checks the rules for this phase, faction, and board.
4. `applyOrders` clones the state, applies each legal order, and appends events. Illegal orders throw; the original state is unchanged.
5. If the phase is automatic, call `advanceOpStage` / `stepOpStage`. Automatic phases roll initiative, weather, placeholders, and end-of-stage logistics.
6. Repeat. `advanceUntilOrders` steps through automatic phases until a player decision is required.

The same loop is available as:

- Library: `createGame`, `legalActions`, `validateOrders`, `applyOrders`, `advanceOpStage`, `replayGame`
- CLI: `cna new`, `cna load`, `cna phase`, `cna legal`, `cna apply`, `cna step`, `cna summary`

Replay is deterministic. `replayGame({ scenarioId, seed, steps })` starts from the scenario seed and applies the recorded steps. The same seed and order log produce byte-for-byte identical `serializeState` output and event logs.

## Phase pipeline

The Op-Stage machine follows the Logistics Game outline in simplified form:

1. `initiative` — automatic dice plus ratings
2. `stores_expenditure` — both sides issue stores (and Italian pasta water)
3. For each of three Op-Stages:
   - `initiative_declaration` — initiative holder chooses Player A or B
   - `weather` — automatic
   - `organization` — water, wells, dumps, truck load/unload
   - `naval`, `air` — placeholders
   - Player A: `movement_a` → `combat_a` → `trucks_a`
   - Player B: `movement_b` → `combat_b` → `trucks_b`
   - `opstage_end` — water consumption, rest reorganization, stage flags
4. After Op-Stage 3: `game_turn_end` — stores shortage, evaporation, pasta resolution

`phaseAcceptsOrders(phase)` is true for initiative declaration, stores, organization, movement, combat, and truck convoy. All other phases are automatic.

## Folder responsibilities

| Path | Responsibility |
| --- | --- |
| `data/tables/` | CRTs, TEC, morale, prisoners, wells, dumps, consumption, evaporation, weather, initiative. Loaded and schema-checked at startup. |
| `data/scenarios/` | Starting `GameState` fixtures and OOBs. |
| `data/oa/` | Organization at Arrival notes. OA mappings stay unverified unless the source line is unambiguous. |
| `src/core/` | `GameState`, orders, schema checks, RNG, event log, phase machine, replay. |
| `src/data/` | Table loading and low-level schema helpers. |
| `src/scenario/` | Scenario JSON → initial `GameState`. |
| `src/map/` | Hex adjacency, movement cost, stacking. |
| `src/logistics/` | Water, stores, fuel, pasta, evaporation, dumps, wells, trucks, prisoners, attrition. |
| `src/combat/` | Chart lookups, morale, retreat, and the barrage / anti-armor / close-assault resolver. |
| `src/api/` | Public JSON API, fog-of-war view, `legalActions`, phase and logistics summaries. |
| `src/cli/` | Human commands over the same API. |
| `tests/` | Rule, schema, replay, CLI, and scenario tests. |
| `docs/` | Contributor and import notes. |

Do not put rule numbers in TypeScript when a table can hold them. Do not hide calculations in prompts or CLI formatting.

## JSON interface for humans and later agents

Agents should:

1. Read `getFactionView(state, faction)` or `legalActions(state, faction)`, not the hidden opposing stocks.
2. Submit the same `Order[]` JSON the CLI accepts.
3. Call `validateOrders` before `applyOrders`.
4. Call `advanceOpStage` when `phaseSummary(state).automatic` is true.
5. Treat `verified: false` tables and OOB stats as non-authoritative.

`legalActions` returns concrete orders that currently pass `validateOrders` if submitted alone. It lists pass, phase-specific logistics, one-hex moves, and adjacent combat. It is an observation helper, not a full search of every multi-hex path.

## Checklist: add or verify a CNA rule

Use this list for every rule change.

1. **Cite the source.** Record the case number, chart name, and file (July 2021 PDF, Charts and Tables PNG, incorporated errata, or 1979 scan OCR). If the OCR is noisy or the line is incomplete, stop and leave the value unverified.
2. **Put numbers in data.** Add or edit JSON under `data/tables/` or `data/scenarios/`. Keep `"verified": false` until a human has checked the printed source.
3. **Keep the state machine intact.** A new player decision is an `Order` type. A new automatic calculation belongs in the phase that the rules name.
4. **Validate inputs.** Extend `src/core/schema.ts` if `GameState` or `Order` gains a field. Errors must name the path, for example `orders[0].unitId must be a non-empty string`.
5. **Validate, then apply.** `validateOrders` must reject illegal use before `applyOrders` mutates a clone.
6. **Log the result.** Append an event with the inputs and the computed outputs a player would write on a log sheet.
7. **Write a test that would fail without the rule.** Prefer a rulebook example with the printed numbers. Cover the illegal case as well as the legal case.
8. **Prove replay still holds.** If the rule rolls dice or changes state, include it in a seed-plus-orders replay and assert identical serialized state and events.
9. **Expose it to humans.** If the player can choose the action, `legalActions` and `cna legal` should list it when it is currently legal.
10. **Run the suite.** `npm test` and `npm run build` must pass. Update `docs/RULES_IMPORT.md` if a table or OOB changes verification status.

## Checklist: verify an existing rule

1. Find the implementing function and the table fields it reads.
2. Re-read the cited case or chart. Do not trust a previous transcription or OCR without checking the source named in `sourceNote`.
3. If the printed value matches, leave `"verified": true` and keep the citation.
4. If the printed value differs, fix the JSON or code, add a regression test, and update the citation.
5. If the source is missing or ambiguous, set `"verified": false` and say why. Never guess.

## What this engine still does not do

`GameState` now also stores prisoner pools, captured equipment TOE, well depletion and poison flags, and engaged markers. Close assault applies morale [17.4], retreat [15.82], pin [12.44]/[15.56], surrender [15.88]/[17.25], and prisoner conversion [15.89]/[28.11].

[17.28] adds one to Axis morale only when `rommelHexId` is the hex those units occupy. `rommelOnMaps` means Rommel is somewhere on the maps; it does not mean he is stacked with the assault, so it does not add the modifier. Pins from barrage or assault clear when the Combat Segment ends, before the Truck Phase [12.44]. A failed well-poison roll blocks another attempt on that well for the rest of the Op-Stage [52.16].

Air and naval play, breakdown, rail, construction except dump creation, patrols, prisoner truck movement, and full secret combat plotting remain unimplemented. Fog of war is adjacency spotting. Operation Brevity combat stats stay unverified until OA ID codes can be joined to a readable Unit Characteristics chart. Prisoner water consumption and captured dump fuel/water fractions stay unverified because those numbers are not printed.
