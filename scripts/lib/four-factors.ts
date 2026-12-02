import type { FourFactors, PlayoffBenchmarks, ShotEvent } from "../../src/types/analytics.js";
import type { NormalizedFibaGame, NormalizedTeamTotals } from "./fiba-types.js";
import { summarizeBenchmarkZones } from "./shot-zones.js";

/**
 * Raw accumulated totals used to compute Four Factors without averaging percentages.
 */
export interface FourFactorsAccumulator {
  teamId: string;
  points: number;
  oppPoints: number;
  fgMade: number;
  threeMade: number;
  fgAttempted: number;
  ftAttempted: number;
  orb: number;
  oppDrb: number;
  turnovers: number;
  possessions: number;
  oppPossessions: number;
}

/**
 * Dean Oliver team-total raw possession estimate:
 * Poss = FGA - ORB + TOV + 0.44 * FTA
 */
export function computeRawPossessions(totals: NormalizedTeamTotals): number {
  return (
    totals.fieldGoalsAttempted -
    totals.reboundsOffensive +
    totals.turnovers +
    0.44 * totals.freeThrowsAttempted
  );
}

/**
 * Opponent-stabilized game possessions: 0.5 * (teamRawPoss + oppRawPoss)
 */
export function computeStabilizedPossessions(
  teamTotals: NormalizedTeamTotals,
  oppTotals: NormalizedTeamTotals,
): number {
  const teamRaw = computeRawPossessions(teamTotals);
  const oppRaw = computeRawPossessions(oppTotals);
  return 0.5 * (teamRaw + oppRaw);
}

export function createAccumulator(teamId: string): FourFactorsAccumulator {
  return {
    teamId,
    points: 0,
    oppPoints: 0,
    fgMade: 0,
    threeMade: 0,
    fgAttempted: 0,
    ftAttempted: 0,
    orb: 0,
    oppDrb: 0,
    turnovers: 0,
    possessions: 0,
    oppPossessions: 0,
  };
}

export function addGameTotalsToAccumulator(
  acc: FourFactorsAccumulator,
  teamTotals: NormalizedTeamTotals,
  oppTotals: NormalizedTeamTotals,
): void {
  const poss = computeStabilizedPossessions(teamTotals, oppTotals);
  acc.points += teamTotals.score;
  acc.oppPoints += oppTotals.score;
  acc.fgMade += teamTotals.fieldGoalsMade;
  acc.threeMade += teamTotals.threePointersMade;
  acc.fgAttempted += teamTotals.fieldGoalsAttempted;
  acc.ftAttempted += teamTotals.freeThrowsAttempted;
  acc.orb += teamTotals.reboundsOffensive;
  acc.oppDrb += oppTotals.reboundsDefensive;
  acc.turnovers += teamTotals.turnovers;
  acc.possessions += poss;
  acc.oppPossessions += poss;
}

export function finalizeFourFactors(acc: FourFactorsAccumulator): FourFactors {
  const ortg = acc.possessions > 0 ? (acc.points / acc.possessions) * 100 : 0;
  const drtg = acc.oppPossessions > 0 ? (acc.oppPoints / acc.oppPossessions) * 100 : 0;
  const efgPct = acc.fgAttempted > 0 ? (acc.fgMade + 0.5 * acc.threeMade) / acc.fgAttempted : 0;
  const tovPct = acc.possessions > 0 ? acc.turnovers / acc.possessions : 0;
  const orbDenom = acc.orb + acc.oppDrb;
  const orbPct = orbDenom > 0 ? acc.orb / orbDenom : 0;
  const ftr = acc.fgAttempted > 0 ? acc.ftAttempted / acc.fgAttempted : 0;

  return {
    teamId: acc.teamId,
    points: acc.points,
    possessions: roundTo(acc.possessions, 2),
    ortg: roundTo(ortg, 2),
    drtg: roundTo(drtg, 2),
    efgPct: roundTo(efgPct, 4),
    tovPct: roundTo(tovPct, 4),
    orbPct: roundTo(orbPct, 4),
    ftr: roundTo(ftr, 4),
  };
}

export function computeGameFourFactors(game: NormalizedFibaGame): Record<string, FourFactors> {
  const homeAcc = createAccumulator(game.homeTeam.meta.id);
  addGameTotalsToAccumulator(homeAcc, game.homeTeam.totals, game.awayTeam.totals);

  const awayAcc = createAccumulator(game.awayTeam.meta.id);
  addGameTotalsToAccumulator(awayAcc, game.awayTeam.totals, game.homeTeam.totals);

  return {
    [game.homeTeam.meta.id]: finalizeFourFactors(homeAcc),
    [game.awayTeam.meta.id]: finalizeFourFactors(awayAcc),
  };
}

/**
 * Aggregates Four Factors across a series by summing raw box-score numerators
 * and denominators before computing percentages and ratings.
 */
export function rollupSeriesFourFactors(games: NormalizedFibaGame[]): Record<string, FourFactors> {
  const accumulators = new Map<string, FourFactorsAccumulator>();

  for (const game of games) {
    const homeId = game.homeTeam.meta.id;
    const awayId = game.awayTeam.meta.id;

    let homeAcc = accumulators.get(homeId);
    if (!homeAcc) {
      homeAcc = createAccumulator(homeId);
      accumulators.set(homeId, homeAcc);
    }
    addGameTotalsToAccumulator(homeAcc, game.homeTeam.totals, game.awayTeam.totals);

    let awayAcc = accumulators.get(awayId);
    if (!awayAcc) {
      awayAcc = createAccumulator(awayId);
      accumulators.set(awayId, awayAcc);
    }
    addGameTotalsToAccumulator(awayAcc, game.awayTeam.totals, game.homeTeam.totals);
  }

  const result: Record<string, FourFactors> = {};
  for (const [teamId, acc] of accumulators.entries()) {
    result[teamId] = finalizeFourFactors(acc);
  }
  return result;
}

/**
 * Computes league-wide 2026 MPBL Playoff benchmarks across earlier playoff games
 * and Finals games by summing raw numerators/denominators first.
 */
export function computePlayoffBenchmarks(
  sampledGames: NormalizedFibaGame[],
  allSampledShots: ShotEvent[],
): PlayoffBenchmarks {
  const leagueAcc = createAccumulator("LEAGUE");

  for (const game of sampledGames) {
    addGameTotalsToAccumulator(leagueAcc, game.homeTeam.totals, game.awayTeam.totals);
    addGameTotalsToAccumulator(leagueAcc, game.awayTeam.totals, game.homeTeam.totals);
  }

  const factors = finalizeFourFactors(leagueAcc);

  return {
    gamesSampled: sampledGames.length,
    zones: summarizeBenchmarkZones(allSampledShots),
    avgOrtg: factors.ortg,
    avgEfgPct: factors.efgPct,
    avgTovPct: factors.tovPct,
    avgOrbPct: factors.orbPct,
    avgFtr: factors.ftr,
  };
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
