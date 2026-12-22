import { describe, expect, it } from "vitest";
import { createRng, roll2d6Sequential, rollDie } from "../src/core/rng.js";

describe("deterministic RNG", () => {
  it("replays the same sequence from the same seed", () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 8 }, () => rollDie(a));
    const seqB = Array.from({ length: 8 }, () => rollDie(b));
    expect(seqA).toEqual(seqB);
  });

  it("reads barrage dice sequentially with the larger face first", () => {
    const rng = createRng(7);
    const roll = roll2d6Sequential(rng);
    const hi = Number(roll.key[0]);
    const lo = Number(roll.key[1]);
    expect(hi).toBeGreaterThanOrEqual(lo);
    expect(roll.key).toHaveLength(2);
  });
});
