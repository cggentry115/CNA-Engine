import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runCli } from "../src/cli/index.js";

function capture(argv: string[]): { code: number; out: string; err: string } {
  let out = "";
  let err = "";
  const stdout = process.stdout.write.bind(process.stdout);
  const stderr = process.stderr.write.bind(process.stderr);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    out += String(chunk);
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    err += String(chunk);
    return true;
  }) as typeof process.stderr.write;
  try {
    return { code: runCli(argv), out, err };
  } finally {
    process.stdout.write = stdout;
    process.stderr.write = stderr;
  }
}

describe("CLI", () => {
  it("creates, inspects, and steps a save", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cna-cli-"));
    const save = path.join(dir, "game.json");
    expect(runCli(["new", "--scenario", "starter-oasis", "--seed", "5", "--out", save])).toBe(0);
    expect(runCli(["inspect", "--state", save])).toBe(0);
    expect(runCli(["logistics", "--state", save])).toBe(0);
    expect(runCli(["tables"])).toBe(0);
    expect(runCli(["step", "--state", save, "--out", save])).toBe(0);
    const saved = JSON.parse(fs.readFileSync(save, "utf8")) as { phase: string };
    expect(saved.phase).toBe("stores_expenditure");
  });

  it("runs a human session: load, phase, legal, apply, advance, summary", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cna-session-"));
    const save = path.join(dir, "game.json");
    const orders = path.join(dir, "orders.json");
    expect(capture(["new", "--scenario", "starter-oasis", "--seed", "9", "--out", save]).code).toBe(0);
    expect(capture(["step", "--state", save, "--out", save, "--until-orders"]).out).toMatch(
      /stores_expenditure/,
    );
    const loaded = capture(["load", "--state", save]);
    expect(loaded.code).toBe(0);
    expect(loaded.out).toMatch(/Loaded/);
    expect(capture(["phase", "--state", save]).out).toMatch(/phase stores_expenditure/);
    const legal = capture(["legal", "--state", save, "--faction", "commonwealth"]);
    expect(legal.code).toBe(0);
    expect(legal.out).toMatch(/distribute_stores/);
    fs.writeFileSync(
      orders,
      JSON.stringify([
        { type: "distribute_stores", unitId: "cw-rnf", amount: 24 },
        { type: "distribute_stores", unitId: "cw-hussars", amount: 20 },
        { type: "distribute_stores", unitId: "cw-guns", amount: 16 },
      ]),
    );
    expect(
      capture(["apply", "--state", save, "--faction", "commonwealth", "--orders", orders, "--out", save])
        .code,
    ).toBe(0);
    const summary = capture(["summary", "--state", save]);
    expect(summary.code).toBe(0);
    expect(summary.out).toMatch(/Logistics needs/);
    expect(summary.out).toMatch(/Recent events/);
  });

  it("rejects a malformed save with a readable schema error", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cna-bad-"));
    const save = path.join(dir, "bad.json");
    fs.writeFileSync(save, JSON.stringify({ schemaVersion: 1, phase: "initiative" }));
    const result = capture(["load", "--state", save]);
    expect(result.code).toBe(1);
    expect(result.err).toMatch(/GameState/);
  });
});
