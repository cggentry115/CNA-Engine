export interface Axial {
  q: number;
  r: number;
}

export const HEX_DIRECTIONS: readonly Axial[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export function hexId(q: number, r: number): string {
  return `${q},${r}`;
}

export function parseHexId(id: string): Axial {
  const [qs, rs] = id.split(",");
  const q = Number(qs);
  const r = Number(rs);
  if (!Number.isInteger(q) || !Number.isInteger(r)) {
    throw new Error(`Invalid hex id: ${id}`);
  }
  return { q, r };
}

export function hexDistance(a: Axial, b: Axial): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  const ds = -a.q - a.r - (-b.q - b.r);
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(ds)) / 2;
}

export function hexNeighbors(id: string): string[] {
  const { q, r } = parseHexId(id);
  return HEX_DIRECTIONS.map((d) => hexId(q + d.q, r + d.r));
}

export function areAdjacent(a: string, b: string): boolean {
  try {
    return hexDistance(parseHexId(a), parseHexId(b)) === 1;
  } catch {
    return false;
  }
}

export function hexsideKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
