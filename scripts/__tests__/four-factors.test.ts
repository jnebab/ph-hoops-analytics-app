import { describe, expect, it } from "vitest";
import { normalizeFibaGame } from "../lib/fiba-types.js";
import {
  computeGameFourFactors,
  computePlayoffBenchmarks,
  computeRawPossessions,
  computeStabilizedPossessions,
  rollupSeriesFourFactors,
} from "../lib/four-factors.js";

describe("four-factors", () => {
  it("computes Oliver raw possessions and opponent-stabilized possessions", () => {
    const rawGame = normalizeFibaGame(
      {
        tm: {
          "1": {
            code: "ABRA",
            name: "Abra Weavers",
            score: 84,
            tot_sFieldGoalsMade: 31,
            tot_sFieldGoalsAttempted: 65,
            tot_sThreePointersMade: 8,
            tot_sThreePointersAttempted: 22,
            tot_sFreeThrowsMade: 14,
            tot_sFreeThrowsAttempted: 20,
            tot_sReboundsOffensive: 10,
            tot_sReboundsDefensive: 25,
            tot_sTurnovers: 12,
          },
          "2": {
            code: "QUE",
            name: "Quezon Huskers",
            score: 79,
            tot_sFieldGoalsMade: 29,
            tot_sFieldGoalsAttempted: 68,
            tot_sThreePointersMade: 7,
            tot_sThreePointersAttempted: 24,
            tot_sFreeThrowsMade: 14,
            tot_sFreeThrowsAttempted: 15,
            tot_sReboundsOffensive: 12,
            tot_sReboundsDefensive: 24,
            tot_sTurnovers: 11,
          },
        },
        pbp: [],
      },
      "g1",
      "Game 1",
    );

    // Home raw poss = 65 - 10 + 12 + 0.44 * 20 = 75.8
    // Away raw poss = 68 - 12 + 11 + 0.44 * 15 = 73.6
    // Stabilized = 0.5 * (75.8 + 73.6) = 74.7
    expect(computeRawPossessions(rawGame.homeTeam.totals)).toBeCloseTo(75.8, 4);
    expect(computeRawPossessions(rawGame.awayTeam.totals)).toBeCloseTo(73.6, 4);
    expect(
      computeStabilizedPossessions(rawGame.homeTeam.totals, rawGame.awayTeam.totals),
    ).toBeCloseTo(74.7, 4);

    const factors = computeGameFourFactors(rawGame);
    const abra = factors.ABRA;
    const que = factors.QUE;
    expect(abra).toBeDefined();
    expect(que).toBeDefined();
    if (!abra || !que) return;

    expect(abra.possessions).toBeCloseTo(74.7, 2);
    expect(abra.ortg).toBeCloseTo((84 / 74.7) * 100, 2);
    expect(abra.drtg).toBeCloseTo((79 / 74.7) * 100, 2);
    // eFG% = (31 + 0.5 * 8) / 65 = 35 / 65
    expect(abra.efgPct).toBeCloseTo(35 / 65, 4);
    // TOV% = 12 / 74.7
    expect(abra.tovPct).toBeCloseTo(12 / 74.7, 4);
    // ORB% = 10 / (10 + 24)
    expect(abra.orbPct).toBeCloseTo(10 / 34, 4);
    // FTr = 20 / 65
    expect(abra.ftr).toBeCloseTo(20 / 65, 4);
  });

  it("handles zero denominators safely and null-coalesces missing tot_s* fields", () => {
    const emptyGame = normalizeFibaGame(
      {
        tm: {
          "1": { code: "ABRA", name: "Abra Weavers" },
          "2": { code: "QUE", name: "Quezon Huskers" },
        },
        pbp: [],
      },
      "empty",
      "Empty",
    );

    const factors = computeGameFourFactors(emptyGame);
    expect(factors.ABRA?.ortg).toBe(0);
    expect(factors.ABRA?.efgPct).toBe(0);
    expect(factors.ABRA?.tovPct).toBe(0);
    expect(factors.ABRA?.orbPct).toBe(0);
    expect(factors.ABRA?.ftr).toBe(0);
  });

  it("sums raw numerators and denominators in series rollup instead of averaging game percentages", () => {
    // Game 1: ABRA (home) shoots 2/10 (20% eFG), 20 pts, 25 poss
    const g1 = normalizeFibaGame(
      {
        tm: {
          "1": {
            code: "ABRA",
            score: 20,
            tot_sFieldGoalsMade: 2,
            tot_sFieldGoalsAttempted: 10,
            tot_sThreePointersMade: 0,
            tot_sFreeThrowsAttempted: 0,
            tot_sReboundsOffensive: 0,
            tot_sReboundsDefensive: 10,
            tot_sTurnovers: 15,
          },
          "2": {
            code: "QUE",
            score: 30,
            tot_sFieldGoalsMade: 12,
            tot_sFieldGoalsAttempted: 20,
            tot_sThreePointersMade: 0,
            tot_sFreeThrowsAttempted: 0,
            tot_sReboundsOffensive: 0,
            tot_sReboundsDefensive: 10,
            tot_sTurnovers: 5,
          },
        },
        pbp: [],
      },
      "g1",
      "Game 1",
    );

    // Game 2 (home/away flipped!): ABRA (away) shoots 60/100 (60% eFG), 120 pts, 100 poss
    const g2 = normalizeFibaGame(
      {
        tm: {
          "1": {
            code: "QUE",
            score: 100,
            tot_sFieldGoalsMade: 40,
            tot_sFieldGoalsAttempted: 90,
            tot_sThreePointersMade: 0,
            tot_sFreeThrowsAttempted: 0,
            tot_sReboundsOffensive: 0,
            tot_sReboundsDefensive: 20,
            tot_sTurnovers: 10,
          },
          "2": {
            code: "ABRA",
            score: 120,
            tot_sFieldGoalsMade: 60,
            tot_sFieldGoalsAttempted: 100,
            tot_sThreePointersMade: 0,
            tot_sFreeThrowsAttempted: 0,
            tot_sReboundsOffensive: 0,
            tot_sReboundsDefensive: 20,
            tot_sTurnovers: 0,
          },
        },
        pbp: [],
      },
      "g2",
      "Game 2",
    );

    const series = rollupSeriesFourFactors([g1, g2]);
    // Summed eFG% = (2 + 60) / (10 + 100) = 62 / 110 = 0.5636 (NOT average(0.20, 0.60) = 0.40)
    expect(series.ABRA?.efgPct).toBeCloseTo(62 / 110, 4);
    expect(series.ABRA?.points).toBe(140);
    expect(series.ABRA?.possessions).toBe(125);

    const benchmarks = computePlayoffBenchmarks([g1, g2], []);
    expect(benchmarks.gamesSampled).toBe(2);
    expect(benchmarks.avgOrtg).toBeGreaterThan(0);
  });
});
