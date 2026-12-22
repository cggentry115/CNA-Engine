import type { TargetClass, WeatherKind } from "../core/types.js";
import type {
  AntiArmorCrt,
  BarrageCrt,
  CloseAssaultCrt,
  InitiativeTable,
  RuleTables,
  WeatherTable,
} from "../data/tables.js";

const SEQ = Array.from({ length: 6 }, (_, a) =>
  Array.from({ length: 6 }, (_, b) => `${a + 1}${b + 1}`),
).flat();

export function sequentialInRange(key: string, spec: string | null): boolean {
  if (!spec) return false;
  for (const part of spec.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes("-")) {
      const [a, b] = token.split("-", 2);
      if (!a || !b) continue;
      const ia = SEQ.indexOf(a);
      const keyIndex = SEQ.indexOf(key);
      if (ia < 0 || keyIndex < 0) continue;
      let ib = SEQ.indexOf(b);
      if (ib < 0) {
        const candidates = SEQ.map((k, i) => (k <= b ? i : -1)).filter((i) => i >= 0);
        ib = candidates[candidates.length - 1] ?? -1;
      }
      if (keyIndex >= ia && keyIndex <= ib) return true;
    } else if (token === key) {
      return true;
    }
  }
  return false;
}

export function sumInRange(sum: number, spec: string | null): boolean {
  if (!spec) return false;
  for (const part of spec.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes("-")) {
      const [a, b] = token.split("-", 2);
      const lo = Number(a);
      const hi = Number(b);
      if (sum >= lo && sum <= hi) return true;
    } else if (Number(token) === sum) {
      return true;
    }
  }
  return false;
}

export function closeAssaultColumnId(tables: CloseAssaultCrt, differential: number): string {
  for (const [id, span] of Object.entries(tables.columnGroups)) {
    if (differential >= span[0] && differential <= span[1]) return id;
  }
  return differential < tables.minDifferential ? "-11" : "+17";
}

export function lookupCloseAssault(
  tables: CloseAssaultCrt,
  differential: number,
  key: string,
  sum: number,
): {
  column: string;
  attLossPct: number;
  defLossPct: number;
  attCapt: boolean;
  defCapt: boolean;
  engaged: boolean;
  defRetreat: number;
} {
  const column = closeAssaultColumnId(tables, differential);
  const col = tables.columns[column];
  if (!col) throw new Error(`No close assault column ${column}`);
  const att = col.attacker[key];
  const def = col.defender[key];
  if (!att || !def) throw new Error(`No close assault cell for ${column} roll ${key}`);
  let defRetreat = 0;
  if (sumInRange(sum, col.defenderRetreat3Sum)) defRetreat = 3;
  else if (sumInRange(sum, col.defenderRetreat2Sum)) defRetreat = 2;
  else if (sumInRange(sum, col.defenderRetreat1Sum)) defRetreat = 1;
  return {
    column,
    attLossPct: att.lossPct,
    defLossPct: def.lossPct,
    attCapt: sumInRange(sum, col.attackerCaptSum),
    defCapt: sumInRange(sum, col.defenderCaptSum),
    engaged: sumInRange(sum, col.attackerEngagedSum),
    defRetreat,
  };
}

export function barrageColumn(tables: BarrageCrt, points: number) {
  const col = tables.columns.find((c) => points >= c.minPoints && points <= c.maxPoints);
  if (!col) throw new Error(`No barrage CRT column for ${points} points`);
  return col;
}

export function lookupBarrage(
  tables: BarrageCrt,
  points: number,
  targetClass: TargetClass,
  key: string,
) {
  const col = barrageColumn(tables, Math.max(1, points));
  const result = col.resultsByClass[targetClass]?.[key];
  if (!result) throw new Error(`Barrage CRT missing ${targetClass} ${col.id} ${key}`);
  return { column: col.id, result };
}

export function antiArmorRowIndex(tables: AntiArmorCrt, key: string): number {
  const idx = tables.rows.findIndex((row) => row.keys.includes(key));
  if (idx < 0) throw new Error(`No anti-armor row for ${key}`);
  return idx;
}

export function lookupAntiArmor(
  tables: AntiArmorCrt,
  rawPoints: number,
  actualPoints: number,
  key: string,
  phasing: boolean,
  columnShift: number,
): { row: string; column: string; damage: number; keyUsed: string } {
  let rowIndex = antiArmorRowIndex(tables, key);
  if (phasing && key !== "11" && key !== "12") {
    rowIndex = Math.max(0, rowIndex - 1);
  }
  const row = tables.rows[rowIndex];
  if (!row) throw new Error("Anti-armor row missing");
  let points = actualPoints + columnShift;
  let damageKey: string;
  if (rawPoints >= 1 && rawPoints <= tables.zeroStarRawMax && columnShift === 0) {
    damageKey = "0*";
  } else if (points < 1) {
    damageKey = "0*";
  } else if (points >= 16) {
    damageKey = "16+";
  } else {
    damageKey = String(points);
  }
  const damage = row.damageByPoints[damageKey] ?? 0;
  return { row: row.dice, column: damageKey, damage, keyUsed: row.keys[0] ?? key };
}

export function seasonForGameTurn(tables: WeatherTable, gameTurn: number): string {
  for (const [season, entry] of Object.entries(tables.seasons)) {
    if (entry.gameTurns.some(([lo, hi]) => gameTurn >= lo && gameTurn <= hi)) return season;
  }
  throw new Error(`No weather season for Game-Turn ${gameTurn}`);
}

export function lookupWeather(tables: WeatherTable, gameTurn: number, key: string): {
  season: string;
  kind: WeatherKind;
} {
  const season = seasonForGameTurn(tables, gameTurn);
  const entry = tables.seasons[season];
  if (!entry) throw new Error(`Missing weather season ${season}`);
  const bands: Array<[WeatherKind, string | null]> = [
    ["normal", entry.normal],
    ["hot", entry.hot],
    ["sandstorm", entry.sandstorm],
    ["rain", entry.rain],
  ];
  for (const [kind, spec] of bands) {
    if (sequentialInRange(key, spec)) return { season, kind };
  }
  throw new Error(`Weather table has no result for ${season} ${key}`);
}

export function commonwealthInitiativeRating(tables: InitiativeTable, gameTurn: number): number {
  const row = tables.commonwealthByGameTurn.find(
    (r) => gameTurn >= r.minGameTurn && gameTurn <= r.maxGameTurn,
  );
  if (!row) throw new Error(`No Commonwealth initiative rating for GT ${gameTurn}`);
  return row.rating;
}

export function axisInitiativeRating(
  tables: InitiativeTable,
  germanCombatOnMaps: boolean,
  rommelOnMaps: boolean,
): number {
  if (rommelOnMaps) return tables.axis.rommelOnMaps;
  if (germanCombatOnMaps) return tables.axis.germanCombatNoRommel;
  return tables.axis.noGermanCombatOrRommel;
}

export function closeAssaultAmmoPerToe(tables: RuleTables, targetClass: TargetClass, kind: string): number {
  if (kind === "infantry" && targetClass === "infantry") {
    return tables.consumption.ammo.closeAssaultInfPerToe;
  }
  return tables.consumption.ammo.closeAssaultArmorGunMgHvyPerToe;
}
