import type { LineupUnit, PlayerMeta, PlayerOnOff } from "../../src/types/analytics.js";
import type { NormalizedFibaGame, NormalizedPbpEvent, NormalizedTeam } from "./fiba-types.js";
import { eventElapsedSeconds, periodStartSeconds } from "./game-flow.js";

interface ActivityStamp {
  period: number;
  order: number;
}

interface LineupAccumulator {
  teamId: string;
  playerIds: [string, string, string, string, string];
  playerNames: [string, string, string, string, string];
  secondsPlayed: number;
  pointsFor: number;
  pointsAgainst: number;
  teamFga: number;
  teamOrb: number;
  teamTov: number;
  teamFta: number;
  oppFga: number;
  oppOrb: number;
  oppTov: number;
  oppFta: number;
}

interface TeamTrackingState {
  team: NormalizedTeam;
  active: Set<string>;
  lastActivity: Map<string, ActivityStamp>;
  units: Map<string, LineupAccumulator>;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function sortPbpChronologically(pbp: NormalizedPbpEvent[]): NormalizedPbpEvent[] {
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

function resolvePlayerId(team: NormalizedTeam, pno: string): string | null {
  if (pno === "") {
    return null;
  }
  return team.playersByPno.get(pno)?.meta.id ?? null;
}

function getPlayerName(team: NormalizedTeam, playerId: string): string {
  for (const player of team.playersByPno.values()) {
    if (player.meta.id === playerId) {
      return player.meta.name;
    }
  }
  return playerId;
}

function seedPeriod1Starters(team: NormalizedTeam, sortedPbp: NormalizedPbpEvent[]): Set<string> {
  const starters = new Set<string>();
  for (const player of team.playersByPno.values()) {
    if (player.starter && starters.size < 5) {
      starters.add(player.meta.id);
    }
  }

  if (starters.size < 5) {
    for (const ev of sortedPbp) {
      if (ev.period !== 1 || ev.tno !== team.tno) {
        continue;
      }
      if (ev.actionType === "substitution" && ev.subType === "in") {
        continue;
      }
      const playerId = resolvePlayerId(team, ev.pno);
      if (playerId && !starters.has(playerId)) {
        starters.add(playerId);
        if (starters.size === 5) {
          break;
        }
      }
    }
  }

  if (starters.size < 5) {
    for (const player of team.playersByPno.values()) {
      if (!starters.has(player.meta.id)) {
        starters.add(player.meta.id);
        if (starters.size === 5) {
          break;
        }
      }
    }
  }

  return starters;
}

/**
 * Selects the active player to swap out when an off-court player acts in `period`:
 * prioritizes players with NO activity in `period` (breaking ties by oldest overall activity),
 * then falls back to the player with the oldest activity in `period`.
 */
function pickEvictionCandidate(
  active: Set<string>,
  lastActivity: Map<string, ActivityStamp>,
  period: number,
  protectedIds: Set<string>,
): string | null {
  let bestNoPeriodActivity: { id: string; order: number } | null = null;
  let bestPeriodActivity: { id: string; order: number } | null = null;

  for (const id of active) {
    if (protectedIds.has(id)) {
      continue;
    }
    const stamp = lastActivity.get(id);
    const actedInPeriod = stamp !== undefined && stamp.period === period;
    const order = stamp?.order ?? -1;

    if (!actedInPeriod) {
      if (bestNoPeriodActivity === null || order < bestNoPeriodActivity.order) {
        bestNoPeriodActivity = { id, order };
      }
    } else {
      if (bestPeriodActivity === null || order < bestPeriodActivity.order) {
        bestPeriodActivity = { id, order };
      }
    }
  }

  if (bestNoPeriodActivity !== null) {
    return bestNoPeriodActivity.id;
  }
  if (bestPeriodActivity !== null) {
    return bestPeriodActivity.id;
  }

  for (const id of active) {
    if (!protectedIds.has(id)) {
      return id;
    }
  }
  return null;
}

function ensureFivePlayers(
  state: TeamTrackingState,
  period: number,
  protectedIds: Set<string>,
): void {
  while (state.active.size > 5) {
    const evictId = pickEvictionCandidate(state.active, state.lastActivity, period, protectedIds);
    if (!evictId) {
      const first = state.active.values().next().value;
      if (!first) {
        break;
      }
      state.active.delete(first);
    } else {
      state.active.delete(evictId);
    }
  }

  if (state.active.size < 5) {
    const candidates: Array<{ id: string; order: number }> = [];
    for (const player of state.team.playersByPno.values()) {
      if (!state.active.has(player.meta.id)) {
        candidates.push({
          id: player.meta.id,
          order: state.lastActivity.get(player.meta.id)?.order ?? -1,
        });
      }
    }
    candidates.sort((a, b) => b.order - a.order);
    for (const candidate of candidates) {
      state.active.add(candidate.id);
      if (state.active.size === 5) {
        break;
      }
    }
  }
}

function swapUnexpectedPlayerIn(
  state: TeamTrackingState,
  playerId: string,
  period: number,
  protectedIds: Set<string>,
): void {
  if (state.active.has(playerId)) {
    return;
  }
  if (state.active.size >= 5) {
    const evictId = pickEvictionCandidate(state.active, state.lastActivity, period, protectedIds);
    if (evictId) {
      state.active.delete(evictId);
    }
  }
  state.active.add(playerId);
  ensureFivePlayers(state, period, protectedIds);
}

/**
 * Recovers missing between-quarter substitutions at the start of Q2/Q3/Q4/OT:
 * checks players who log non-sub actions (or sub `"out"` first) in the period
 * before any `"substitution"` `"in"` for them.
 */
function recoverPeriodStartLineup(
  state: TeamTrackingState,
  sortedPbp: NormalizedPbpEvent[],
  periodStartIndex: number,
  period: number,
): void {
  if (period < 2) {
    return;
  }

  const confirmedActiveBeforeSub = new Set<string>();
  const unexpectedStarters: string[] = [];
  const subbedIn = new Set<string>();

  for (let i = periodStartIndex; i < sortedPbp.length; i++) {
    const ev = sortedPbp[i];
    if (!ev || ev.period !== period) {
      break;
    }
    if (ev.tno !== state.team.tno) {
      continue;
    }
    const playerId = resolvePlayerId(state.team, ev.pno);
    if (!playerId) {
      continue;
    }

    if (ev.actionType === "substitution") {
      if (ev.subType === "in") {
        subbedIn.add(playerId);
      } else if (ev.subType === "out" && !subbedIn.has(playerId)) {
        if (state.active.has(playerId)) {
          confirmedActiveBeforeSub.add(playerId);
        } else if (!unexpectedStarters.includes(playerId)) {
          unexpectedStarters.push(playerId);
        }
      }
      continue;
    }

    if (!subbedIn.has(playerId)) {
      if (state.active.has(playerId)) {
        confirmedActiveBeforeSub.add(playerId);
      } else if (!unexpectedStarters.includes(playerId)) {
        unexpectedStarters.push(playerId);
      }
    }
  }

  for (const playerId of unexpectedStarters) {
    const protectedSet = new Set<string>([...confirmedActiveBeforeSub, ...unexpectedStarters]);
    swapUnexpectedPlayerIn(state, playerId, period, protectedSet);
  }
}

function getOrCreateUnit(state: TeamTrackingState): LineupAccumulator | null {
  if (state.active.size !== 5) {
    return null;
  }
  const sortedIds = [...state.active].sort();
  const [p0, p1, p2, p3, p4] = sortedIds;
  if (!p0 || !p1 || !p2 || !p3 || !p4) {
    return null;
  }
  const key = sortedIds.join("|");
  let acc = state.units.get(key);
  if (!acc) {
    acc = {
      teamId: state.team.meta.id,
      playerIds: [p0, p1, p2, p3, p4],
      playerNames: [
        getPlayerName(state.team, p0),
        getPlayerName(state.team, p1),
        getPlayerName(state.team, p2),
        getPlayerName(state.team, p3),
        getPlayerName(state.team, p4),
      ],
      secondsPlayed: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      teamFga: 0,
      teamOrb: 0,
      teamTov: 0,
      teamFta: 0,
      oppFga: 0,
      oppOrb: 0,
      oppTov: 0,
      oppFta: 0,
    };
    state.units.set(key, acc);
  }
  return acc;
}

function finalizeLineupAccumulators(units: Map<string, LineupAccumulator>): LineupUnit[] {
  const result: LineupUnit[] = [];
  for (const acc of units.values()) {
    if (acc.secondsPlayed <= 0 && acc.pointsFor === 0 && acc.pointsAgainst === 0) {
      continue;
    }
    const teamPoss = acc.teamFga - acc.teamOrb + acc.teamTov + 0.44 * acc.teamFta;
    const oppPoss = acc.oppFga - acc.oppOrb + acc.oppTov + 0.44 * acc.oppFta;
    const estPoss = Math.max(0, roundTo(0.5 * (teamPoss + oppPoss), 1));
    result.push({
      teamId: acc.teamId,
      playerIds: acc.playerIds,
      playerNames: acc.playerNames,
      secondsPlayed: acc.secondsPlayed,
      pointsFor: acc.pointsFor,
      pointsAgainst: acc.pointsAgainst,
      plusMinus: acc.pointsFor - acc.pointsAgainst,
      possessions: estPoss,
    });
  }
  return result.sort((a, b) => {
    if (b.secondsPlayed !== a.secondsPlayed) {
      return b.secondsPlayed - a.secondsPlayed;
    }
    return b.plusMinus - a.plusMinus;
  });
}

function recordPossessionEvent(
  actingState: TeamTrackingState,
  defendingState: TeamTrackingState,
  ev: NormalizedPbpEvent,
): void {
  const offUnit = getOrCreateUnit(actingState);
  const defUnit = getOrCreateUnit(defendingState);
  if (ev.actionType === "2pt" || ev.actionType === "3pt") {
    if (offUnit) offUnit.teamFga += 1;
    if (defUnit) defUnit.oppFga += 1;
  } else if (ev.actionType === "rebound" && ev.subType === "offensive") {
    if (offUnit) offUnit.teamOrb += 1;
    if (defUnit) defUnit.oppOrb += 1;
  } else if (ev.actionType === "turnover") {
    if (offUnit) offUnit.teamTov += 1;
    if (defUnit) defUnit.oppTov += 1;
  } else if (ev.actionType === "freethrow") {
    if (offUnit) offUnit.teamFta += 1;
    if (defUnit) defUnit.oppFta += 1;
  }
}

function inferPointsFromAction(ev: NormalizedPbpEvent): number {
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

export function computeGameLineups(
  game: NormalizedFibaGame,
  totalSeconds: number,
  rosters?: Record<string, PlayerMeta[]>,
): {
  lineups: Record<string, LineupUnit[]>;
  onOff: Record<string, PlayerOnOff[]>;
} {
  const sortedPbp = sortPbpChronologically(game.pbp);

  const homeState: TeamTrackingState = {
    team: game.homeTeam,
    active: seedPeriod1Starters(game.homeTeam, sortedPbp),
    lastActivity: new Map(),
    units: new Map(),
  };
  const awayState: TeamTrackingState = {
    team: game.awayTeam,
    active: seedPeriod1Starters(game.awayTeam, sortedPbp),
    lastActivity: new Map(),
    units: new Map(),
  };

  let currentPeriod = 1;
  let currentElapsed = 0;
  let prevS1 = 0;
  let prevS2 = 0;
  let idx = 0;

  while (idx < sortedPbp.length) {
    const firstEv = sortedPbp[idx];
    if (!firstEv) {
      idx += 1;
      continue;
    }

    if (firstEv.period > currentPeriod) {
      const prevPeriodEnd = periodStartSeconds(firstEv.period);
      if (prevPeriodEnd > currentElapsed) {
        ensureFivePlayers(homeState, currentPeriod, new Set());
        ensureFivePlayers(awayState, currentPeriod, new Set());
        const dt = prevPeriodEnd - currentElapsed;
        const hUnit = getOrCreateUnit(homeState);
        const aUnit = getOrCreateUnit(awayState);
        if (hUnit) hUnit.secondsPlayed += dt;
        if (aUnit) aUnit.secondsPlayed += dt;
        currentElapsed = prevPeriodEnd;
      }

      currentPeriod = firstEv.period;
      recoverPeriodStartLineup(homeState, sortedPbp, idx, currentPeriod);
      recoverPeriodStartLineup(awayState, sortedPbp, idx, currentPeriod);
    }

    const evElapsed = eventElapsedSeconds(firstEv.period, firstEv.clockSeconds);
    if (evElapsed > currentElapsed) {
      ensureFivePlayers(homeState, currentPeriod, new Set());
      ensureFivePlayers(awayState, currentPeriod, new Set());
      const dt = evElapsed - currentElapsed;
      const hUnit = getOrCreateUnit(homeState);
      const aUnit = getOrCreateUnit(awayState);
      if (hUnit) hUnit.secondsPlayed += dt;
      if (aUnit) aUnit.secondsPlayed += dt;
      currentElapsed = evElapsed;
    }

    // Collect all events sharing this exact timestamp (period + clockSeconds)
    const batchEnd = findTimestampBatchEnd(sortedPbp, idx);
    for (let j = idx; j < batchEnd; j++) {
      const ev = sortedPbp[j];
      if (!ev) {
        continue;
      }

      const actingState = ev.tno === 1 ? homeState : ev.tno === 2 ? awayState : null;
      const defendingState = ev.tno === 1 ? awayState : ev.tno === 2 ? homeState : null;

      if (actingState && defendingState) {
        const playerId = resolvePlayerId(actingState.team, ev.pno);
        if (ev.actionType === "substitution") {
          if (playerId) {
            if (ev.subType === "in") {
              actingState.active.add(playerId);
              actingState.lastActivity.set(playerId, {
                period: ev.period,
                order: j,
              });
            } else if (ev.subType === "out") {
              actingState.active.delete(playerId);
            }
          }
        } else {
          if (playerId) {
            if (!actingState.active.has(playerId)) {
              swapUnexpectedPlayerIn(actingState, playerId, ev.period, new Set([playerId]));
            }
            actingState.lastActivity.set(playerId, {
              period: ev.period,
              order: j,
            });
          }

          ensureFivePlayers(actingState, ev.period, new Set());
          ensureFivePlayers(defendingState, ev.period, new Set());
          recordPossessionEvent(actingState, defendingState, ev);
        }
      }

      // Attribute scoring delta after non-sub actions (and ensure 5 players before attributing)
      let deltaHome = 0;
      let deltaAway = 0;
      if (ev.s1 !== null && ev.s2 !== null) {
        deltaHome = Math.max(0, ev.s1 - prevS1);
        deltaAway = Math.max(0, ev.s2 - prevS2);
        prevS1 = ev.s1;
        prevS2 = ev.s2;
      } else if (ev.actionType !== "substitution") {
        const pts = inferPointsFromAction(ev);
        if (ev.tno === 1) {
          deltaHome = pts;
          prevS1 += pts;
        } else if (ev.tno === 2) {
          deltaAway = pts;
          prevS2 += pts;
        }
      }

      if (deltaHome > 0 || deltaAway > 0) {
        ensureFivePlayers(homeState, ev.period, new Set());
        ensureFivePlayers(awayState, ev.period, new Set());
        const hUnit = getOrCreateUnit(homeState);
        const aUnit = getOrCreateUnit(awayState);
        if (hUnit) {
          hUnit.pointsFor += deltaHome;
          hUnit.pointsAgainst += deltaAway;
        }
        if (aUnit) {
          aUnit.pointsFor += deltaAway;
          aUnit.pointsAgainst += deltaHome;
        }
      }
    }

    ensureFivePlayers(homeState, currentPeriod, new Set());
    ensureFivePlayers(awayState, currentPeriod, new Set());
    idx = batchEnd;
  }

  if (totalSeconds > currentElapsed) {
    ensureFivePlayers(homeState, currentPeriod, new Set());
    ensureFivePlayers(awayState, currentPeriod, new Set());
    const dt = totalSeconds - currentElapsed;
    const hUnit = getOrCreateUnit(homeState);
    const aUnit = getOrCreateUnit(awayState);
    if (hUnit) hUnit.secondsPlayed += dt;
    if (aUnit) aUnit.secondsPlayed += dt;
  }

  const homeUnits = finalizeLineupAccumulators(homeState.units);
  const awayUnits = finalizeLineupAccumulators(awayState.units);

  const lineups: Record<string, LineupUnit[]> = {
    [game.homeTeam.meta.id]: homeUnits,
    [game.awayTeam.meta.id]: awayUnits,
  };

  const homeRoster =
    rosters?.[game.homeTeam.meta.id] ?? [...game.homeTeam.playersByPno.values()].map((p) => p.meta);
  const awayRoster =
    rosters?.[game.awayTeam.meta.id] ?? [...game.awayTeam.playersByPno.values()].map((p) => p.meta);

  const onOff: Record<string, PlayerOnOff[]> = {
    [game.homeTeam.meta.id]: computeTeamOnOff(
      game.homeTeam.meta.id,
      homeUnits,
      homeRoster,
      totalSeconds,
    ),
    [game.awayTeam.meta.id]: computeTeamOnOff(
      game.awayTeam.meta.id,
      awayUnits,
      awayRoster,
      totalSeconds,
    ),
  };

  return { lineups, onOff };
}

function findTimestampBatchEnd(sortedPbp: NormalizedPbpEvent[], startIndex: number): number {
  const first = sortedPbp[startIndex];
  if (!first) {
    return startIndex + 1;
  }
  let end = startIndex + 1;
  while (end < sortedPbp.length) {
    const next = sortedPbp[end];
    if (!next || next.period !== first.period || next.clockSeconds !== first.clockSeconds) {
      break;
    }
    end += 1;
  }
  return end;
}

export function computeTeamOnOff(
  teamId: string,
  units: LineupUnit[],
  roster: PlayerMeta[],
  totalTeamSeconds?: number,
): PlayerOnOff[] {
  const unitTotalSeconds = units.reduce((sum, u) => sum + u.secondsPlayed, 0);
  const totalSeconds = totalTeamSeconds ?? unitTotalSeconds;
  const totalPointsFor = units.reduce((sum, u) => sum + u.pointsFor, 0);
  const totalPointsAgainst = units.reduce((sum, u) => sum + u.pointsAgainst, 0);

  const playerMap = new Map<
    string,
    {
      name: string;
      onSeconds: number;
      onPointsFor: number;
      onPointsAgainst: number;
    }
  >();

  for (const player of roster) {
    playerMap.set(player.id, {
      name: player.name,
      onSeconds: 0,
      onPointsFor: 0,
      onPointsAgainst: 0,
    });
  }

  for (const unit of units) {
    for (let i = 0; i < unit.playerIds.length; i++) {
      const playerId = unit.playerIds[i];
      const playerName = unit.playerNames[i] ?? playerId ?? "";
      if (!playerId) {
        continue;
      }
      let entry = playerMap.get(playerId);
      if (!entry) {
        entry = {
          name: playerName,
          onSeconds: 0,
          onPointsFor: 0,
          onPointsAgainst: 0,
        };
        playerMap.set(playerId, entry);
      }
      entry.onSeconds += unit.secondsPlayed;
      entry.onPointsFor += unit.pointsFor;
      entry.onPointsAgainst += unit.pointsAgainst;
    }
  }

  const rows: PlayerOnOff[] = [];
  for (const [playerId, entry] of playerMap.entries()) {
    const onPlusMinus = entry.onPointsFor - entry.onPointsAgainst;
    const offSeconds = Math.max(0, totalSeconds - entry.onSeconds);
    const offPointsFor = totalPointsFor - entry.onPointsFor;
    const offPointsAgainst = totalPointsAgainst - entry.onPointsAgainst;
    const offPlusMinus = offPointsFor - offPointsAgainst;

    rows.push({
      playerId,
      playerName: entry.name,
      teamId,
      onSeconds: entry.onSeconds,
      onPointsFor: entry.onPointsFor,
      onPointsAgainst: entry.onPointsAgainst,
      onPlusMinus,
      offSeconds,
      offPointsFor,
      offPointsAgainst,
      offPlusMinus,
      netPlusMinus: onPlusMinus - offPlusMinus,
    });
  }

  return rows.sort((a, b) => {
    if (b.onSeconds !== a.onSeconds) {
      return b.onSeconds - a.onSeconds;
    }
    return b.netPlusMinus - a.netPlusMinus;
  });
}

export function rollupSeriesLineups(
  perGameLineups: Array<Record<string, LineupUnit[]>>,
  rosters: Record<string, PlayerMeta[]>,
  totalSeriesSeconds: number,
): {
  lineups: Record<string, LineupUnit[]>;
  onOff: Record<string, PlayerOnOff[]>;
} {
  const mergedByTeam = new Map<string, Map<string, LineupUnit>>();

  for (const gameLineups of perGameLineups) {
    for (const [teamId, units] of Object.entries(gameLineups)) {
      let teamMap = mergedByTeam.get(teamId);
      if (!teamMap) {
        teamMap = new Map();
        mergedByTeam.set(teamId, teamMap);
      }
      for (const unit of units) {
        const key = unit.playerIds.join("|");
        const existing = teamMap.get(key);
        if (!existing) {
          teamMap.set(key, {
            ...unit,
            playerIds: [...unit.playerIds],
            playerNames: [...unit.playerNames],
          });
        } else {
          existing.secondsPlayed += unit.secondsPlayed;
          existing.pointsFor += unit.pointsFor;
          existing.pointsAgainst += unit.pointsAgainst;
          existing.plusMinus = existing.pointsFor - existing.pointsAgainst;
          existing.possessions = roundTo(existing.possessions + unit.possessions, 1);
        }
      }
    }
  }

  const lineups: Record<string, LineupUnit[]> = {};
  const onOff: Record<string, PlayerOnOff[]> = {};

  for (const [teamId, teamMap] of mergedByTeam.entries()) {
    const teamUnits = [...teamMap.values()].sort((a, b) => {
      if (b.secondsPlayed !== a.secondsPlayed) {
        return b.secondsPlayed - a.secondsPlayed;
      }
      return b.plusMinus - a.plusMinus;
    });
    lineups[teamId] = teamUnits;
    onOff[teamId] = computeTeamOnOff(teamId, teamUnits, rosters[teamId] ?? [], totalSeriesSeconds);
  }

  return { lineups, onOff };
}
