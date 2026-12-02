import type {
  GameAnalytics,
  LeadPoint,
  PointsBySource,
  ScoringRun,
  TeamMeta,
} from "../types/analytics";
import {
  escapeHtml,
  formatElapsedClock,
  formatPeriodLabel,
  sanitizeCssColor,
} from "../utils/format";

export interface GameFlowRenderParams {
  teams: readonly [TeamMeta, TeamMeta];
  games: readonly GameAnalytics[];
  activeGame: GameAnalytics | null; // null => Series Total view
  seriesPointsBySource: Record<string, PointsBySource>;
  onSelectGame: (gameId: string) => void;
}

interface SourceSpec {
  key: keyof Omit<PointsBySource, "teamId">;
  label: string;
}

const SOURCE_SPECS: readonly SourceSpec[] = [
  { key: "paint", label: "Points in Paint" },
  { key: "offTurnovers", label: "Off Turnovers" },
  { key: "secondChance", label: "2nd Chance" },
  { key: "fastBreak", label: "Fast Break" },
  { key: "bench", label: "Bench Points" },
] as const;

function buildPointsBySourceHtml(
  teams: readonly [TeamMeta, TeamMeta],
  pointsBySource: Record<string, PointsBySource>,
): string {
  const [teamA, teamB] = teams;
  const srcA = pointsBySource[teamA.id];
  const srcB = pointsBySource[teamB.id];

  if (!srcA || !srcB) {
    return `<p class="empty-state">Points by Source totals are unavailable.</p>`;
  }

  let maxVal = 1;
  for (const spec of SOURCE_SPECS) {
    maxVal = Math.max(maxVal, srcA[spec.key], srcB[spec.key]);
  }

  const rowsHtml = SOURCE_SPECS.map((spec) => {
    const valA = srcA[spec.key];
    const valB = srcB[spec.key];
    const widthA = Math.max(valA > 0 ? 4 : 0, (valA / maxVal) * 100);
    const widthB = Math.max(valB > 0 ? 4 : 0, (valB / maxVal) * 100);

    return `
      <div class="pbs-row">
        <div class="pbs-val pbs-val-left tabular-nums${valA > valB ? " is-leader" : ""}">${valA}</div>
        <div class="pbs-track pbs-track-left" aria-hidden="true">
          <div class="pbs-bar pbs-bar-left" style="inline-size: ${widthA.toFixed(1)}%"></div>
        </div>
        <div class="pbs-label">${escapeHtml(spec.label)}</div>
        <div class="pbs-track pbs-track-right" aria-hidden="true">
          <div class="pbs-bar pbs-bar-right" style="inline-size: ${widthB.toFixed(1)}%"></div>
        </div>
        <div class="pbs-val pbs-val-right tabular-nums${valB > valA ? " is-leader" : ""}">${valB}</div>
      </div>
    `;
  }).join("");

  return `
    <div class="pbs-section">
      <div class="section-subhead">
        <h3>Points by Source</h3>
        <div class="pbs-legend">
          <span><span class="team-dot team-dot-a" aria-hidden="true"></span>${escapeHtml(teamA.shortName)}</span>
          <span><span class="team-dot team-dot-b" aria-hidden="true"></span>${escapeHtml(teamB.shortName)}</span>
        </div>
      </div>
      <div class="pbs-list">
        ${rowsHtml}
      </div>
    </div>
  `;
}

function buildLeadChartSvg(
  game: GameAnalytics,
  homeTeam: TeamMeta,
  awayTeam: TeamMeta,
): { svgHtml: string; points: readonly LeadPoint[]; maxHomeLead: number; maxAwayLead: number } {
  const width = 640;
  const height = 220;
  const padLeft = 34;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const zeroY = padTop + plotH / 2;

  const totalSec = Math.max(2400, game.totalSeconds);
  const rawPoints =
    game.leadFlow.length > 0
      ? game.leadFlow
      : [
          { elapsedSeconds: 0, period: 1, clock: "10:00", homeScore: 0, awayScore: 0, margin: 0 },
          {
            elapsedSeconds: totalSec,
            period: 4 + game.otPeriods,
            clock: "00:00",
            homeScore: game.homeScore,
            awayScore: game.awayScore,
            margin: game.homeScore - game.awayScore,
          },
        ];

  let maxAbsMargin = 6;
  let maxHomeLead = 0;
  let maxAwayLead = 0;
  for (const pt of rawPoints) {
    maxAbsMargin = Math.max(maxAbsMargin, Math.abs(pt.margin));
    if (pt.margin > maxHomeLead) {
      maxHomeLead = pt.margin;
    }
    if (pt.margin < 0 && Math.abs(pt.margin) > maxAwayLead) {
      maxAwayLead = Math.abs(pt.margin);
    }
  }
  // Round Y scale nicely to nearest multiple of 5
  const yDomain = Math.ceil(maxAbsMargin / 5) * 5;

  const toX = (elapsed: number): number => {
    const clamped = Math.max(0, Math.min(totalSec, elapsed));
    return padLeft + (clamped / totalSec) * plotW;
  };
  const toY = (margin: number): number => {
    return zeroY - (margin / yDomain) * (plotH / 2);
  };

  const firstPt = rawPoints[0];
  let stepLineD = firstPt
    ? `M ${toX(firstPt.elapsedSeconds).toFixed(1)} ${toY(firstPt.margin).toFixed(1)}`
    : `M ${padLeft} ${zeroY}`;
  let prevY = firstPt ? toY(firstPt.margin) : zeroY;

  for (let i = 1; i < rawPoints.length; i += 1) {
    const pt = rawPoints[i];
    if (!pt) {
      continue;
    }
    const x = toX(pt.elapsedSeconds);
    const y = toY(pt.margin);
    stepLineD += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
    prevY = y;
  }

  const lastPt = rawPoints[rawPoints.length - 1];
  if (lastPt && lastPt.elapsedSeconds < totalSec) {
    stepLineD += ` L ${toX(totalSec).toFixed(1)} ${prevY.toFixed(1)}`;
  }

  const startX = firstPt ? toX(firstPt.elapsedSeconds).toFixed(1) : padLeft.toFixed(1);
  const endX = toX(totalSec).toFixed(1);
  const areaD = `${stepLineD} L ${endX} ${zeroY.toFixed(1)} L ${startX} ${zeroY.toFixed(1)} Z`;

  // Quarter & OT boundaries
  const boundaries: Array<{ sec: number; label: string }> = [
    { sec: 0, label: "Q1" },
    { sec: 600, label: "Q2" },
    { sec: 1200, label: "Q3" },
    { sec: 1800, label: "Q4" },
  ];
  for (let ot = 1; ot <= game.otPeriods; ot += 1) {
    boundaries.push({ sec: 2400 + (ot - 1) * 300, label: ot === 1 ? "OT" : `OT${ot}` });
  }

  const dividersHtml = boundaries
    .map((b, idx) => {
      const x = toX(b.sec);
      const nextSec = boundaries[idx + 1]?.sec ?? totalSec;
      const centerX = (x + toX(nextSec)) / 2;
      const lineHtml =
        b.sec > 0
          ? `<line x1="${x.toFixed(1)}" y1="${padTop}" x2="${x.toFixed(1)}" y2="${(height - padBottom).toFixed(1)}" stroke="rgba(148, 163, 184, 0.24)" stroke-dasharray="3 3" stroke-width="1" />`
          : "";
      const labelHtml = `<text x="${centerX.toFixed(1)}" y="${(height - 7).toFixed(1)}" text-anchor="middle" class="lead-axis-label">${escapeHtml(b.label)}</text>`;
      return lineHtml + labelHtml;
    })
    .join("");

  const homeColor = sanitizeCssColor(homeTeam.color, "#3b82f6");
  const awayColor = sanitizeCssColor(awayTeam.color, "#f59e0b");
  const safeId = escapeHtml(game.gameId.replace(/[^a-zA-Z0-9_-]/g, "_"));
  const clipPosId = `lead-pos-${safeId}`;
  const clipNegId = `lead-neg-${safeId}`;

  // Interactive focusable nodes (sampled if > 160 points? No, usually ~80-150 points in a game, all fine)
  const hitNodesHtml = rawPoints
    .map((pt, idx) => {
      const x = toX(pt.elapsedSeconds);
      const y = toY(pt.margin);
      const aria = `${formatPeriodLabel(pt.period)} ${pt.clock} — ${homeTeam.shortName} ${pt.homeScore}, ${awayTeam.shortName} ${pt.awayScore}`;
      return `
        <circle
          class="lead-hit-point"
          data-lead-index="${idx}"
          cx="${x.toFixed(1)}"
          cy="${y.toFixed(1)}"
          r="5"
          fill="transparent"
          tabindex="0"
          role="button"
          aria-label="${escapeHtml(aria)}"
        />
      `;
    })
    .join("");

  const svgHtml = `
    <svg
      class="lead-tracker-svg"
      viewBox="0 0 ${width} ${height}"
      role="img"
      aria-label="Lead-tracker margin chart for ${escapeHtml(game.label)}: ${escapeHtml(awayTeam.shortName)} ${game.awayScore} at ${escapeHtml(homeTeam.shortName)} ${game.homeScore}"
    >
      <defs>
        <clipPath id="${clipPosId}">
          <rect x="${padLeft}" y="${padTop}" width="${plotW}" height="${(zeroY - padTop).toFixed(1)}" />
        </clipPath>
        <clipPath id="${clipNegId}">
          <rect x="${padLeft}" y="${zeroY.toFixed(1)}" width="${plotW}" height="${(height - padBottom - zeroY).toFixed(1)}" />
        </clipPath>
      </defs>

      <!-- Y Gridlines (+yDomain, 0, -yDomain) -->
      <line x1="${padLeft}" y1="${padTop}" x2="${width - padRight}" y2="${padTop}" stroke="rgba(148, 163, 184, 0.14)" stroke-width="1" />
      <line x1="${padLeft}" y1="${height - padBottom}" x2="${width - padRight}" y2="${height - padBottom}" stroke="rgba(148, 163, 184, 0.14)" stroke-width="1" />

      <text x="${padLeft - 6}" y="${padTop + 4}" text-anchor="end" class="lead-axis-label">+${yDomain}</text>
      <text x="${padLeft - 6}" y="${zeroY + 4}" text-anchor="end" class="lead-axis-label">0</text>
      <text x="${padLeft - 6}" y="${height - padBottom + 4}" text-anchor="end" class="lead-axis-label">-${yDomain}</text>

      <!-- Team Lead Side Labels -->
      <text x="${padLeft + 6}" y="${padTop + 12}" class="lead-team-tag" fill="${escapeHtml(homeColor)}">
        ${escapeHtml(homeTeam.shortName)} Lead
      </text>
      <text x="${padLeft + 6}" y="${height - padBottom - 6}" class="lead-team-tag" fill="${escapeHtml(awayColor)}">
        ${escapeHtml(awayTeam.shortName)} Lead
      </text>

      <!-- Quarter / OT Dividers -->
      ${dividersHtml}

      <!-- Shaded Lead Areas -->
      <path d="${areaD}" fill="${escapeHtml(homeColor)}" fill-opacity="0.28" clip-path="url(#${clipPosId})" />
      <path d="${areaD}" fill="${escapeHtml(awayColor)}" fill-opacity="0.28" clip-path="url(#${clipNegId})" />

      <!-- Zero Margin Axis -->
      <line x1="${padLeft}" y1="${zeroY.toFixed(1)}" x2="${width - padRight}" y2="${zeroY.toFixed(1)}" stroke="rgba(226, 232, 240, 0.55)" stroke-width="1.25" />

      <!-- Lead Step Stroke -->
      <path d="${stepLineD}" fill="none" stroke="${escapeHtml(homeColor)}" stroke-width="2.2" stroke-linejoin="round" clip-path="url(#${clipPosId})" />
      <path d="${stepLineD}" fill="none" stroke="${escapeHtml(awayColor)}" stroke-width="2.2" stroke-linejoin="round" clip-path="url(#${clipNegId})" />

      <!-- Interactive Scrub Points -->
      <g class="lead-hit-layer">
        ${hitNodesHtml}
      </g>
    </svg>
  `;

  return { svgHtml, points: rawPoints, maxHomeLead, maxAwayLead };
}

function buildScoringRunsHtml(
  runs: readonly ScoringRun[],
  teams: readonly [TeamMeta, TeamMeta],
): string {
  if (runs.length === 0) {
    return `<p class="muted-note">No extended scoring runs recorded in this game.</p>`;
  }

  const pillsHtml = runs
    .map((run) => {
      const team = teams.find((t) => t.id === run.teamId);
      const isTeamA = team?.id === teams[0].id;
      const dotClass = isTeamA ? "team-dot-a" : "team-dot-b";
      const startClock = formatElapsedClock(run.startElapsedSeconds);
      const endClock = formatElapsedClock(run.endElapsedSeconds);
      return `
        <div class="run-pill">
          <span class="team-dot ${dotClass}" aria-hidden="true"></span>
          <strong class="run-team">${escapeHtml(team?.shortName ?? run.teamId)}</strong>
          <span class="run-label tabular-nums">${escapeHtml(run.label)}</span>
          <span class="run-window tabular-nums">${escapeHtml(startClock)} &rarr; ${escapeHtml(endClock)}</span>
        </div>
      `;
    })
    .join("");

  return `<div class="runs-pill-list">${pillsHtml}</div>`;
}

export function renderGameFlowCard(container: HTMLElement, params: GameFlowRenderParams): void {
  const { teams, games, activeGame, seriesPointsBySource, onSelectGame } = params;

  if (!activeGame) {
    const gameCardsHtml = games
      .map((game) => {
        const home = teams.find((t) => t.id === game.homeTeamId) ?? teams[0];
        const away = teams.find((t) => t.id === game.awayTeamId) ?? teams[1];
        const homeWon = game.homeScore > game.awayScore;
        const winner = homeWon ? home : away;
        const margin = Math.abs(game.homeScore - game.awayScore);
        const otBadge =
          game.otPeriods > 0
            ? `<span class="ot-badge">${game.otPeriods === 1 ? "OT" : `${game.otPeriods}OT`}</span>`
            : "";

        return `
          <button
            type="button"
            class="game-summary-card"
            data-action="jump-game"
            data-game-id="${escapeHtml(game.gameId)}"
          >
            <div class="game-card-top">
              <span class="game-card-label">${escapeHtml(game.label)} ${otBadge}</span>
              <span class="game-card-date tabular-nums">${escapeHtml(game.date)}</span>
            </div>
            <div class="game-card-matchup tabular-nums">
              <div class="game-score-row${!homeWon ? " is-winner" : ""}">
                <span>
                  <span class="team-dot ${away.id === teams[0].id ? "team-dot-a" : "team-dot-b"}" aria-hidden="true"></span>
                  ${escapeHtml(away.shortName)} <small class="court-tag">AWAY</small>
                </span>
                <strong>${game.awayScore}</strong>
              </div>
              <div class="game-score-row${homeWon ? " is-winner" : ""}">
                <span>
                  <span class="team-dot ${home.id === teams[0].id ? "team-dot-a" : "team-dot-b"}" aria-hidden="true"></span>
                  ${escapeHtml(home.shortName)} <small class="court-tag">HOME</small>
                </span>
                <strong>${game.homeScore}</strong>
              </div>
            </div>
            <div class="game-card-footer">
              <span class="game-margin-text tabular-nums">${escapeHtml(winner.shortName)} +${margin}</span>
              <span class="game-jump-cta">Open Lead Flow &rarr;</span>
            </div>
          </button>
        `;
      })
      .join("");

    container.innerHTML = `
      <header class="card-header">
        <div>
          <h2 class="card-title">Series Game Flow &amp; Scoring Sources</h2>
          <p class="card-subtitle">Select any game card to inspect its Lead-Tracker &amp; runs</p>
        </div>
        <span class="scope-chip">Series Total</span>
      </header>

      <div class="game-summary-grid">
        ${gameCardsHtml}
      </div>

      ${buildPointsBySourceHtml(teams, seriesPointsBySource)}
    `;

    for (const btn of container.querySelectorAll<HTMLButtonElement>('[data-action="jump-game"]')) {
      btn.addEventListener("click", () => {
        const gameId = btn.dataset.gameId;
        if (gameId) {
          onSelectGame(gameId);
        }
      });
    }
    return;
  }

  // Single-Game View
  const homeTeam = teams.find((t) => t.id === activeGame.homeTeamId) ?? teams[0];
  const awayTeam = teams.find((t) => t.id === activeGame.awayTeamId) ?? teams[1];
  const { svgHtml, points, maxHomeLead, maxAwayLead } = buildLeadChartSvg(
    activeGame,
    homeTeam,
    awayTeam,
  );
  const otSuffix =
    activeGame.otPeriods > 0
      ? ` · ${activeGame.otPeriods === 1 ? "OT" : `${activeGame.otPeriods}OT`}`
      : "";

  container.innerHTML = `
    <header class="card-header">
      <div>
        <h2 class="card-title">Game Flow &amp; Scoring Sources</h2>
        <p class="card-subtitle">
          ${escapeHtml(awayTeam.shortName)} ${activeGame.awayScore} @ ${escapeHtml(homeTeam.shortName)} ${activeGame.homeScore}${escapeHtml(otSuffix)}
        </p>
      </div>
      <span class="scope-chip">${escapeHtml(activeGame.label)}</span>
    </header>

    <div class="lead-chart-stage">
      <div class="lead-stats-strip tabular-nums">
        <span>Max ${escapeHtml(homeTeam.shortName)} Lead: <strong>+${maxHomeLead}</strong></span>
        <span>Max ${escapeHtml(awayTeam.shortName)} Lead: <strong>+${maxAwayLead}</strong></span>
      </div>

      ${svgHtml}

      <div class="lead-inspector" aria-live="polite">
        <span class="lead-inspector-text">Hover, tap, or focus along the curve to read score &amp; clock.</span>
      </div>
    </div>

    <div class="runs-section">
      <div class="section-subhead">
        <h3>Key Scoring Runs</h3>
      </div>
      ${buildScoringRunsHtml(activeGame.scoringRuns, teams)}
    </div>

    ${buildPointsBySourceHtml(teams, activeGame.pointsBySource)}
  `;

  const inspectorText = container.querySelector<HTMLElement>(".lead-inspector-text");
  const svgEl = container.querySelector<SVGSVGElement>(".lead-tracker-svg");
  if (svgEl && inspectorText) {
    const inspectTarget = (target: EventTarget | null): void => {
      if (!(target instanceof Element)) {
        return;
      }
      const node = target.closest<SVGElement>("[data-lead-index]");
      if (!node) {
        return;
      }
      const idx = Number(node.dataset.leadIndex);
      const pt = points[idx];
      if (!pt) {
        return;
      }
      const diff = pt.margin;
      const leaderLabel =
        diff === 0
          ? "Tied"
          : diff > 0
            ? `${homeTeam.shortName} +${diff}`
            : `${awayTeam.shortName} +${Math.abs(diff)}`;
      inspectorText.textContent = `${formatPeriodLabel(pt.period)} ${pt.clock} — ${awayTeam.shortName} ${pt.awayScore}, ${homeTeam.shortName} ${pt.homeScore} (${leaderLabel})`;
    };

    svgEl.addEventListener("mouseover", (e) => inspectTarget(e.target));
    svgEl.addEventListener("focusin", (e) => inspectTarget(e.target));
    svgEl.addEventListener("click", (e) => inspectTarget(e.target));
  }
}
