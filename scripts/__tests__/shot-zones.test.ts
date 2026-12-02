import { describe, expect, it } from "vitest";
import type { ShotEvent } from "../../src/types/analytics.js";
import { normalizeFibaGame } from "../lib/fiba-types.js";
import {
  classifyShotZone,
  extractGameShots,
  normalizeFibaShotCoordinates,
  summarizeZones,
} from "../lib/shot-zones.js";

describe("shot-zones", () => {
  it("folds full-court 0..100 coordinates onto a single 15m x 14m FIBA half-court", () => {
    // Left hoop at rawX = 5.625 (1.575 / 28 * 100), rawY = 50 -> (7.5, 1.575)
    const leftHoop = normalizeFibaShotCoordinates(5.625, 50);
    expect(leftHoop.x).toBeCloseTo(7.5, 2);
    expect(leftHoop.y).toBeCloseTo(1.575, 2);

    // Right hoop at rawX = 94.375, rawY = 50 -> folded to (7.5, 1.575)
    const rightHoop = normalizeFibaShotCoordinates(94.375, 50);
    expect(rightHoop.x).toBeCloseTo(7.5, 2);
    expect(rightHoop.y).toBeCloseTo(1.575, 2);

    // Corner symmetry when folding rawX > 50
    const leftCorner = normalizeFibaShotCoordinates(7.0, 5.0);
    const rightCorner = normalizeFibaShotCoordinates(93.0, 95.0);
    expect(leftCorner.x).toBeCloseTo(rightCorner.x, 3);
    expect(leftCorner.y).toBeCloseTo(rightCorner.y, 3);
  });

  it("classifies all 5 FIBA shot zones accurately at exact boundaries", () => {
    // Rim: distance <= 1.25m from (7.5, 1.575)
    expect(classifyShotZone(7.5, 1.575, 2)).toBe("rim");
    expect(classifyShotZone(8.75, 1.575, 2)).toBe("rim");
    // Just outside 1.25m inside key -> paint_non_ra
    expect(classifyShotZone(8.76, 1.575, 2)).toBe("paint_non_ra");

    // Paint non-RA: x in [5.05, 9.95], y <= 5.80
    expect(classifyShotZone(5.05, 5.8, 2)).toBe("paint_non_ra");
    expect(classifyShotZone(9.95, 5.8, 2)).toBe("paint_non_ra");

    // Mid-range: outside paint box
    expect(classifyShotZone(5.04, 5.8, 2)).toBe("mid_range");
    expect(classifyShotZone(7.5, 5.81, 2)).toBe("mid_range");

    // Corner 3 vs Above-the-break 3: y <= 2.99 vs y > 2.99
    expect(classifyShotZone(0.6, 2.99, 3)).toBe("corner_3");
    expect(classifyShotZone(14.4, 2.99, 3)).toBe("corner_3");
    expect(classifyShotZone(0.6, 3.0, 3)).toBe("above_break_3");
    expect(classifyShotZone(7.5, 8.4, 3)).toBe("above_break_3");
  });

  it("uses official actionType for value and summarizes all 5 zones", () => {
    const game = normalizeFibaGame(
      {
        tm: {
          "1": {
            code: "ABRA",
            pl: {
              "1": {
                pno: 1,
                shirtNumber: "1",
                firstName: "Encho",
                familyName: "Serrano",
                internationalReference: "INTL-1",
                starter: 1,
              },
            },
            shot: [
              {
                id: "s1",
                period: 1,
                clock: "09:10",
                pno: 1,
                actionType: "2pt",
                subType: "layup",
                x: 6.0,
                y: 50.0,
                r: 1,
              },
              {
                id: "s2",
                period: 1,
                clock: "08:20",
                pno: 1,
                actionType: "3pt",
                subType: "jumpshot",
                x: 7.0,
                y: 5.0,
                r: 1,
              },
              {
                id: "s3",
                period: 1,
                clock: "07:40",
                pno: 1,
                actionType: "3pt",
                subType: "jumpshot",
                x: 28.0,
                y: 50.0,
                r: 0,
              },
            ],
          },
          "2": { code: "QUE", pl: {}, shot: [] },
        },
        pbp: [],
      },
      "g-shots",
      "Shots",
    );

    const shots: ShotEvent[] = extractGameShots(game);
    expect(shots).toHaveLength(3);
    expect(shots[0]?.playerId).toBe("INTL-1");
    expect(shots[0]?.zone).toBe("rim");
    expect(shots[0]?.value).toBe(2);
    expect(shots[1]?.zone).toBe("corner_3");
    expect(shots[1]?.value).toBe(3);
    expect(shots[2]?.zone).toBe("above_break_3");
    expect(shots[2]?.made).toBe(false);

    const summary = summarizeZones(shots);
    expect(summary).toHaveLength(5);
    const corner3 = summary.find((z) => z.zone === "corner_3");
    expect(corner3?.fga).toBe(1);
    expect(corner3?.fgm).toBe(1);
    expect(corner3?.fgPct).toBe(1);
    expect(corner3?.pps).toBe(3);
    expect(corner3?.freqPct).toBeCloseTo(1 / 3, 4);
  });
});
