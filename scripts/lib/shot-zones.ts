import type {
  PlayoffBenchmarks,
  ShotEvent,
  ShotZone,
  ZoneSummary,
} from "../../src/types/analytics.js";
import {
  type NormalizedFibaGame,
  type NormalizedTeam,
  normalizeClock,
  type RawFibaShot,
} from "./fiba-types.js";

export const FIBA_COURT_WIDTH_M = 15;
export const FIBA_HALF_COURT_LENGTH_M = 14;
export const FIBA_HOOP_X_M = 7.5;
export const FIBA_HOOP_Y_M = 1.575;
export const FIBA_RESTRICTED_RADIUS_M = 1.25;
export const FIBA_PAINT_MIN_X_M = 5.05;
export const FIBA_PAINT_MAX_X_M = 9.95;
export const FIBA_PAINT_MAX_Y_M = 5.8;
export const FIBA_CORNER_3_MAX_Y_M = 2.99;

export const ALL_SHOT_ZONES: readonly ShotZone[] = [
  "rim",
  "paint_non_ra",
  "mid_range",
  "corner_3",
  "above_break_3",
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Normalizes Genius Sports full-court 0..100 coordinates onto a single FIBA half-court in meters:
 * - Genius Sports full-court `rawX` spans court length `0..100` (0 = left baseline, 50 = midcourt, 100 = right baseline).
 * - Genius Sports full-court `rawY` spans court width `0..100` (0..100 across the 15m sideline-to-sideline width).
 * - Shots with `rawX > 50` are folded onto the attacking half-court (`(100 - rawX)`) and mirrored across width (`100 - rawY`)
 *   so both baskets map cleanly to `(x = 7.5m, y = 1.575m)` with consistent left/right shooter orientation.
 * - Output `ShotEvent.x` is in `[0, 15]` (width) and `ShotEvent.y` is in `[0, 14]` (baseline `0` to midcourt `14`).
 */
export function normalizeFibaShotCoordinates(rawX: number, rawY: number): { x: number; y: number } {
  const clampedRawX = clamp(rawX, 0, 100);
  const clampedRawY = clamp(rawY, 0, 100);

  if (clampedRawX > 50) {
    const yMeters = ((100 - clampedRawX) / 50) * FIBA_HALF_COURT_LENGTH_M;
    const xMeters = ((100 - clampedRawY) / 100) * FIBA_COURT_WIDTH_M;
    return {
      x: roundTo(clamp(xMeters, 0, FIBA_COURT_WIDTH_M), 3),
      y: roundTo(clamp(yMeters, 0, FIBA_HALF_COURT_LENGTH_M), 3),
    };
  }

  const yMeters = (clampedRawX / 50) * FIBA_HALF_COURT_LENGTH_M;
  const xMeters = (clampedRawY / 100) * FIBA_COURT_WIDTH_M;
  return {
    x: roundTo(clamp(xMeters, 0, FIBA_COURT_WIDTH_M), 3),
    y: roundTo(clamp(yMeters, 0, FIBA_HALF_COURT_LENGTH_M), 3),
  };
}

/**
 * Classifies a normalized FIBA half-court shot into one of 5 canonical zones
 * using official `value` (2 vs 3 from `actionType`) and exact FIBA geometry.
 */
export function classifyShotZone(x: number, y: number, value: 2 | 3): ShotZone {
  if (value === 3) {
    return y <= FIBA_CORNER_3_MAX_Y_M ? "corner_3" : "above_break_3";
  }

  const d = Math.hypot(x - FIBA_HOOP_X_M, y - FIBA_HOOP_Y_M);
  if (d <= FIBA_RESTRICTED_RADIUS_M) {
    return "rim";
  }
  if (x >= FIBA_PAINT_MIN_X_M && x <= FIBA_PAINT_MAX_X_M && y <= FIBA_PAINT_MAX_Y_M) {
    return "paint_non_ra";
  }
  return "mid_range";
}

function resolveShotValue(actionType: string | undefined, xMeters: number, yMeters: number): 2 | 3 {
  const normalized = (actionType ?? "").trim().toLowerCase();
  if (normalized === "3pt" || normalized.includes("3")) {
    return 3;
  }
  if (normalized === "2pt" || normalized.includes("2")) {
    return 2;
  }
  const dist = Math.hypot(xMeters - FIBA_HOOP_X_M, yMeters - FIBA_HOOP_Y_M);
  const isCorner3 = yMeters <= FIBA_CORNER_3_MAX_Y_M && (xMeters <= 0.9 || xMeters >= 14.1);
  return isCorner3 || dist >= 6.75 ? 3 : 2;
}

function isShotMade(raw: RawFibaShot): boolean {
  if (raw.success !== undefined) {
    return raw.success === true || raw.success === 1;
  }
  return raw.r === true || raw.r === 1;
}

function extractTeamShots(game: NormalizedFibaGame, team: NormalizedTeam): ShotEvent[] {
  const rawShots: RawFibaShot[] =
    team.shots.length > 0
      ? team.shots
      : game.pbp
          .filter(
            (ev) =>
              ev.tno === team.tno &&
              (ev.actionType === "2pt" || ev.actionType === "3pt") &&
              ev.x !== null &&
              ev.y !== null,
          )
          .map((ev) => ({
            actionNumber: ev.actionNumber,
            period: ev.period,
            clock: ev.clock,
            pno: ev.pno,
            tno: ev.tno,
            actionType: ev.actionType,
            subType: ev.subType,
            x: ev.x ?? undefined,
            y: ev.y ?? undefined,
            success: ev.success,
          }));

  const events: ShotEvent[] = [];

  for (let i = 0; i < rawShots.length; i++) {
    const raw = rawShots[i];
    if (!raw) {
      continue;
    }
    if (
      typeof raw.x !== "number" ||
      !Number.isFinite(raw.x) ||
      typeof raw.y !== "number" ||
      !Number.isFinite(raw.y)
    ) {
      continue;
    }

    const { x, y } = normalizeFibaShotCoordinates(raw.x, raw.y);
    const value = resolveShotValue(raw.actionType, x, y);
    const zone = classifyShotZone(x, y, value);
    const pno = raw.pno !== undefined && raw.pno !== null ? String(raw.pno).trim() : "";
    const player = team.playersByPno.get(pno);
    const playerId = player?.meta.id ?? `${team.meta.id}:0:unknown`;
    const playerName = player?.meta.name ?? ((raw.player ?? "").trim() || `Player ${pno || "?"}`);

    const period =
      typeof raw.period === "number" ? raw.period : typeof raw.per === "number" ? raw.per : 1;
    const { clock } = normalizeClock(raw.clock);
    const shotId =
      raw.id !== undefined && raw.id !== null && String(raw.id).trim() !== ""
        ? String(raw.id)
        : `${game.gameId}-${team.meta.id}-${period}-${raw.actionNumber ?? i + 1}`;
    const subType = (raw.subType ?? "").trim().toLowerCase();

    events.push({
      id: shotId,
      gameId: game.gameId,
      period,
      clock,
      teamId: team.meta.id,
      playerId,
      playerName,
      x,
      y,
      made: isShotMade(raw),
      value,
      ...(subType !== "" ? { subType } : {}),
      zone,
    });
  }

  return events;
}

export function extractGameShots(game: NormalizedFibaGame): ShotEvent[] {
  const homeShots = extractTeamShots(game, game.homeTeam);
  const awayShots = extractTeamShots(game, game.awayTeam);
  return [...homeShots, ...awayShots].sort((a, b) => {
    if (a.period !== b.period) {
      return a.period - b.period;
    }
    const aSec = normalizeClock(a.clock).seconds;
    const bSec = normalizeClock(b.clock).seconds;
    if (aSec !== bSec) {
      return bSec - aSec;
    }
    return a.id.localeCompare(b.id);
  });
}

export function summarizeZones(shots: ShotEvent[]): ZoneSummary[] {
  const totalFga = shots.length;
  const counts = new Map<ShotZone, { fga: number; fgm: number; points: number }>();

  for (const zone of ALL_SHOT_ZONES) {
    counts.set(zone, { fga: 0, fgm: 0, points: 0 });
  }

  for (const shot of shots) {
    const bucket = counts.get(shot.zone);
    if (!bucket) {
      continue;
    }
    bucket.fga += 1;
    if (shot.made) {
      bucket.fgm += 1;
      bucket.points += shot.value;
    }
  }

  return ALL_SHOT_ZONES.map((zone) => {
    const bucket = counts.get(zone) ?? { fga: 0, fgm: 0, points: 0 };
    const fgPct = bucket.fga > 0 ? bucket.fgm / bucket.fga : 0;
    const freqPct = totalFga > 0 ? bucket.fga / totalFga : 0;
    const pps = bucket.fga > 0 ? bucket.points / bucket.fga : 0;

    return {
      zone,
      fga: bucket.fga,
      fgm: bucket.fgm,
      fgPct: roundTo(fgPct, 4),
      freqPct: roundTo(freqPct, 4),
      pps: roundTo(pps, 4),
    };
  });
}

export function summarizeBenchmarkZones(shots: ShotEvent[]): PlayoffBenchmarks["zones"] {
  const summaries = summarizeZones(shots);
  const result = {} as PlayoffBenchmarks["zones"];
  for (const summary of summaries) {
    result[summary.zone] = {
      fga: summary.fga,
      fgm: summary.fgm,
      fgPct: summary.fgPct,
      pps: summary.pps,
    };
  }
  return result;
}
