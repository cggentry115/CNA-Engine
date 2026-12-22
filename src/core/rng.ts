import type { RngState } from "./types.js";

/** Mulberry32 — deterministic 32-bit PRNG. */
export function createRng(seed: number): RngState {
  const normalized = seed >>> 0;
  return { seed: normalized, state: normalized, draws: 0 };
}

export function nextUint32(rng: RngState): number {
  let t = (rng.state + 0x6d2b79f5) >>> 0;
  rng.state = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  rng.draws += 1;
  return (t ^ (t >>> 14)) >>> 0;
}

export function nextFloat(rng: RngState): number {
  return nextUint32(rng) / 0x100000000;
}

export function rollDie(rng: RngState, sides = 6): number {
  return (nextUint32(rng) % sides) + 1;
}

export function roll2d6Sum(rng: RngState): { d1: number; d2: number; sum: number } {
  const d1 = rollDie(rng, 6);
  const d2 = rollDie(rng, 6);
  return { d1, d2, sum: d1 + d2 };
}

/**
 * Sequential 2d6. Official barrage reads the target die first [12.42].
 * Official close assault reads the larger die first [15.7].
 * Placeholder CRTs still key on larger-then-smaller until the Charts booklet is imported.
 */
/** Sequential 2d6 with the first die read first. Used by barrage [12.42] and weather [29.1]. */
export function roll2d6Sequential(rng: RngState): {
  d1: number;
  d2: number;
  key: string;
} {
  const d1 = rollDie(rng, 6);
  const d2 = rollDie(rng, 6);
  return { d1, d2, key: `${d1}${d2}` };
}

/** Close assault reads the large die first [15.73]. d1 is treated as the large die. */
export function roll2d6LargeFirst(rng: RngState): {
  d1: number;
  d2: number;
  key: string;
  sum: number;
} {
  const d1 = rollDie(rng, 6);
  const d2 = rollDie(rng, 6);
  return { d1, d2, key: `${d1}${d2}`, sum: d1 + d2 };
}

export function sequentialKeyLargerFirst(d1: number, d2: number): string {
  return `${Math.max(d1, d2)}${Math.min(d1, d2)}`;
}
