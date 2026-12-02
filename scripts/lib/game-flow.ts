import type { LeadPoint, PointsBySource, ScoringRun } from "../../src/types/analytics.js";
import type { NormalizedFibaGame, NormalizedPbpEvent } from "./fiba-types.js";

export const REGULATION_QUARTERS = 4;
export const QUARTER_SECONDS = 600;
export const OT_SECONDS = 300;
export const REGULATION_SECONDS = REGULATION_QUARTERS * QUARTER_SECONDS;

export function periodDurationSeconds(period: number): number {
  return period <= REGULATION_QUARTERS ? QUARTER_SECONDS : OT_SECONDS;
}

export function periodStartSeconds(period: number): number {
  if (period <= 1) {
    return 0;
  }
  if (period <= REGULATION_QUARTERS) {
    return (period - 1) * QUARTER_SECONDS;
  }
  return REGULATION_SECONDS + (period - 1 - REGULATION_QUARTERS) * OT_SECONDS;
}

export function eventElapsedSeconds(period: number, remainingClockSeconds: number): number {
  const duration = periodDurationSeconds(period);
  const clampedRemaining = Math.min(duration, Math.max(0, remainingClockSeconds));
  return periodStartSeconds(period) + (duration - clampedRemaining);
}

export function computeOtAndTotalSeconds(pbp: NormalizedPbpEvent[]): {
  otPeriods: number;
  totalSeconds: number;
} {
  let maxPeriod = REGULATION_QUARTERS;
  for (const ev of pbp) {
    if (ev.period > maxPeriod) {
      maxPeriod = ev.period;
    }
  }
  const otPeriods = Math.max(0, maxPeriod - REGULATION_QUARTERS);
  const totalSeconds = REGULATION_SECONDS + otPeriods * OT_SECONDS;
  return { otPeriods, totalSeconds };
}

function sortEventsForFlow(pbp: NormalizedPbpEvent[]): NormalizedPbpEvent[] {
  return [...pbp].sort((a, b) => {
    if (a.period !== b.period) {
      return a.period - b.period;
    }
    if (a.clockSeconds !== b.clockSeconds) {
      return b.clockSeconds - a.clockSeconds;
    }
    return a.actionNumber - b.actionNumber;
  });
}

function inferPoints(ev: NormalizedPbpEvent): number {
  if (!ev.success && !ev.scoring) {
    return 0;
  }
  if (ev.actionType === "3pt" && ev.success) {
    return 3;
  }
  if (ev.actionType === "2pt" && ev.success) {
    return 2;
  }
  if (ev.actionType === "freethrow" && ev.success) {
    return 1;
  }
  return 0;
}

export function buildLeadFlow(
  pbp: NormalizedPbpEvent[],
  totalSeconds: number,
  finalHomeScore: number,
  finalAwayScore: number,
): LeadPoint[] {
  const sorted = sortEventsForFlow(pbp);
  const pointsByElapsed = new Map<number, LeadPoint>();

  pointsByElapsed.set(0, {
    elapsedSeconds: 0,
    period: 1,
    clock: "10:00",
    homeScore: 0,
    awayScore: 0,
    margin: 0,
  });

  let homeScore = 0;
  let awayScore = 0;
  let maxPeriod = REGULATION_QUARTERS;

  for (const ev of sorted) {
    if (ev.period > maxPeriod) {
      maxPeriod = ev.period;
    }
    let nextHome = homeScore;
    let nextAway = awayScore;

    if (ev.s1 !== null && ev.s2 !== null) {
      nextHome = ev.s1;
      nextAway = ev.s2;
    } else {
      const pts = inferPoints(ev);
      if (ev.tno === 1) {
        nextHome += pts;
      } else if (ev.tno === 2) {
        nextAway += pts;
      }
    }

    if (nextHome !== homeScore || nextAway !== awayScore) {
      homeScore = nextHome;
      awayScore = nextAway;
      const elapsed = Math.min(totalSeconds, eventElapsedSeconds(ev.period, ev.clockSeconds));
      pointsByElapsed.set(elapsed, {
        elapsedSeconds: elapsed,
        period: ev.period,
        clock: ev.clock,
        homeScore,
        awayScore,
        margin: homeScore - awayScore,
      });
    }
  }

  const endPeriod = Math.max(
    REGULATION_QUARTERS,
    Math.ceil(totalSeconds / QUARTER_SECONDS) <= REGULATION_QUARTERS
      ? REGULATION_QUARTERS
      : REGULATION_QUARTERS + Math.round((totalSeconds - REGULATION_SECONDS) / OT_SECONDS),
  );

  pointsByElapsed.set(totalSeconds, {
    elapsedSeconds: totalSeconds,
    period: Math.max(maxPeriod, endPeriod),
    clock: "00:00",
    homeScore: finalHomeScore,
    awayScore: finalAwayScore,
    margin: finalHomeScore - finalAwayScore,
  });

  return [...pointsByElapsed.values()].sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
}

interface ScoringTick {
  teamId: string;
  points: number;
  elapsedSeconds: number;
  period: number;
}

function extractScoringTicks(
  pbp: NormalizedPbpEvent[],
  homeTeamId: string,
  awayTeamId: string,
): ScoringTick[] {
  const sorted = sortEventsForFlow(pbp);
  const ticks: ScoringTick[] = [];
  let prevHome = 0;
  let prevAway = 0;

  for (const ev of sorted) {
    let deltaHome = 0;
    let deltaAway = 0;

    if (ev.s1 !== null && ev.s2 !== null) {
      deltaHome = Math.max(0, ev.s1 - prevHome);
      deltaAway = Math.max(0, ev.s2 - prevAway);
      prevHome = ev.s1;
      prevAway = ev.s2;
    } else {
      const pts = inferPoints(ev);
      if (ev.tno === 1) {
        deltaHome = pts;
        prevHome += pts;
      } else if (ev.tno === 2) {
        deltaAway = pts;
        prevAway += pts;
      }
    }

    const elapsed = eventElapsedSeconds(ev.period, ev.clockSeconds);
    if (deltaHome > 0) {
      ticks.push({
        teamId: homeTeamId,
        points: deltaHome,
        elapsedSeconds: elapsed,
        period: ev.period,
      });
    }
    if (deltaAway > 0) {
      ticks.push({
        teamId: awayTeamId,
        points: deltaAway,
        elapsedSeconds: elapsed,
        period: ev.period,
      });
    }
  }

  return ticks;
}

function isQualifyingRun(pointsFor: number, pointsAgainst: number): boolean {
  if (pointsAgainst === 0 && pointsFor >= 8) {
    return true;
  }
  return pointsAgainst <= 2 && pointsFor - pointsAgainst >= 10;
}

/**
 * Detects non-overlapping major scoring runs:
 * - Unanswered `>= 8-0`, OR
 * - Net `+10` burst allowing `<= 2` opponent points (e.g., `12-2`).
 */
export function detectScoringRuns(
  pbp: NormalizedPbpEvent[],
  homeTeamId: string,
  awayTeamId: string,
): ScoringRun[] {
  const ticks = extractScoringTicks(pbp, homeTeamId, awayTeamId);
  const runs: ScoringRun[] = [];
  let i = 0;

  while (i < ticks.length) {
    const startTick = ticks[i];
    if (!startTick) {
      break;
    }

    const runTeamId = startTick.teamId;
    let pf = 0;
    let pa = 0;
    let bestEndIdx = -1;
    let bestPf = 0;
    let bestPa = 0;

    for (let j = i; j < ticks.length; j++) {
      const tick = ticks[j];
      if (!tick) {
        break;
      }
      if (tick.teamId === runTeamId) {
        pf += tick.points;
        if (isQualifyingRun(pf, pa)) {
          bestEndIdx = j;
          bestPf = pf;
          bestPa = pa;
        }
      } else {
        pa += tick.points;
        if (pa > 2) {
          break;
        }
      }
    }

    if (bestEndIdx !== -1) {
      const endTick = ticks[bestEndIdx];
      if (endTick) {
        runs.push({
          teamId: runTeamId,
          startElapsedSeconds: startTick.elapsedSeconds,
          endElapsedSeconds: endTick.elapsedSeconds,
          period: endTick.period,
          pointsFor: bestPf,
          pointsAgainst: bestPa,
          label: `${bestPf}-${bestPa} Run`,
        });
      }
      i = bestEndIdx + 1;
    } else {
      i += 1;
    }
  }

  return runs;
}

export function extractPointsBySource(game: NormalizedFibaGame): Record<string, PointsBySource> {
  return {
    [game.homeTeam.meta.id]: {
      teamId: game.homeTeam.meta.id,
      paint: game.homeTeam.totals.pointsInThePaint,
      offTurnovers: game.homeTeam.totals.pointsFromTurnovers,
      secondChance: game.homeTeam.totals.pointsSecondChance,
      fastBreak: game.homeTeam.totals.pointsFastBreak,
      bench: game.homeTeam.totals.benchPoints,
    },
    [game.awayTeam.meta.id]: {
      teamId: game.awayTeam.meta.id,
      paint: game.awayTeam.totals.pointsInThePaint,
      offTurnovers: game.awayTeam.totals.pointsFromTurnovers,
      secondChance: game.awayTeam.totals.pointsSecondChance,
      fastBreak: game.awayTeam.totals.pointsFastBreak,
      bench: game.awayTeam.totals.benchPoints,
    },
  };
}

export function rollupPointsBySource(
  perGameSources: Array<Record<string, PointsBySource>>,
): Record<string, PointsBySource> {
  const totals: Record<string, PointsBySource> = {};
  for (const gameMap of perGameSources) {
    for (const [teamId, src] of Object.entries(gameMap)) {
      const existing = totals[teamId];
      if (!existing) {
        totals[teamId] = { ...src };
      } else {
        existing.paint += src.paint;
        existing.offTurnovers += src.offTurnovers;
        existing.secondChance += src.secondChance;
        existing.fastBreak += src.fastBreak;
        existing.bench += src.bench;
      }
    }
  }
  return totals;
}
