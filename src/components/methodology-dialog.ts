import type { PlayoffBenchmarks } from "../types/analytics";
import { formatPct, formatRating } from "../utils/format";

export interface MethodologyDialogController {
  open: () => void;
  updateBenchmarks: (benchmarks: PlayoffBenchmarks) => void;
}

function installLightDismissFallback(dialog: HTMLDialogElement): void {
  if ("closedBy" in HTMLDialogElement.prototype) {
    return;
  }

  const isOutsideContent = (event: PointerEvent): boolean => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  let pressedOutside = false;
  dialog.addEventListener("pointerdown", (event) => {
    pressedOutside = isOutsideContent(event);
  });
  dialog.addEventListener("pointerup", (event) => {
    if (pressedOutside && isOutsideContent(event)) {
      dialog.close();
    }
    pressedOutside = false;
  });
}

export function createMethodologyDialog(
  parent: HTMLElement,
  initialBenchmarks: PlayoffBenchmarks,
): MethodologyDialogController {
  const dialog = document.createElement("dialog");
  dialog.className = "methodology-dialog";
  dialog.id = "methodology-dialog";
  dialog.setAttribute("closedby", "any");
  dialog.setAttribute("aria-labelledby", "methodology-title");

  const renderContent = (benchmarks: PlayoffBenchmarks): void => {
    dialog.innerHTML = `
      <div class="dialog-panel">
        <header class="dialog-header">
          <div>
            <span class="eyebrow">Methodology &amp; Baselines</span>
            <h1 id="methodology-title" class="dialog-title">Analytics Definitions</h1>
          </div>
          <form method="dialog">
            <button
              type="submit"
              class="icon-close-btn"
              aria-label="Close methodology dialog"
            >
              <span aria-hidden="true">&times;</span>
            </button>
          </form>
        </header>

        <div class="dialog-body">
          <section class="method-section">
            <h2>Official Data Source</h2>
            <p>
              All game metrics are computed from Genius Sports <strong>FIBA LiveStats</strong>
              play-by-play, shot-coordinate, and official team box-score feeds
              (<code>tot_s*</code> totals). Canonical team and player identifiers persist across
              games even when home/away designations flip.
            </p>
          </section>

          <section class="method-section">
            <h2>Dean Oliver Team-Possession Four Factors</h2>
            <p>
              Possessions are calculated from official team totals rather than summed player box
              scores so team rebounds and shot-clock turnovers are accurately captured:
            </p>
            <pre class="formula-block"><code>Poss = FGA - ORB + TOV + 0.44 * FTA
Game Poss = 0.5 * (Team Poss + Opponent Poss)</code></pre>
            <ul class="method-list">
              <li><strong>ORtg / DRtg:</strong> Points scored or allowed per 100 stabilized possessions.</li>
              <li><strong>eFG%:</strong> <code>(FGM + 0.5 * 3PM) / FGA</code>, weighting 3-pointers at 1.5x.</li>
              <li><strong>TOV%:</strong> <code>Team TOV / Possessions</code> (lower is better).</li>
              <li><strong>ORB%:</strong> <code>Team ORB / (Team ORB + Opponent DRB)</code>.</li>
              <li><strong>FTr:</strong> <code>FTA / FGA</code> (free-throw rate).</li>
            </ul>
          </section>

          <section class="method-section">
            <h2>Playoff Baselines (${benchmarks.gamesSampled} Games Sampled)</h2>
            <p>
              Shot-zone shading and benchmark ticks compare Finals shooting and efficiency against
              <strong>${benchmarks.gamesSampled}</strong> 2026 MPBL Playoff games across five FIBA
              half-court zones (<code>15m &times; 14m</code>, hoop at <code>(7.5m, 1.575m)</code>):
            </p>
            <div class="benchmark-summary-grid">
              <div class="benchmark-stat">
                <span class="benchmark-label">PO Avg ORtg</span>
                <strong class="tabular-nums">${formatRating(benchmarks.avgOrtg)}</strong>
              </div>
              <div class="benchmark-stat">
                <span class="benchmark-label">PO Avg eFG%</span>
                <strong class="tabular-nums">${formatPct(benchmarks.avgEfgPct)}</strong>
              </div>
              <div class="benchmark-stat">
                <span class="benchmark-label">Rim Avg FG%</span>
                <strong class="tabular-nums">${formatPct(benchmarks.zones.rim.fgPct)}</strong>
              </div>
              <div class="benchmark-stat">
                <span class="benchmark-label">Corner 3 Avg</span>
                <strong class="tabular-nums">${formatPct(benchmarks.zones.corner_3.fgPct)}</strong>
              </div>
              <div class="benchmark-stat">
                <span class="benchmark-label">ATB 3 Avg</span>
                <strong class="tabular-nums">${formatPct(benchmarks.zones.above_break_3.fgPct)}</strong>
              </div>
            </div>
          </section>

          <section class="method-section">
            <h2>Short-Series Lineups &amp; Raw +/- Rationale</h2>
            <p>
              In a short Finals series, 5-man units often log 10–30 total possessions where per-100
              possession Net Rating exhibits extreme variance. Lineup tables and Player On/Off splits
              therefore foreground <strong>Minutes Played</strong>, <strong>Points For / Against</strong>,
              and <strong>Raw +/-</strong>, with between-quarter lineup transitions recovered from
              early-period play-by-play events.
            </p>
          </section>
        </div>

        <footer class="dialog-footer">
          <form method="dialog">
            <button type="submit" class="btn-primary">Close</button>
          </form>
        </footer>
      </div>
    `;
  };

  renderContent(initialBenchmarks);
  installLightDismissFallback(dialog);
  dialog.addEventListener("close", () => {
    dialog.returnValue = "";
  });

  parent.appendChild(dialog);

  return {
    open: () => {
      if (!dialog.open) {
        dialog.showModal();
      }
    },
    updateBenchmarks: (benchmarks: PlayoffBenchmarks) => {
      renderContent(benchmarks);
    },
  };
}
