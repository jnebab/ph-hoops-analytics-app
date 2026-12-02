import { describe, expect, it } from "vitest";
import { normalizeFibaGame } from "../lib/fiba-types.js";
import {
  buildLeadFlow,
  computeOtAndTotalSeconds,
  detectScoringRuns,
  eventElapsedSeconds,
  extractPointsBySource,
} from "../lib/game-flow.js";

describe("game-flow", () => {
  it("computes regulation and OT clock offsets accurately", () => {
    expect(eventElapsedSeconds(1, 600)).toBe(0);
    expect(eventElapsedSeconds(1, 0)).toBe(600);
    expect(eventElapsedSeconds(4, 0)).toBe(2400);
    // OT1 (period 5) is 300s from 2400 to 2700
    expect(eventElapsedSeconds(5, 300)).toBe(2400);
    expect(eventElapsedSeconds(5, 120)).toBe(2580);
    expect(eventElapsedSeconds(5, 0)).toBe(2700);
    // Double OT (period 6) is 2700 to 3000
    expect(eventElapsedSeconds(6, 150)).toBe(2850);

    const game = normalizeFibaGame(
      {
        tm: { "1": { code: "ABRA" }, "2": { code: "QUE" } },
        pbp: [
          { period: 1, clock: "09:00", actionNumber: 1 },
          { period: 5, clock: "04:00", actionNumber: 2 },
        ],
      },
      "ot-test",
      "OT",
    );
    expect(computeOtAndTotalSeconds(game.pbp)).toEqual({
      otPeriods: 1,
      totalSeconds: 2700,
    });
  });

  it("builds deduplicated LeadPoint timeline from t=0 to t=totalSeconds", () => {
    const game = normalizeFibaGame(
      {
        tm: { "1": { code: "ABRA", score: 7 }, "2": { code: "QUE", score: 2 } },
        pbp: [
          // Two events at same elapsed second (09:00 in Q1 -> 60s)
          {
            period: 1,
            clock: "09:00",
            actionNumber: 1,
            tno: 1,
            actionType: "freethrow",
            s1: 1,
            s2: 0,
          },
          {
            period: 1,
            clock: "09:00",
            actionNumber: 2,
            tno: 1,
            actionType: "freethrow",
            s1: 2,
            s2: 0,
          },
          {
            period: 5,
            clock: "01:00",
            actionNumber: 3,
            tno: 2,
            actionType: "2pt",
            s1: 2,
            s2: 2,
          },
          {
            period: 5,
            clock: "00:10",
            actionNumber: 4,
            tno: 1,
            actionType: "3pt",
            s1: 5,
            s2: 2,
          },
        ],
      },
      "lead-test",
      "Lead",
    );

    const flow = buildLeadFlow(game.pbp, 2700, 7, 2);
    expect(flow[0]).toEqual({
      elapsedSeconds: 0,
      period: 1,
      clock: "10:00",
      homeScore: 0,
      awayScore: 0,
      margin: 0,
    });
    // Deduplicated at t=60 -> keeps latest score 2-0
    const at60 = flow.filter((p) => p.elapsedSeconds === 60);
    expect(at60).toHaveLength(1);
    expect(at60[0]?.homeScore).toBe(2);
    expect(at60[0]?.margin).toBe(2);

    const last = flow[flow.length - 1];
    expect(last?.elapsedSeconds).toBe(2700);
    expect(last?.homeScore).toBe(7);
    expect(last?.awayScore).toBe(2);
    expect(last?.margin).toBe(5);
  });

  it("detects non-overlapping 8-0 and 12-2 scoring runs without double counting", () => {
    const game = normalizeFibaGame(
      {
        tm: { "1": { code: "ABRA" }, "2": { code: "QUE" } },
        pbp: [
          // Run 1: ABRA 8-0 unanswered
          { period: 1, clock: "09:00", actionNumber: 1, tno: 1, s1: 3, s2: 0 },
          { period: 1, clock: "08:30", actionNumber: 2, tno: 1, s1: 6, s2: 0 },
          { period: 1, clock: "08:00", actionNumber: 3, tno: 1, s1: 8, s2: 0 },
          // Opponent breaks run with 3 pts, then ABRA scores 3 so QUE's 12-2 burst starts fresh
          { period: 1, clock: "07:30", actionNumber: 4, tno: 2, s1: 8, s2: 3 },
          { period: 1, clock: "07:00", actionNumber: 5, tno: 1, s1: 11, s2: 3 },
          // Run 2: QUE 12-2 burst (6-0, ABRA 2, QUE 6)
          { period: 2, clock: "09:00", actionNumber: 6, tno: 2, s1: 11, s2: 6 },
          { period: 2, clock: "08:30", actionNumber: 7, tno: 2, s1: 11, s2: 9 },
          { period: 2, clock: "08:00", actionNumber: 8, tno: 1, s1: 13, s2: 9 },
          { period: 2, clock: "07:30", actionNumber: 9, tno: 2, s1: 13, s2: 12 },
          { period: 2, clock: "07:00", actionNumber: 10, tno: 2, s1: 13, s2: 15 },
        ],
      },
      "runs-test",
      "Runs",
    );

    const runs = detectScoringRuns(game.pbp, "ABRA", "QUE");
    expect(runs).toHaveLength(2);
    expect(runs[0]?.teamId).toBe("ABRA");
    expect(runs[0]?.label).toBe("8-0 Run");
    expect(runs[1]?.teamId).toBe("QUE");
    expect(runs[1]?.pointsFor).toBe(12);
    expect(runs[1]?.pointsAgainst).toBe(2);
    expect(runs[1]?.label).toBe("12-2 Run");
    expect((runs[0]?.endElapsedSeconds ?? 0) <= (runs[1]?.startElapsedSeconds ?? 0)).toBe(true);
  });

  it("extracts PointsBySource from tot_s* fields with null coalescing", () => {
    const game = normalizeFibaGame(
      {
        tm: {
          "1": {
            code: "ABRA",
            tot_sPointsInThePaint: 42,
            tot_sPointsFromTurnovers: 18,
            tot_sPointsSecondChance: 11,
            tot_sPointsFastBreak: 14,
            tot_sBenchPoints: 26,
          },
          "2": {
            code: "QUE",
            tot_sPointsInThePaint: 36,
          },
        },
        pbp: [],
      },
      "pts-src",
      "Sources",
    );

    const src = extractPointsBySource(game);
    expect(src.ABRA).toEqual({
      teamId: "ABRA",
      paint: 42,
      offTurnovers: 18,
      secondChance: 11,
      fastBreak: 14,
      bench: 26,
    });
    expect(src.QUE).toEqual({
      teamId: "QUE",
      paint: 36,
      offTurnovers: 0,
      secondChance: 0,
      fastBreak: 0,
      bench: 0,
    });
  });
});
