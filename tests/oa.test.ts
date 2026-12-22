import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Operation Brevity OA archive check", () => {
  it("imports only the unambiguous 2 RTR OA mapping and leaves other units unverified", () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve("data/oa/operation-brevity.json"), "utf8"),
    ) as {
      verified: boolean;
      units: Array<{
        unitId: string;
        oaVerified: boolean;
        statsVerified: boolean;
        oaIdCode?: string | null;
        oaToe?: string | null;
      }>;
    };
    expect(raw.verified).toBe(false);
    const rtr2 = raw.units.find((u) => u.unitId === "cw-2rtr");
    const rtr4 = raw.units.find((u) => u.unitId === "cw-4rtr");
    expect(rtr2?.oaVerified).toBe(true);
    expect(rtr2?.oaIdCode).toBe("Z");
    expect(rtr2?.oaToe).toBe("10x A13 Cruiser");
    expect(rtr2?.statsVerified).toBe(false);
    expect(rtr4?.oaVerified).toBe(false);
    expect(rtr4?.oaIdCode).toBeNull();
    expect(raw.units.every((u) => u.statsVerified === false)).toBe(true);
    expect(raw.units.filter((u) => u.oaVerified).map((u) => u.unitId)).toEqual(["cw-2rtr"]);
  });
});
