/// <reference types="node" />
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { SeriesDataset } from "../../src/types/analytics.js";
import { ingestRawPayloads, runIngestCli } from "../ingest.js";
import { createSampleFixtures } from "../lib/sample-fixtures.js";

describe("ingest", () => {
  it("ingests sample fixtures end-to-end with persistent IDs, home/away flips, OT game, and playoff benchmarks", () => {
    const fixtures = createSampleFixtures();
    const dataset = ingestRawPayloads(fixtures.playoffs, fixtures.finals, {
      isSample: true,
    });

    expect(dataset.isSample).toBe(true);
    expect(dataset.title).toBe("2026 MPBL National Finals");
    expect(dataset.teams.map((t) => t.id)).toEqual(["ABRA", "QUE"]);
    expect(dataset.games).toHaveLength(3);
    expect(dataset.benchmarks.gamesSampled).toBe(7);

    // Game 2 flips home/away cleanly while preserving canonical team IDs and persistent player IDs
    const g1 = dataset.games[0];
    const g2 = dataset.games[1];
    const g3 = dataset.games[2];
    expect(g1?.homeTeamId).toBe("ABRA");
    expect(g1?.awayTeamId).toBe("QUE");
    expect(g2?.homeTeamId).toBe("QUE");
    expect(g2?.awayTeamId).toBe("ABRA");
    expect(g3?.otPeriods).toBe(1);
    expect(g3?.totalSeconds).toBe(2700);

    // Rosters are deduplicated across games despite permuted pl keys in Game 2
    expect(dataset.rosters.ABRA).toHaveLength(9);
    expect(dataset.rosters.QUE).toHaveLength(9);

    // Every game has shots in all 5 zones across series
    const zonesSeen = new Set(dataset.seriesRollup.shots.map((s) => s.zone));
    expect(zonesSeen.size).toBe(5);

    // Wins rollup tracks canonical teams across flipped home/away games
    const totalWins = (dataset.seriesRollup.wins.ABRA ?? 0) + (dataset.seriesRollup.wins.QUE ?? 0);
    expect(totalWins).toBe(3);

    // Series lineup seconds match total series seconds (2400 + 2400 + 2700 = 7500)
    const abraLineupSecs = (dataset.seriesRollup.lineups.ABRA ?? []).reduce(
      (sum, u) => sum + u.secondsPlayed,
      0,
    );
    expect(abraLineupSecs).toBe(7500);
  });

  it("writes finals-2026.json when run with --sample and marks isSample=false for real raw/finals/*.json", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "ph-hoops-ingest-"));
    try {
      const sampleDataset = await runIngestCli(["--sample"], tmpDir);
      expect(sampleDataset.isSample).toBe(true);

      const emittedPath = path.join(tmpDir, "public", "data", "finals-2026.json");
      const rawOutput = await readFile(emittedPath, "utf8");
      const parsed = JSON.parse(rawOutput) as SeriesDataset;
      expect(parsed.games).toHaveLength(3);
      expect(parsed.isSample).toBe(true);

      // Without --sample and no raw/finals files, CLI throws a clear error
      await expect(runIngestCli([], tmpDir)).rejects.toThrow(/No \.json files found/);

      // With real raw/finals/*.json files, CLI sets isSample=false
      const fixtures = createSampleFixtures();
      const firstPlayoff = fixtures.playoffs[0];
      const firstFinal = fixtures.finals[0];
      if (!firstPlayoff || !firstFinal) {
        throw new Error("Expected sample fixtures");
      }
      await mkdir(path.join(tmpDir, "raw", "playoffs"), { recursive: true });
      await mkdir(path.join(tmpDir, "raw", "finals"), { recursive: true });
      await writeFile(
        path.join(tmpDir, "raw", "playoffs", firstPlayoff.filename),
        JSON.stringify(firstPlayoff.data),
        "utf8",
      );
      await writeFile(
        path.join(tmpDir, "raw", "finals", firstFinal.filename),
        JSON.stringify(firstFinal.data),
        "utf8",
      );

      const realDataset = await runIngestCli([], tmpDir);
      expect(realDataset.isSample).toBe(false);
      expect(realDataset.games).toHaveLength(1);
      expect(realDataset.benchmarks.gamesSampled).toBe(2);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
