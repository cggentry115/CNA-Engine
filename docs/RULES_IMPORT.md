# Importing verified CNA tables and Orders of Battle

Phase 2 now includes the official Charts and Tables PNGs. Numbers below were read from those charts or from the July 2021 rule PDFs and incorporated errata. Anything unreadable or absent stays `"verified": false`. Schema stub zeros are not official values.

Sources used:

- `Rules_Land_07-2021.pdf`
- `Rules_Air_and_Logistics_07-2021.pdf`
- `Rules_Scenarios_07-2021.pdf`
- `incorporated_errata.txt`
- `CNA_Operation_Brevity.pdf`
- `buildFile.xml` (VASSAL piece names only)
- Charts and Tables PNGs (`cna_charts_and_tables.zip`)

## Fully verified tables

| File | Source |
| --- | --- |
| `data/tables/evaporation.json` | Fuel/water evaporation [49.3], [52.44], hot weather [29.34] |
| `data/tables/pasta.json` | Italian Pasta Rule [52.6] |
| `data/tables/attrition.json` | Stores shortage [51.21], half-ration [51.23], water shortage [52.51]–[52.53], cohesion [6.23], [6.24], [6.26] |
| `data/tables/terrain.json` | Terrain Effects Chart [8.37] and track errata |
| `data/tables/cpa.json` | Capability Point Expenditure Summary [6.3] |
| `data/tables/stacking.json` | Stacking Point Values [9.4] |
| `data/tables/trucks.json` | Truck Characteristics Chart [54.2] |
| `data/tables/weather.json` | Weather Table [29.61] and Foul Weather Location Table [29.7] |
| `data/tables/initiative.json` | Initiative Ratings Chart [7.2] |
| `data/tables/crt-barrage.json` | Barrage CRT [12.6] |
| `data/tables/crt-anti-armor.json` | Anti-Armor CRT [14.6] |
| `data/tables/crt-close-assault.json` | Close Assault CRT [15.79], including defender +4 / 10% = 34–45 |
| `data/tables/morale.json` | Morale Modifier Table [17.4] |
| `data/tables/prisoners.json` | Prisoners Captured Results Table [15.89] and prisoner/guard stores [28.15], [51.12], [51.17] |
| `data/tables/wells.json` | Water Availability [52.7] and poisoning/sweetening [52.8] |

## Partially verified tables (`verified: false`)

| File | Verified | Still unverified |
| --- | --- | --- |
| `consumption.json` | Stores, water, fuel groups, truck/recce fuel rate, logistics-played ammo [50.2] | `defaultConsumptionPerToePerCpGroup` — fuel rates are printed per unit, not as one global number |
| `movement.json` | ZOC, enemy hex, fuel group 5, road/track stacking | `gunCpaZeroTreatedAs` |
| `dumps.json` | Capacity [54.12], demolition [54.17], blow procedure [54.14], captured stores 50% [51.16], captured/recaptured ammo 1/3 [50.16] | captured fuel and water fractions, which are not printed |

## Chart notes

- Close assault losses use two dice read large-die first [15.73]. Captured, Engaged, and Retreat use the same roll’s dice sum, as printed on [15.79].
- The attacker +3 / roll 34 example in [15.73] is a 5% loss on the chart.
- Weather uses 2d6 sequential by season from Game-Turn [29.1]. The printed chart lists Summer 53–66 as Rain; the [29.1] example that calls a summer 53 Hot is not used for table values.
- Village/Bir/Oasis are overlays: same as the terrain in the hex [8.37].
- Sea has no printed TEC CP row; land movement treats sea as impassable, and that field stays unverified.

## Scenarios

| File | Status |
| --- | --- |
| `data/scenarios/starter-oasis.json` | Invented Phase 1 engine fixture. `verified: false`. |
| `data/scenarios/operation-brevity.json` | OOB names, GT32, Map C start hexes, VP hexes, and −11 reinforcement cohesion from the Brevity PDF. Named units are not printed on the Unit Characteristics, Tank and Gun, or Formation charts, so TOE/CPA/combat ratings remain unverified stubs. Map C terrain is unverified. |
| `data/oa/operation-brevity.json` | Archive.org 1979 scan OCR check of Organization at Arrival mappings. Only 2 RTR had an unambiguous OA line (`2RTR`, ID `Z`, `10x A13 Cruiser`, arrives `3/2`). 4 RTR and the other Brevity units stay `oaVerified: false` because the OCR is noisy or incomplete. No combat stats were imported. |

## Mechanics now following the charts

- Actual Strength is `round(rating × TOE / 10)`; 4 or fewer Raw Points → 0 [11.32], [11.33].
- Barrage, anti-armor, and close assault use the official sequential CRTs.
- Close assault casualties are percentage × Total Raw Strength; attacker rounds up, defender rounds down [15.8].
- Weather is 2d6 sequential on [29.61], with a location die on sandstorm or rain [29.7].
- Initiative ratings come from [7.2]; ties reroll [7.14].
- Logistics-played ammo is per TOE: barrage 4, anti-armor 3, close assault 2 or 1 [50.2].
- Load/unload costs 0 CP in Organization and 2 CP otherwise [6.3].
- Close assault morale uses [17.4]; Final Adjusted Morale shifts the CRT column [15.61], [15.62].
- CRT retreats move the listed hexes or cost 10% extra loss per hex not retreated [15.82].
- Infantry surrender or capture becomes Prisoner Points [28.11]; captured guns/tanks are recorded as captured equipment.
- Village and bir wells use [52.7]; a starred yield depletes only on a second-die 1.
- Prisoner water consumption is not printed and remains unverified.
- Captured and recaptured fuel and water fractions are not printed. Fuel stays usable by either player [49.19]. Those fractions stay `verified: false` on `dumps.json`.
- [17.28] is applied only when `rommelHexId` is set. The boolean `rommelOnMaps` is not a stack location.
