import type { FourFactors, PlayoffBenchmarks, TeamMeta } from "../types/analytics";
import { escapeHtml, formatPct, formatRating } from "../utils/format";

interface FactorSpec {
  key: "ortg" | "efgPct" | "tovPct" | "orbPct" | "ftr";
  label: string;
  hint: string;
  lowerIsBetter: boolean;
  min: number;
  max: number;
  getValue: (factors: FourFactors) => number;
  getBenchmark: (benchmarks: PlayoffBenchmarks) => number;
  format: (value: number) => string;
}

const FACTOR_SPECS: readonly FactorSpec[] = [
  {
    key: "ortg",
    label: "ORtg",
    hint: "Pts / 100 Poss",
    lowerIsBetter: false,
    min: 60,
    max: 140,
    getValue: (f) => f.ortg,
    getBenchmark: (b) => b.avgOrtg,
    format: (v) => formatRating(v, 1),
  },
  {
    key: "efgPct",
    label: "eFG%",
    hint: "Effective FG%",
    lowerIsBetter: false,
    min: 0.3,
    max: 0.7,
    getValue: (f) => f.efgPct,
    getBenchmark: (b) => b.avgEfgPct,
    format: (v) => formatPct(v, 1),
  },
  {
    key: "tovPct",
    label: "TOV%",
    hint: "Lower is better",
    lowerIsBetter: true,
    min: 0.05,
    max: 0.28,
    getValue: (f) => f.tovPct,
    getBenchmark: (b) => b.avgTovPct,
    format: (v) => formatPct(v, 1),
  },
  {
    key: "orbPct",
    label: "ORB%",
    hint: "Off. Rebound %",
    lowerIsBetter: false,
    min: 0.1,
    max: 0.45,
    getValue: (f) => f.orbPct,
    getBenchmark: (b) => b.avgOrbPct,
    format: (v) => formatPct(v, 1),
  },
  {
    key: "ftr",
    label: "FTr",
    hint: "FTA / FGA",
    lowerIsBetter: false,
    min: 0.05,
    max: 0.5,
    getValue: (f) => f.ftr,
    getBenchmark: (b) => b.avgFtr,
    format: (v) => formatPct(v, 1),
  },
] as const;

function toTrackPct(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || max <= min) {
    return 0;
  }
  const normalized = ((value - min) / (max - min)) * 100;
  return Math.max(4, Math.min(100, normalized));
}

function toMarkerPct(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || max <= min) {
    return 50;
  }
  const normalized = ((value - min) / (max - min)) * 100;
  return Math.max(2, Math.min(98, normalized));
}

export function renderFourFactorsCard(
  container: HTMLElement,
  params: {
    teams: readonly [TeamMeta, TeamMeta];
    fourFactors: Record<string, FourFactors>;
    benchmarks: PlayoffBenchmarks;
    scopeLabel: string;
  },
): void {
  const [teamA, teamB] = params.teams;
  const factorsA = params.fourFactors[teamA.id];
  const factorsB = params.fourFactors[teamB.id];

  if (!factorsA || !factorsB) {
    container.innerHTML = `
      <header class="card-header">
        <div>
          <h2 class="card-title">Four Factors &amp; Efficiency</h2>
          <p class="card-subtitle">Team-possession comparison vs. playoff baseline</p>
        </div>
        <span class="scope-chip">${escapeHtml(params.scopeLabel)}</span>
      </header>
      <p class="empty-state">Four Factors data is not available for this selection.</p>
    `;
    return;
  }

  const rowsHtml = FACTOR_SPECS.map((spec) => {
    const valA = spec.getValue(factorsA);
    const valB = spec.getValue(factorsB);
    const bench = spec.getBenchmark(params.benchmarks);

    const widthA = toTrackPct(valA, spec.min, spec.max);
    const widthB = toTrackPct(valB, spec.min, spec.max);
    const markerPct = toMarkerPct(bench, spec.min, spec.max);

    const tie = Math.abs(valA - valB) < 1e-6;
    const aBetter = !tie && (spec.lowerIsBetter ? valA < valB : valA > valB);
    const bBetter = !tie && (spec.lowerIsBetter ? valB < valA : valB > valA);

    return `
      <div class="ff-row">
        <div class="ff-row-meta">
          <div class="ff-label-group">
            <span class="ff-metric-name">${escapeHtml(spec.label)}</span>
            <span class="ff-metric-hint${spec.lowerIsBetter ? " is-inverse" : ""}">
              ${escapeHtml(spec.hint)}
            </span>
          </div>
          <span class="ff-benchmark-pill tabular-nums" title="2026 MPBL Playoff Average">
            PO Avg ${escapeHtml(spec.format(bench))}
          </span>
        </div>

        <div class="ff-diverging-grid">
          <div class="ff-val ff-val-left tabular-nums${aBetter ? " is-leader" : ""}">
            ${aBetter ? '<span class="leader-badge" aria-label="Advantage">★</span>' : ""}
            <span>${escapeHtml(spec.format(valA))}</span>
          </div>

          <div class="ff-track ff-track-left" aria-hidden="true">
            <div
              class="ff-bar ff-bar-left"
              style="inline-size: ${widthA.toFixed(1)}%"
            ></div>
            <span
              class="ff-po-tick"
              style="inset-inline-end: ${markerPct.toFixed(1)}%"
              title="Playoff Avg ${escapeHtml(spec.format(bench))}"
            ></span>
          </div>

          <div class="ff-center-spine" aria-hidden="true"></div>

          <div class="ff-track ff-track-right" aria-hidden="true">
            <div
              class="ff-bar ff-bar-right"
              style="inline-size: ${widthB.toFixed(1)}%"
            ></div>
            <span
              class="ff-po-tick"
              style="inset-inline-start: ${markerPct.toFixed(1)}%"
              title="Playoff Avg ${escapeHtml(spec.format(bench))}"
            ></span>
          </div>

          <div class="ff-val ff-val-right tabular-nums${bBetter ? " is-leader" : ""}">
            <span>${escapeHtml(spec.format(valB))}</span>
            ${bBetter ? '<span class="leader-badge" aria-label="Advantage">★</span>' : ""}
          </div>
        </div>
      </div>
    `;
  }).join("");

  container.innerHTML = `
    <header class="card-header">
      <div>
        <h2 class="card-title">Four Factors &amp; Efficiency</h2>
        <p class="card-subtitle">
          Team-total Dean Oliver split · vertical ticks mark ${params.benchmarks.gamesSampled}-game PO avg
        </p>
      </div>
      <span class="scope-chip">${escapeHtml(params.scopeLabel)}</span>
    </header>

    <div class="ff-team-legend">
      <div class="ff-team-chip ff-team-a">
        <span class="team-dot team-dot-a" aria-hidden="true"></span>
        <span>${escapeHtml(teamA.shortName)}</span>
        <span class="ff-team-sub tabular-nums">${factorsA.points} pts · DRtg ${formatRating(factorsA.drtg)}</span>
      </div>
      <div class="ff-team-chip ff-team-b">
        <span class="ff-team-sub tabular-nums">${factorsB.points} pts · DRtg ${formatRating(factorsB.drtg)}</span>
        <span>${escapeHtml(teamB.shortName)}</span>
        <span class="team-dot team-dot-b" aria-hidden="true"></span>
      </div>
    </div>

    <div class="ff-list">
      ${rowsHtml}
    </div>

    <footer class="card-footer-meta tabular-nums">
      <span>Stabilized Poss: ${formatRating(factorsA.possessions, 1)} (${escapeHtml(teamA.shortName)}) / ${formatRating(factorsB.possessions, 1)} (${escapeHtml(teamB.shortName)})</span>
      <span>★ = Category edge</span>
    </footer>
  `;
}
