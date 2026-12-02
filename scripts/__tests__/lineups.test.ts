import { describe, expect, it } from "vitest";
import { normalizeFibaGame } from "../lib/fiba-types.js";
import { computeGameLineups } from "../lib/lineups.js";

function makeRoster(prefix: string) {
  return {
    "1": { pno: 1, shirtNumber: "1", name: `${prefix} P1`, familyName: "P1", starter: 1 },
    "2": { pno: 2, shirtNumber: "2", name: `${prefix} P2`, familyName: "P2", starter: 1 },
    "3": { pno: 3, shirtNumber: "3", name: `${prefix} P3`, familyName: "P3", starter: 1 },
    "4": { pno: 4, shirtNumber: "4", name: `${prefix} P4`, familyName: "P4", starter: 1 },
    "5": { pno: 5, shirtNumber: "5", name: `${prefix} P5`, familyName: "P5", starter: 1 },
    "6": { pno: 6, shirtNumber: "6", name: `${prefix} P6`, familyName: "P6", starter: 0 },
  };
}

describe("lineups", () => {
  it("tracks 5-man units, recovers missing Q2 between-quarter substitutions, and computes On/Off +/-", () => {
    const game = normalizeFibaGame(
      {
        tm: {
          "1": {
            code: "ABRA",
            score: 15,
            pl: makeRoster("A"),
          },
          "2": {
            code: "QUE",
            score: 10,
            pl: makeRoster("Q"),
          },
        },
        pbp: [
          // Q1: starters A1..A5 play entire 600s and score 10-5 (+5)
          {
            period: 1,
            clock: "08:00",
            actionNumber: 1,
            tno: 1,
            pno: 1,
            actionType: "2pt",
            scoring: 1,
            success: 1,
            s1: 2,
            s2: 0,
          },
          {
            period: 1,
            clock: "06:00",
            actionNumber: 2,
            tno: 2,
            pno: 1,
            actionType: "3pt",
            scoring: 1,
            success: 1,
            s1: 2,
            s2: 3,
          },
          {
            period: 1,
            clock: "04:00",
            actionNumber: 3,
            tno: 1,
            pno: 2,
            actionType: "3pt",
            scoring: 1,
            success: 1,
            s1: 5,
            s2: 3,
          },
          {
            period: 1,
            clock: "02:00",
            actionNumber: 4,
            tno: 1,
            pno: 3,
            actionType: "3pt",
            scoring: 1,
            success: 1,
            s1: 8,
            s2: 3,
          },
          {
            period: 1,
            clock: "01:00",
            actionNumber: 5,
            tno: 1,
            pno: 4,
            actionType: "2pt",
            scoring: 1,
            success: 1,
            s1: 10,
            s2: 3,
          },
          {
            period: 1,
            clock: "00:20",
            actionNumber: 6,
            tno: 2,
            pno: 2,
            actionType: "2pt",
            scoring: 1,
            success: 1,
            s1: 10,
            s2: 5,
          },
          // Q2: A6 enters between quarters WITHOUT a substitution event!
          // A5 has NO Q2 activity; A1..A4 act in Q2, and A6 scores a 3pt at 09:00.
          {
            period: 2,
            clock: "09:30",
            actionNumber: 7,
            tno: 1,
            pno: 1,
            actionType: "rebound",
            subType: "defensive",
            s1: 10,
            s2: 5,
          },
          {
            period: 2,
            clock: "09:00",
            actionNumber: 8,
            tno: 1,
            pno: 6,
            actionType: "3pt",
            scoring: 1,
            success: 1,
            s1: 13,
            s2: 5,
          },
          {
            period: 2,
            clock: "05:00",
            actionNumber: 9,
            tno: 2,
            pno: 3,
            actionType: "3pt",
            scoring: 1,
            success: 1,
            s1: 13,
            s2: 8,
          },
          {
            period: 2,
            clock: "02:00",
            actionNumber: 10,
            tno: 1,
            pno: 2,
            actionType: "2pt",
            scoring: 1,
            success: 1,
            s1: 15,
            s2: 8,
          },
          {
            period: 2,
            clock: "01:00",
            actionNumber: 11,
            tno: 2,
            pno: 4,
            actionType: "2pt",
            scoring: 1,
            success: 1,
            s1: 15,
            s2: 10,
          },
        ],
      },
      "g-q2-rec",
      "Q2 Recovery",
    );

    // Total 2400s game: Q1 (600s) + Q2..Q4 (1800s)
    const { lineups, onOff } = computeGameLineups(game, 2400);
    const abraLineups = lineups.ABRA ?? [];

    // Every unit must have exactly 5 unique sorted players
    for (const unit of abraLineups) {
      expect(unit.playerIds).toHaveLength(5);
      expect(new Set(unit.playerIds).size).toBe(5);
      const sorted = [...unit.playerIds].sort();
      expect(unit.playerIds).toEqual(sorted);
    }

    // Total seconds played across all lineups equals 2400
    const totalSec = abraLineups.reduce((s, u) => s + u.secondsPlayed, 0);
    expect(totalSec).toBe(2400);

    // Q1 unit (with A5) played 600s and was +5 (10-5)
    const q1Unit = abraLineups.find((u) => u.playerIds.includes("ABRA:5:p5"));
    expect(q1Unit?.secondsPlayed).toBe(600);
    expect(q1Unit?.plusMinus).toBe(5);

    // Q2-Q4 unit (recovered A6 replacing A5) played 1800s and was 5-5 (0)
    const q2Unit = abraLineups.find((u) => u.playerIds.includes("ABRA:6:p6"));
    expect(q2Unit?.secondsPlayed).toBe(1800);
    expect(q2Unit?.pointsFor).toBe(5);
    expect(q2Unit?.pointsAgainst).toBe(5);
    expect(q2Unit?.plusMinus).toBe(0);

    // On/Off checks for A6 and A5
    const abraOnOff = onOff.ABRA ?? [];
    const a6 = abraOnOff.find((p) => p.playerId === "ABRA:6:p6");
    const a5 = abraOnOff.find((p) => p.playerId === "ABRA:5:p5");
    expect(a6?.onSeconds).toBe(1800);
    expect(a6?.offSeconds).toBe(600);
    expect(a6?.onPlusMinus).toBe(0);
    expect(a6?.offPlusMinus).toBe(5);
    expect(a6?.netPlusMinus).toBe(-5);

    expect(a5?.onSeconds).toBe(600);
    expect(a5?.offSeconds).toBe(1800);
    expect(a5?.netPlusMinus).toBe(5);
  });

  it("handles mid-period missing subs and simultaneous sub batches cleanly", () => {
    const game = normalizeFibaGame(
      {
        tm: {
          "1": { code: "ABRA", pl: makeRoster("A") },
          "2": { code: "QUE", pl: makeRoster("Q") },
        },
        pbp: [
          // Simultaneous sub at 05:00 in Q1 where "in" precedes "out"
          {
            period: 1,
            clock: "05:00",
            actionNumber: 1,
            tno: 1,
            pno: 6,
            actionType: "substitution",
            subType: "in",
          },
          {
            period: 1,
            clock: "05:00",
            actionNumber: 2,
            tno: 1,
            pno: 5,
            actionType: "substitution",
            subType: "out",
          },
          // Later in Q2 at 04:00, A5 logs a shot without having subbed back in
          {
            period: 2,
            clock: "04:00",
            actionNumber: 3,
            tno: 1,
            pno: 5,
            actionType: "2pt",
            scoring: 1,
            success: 1,
            s1: 2,
            s2: 0,
          },
        ],
      },
      "g-mid",
      "Mid Sub",
    );

    const { lineups } = computeGameLineups(game, 2400);
    const abraLineups = lineups.ABRA ?? [];
    expect(abraLineups.reduce((s, u) => s + u.secondsPlayed, 0)).toBe(2400);
    for (const unit of abraLineups) {
      expect(unit.playerIds).toHaveLength(5);
      expect(new Set(unit.playerIds).size).toBe(5);
    }
  });
});
