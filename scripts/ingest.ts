/// <reference types="node" />
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { GameAnalytics, PlayerMeta, SeriesDataset, TeamMeta } from "../src/types/analytics.js";
import { type NormalizedFibaGame, normalizeFibaGame, type RawFibaData } from "./lib/fiba-types.js";
import {
  computeGameFourFactors,
  computePlayoffBenchmarks,
  rollupSeriesFourFactors,
} from "./lib/four-factors.js";
import {
  buildLeadFlow,
  computeOtAndTotalSeconds,
  detectScoringRuns,
  extractPointsBySource,
  rollupPointsBySource,
} from "./lib/game-flow.js";
import { computeGameLineups, rollupSeriesLineups } from "./lib/lineups.js";
import { createSampleFixtures } from "./lib/sample-fixtures.js";
import { extractGameShots } from "./lib/shot-zones.js";

export interface NamedRawGame {
  filename: string;
  data: RawFibaData;
}

export interface IngestOptions {
  seriesId?: string;
  title?: string;
  isSample: boolean;
}

function buildCanonicalTeamsAndRosters(finalsGames: NormalizedFibaGame[]): {
  teams: [TeamMeta, TeamMeta];
  rosters: Record<string, PlayerMeta[]>;
} {
  const teamOrder: string[] = [];
  const teamMap = new Map<string, TeamMeta>();
  const rosterMap = new Map<string, Map<string, PlayerMeta>>();

  for (const game of finalsGames) {
    for (const side of [game.homeTeam, game.awayTeam]) {
      if (!teamMap.has(side.meta.id)) {
        teamOrder.push(side.meta.id);
        teamMap.set(side.meta.id, side.meta);
        rosterMap.set(side.meta.id, new Map());
      }
      const teamRoster = rosterMap.get(side.meta.id);
      if (teamRoster) {
        for (const player of side.playersByPno.values()) {
          if (!teamRoster.has(player.meta.id)) {
            teamRoster.set(player.meta.id, player.meta);
          }
        }
      }
    }
  }

  const firstId = teamOrder[0];
  const secondId = teamOrder[1];
  const firstTeam = firstId ? teamMap.get(firstId) : undefined;
  const secondTeam = secondId ? teamMap.get(secondId) : undefined;

  if (!firstTeam || !secondTeam) {
    throw new Error("Expected two distinct canonical teams across Finals games.");
  }

  const rosters: Record<string, PlayerMeta[]> = {};
  for (const [teamId, players] of rosterMap.entries()) {
    rosters[teamId] = [...players.values()].sort(
      (a, b) => Number(a.jersey) - Number(b.jersey) || a.name.localeCompare(b.name),
    );
  }

  return {
    teams: [firstTeam, secondTeam],
    rosters,
  };
}

export function buildGameAnalytics(
  game: NormalizedFibaGame,
  rosters: Record<string, PlayerMeta[]>,
): GameAnalytics {
  const { otPeriods, totalSeconds } = computeOtAndTotalSeconds(game.pbp);
  const fourFactors = computeGameFourFactors(game);
  const pointsBySource = extractPointsBySource(game);
  const shots = extractGameShots(game);
  const { lineups, onOff } = computeGameLineups(game, totalSeconds, rosters);
  const leadFlow = buildLeadFlow(
    game.pbp,
    totalSeconds,
    game.homeTeam.totals.score,
    game.awayTeam.totals.score,
  );
  const scoringRuns = detectScoringRuns(game.pbp, game.homeTeam.meta.id, game.awayTeam.meta.id);

  return {
    gameId: game.gameId,
    label: game.label,
    date: game.date,
    totalSeconds,
    otPeriods,
    homeTeamId: game.homeTeam.meta.id,
    awayTeamId: game.awayTeam.meta.id,
    homeScore: game.homeTeam.totals.score,
    awayScore: game.awayTeam.totals.score,
    fourFactors,
    pointsBySource,
    shots,
    lineups,
    onOff,
    leadFlow,
    scoringRuns,
  };
}

/**
 * Pure end-to-end ingestion function shared by both real `raw/*.json` feeds
 * and `--sample` fixture payloads.
 */
export function ingestRawPayloads(
  playoffPayloads: NamedRawGame[],
  finalsPayloads: NamedRawGame[],
  options: IngestOptions,
): SeriesDataset {
  if (finalsPayloads.length === 0) {
    throw new Error("At least one Finals game payload is required.");
  }

  const normalizedPlayoffs = playoffPayloads.map((item, idx) =>
    normalizeFibaGame(
      item.data,
      path.parse(item.filename).name || `playoff-${idx + 1}`,
      `Playoff ${idx + 1}`,
    ),
  );

  const normalizedFinals = finalsPayloads.map((item, idx) =>
    normalizeFibaGame(
      item.data,
      path.parse(item.filename).name || `finals-g${idx + 1}`,
      `Game ${idx + 1}`,
    ),
  );

  const { teams, rosters } = buildCanonicalTeamsAndRosters(normalizedFinals);

  const games = normalizedFinals.map((game) => buildGameAnalytics(game, rosters));

  const wins: Record<string, number> = {
    [teams[0].id]: 0,
    [teams[1].id]: 0,
  };
  for (const game of games) {
    if (game.homeScore > game.awayScore) {
      wins[game.homeTeamId] = (wins[game.homeTeamId] ?? 0) + 1;
    } else if (game.awayScore > game.homeScore) {
      wins[game.awayTeamId] = (wins[game.awayTeamId] ?? 0) + 1;
    }
  }

  const totalSeriesSeconds = games.reduce((sum, g) => sum + g.totalSeconds, 0);
  const seriesFourFactors = rollupSeriesFourFactors(normalizedFinals);
  const seriesPointsBySource = rollupPointsBySource(games.map((g) => g.pointsBySource));
  const seriesShots = games.flatMap((g) => g.shots);
  const { lineups: seriesLineups, onOff: seriesOnOff } = rollupSeriesLineups(
    games.map((g) => g.lineups),
    rosters,
    totalSeriesSeconds,
  );

  const allSampledGames = [...normalizedPlayoffs, ...normalizedFinals];
  const allSampledShots = allSampledGames.flatMap((g) => extractGameShots(g));
  const benchmarks = computePlayoffBenchmarks(allSampledGames, allSampledShots);

  return {
    seriesId: options.seriesId ?? "mpbl-2026-finals",
    title: options.title ?? "2026 MPBL National Finals",
    isSample: options.isSample,
    teams,
    rosters,
    benchmarks,
    seriesRollup: {
      wins,
      fourFactors: seriesFourFactors,
      pointsBySource: seriesPointsBySource,
      shots: seriesShots,
      lineups: seriesLineups,
      onOff: seriesOnOff,
    },
    games,
  };
}

async function readJsonDirectory(dirPath: string): Promise<NamedRawGame[]> {
  let entries: string[];
  try {
    entries = await readdir(dirPath);
  } catch {
    return [];
  }

  const jsonFiles = entries
    .filter((name) => name.toLowerCase().endsWith(".json"))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const loaded: NamedRawGame[] = [];
  for (const filename of jsonFiles) {
    const fullPath = path.join(dirPath, filename);
    const content = await readFile(fullPath, "utf8");
    const parsed = JSON.parse(content) as RawFibaData;
    loaded.push({ filename, data: parsed });
  }
  return loaded;
}

export async function runIngestCli(
  argv: string[] = process.argv.slice(2),
  rootDir: string = process.cwd(),
): Promise<SeriesDataset> {
  const useSample = argv.includes("--sample");
  const playoffsDir = path.join(rootDir, "raw", "playoffs");
  const finalsDir = path.join(rootDir, "raw", "finals");
  const outputPath = path.join(rootDir, "public", "data", "finals-2026.json");

  let playoffPayloads = await readJsonDirectory(playoffsDir);
  let finalsPayloads = await readJsonDirectory(finalsDir);
  let isSample = false;

  if (useSample) {
    const sample = createSampleFixtures();
    playoffPayloads = sample.playoffs;
    finalsPayloads = sample.finals;
    isSample = true;
  } else if (finalsPayloads.length === 0) {
    throw new Error(
      `No .json files found in ${finalsDir}. Place Genius Sports FIBA LiveStats data.json files in raw/finals/ or run with --sample.`,
    );
  }

  const dataset = ingestRawPayloads(playoffPayloads, finalsPayloads, {
    isSample,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");

  return dataset;
}

const isEntrypoint =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]).endsWith(path.join("scripts", "ingest.ts"));

if (isEntrypoint) {
  runIngestCli()
    .then((dataset) => {
      const [teamA, teamB] = dataset.teams;
      const winsA = dataset.seriesRollup.wins[teamA.id] ?? 0;
      const winsB = dataset.seriesRollup.wins[teamB.id] ?? 0;
      console.log(
        `Ingested ${dataset.games.length} Finals games (${teamA.shortName} ${winsA} - ${winsB} ${teamB.shortName}), ${dataset.benchmarks.gamesSampled} benchmark games, isSample=${String(dataset.isSample)} -> public/data/finals-2026.json`,
      );
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`Ingestion failed: ${msg}`);
      process.exitCode = 1;
    });
}
