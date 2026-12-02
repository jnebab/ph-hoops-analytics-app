export type ShotZone = "rim" | "paint_non_ra" | "mid_range" | "corner_3" | "above_break_3";

export interface TeamMeta {
  id: string; // Canonical team code across games (e.g., "ABRA", "QUE")
  name: string;
  shortName: string;
  color: string;
}

export interface PlayerMeta {
  id: string; // Persistent player ID across games (not per-game table row index)
  teamId: string;
  name: string;
  jersey: string;
}

export interface FourFactors {
  teamId: string;
  points: number;
  possessions: number; // Opponent-stabilized possessions using team totals (tot_s*)
  ortg: number; // (points / possessions) * 100
  drtg: number; // (oppPoints / oppPossessions) * 100
  efgPct: number; // (FGM + 0.5 * 3PM) / FGA
  tovPct: number; // Team TOV / Possessions
  orbPct: number; // Team ORB / (Team ORB + Opp Team DRB)
  ftr: number; // FTA / FGA
}

export interface ZoneSummary {
  zone: ShotZone;
  fga: number;
  fgm: number;
  fgPct: number; // fgm / fga (0 when fga === 0)
  freqPct: number; // Zone FGA / Total FGA
  pps: number; // Points scored in zone / fga
}

export interface PlayoffBenchmarks {
  gamesSampled: number;
  zones: Record<ShotZone, { fga: number; fgm: number; fgPct: number; pps: number }>;
  avgOrtg: number;
  avgEfgPct: number;
  avgTovPct: number;
  avgOrbPct: number;
  avgFtr: number;
}

export interface ShotEvent {
  id: string;
  gameId: string;
  period: number;
  clock: string; // "MM:SS"
  teamId: string;
  playerId: string;
  playerName: string;
  x: number; // FIBA half-court width in meters: 0 to 15 (hoop center at x = 7.5)
  y: number; // FIBA half-court length in meters: 0 to 14 (hoop center at y = 1.575)
  made: boolean;
  value: 2 | 3;
  subType?: string; // e.g., "layup", "dunk", "jumpshot" from raw.shot
  zone: ShotZone;
}

export interface LineupUnit {
  teamId: string;
  playerIds: [string, string, string, string, string]; // Sorted canonical 5-player IDs
  playerNames: [string, string, string, string, string];
  secondsPlayed: number;
  pointsFor: number;
  pointsAgainst: number;
  plusMinus: number; // pointsFor - pointsAgainst (primary impact metric for short series)
  possessions: number; // Estimated possessions for context/filtering
}

export interface PlayerOnOff {
  playerId: string;
  playerName: string;
  teamId: string;
  onSeconds: number;
  onPointsFor: number;
  onPointsAgainst: number;
  onPlusMinus: number;
  offSeconds: number;
  offPointsFor: number;
  offPointsAgainst: number;
  offPlusMinus: number;
  netPlusMinus: number; // onPlusMinus - offPlusMinus
}

export interface PointsBySource {
  teamId: string;
  paint: number; // tot_sPointsInThePaint
  offTurnovers: number; // tot_sPointsFromTurnovers
  secondChance: number; // tot_sPointsSecondChance
  fastBreak: number; // tot_sPointsFastBreak
  bench: number; // tot_sBenchPoints
}

export interface ScoringRun {
  teamId: string;
  startElapsedSeconds: number;
  endElapsedSeconds: number;
  period: number;
  pointsFor: number; // e.g., 10 in a 10-0 run
  pointsAgainst: number; // e.g., 0 in a 10-0 run
  label: string; // e.g., "10-0 Run"
}

export interface LeadPoint {
  elapsedSeconds: number; // 0 to totalSeconds (2400 regulation + 300 per OT period)
  period: number;
  clock: string;
  homeScore: number;
  awayScore: number;
  margin: number; // homeScore - awayScore
}

export interface GameAnalytics {
  gameId: string;
  label: string; // e.g., "Game 1"
  date: string;
  totalSeconds: number; // 2400 + (otPeriods * 300)
  otPeriods: number;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number;
  awayScore: number;
  fourFactors: Record<string, FourFactors>;
  pointsBySource: Record<string, PointsBySource>;
  shots: ShotEvent[];
  lineups: Record<string, LineupUnit[]>;
  onOff: Record<string, PlayerOnOff[]>;
  leadFlow: LeadPoint[];
  scoringRuns: ScoringRun[];
}

export interface SeriesDataset {
  seriesId: string;
  title: string; // "2026 MPBL National Finals"
  isSample?: boolean;
  teams: [TeamMeta, TeamMeta];
  rosters: Record<string, PlayerMeta[]>;
  benchmarks: PlayoffBenchmarks; // Computed across raw/playoffs/ + raw/finals/
  seriesRollup: {
    wins: Record<string, number>;
    fourFactors: Record<string, FourFactors>;
    pointsBySource: Record<string, PointsBySource>;
    shots: ShotEvent[];
    lineups: Record<string, LineupUnit[]>;
    onOff: Record<string, PlayerOnOff[]>;
  };
  games: GameAnalytics[];
}
