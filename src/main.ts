import { renderFourFactorsCard } from "./components/four-factors-card";
import { renderGameFlowCard } from "./components/game-flow-card";
import { type LineupCardState, renderLineupTableCard } from "./components/lineup-table-card";
import {
  createMethodologyDialog,
  type MethodologyDialogController,
} from "./components/methodology-dialog";
import { renderShotChartCard, type ShotChartState } from "./components/shot-chart-card";
import type { GameAnalytics, SeriesDataset } from "./types/analytics";
import { escapeHtml, sanitizeCssColor } from "./utils/format";

interface AppState {
  activeView: "series" | string; // "series" or GameAnalytics.gameId
  shotChart: ShotChartState;
  lineup: LineupCardState;
}

const DATA_URL = "./data/finals-2026.json";

function getAppRoot(): HTMLElement {
  const root = document.querySelector<HTMLElement>("#app");
  if (!root) {
    throw new Error("Missing #app mount element.");
  }
  return root;
}

function renderLoadingState(root: HTMLElement): void {
  root.innerHTML = `
    <div class="app-shell">
      <section class="status-panel" aria-live="polite">
        <h1>PH Hoops Analytics</h1>
        <p>Loading 2026 MPBL National Finals dataset&hellip;</p>
      </section>
    </div>
  `;
}

function renderErrorState(root: HTMLElement, message: string, onRetry: () => void): void {
  root.innerHTML = `
    <div class="app-shell">
      <section class="status-panel" role="alert">
        <h1>Unable to Load Series Data</h1>
        <p>${escapeHtml(message)}</p>
        <button type="button" class="btn-primary" id="retry-load-btn">Retry</button>
      </section>
    </div>
  `;

  root.querySelector<HTMLButtonElement>("#retry-load-btn")?.addEventListener("click", onRetry);
}

function validateDataset(raw: unknown): raw is SeriesDataset {
  if (!raw || typeof raw !== "object") {
    return false;
  }
  const candidate = raw as Partial<SeriesDataset>;
  return (
    typeof candidate.title === "string" &&
    Array.isArray(candidate.teams) &&
    candidate.teams.length === 2 &&
    typeof candidate.seriesRollup === "object" &&
    Array.isArray(candidate.games) &&
    typeof candidate.benchmarks === "object"
  );
}

function renderDashboard(root: HTMLElement, dataset: SeriesDataset): void {
  const [teamA, teamB] = dataset.teams;
  document.documentElement.style.setProperty(
    "--team-a-color",
    sanitizeCssColor(teamA.color, "#38bdf8"),
  );
  document.documentElement.style.setProperty(
    "--team-b-color",
    sanitizeCssColor(teamB.color, "#f59e0b"),
  );

  const state: AppState = {
    activeView: "series",
    shotChart: {
      teamId: teamA.id,
      playerId: "ALL",
      showZoneShading: true,
    },
    lineup: {
      teamId: teamA.id,
      tab: "lineups",
      minMinutes: 0,
    },
  };

  const winsA = dataset.seriesRollup.wins[teamA.id] ?? 0;
  const winsB = dataset.seriesRollup.wins[teamB.id] ?? 0;

  root.innerHTML = `
    <div class="app-shell">
      <header class="site-header">
        <div class="header-inner">
          <div class="header-top-row">
            <div class="brand-block">
              <div class="brand-kicker-row">
                <span class="brand-kicker">PH Hoops Analytics · FIBA LiveStats Engine</span>
                ${
                  dataset.isSample
                    ? '<span class="sample-badge" title="Generated from synthetic sample fixture">Sample Data</span>'
                    : ""
                }
              </div>
              <h1 class="series-title">${escapeHtml(dataset.title)}</h1>
            </div>

            <div class="header-actions-cluster">
              <div class="series-scoreboard tabular-nums" aria-label="Series score">
                <span class="scoreboard-team">
                  <span class="team-dot team-dot-a" aria-hidden="true"></span>
                  <span>${escapeHtml(teamA.shortName)}</span>
                  <strong class="scoreboard-wins">${winsA}</strong>
                </span>
                <span class="scoreboard-sep" aria-hidden="true">&ndash;</span>
                <span class="scoreboard-team">
                  <strong class="scoreboard-wins">${winsB}</strong>
                  <span>${escapeHtml(teamB.shortName)}</span>
                  <span class="team-dot team-dot-b" aria-hidden="true"></span>
                </span>
              </div>

              <button type="button" class="methodology-btn" id="open-methodology-btn">
                Methodology
              </button>
            </div>
          </div>

          <nav class="view-selector-nav" aria-label="Select series or game view" id="view-selector-nav"></nav>
        </div>
      </header>

      <main class="dashboard-main">
        <div class="dashboard-grid">
          <article class="analytics-card" id="card-four-factors"></article>
          <article class="analytics-card" id="card-game-flow"></article>
          <article class="analytics-card" id="card-shot-chart"></article>
          <article class="analytics-card" id="card-lineups"></article>
        </div>
      </main>

      <footer class="site-footer">
        <div class="footer-inner">
          <span>Source: Genius Sports FIBA LiveStats · ${escapeHtml(dataset.title)}</span>
          <span class="tabular-nums">
            Playoff Baseline: ${dataset.benchmarks.gamesSampled} 2026 MPBL Playoff games sampled
          </span>
        </div>
      </footer>
    </div>
  `;

  const shellEl = root.querySelector<HTMLElement>(".app-shell");
  if (!shellEl) {
    return;
  }

  const dialogController: MethodologyDialogController = createMethodologyDialog(
    shellEl,
    dataset.benchmarks,
  );
  root.querySelector<HTMLButtonElement>("#open-methodology-btn")?.addEventListener("click", () => {
    dialogController.open();
  });

  const viewNav = root.querySelector<HTMLElement>("#view-selector-nav");
  const ffCard = root.querySelector<HTMLElement>("#card-four-factors");
  const gameFlowCard = root.querySelector<HTMLElement>("#card-game-flow");
  const shotCard = root.querySelector<HTMLElement>("#card-shot-chart");
  const lineupCard = root.querySelector<HTMLElement>("#card-lineups");

  if (!viewNav || !ffCard || !gameFlowCard || !shotCard || !lineupCard) {
    return;
  }

  const getActiveGame = (): GameAnalytics | null => {
    if (state.activeView === "series") {
      return null;
    }
    return dataset.games.find((g) => g.gameId === state.activeView) ?? null;
  };

  const renderViewPills = (): void => {
    const pills: Array<{ id: string; label: string }> = [
      { id: "series", label: "Series Total" },
      ...dataset.games.map((g) => ({ id: g.gameId, label: g.label })),
    ];

    viewNav.innerHTML = pills
      .map((pill) => {
        const active = pill.id === state.activeView;
        return `
          <button
            type="button"
            class="view-pill${active ? " is-active" : ""}"
            data-view-id="${escapeHtml(pill.id)}"
            aria-pressed="${active ? "true" : "false"}"
          >
            ${escapeHtml(pill.label)}
          </button>
        `;
      })
      .join("");

    for (const btn of viewNav.querySelectorAll<HTMLButtonElement>("[data-view-id]")) {
      btn.addEventListener("click", () => {
        const nextView = btn.dataset.viewId;
        if (!nextView || nextView === state.activeView) {
          return;
        }
        state.activeView = nextView;
        renderAllModules();
      });
    }
  };

  const renderShotModule = (): void => {
    const activeGame = getActiveGame();
    const scopeLabel = activeGame ? activeGame.label : "Series Total";
    const shots = activeGame ? activeGame.shots : dataset.seriesRollup.shots;

    renderShotChartCard(shotCard, {
      teams: dataset.teams,
      rosters: dataset.rosters,
      shots,
      benchmarks: dataset.benchmarks,
      scopeLabel,
      state: state.shotChart,
      onChangeState: (next) => {
        state.shotChart = next;
        renderShotModule();
      },
    });
  };

  const renderLineupModule = (): void => {
    const activeGame = getActiveGame();
    const scopeLabel = activeGame ? activeGame.label : "Series Total";
    const lineups = activeGame ? activeGame.lineups : dataset.seriesRollup.lineups;
    const onOff = activeGame ? activeGame.onOff : dataset.seriesRollup.onOff;

    renderLineupTableCard(lineupCard, {
      teams: dataset.teams,
      lineups,
      onOff,
      scopeLabel,
      state: state.lineup,
      onChangeState: (next) => {
        state.lineup = next;
        renderLineupModule();
      },
    });
  };

  const renderAllModules = (): void => {
    const activeGame = getActiveGame();
    const scopeLabel = activeGame ? activeGame.label : "Series Total";
    const fourFactors = activeGame ? activeGame.fourFactors : dataset.seriesRollup.fourFactors;

    renderViewPills();

    renderFourFactorsCard(ffCard, {
      teams: dataset.teams,
      fourFactors,
      benchmarks: dataset.benchmarks,
      scopeLabel,
    });

    renderGameFlowCard(gameFlowCard, {
      teams: dataset.teams,
      games: dataset.games,
      activeGame,
      seriesPointsBySource: dataset.seriesRollup.pointsBySource,
      onSelectGame: (gameId) => {
        state.activeView = gameId;
        renderAllModules();
      },
    });

    renderShotModule();
    renderLineupModule();
  };

  renderAllModules();
}

async function bootstrap(): Promise<void> {
  const root = getAppRoot();
  root.dataset.status = "loading";
  renderLoadingState(root);

  try {
    const response = await fetch(DATA_URL, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      throw new Error(`Dataset request failed (HTTP ${response.status} ${response.statusText}).`);
    }
    const json: unknown = await response.json();
    if (!validateDataset(json)) {
      throw new Error("Dataset payload does not match the expected SeriesDataset schema.");
    }
    root.dataset.status = "ready";
    renderDashboard(root, json);
  } catch (error) {
    root.dataset.status = "error";
    const message =
      error instanceof Error ? error.message : "Unexpected error loading analytics data.";
    renderErrorState(root, message, () => {
      void bootstrap();
    });
  }
}

void bootstrap();
