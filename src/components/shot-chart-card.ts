import type {
  PlayerMeta,
  PlayoffBenchmarks,
  ShotEvent,
  ShotZone,
  TeamMeta,
  ZoneSummary,
} from "../types/analytics";
import {
  computeZoneSummaries,
  escapeHtml,
  formatPct,
  formatPeriodLabel,
  formatPps,
  formatSignedPctDiff,
  getZoneLabel,
  SHOT_ZONE_ORDER,
  sanitizeCssColor,
} from "../utils/format";

export interface ShotChartState {
  teamId: string;
  playerId: string; // "ALL" or persistent PlayerMeta.id
  showZoneShading: boolean;
}

export interface ShotChartRenderParams {
  teams: readonly [TeamMeta, TeamMeta];
  rosters: Record<string, PlayerMeta[]>;
  shots: readonly ShotEvent[];
  benchmarks: PlayoffBenchmarks;
  scopeLabel: string;
  state: ShotChartState;
  onChangeState: (next: ShotChartState) => void;
}

type ZoneTier = "empty" | "hot" | "neutral" | "cold";

const ZONE_THRESHOLD = 0.03; // +/- 3.0% FG% vs. 2026 MPBL Playoff average

function getZoneTier(summary: ZoneSummary, benchmarkFgPct: number): ZoneTier {
  if (summary.fga === 0) {
    return "empty";
  }
  const diff = summary.fgPct - benchmarkFgPct;
  if (diff >= ZONE_THRESHOLD) {
    return "hot";
  }
  if (diff <= -ZONE_THRESHOLD) {
    return "cold";
  }
  return "neutral";
}

function getZoneFill(tier: ZoneTier): string {
  switch (tier) {
    case "hot":
      return "rgba(34, 197, 94, 0.28)";
    case "cold":
      return "rgba(239, 68, 68, 0.28)";
    case "neutral":
      return "rgba(148, 163, 184, 0.16)";
    case "empty":
      return "rgba(148, 163, 184, 0.04)";
  }
}

function buildZoneShadingSvg(
  summaries: readonly ZoneSummary[],
  benchmarks: PlayoffBenchmarks,
): string {
  const byZone = new Map<ShotZone, ZoneSummary>();
  for (const summary of summaries) {
    byZone.set(summary.zone, summary);
  }

  const fillFor = (zone: ShotZone): string => {
    const summary = byZone.get(zone);
    if (!summary) {
      return getZoneFill("empty");
    }
    const tier = getZoneTier(summary, benchmarks.zones[zone].fgPct);
    return getZoneFill(tier);
  };

  return `
    <g class="court-zone-fills">
      <!-- Above Break 3 -->
      <path
        d="M 0 2.99 L 0.9 2.99 A 6.75 6.75 0 0 0 14.1 2.99 L 15 2.99 L 15 14 L 0 14 Z"
        fill="${fillFor("above_break_3")}"
      />
      <!-- Corner 3 Left & Right -->
      <rect x="0" y="0" width="0.9" height="2.99" fill="${fillFor("corner_3")}" />
      <rect x="14.1" y="0" width="0.9" height="2.99" fill="${fillFor("corner_3")}" />
      <!-- Mid-Range (inside 3PT arc minus paint) -->
      <path
        fill-rule="evenodd"
        d="M 0.9 0 L 0.9 2.99 A 6.75 6.75 0 0 0 14.1 2.99 L 14.1 0 Z M 5.05 0 L 9.95 0 L 9.95 5.8 L 5.05 5.8 Z"
        fill="${fillFor("mid_range")}"
      />
      <!-- Paint Non-RA (4.90m x 5.80m key minus 1.25m RA circle) -->
      <path
        fill-rule="evenodd"
        d="M 5.05 0 L 9.95 0 L 9.95 5.8 L 5.05 5.8 Z M 7.5 0.325 A 1.25 1.25 0 1 0 7.5 2.825 A 1.25 1.25 0 1 0 7.5 0.325 Z"
        fill="${fillFor("paint_non_ra")}"
      />
      <!-- Restricted Area (r = 1.25m around hoop center 7.5, 1.575) -->
      <circle cx="7.5" cy="1.575" r="1.25" fill="${fillFor("rim")}" />
    </g>
  `;
}

function buildCourtLinesSvg(): string {
  return `
    <g class="court-lines" fill="none" stroke="rgba(226, 232, 240, 0.58)" stroke-width="0.06" stroke-linecap="round" stroke-linejoin="round">
      <!-- Outer Half-Court Boundary (15m x 14m) -->
      <rect x="0" y="0" width="15" height="14" />
      <!-- Paint / Key (4.90m x 5.80m) -->
      <rect x="5.05" y="0" width="4.9" height="5.8" />
      <!-- Free Throw Circle (r = 1.80m at (7.5, 5.8)) -->
      <path d="M 5.7 5.8 A 1.8 1.8 0 0 0 9.3 5.8" />
      <path d="M 5.7 5.8 A 1.8 1.8 0 0 1 9.3 5.8" stroke-dasharray="0.28 0.28" stroke-opacity="0.45" />
      <!-- Restricted Area Arc (r = 1.25m from hoop (7.5, 1.575)) + stems to backboard y = 1.20 -->
      <path d="M 6.25 1.2 L 6.25 1.575 A 1.25 1.25 0 0 0 8.75 1.575 L 8.75 1.2" />
      <!-- 3PT Line: 0.90m corner corridors up to y = 2.99m, 6.75m arc -->
      <path d="M 0.9 0 L 0.9 2.99 A 6.75 6.75 0 0 0 14.1 2.99 L 14.1 0" />
      <!-- Half-Court Center Circle (r = 1.80m at (7.5, 14)) -->
      <path d="M 5.7 14 A 1.8 1.8 0 0 1 9.3 14" />
      <!-- Backboard (1.80m wide at y = 1.20) & Hoop Support -->
      <line x1="6.6" y1="1.2" x2="8.4" y2="1.2" stroke="rgba(248, 250, 252, 0.85)" stroke-width="0.09" />
      <line x1="7.5" y1="1.2" x2="7.5" y2="1.35" stroke="#f97316" stroke-width="0.07" />
      <!-- Hoop Ring (r = 0.225m at (7.5, 1.575)) -->
      <circle cx="7.5" cy="1.575" r="0.225" stroke="#f97316" stroke-width="0.08" />
    </g>
  `;
}

function buildShotMarkersSvg(shots: readonly ShotEvent[], teamColor: string): string {
  const safeColor = sanitizeCssColor(teamColor, "#38bdf8");
  return shots
    .map((shot, idx) => {
      const x = Math.max(0.15, Math.min(14.85, shot.x));
      const y = Math.max(0.15, Math.min(13.85, shot.y));
      const outcomeLabel = shot.made ? "Made" : "Missed";
      const shotKind = shot.subType ? ` (${shot.subType})` : "";
      const aria = `${shot.playerName}: ${outcomeLabel} ${shot.value}PT${shotKind} · ${getZoneLabel(shot.zone)} · ${formatPeriodLabel(shot.period)} ${shot.clock}`;

      if (shot.made) {
        return `
          <circle
            class="shot-marker is-made"
            data-shot-index="${idx}"
            cx="${x.toFixed(2)}"
            cy="${y.toFixed(2)}"
            r="0.18"
            fill="${escapeHtml(safeColor)}"
            stroke="#f8fafc"
            stroke-width="0.045"
            tabindex="0"
            role="button"
            aria-label="${escapeHtml(aria)}"
          />
        `;
      }

      return `
        <g
          class="shot-marker is-missed"
          data-shot-index="${idx}"
          tabindex="0"
          role="button"
          aria-label="${escapeHtml(aria)}"
        >
          <circle
            cx="${x.toFixed(2)}"
            cy="${y.toFixed(2)}"
            r="0.17"
            fill="rgba(11, 15, 23, 0.72)"
            stroke="${escapeHtml(safeColor)}"
            stroke-width="0.06"
            stroke-opacity="0.82"
          />
          <line
            x1="${(x - 0.08).toFixed(2)}"
            y1="${(y - 0.08).toFixed(2)}"
            x2="${(x + 0.08).toFixed(2)}"
            y2="${(y + 0.08).toFixed(2)}"
            stroke="${escapeHtml(safeColor)}"
            stroke-width="0.045"
            stroke-opacity="0.88"
          />
          <line
            x1="${(x + 0.08).toFixed(2)}"
            y1="${(y - 0.08).toFixed(2)}"
            x2="${(x - 0.08).toFixed(2)}"
            y2="${(y + 0.08).toFixed(2)}"
            stroke="${escapeHtml(safeColor)}"
            stroke-width="0.045"
            stroke-opacity="0.88"
          />
        </g>
      `;
    })
    .join("");
}

export function renderShotChartCard(container: HTMLElement, params: ShotChartRenderParams): void {
  const { teams, rosters, shots, benchmarks, scopeLabel, state, onChangeState } = params;
  const activeTeam = teams.find((t) => t.id === state.teamId) ?? teams[0];
  const teamRoster = rosters[activeTeam.id] ?? [];

  const validPlayerId =
    state.playerId === "ALL" || teamRoster.some((p) => p.id === state.playerId)
      ? state.playerId
      : "ALL";

  const teamShots = shots.filter((s) => s.teamId === activeTeam.id);
  const filteredShots =
    validPlayerId === "ALL" ? teamShots : teamShots.filter((s) => s.playerId === validPlayerId);

  const summaries = computeZoneSummaries(filteredShots);
  const totalFga = filteredShots.length;
  const totalFgm = filteredShots.filter((s) => s.made).length;
  const totalPts = filteredShots.reduce((acc, s) => acc + (s.made ? s.value : 0), 0);
  const totalFgPct = totalFga > 0 ? totalFgm / totalFga : 0;
  const totalPps = totalFga > 0 ? totalPts / totalFga : 0;

  const teamSwitcherHtml = teams
    .map((team) => {
      const active = team.id === activeTeam.id;
      const dotClass = team.id === teams[0].id ? "team-dot-a" : "team-dot-b";
      return `
        <button
          type="button"
          class="seg-btn${active ? " is-active" : ""}"
          data-action="select-team"
          data-team-id="${escapeHtml(team.id)}"
          aria-pressed="${active ? "true" : "false"}"
        >
          <span class="team-dot ${dotClass}" aria-hidden="true"></span>
          <span>${escapeHtml(team.shortName)}</span>
        </button>
      `;
    })
    .join("");

  const rosterOptionsHtml = [
    `<option value="ALL"${validPlayerId === "ALL" ? " selected" : ""}>All Players (${teamShots.length} FGA)</option>`,
    ...teamRoster.map((player) => {
      const playerCount = teamShots.filter((s) => s.playerId === player.id).length;
      const jersey = player.jersey ? `#${player.jersey} ` : "";
      return `<option value="${escapeHtml(player.id)}"${validPlayerId === player.id ? " selected" : ""}>${escapeHtml(jersey + player.name)} (${playerCount})</option>`;
    }),
  ].join("");

  const tableRowsHtml = SHOT_ZONE_ORDER.map((meta) => {
    const summary = summaries.find((s) => s.zone === meta.zone) ?? {
      zone: meta.zone,
      fga: 0,
      fgm: 0,
      fgPct: 0,
      freqPct: 0,
      pps: 0,
    };
    const benchFgPct = benchmarks.zones[meta.zone].fgPct;
    const diff = summary.fgPct - benchFgPct;
    const tier = getZoneTier(summary, benchFgPct);
    const deltaMarker =
      tier === "hot" ? "▲" : tier === "cold" ? "▼" : tier === "neutral" ? "•" : "";

    return `
      <tr>
        <th scope="row">${escapeHtml(meta.label)}</th>
        <td class="num-cell tabular-nums">${summary.fgm}/${summary.fga}</td>
        <td class="num-cell tabular-nums">${formatPct(summary.freqPct)}</td>
        <td class="num-cell tabular-nums">
          <span class="zone-pill is-${tier}">
            ${summary.fga > 0 ? escapeHtml(formatPct(summary.fgPct)) : "—"}
            ${deltaMarker ? `<span aria-hidden="true">${deltaMarker}</span>` : ""}
          </span>
        </td>
        <td class="num-cell tabular-nums muted-cell">
          ${escapeHtml(formatPct(benchFgPct))}
          ${summary.fga > 0 ? `<span class="zone-delta">(${escapeHtml(formatSignedPctDiff(diff))})</span>` : ""}
        </td>
        <td class="num-cell tabular-nums">${summary.fga > 0 ? escapeHtml(formatPps(summary.pps)) : "—"}</td>
      </tr>
    `;
  }).join("");

  const playerSelectId = "shot-player-filter";
  const shadingToggleId = "shot-zone-shading-toggle";
  const tableCaptionId = "shot-zone-table-caption";

  container.innerHTML = `
    <header class="card-header">
      <div>
        <h2 class="card-title">Shot Profile &amp; Zone Efficiency</h2>
        <p class="card-subtitle">
          FIBA 15m &times; 14m half-court · shaded vs. ${benchmarks.gamesSampled}-game PO avg
        </p>
      </div>
      <span class="scope-chip">${escapeHtml(scopeLabel)}</span>
    </header>

    <div class="card-controls">
      <div class="segmented-group" role="group" aria-label="Select team for shot chart">
        ${teamSwitcherHtml}
      </div>

      <div class="control-field">
        <label class="sr-only" for="${playerSelectId}">Filter shots by player</label>
        <select id="${playerSelectId}" class="select-control">
          ${rosterOptionsHtml}
        </select>
      </div>

      <button
        type="button"
        id="${shadingToggleId}"
        class="toggle-chip${state.showZoneShading ? " is-active" : ""}"
        aria-pressed="${state.showZoneShading ? "true" : "false"}"
      >
        <span class="toggle-indicator" aria-hidden="true"></span>
        <span>Playoff Zone Shading</span>
      </button>
    </div>

    <div class="shot-summary-strip tabular-nums">
      <span><strong>${totalFgm}/${totalFga}</strong> FG (${formatPct(totalFgPct)})</span>
      <span><strong>${totalPts}</strong> Pts</span>
      <span><strong>${formatPps(totalPps)}</strong> PPS</span>
    </div>

    <div class="court-stage">
      <svg
        class="fiba-court-svg"
        viewBox="0 0 15 14"
        role="img"
        aria-label="${escapeHtml(activeTeam.shortName)} FIBA half-court shot chart showing ${totalFga} field goal attempts"
      >
        <rect x="0" y="0" width="15" height="14" fill="#0d1421" />
        ${state.showZoneShading ? buildZoneShadingSvg(summaries, benchmarks) : ""}
        ${buildCourtLinesSvg()}
        <g class="shot-markers-layer">
          ${buildShotMarkersSvg(filteredShots, activeTeam.color)}
        </g>
      </svg>

      <div class="shot-legend-row">
        <div class="legend-group">
          <span class="legend-item">
            <span class="marker-sample is-made" style="background: ${escapeHtml(sanitizeCssColor(activeTeam.color, "#38bdf8"))}" aria-hidden="true"></span>
            Made
          </span>
          <span class="legend-item">
            <span class="marker-sample is-missed" style="border-color: ${escapeHtml(sanitizeCssColor(activeTeam.color, "#38bdf8"))}" aria-hidden="true">&times;</span>
            Missed
          </span>
        </div>
        ${
          state.showZoneShading
            ? `
              <div class="legend-group">
                <span class="legend-item"><span class="swatch is-hot" aria-hidden="true"></span>&ge; +3% PO Avg</span>
                <span class="legend-item"><span class="swatch is-neutral" aria-hidden="true"></span>Near PO Avg</span>
                <span class="legend-item"><span class="swatch is-cold" aria-hidden="true"></span>&le; -3% PO Avg</span>
              </div>
            `
            : ""
        }
      </div>

      <div class="shot-inspector" aria-live="polite">
        <span class="shot-inspector-text">
          ${
            filteredShots.length > 0
              ? "Hover, tap, or focus any shot marker to inspect play details."
              : "No field-goal attempts logged for this filter."
          }
        </span>
      </div>
    </div>

    <div
      class="table-wrapper"
      tabindex="0"
      role="region"
      aria-labelledby="${tableCaptionId}"
    >
      <table class="data-table zone-table">
        <caption id="${tableCaptionId}" class="sr-only">
          5-Zone Shot Breakdown for ${escapeHtml(activeTeam.shortName)}
        </caption>
        <thead>
          <tr>
            <th scope="col">Zone</th>
            <th scope="col" class="num-col">FGM/A</th>
            <th scope="col" class="num-col">Freq %</th>
            <th scope="col" class="num-col">FG%</th>
            <th scope="col" class="num-col">PO Avg</th>
            <th scope="col" class="num-col">PPS</th>
          </tr>
        </thead>
        <tbody>
          ${tableRowsHtml}
        </tbody>
      </table>
    </div>
  `;

  // Wire controls
  for (const btn of container.querySelectorAll<HTMLButtonElement>('[data-action="select-team"]')) {
    btn.addEventListener("click", () => {
      const nextTeamId = btn.dataset.teamId;
      if (!nextTeamId || nextTeamId === activeTeam.id) {
        return;
      }
      onChangeState({
        teamId: nextTeamId,
        playerId: "ALL",
        showZoneShading: state.showZoneShading,
      });
    });
  }

  const playerSelect = container.querySelector<HTMLSelectElement>(`#${playerSelectId}`);
  playerSelect?.addEventListener("change", () => {
    onChangeState({
      teamId: activeTeam.id,
      playerId: playerSelect.value || "ALL",
      showZoneShading: state.showZoneShading,
    });
  });

  const shadingBtn = container.querySelector<HTMLButtonElement>(`#${shadingToggleId}`);
  shadingBtn?.addEventListener("click", () => {
    onChangeState({
      teamId: activeTeam.id,
      playerId: validPlayerId,
      showZoneShading: !state.showZoneShading,
    });
  });

  // Wire shot marker inspection (hover, focus, click/tap)
  const inspectorText = container.querySelector<HTMLElement>(".shot-inspector-text");
  const svgEl = container.querySelector<SVGSVGElement>(".fiba-court-svg");
  if (svgEl && inspectorText) {
    const inspectTarget = (target: EventTarget | null): void => {
      if (!(target instanceof Element)) {
        return;
      }
      const marker = target.closest<SVGElement>("[data-shot-index]");
      if (!marker) {
        return;
      }
      const idx = Number(marker.dataset.shotIndex);
      const shot = filteredShots[idx];
      if (!shot) {
        return;
      }
      const outcome = shot.made ? "Made" : "Missed";
      const sub = shot.subType ? ` · ${shot.subType}` : "";
      inspectorText.textContent = `${shot.playerName} — ${outcome} ${shot.value}PT${sub} (${getZoneLabel(shot.zone)}, ${formatPeriodLabel(shot.period)} ${shot.clock})`;
    };

    svgEl.addEventListener("mouseover", (e) => inspectTarget(e.target));
    svgEl.addEventListener("focusin", (e) => inspectTarget(e.target));
    svgEl.addEventListener("click", (e) => inspectTarget(e.target));
  }
}
