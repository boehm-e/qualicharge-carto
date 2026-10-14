import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Run outside Vitest's process so its own heap does not affect the measurement.
// Keep parsed fields alive, as the station cache does between refreshes.
describe("CSV retained memory", () => {
  it("retains compact strings for cached records", () => {
    const compiled = ts.transpileModule(readFileSync(new URL("./csv.ts", import.meta.url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const script = `
      const api = {};
      new Function("exports", ${JSON.stringify(compiled)})(api);
      const value = "Station de recharge avec une adresse et un descriptif suffisamment longs. ".repeat(2);
      const input = "id,name,address\\n" + Array.from({length: 10000}, (_, i) => i + "," + value + "," + value).join("\\n");
      const records = api.parseCsvRecords(input);
      global.gc();
      process.stdout.write(JSON.stringify({
        heapMB: process.memoryUsage().heapUsed / 1048576,
        rows: records.length,
        correct: records.every(row => row.name === value && row.address === value),
      }));
    `;
    const result = spawnSync(process.execPath, ["--expose-gc", "--max-old-space-size=128", "-e", script], {
      encoding: "utf8", timeout: 20000,
    });
    expect(result.status, result.stderr).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.rows).toBe(10000);
    expect(report.correct).toBe(true);
    // The old character-by-character concatenation retains over 70 MiB here.
    expect(report.heapMB).toBeLessThan(32);
  });
});
