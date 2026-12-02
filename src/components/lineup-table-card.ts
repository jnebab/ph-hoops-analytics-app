import type { LineupUnit, PlayerOnOff, TeamMeta } from "../types/analytics";
import { escapeHtml, formatMinutes, formatSignedInt } from "../utils/format";

export type LineupTab = "lineups" | "onoff";

export interface LineupCardState {
  teamId: string;
  tab: LineupTab;
  minMinutes: number;
}

export interface LineupCardRenderParams {
  teams: readonly [TeamMeta, TeamMeta];
  lineups: Record<string, LineupUnit[]>;
  onOff: Record<string, PlayerOnOff[]>;
  scopeLabel: string;
  state: LineupCardState;
  onChangeState: (next: LineupCardState) => void;
}

interface InvokerCommandEvent extends Event {
  command?: string;
  source?: Element | null;
}

interface MoveBeforeParent {
  moveBefore: (node: Node, child: Node | null) => void;
}

const TEXT_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const MIN_MINUTE_OPTIONS: readonly number[] = [0, 2, 5, 10];

function getPlusMinusTone(value: number): "pos" | "neg" | "even" {
  const rounded = Math.round(value);
  if (rounded > 0) {
    return "pos";
  }
  if (rounded < 0) {
    return "neg";
  }
  return "even";
}

function getSortIconSvg(): string {
  return `
    <svg class="sort-icon" viewBox="0 0 12 14" width="10" height="12" aria-hidden="true">
      <path class="sort-asc" d="M6 1L10 5H2L6 1Z" fill="currentColor" />
      <path class="sort-desc" d="M6 13L2 9H10L6 13Z" fill="currentColor" />
    </svg>
  `;
}

function reorderRows(tbody: HTMLTableSectionElement, orderedRows: HTMLTableRowElement[]): void {
  const moveBeforeFn = (tbody as MoveBeforeParent | { moveBefore?: undefined }).moveBefore;
  for (const row of orderedRows) {
    if (typeof moveBeforeFn === "function") {
      moveBeforeFn.call(tbody, row, null);
    } else {
      tbody.appendChild(row);
    }
  }
}

function attachSortableBehavior(table: HTMLTableElement, statusEl: HTMLElement | null): void {
  const theadRow = table.tHead?.rows[0];
  const tbody = table.tBodies[0];
  if (!theadRow || !tbody) {
    return;
  }

  const sortByButton = (button: HTMLButtonElement): void => {
    const th = button.closest("th");
    if (!th) {
      return;
    }

    const direction = th.getAttribute("aria-sort") === "ascending" ? "descending" : "ascending";
    for (const header of theadRow.cells) {
      header.removeAttribute("aria-sort");
    }
    th.setAttribute("aria-sort", direction);

    const colIndex = th.cellIndex;
    const dataType = th.dataset.type === "number" ? "number" : "text";
    const factor = direction === "ascending" ? 1 : -1;

    const rows = Array.from(tbody.rows);
    const keyed = rows.map((row) => {
      const cell = row.cells[colIndex];
      const raw = cell?.dataset.value ?? cell?.textContent?.trim() ?? "";
      return { row, raw };
    });

    keyed.sort((a, b) => {
      if (dataType === "number") {
        const numA = Number(a.raw);
        const numB = Number(b.raw);
        return factor * ((Number.isFinite(numA) ? numA : 0) - (Number.isFinite(numB) ? numB : 0));
      }
      return factor * TEXT_COLLATOR.compare(a.raw, b.raw);
    });

    const ordered = keyed.map((entry) => entry.row);
    reorderRows(tbody, ordered);

    if (statusEl) {
      const label = button.textContent?.trim() ?? "column";
      statusEl.textContent = `Sorted by ${label}, ${direction}, ${ordered.length} rows`;
    }
  };

  table.addEventListener("command", (event: Event) => {
    const cmdEvent = event as InvokerCommandEvent;
    if (cmdEvent.command === "--sort" && cmdEvent.source instanceof HTMLButtonElement) {
      sortByButton(cmdEvent.source);
    }
  });

  if (!("commandForElement" in HTMLButtonElement.prototype)) {
    for (const button of theadRow.querySelectorAll<HTMLButtonElement>('button[command="--sort"]')) {
      button.addEventListener("click", () => sortByButton(button));
    }
  }
}

function renderLineupTableHtml(
  tableId: string,
  captionId: string,
  teamName: string,
  units: readonly LineupUnit[],
  minMinutes: number,
): string {
  const minSeconds = minMinutes * 60;
  const filtered = units
    .filter((u) => u.secondsPlayed >= minSeconds)
    .slice()
    .sort((a, b) => b.plusMinus - a.plusMinus || b.secondsPlayed - a.secondsPlayed);

  const rowsHtml =
    filtered.length === 0
      ? `<tr><td colspan="5" class="empty-table-cell">No 5-man units meet the ${minMinutes}+ min filter.</td></tr>`
      : filtered
          .map((unit) => {
            const namesLabel = unit.playerNames.join(", ");
            const pmTone = getPlusMinusTone(unit.plusMinus);
            const namesPills = unit.playerNames
              .map((name) => `<span class="lineup-player-chip">${escapeHtml(name)}</span>`)
              .join("");

            return `
              <tr>
                <th scope="row" class="lineup-cell" data-value="${escapeHtml(namesLabel)}">
                  <div class="lineup-chip-list">${namesPills}</div>
                </th>
                <td class="num-cell tabular-nums" data-value="${unit.secondsPlayed}">
                  ${escapeHtml(formatMinutes(unit.secondsPlayed))}
                </td>
                <td class="num-cell tabular-nums" data-value="${unit.pointsFor}">
                  ${unit.pointsFor}
                </td>
                <td class="num-cell tabular-nums" data-value="${unit.pointsAgainst}">
                  ${unit.pointsAgainst}
                </td>
                <td class="num-cell tabular-nums" data-value="${unit.plusMinus}">
                  <span class="pm-badge is-${pmTone}">${escapeHtml(formatSignedInt(unit.plusMinus))}</span>
                </td>
              </tr>
            `;
          })
          .join("");

  return `
    <div
      class="table-wrapper"
      tabindex="0"
      role="region"
      aria-labelledby="${captionId}"
    >
      <table id="${tableId}" class="data-table lineup-data-table">
        <caption id="${captionId}" class="sr-only">
          ${escapeHtml(teamName)} 5-Man Lineups sorted by Raw Plus-Minus
        </caption>
        <thead>
          <tr>
            <th scope="col" data-type="text">
              <button
                type="button"
                class="sort-btn"
                commandfor="${tableId}"
                command="--sort"
                aria-description="Sortable"
              >
                <span>Lineup</span>
                ${getSortIconSvg()}
              </button>
            </th>
            <th scope="col" class="num-col" data-type="number">
              <button
                type="button"
                class="sort-btn is-num"
                commandfor="${tableId}"
                command="--sort"
                aria-description="Sortable"
              >
                <span>Min</span>
                ${getSortIconSvg()}
              </button>
            </th>
            <th scope="col" class="num-col" data-type="number">
              <button
                type="button"
                class="sort-btn is-num"
                commandfor="${tableId}"
                command="--sort"
                aria-description="Sortable"
              >
                <span>PF</span>
                ${getSortIconSvg()}
              </button>
            </th>
            <th scope="col" class="num-col" data-type="number">
              <button
                type="button"
                class="sort-btn is-num"
                commandfor="${tableId}"
                command="--sort"
                aria-description="Sortable"
              >
                <span>PA</span>
                ${getSortIconSvg()}
              </button>
            </th>
            <th scope="col" class="num-col" data-type="number" aria-sort="descending">
              <button
                type="button"
                class="sort-btn is-num"
                commandfor="${tableId}"
                command="--sort"
                aria-description="Sortable"
              >
                <span>Raw +/-</span>
                ${getSortIconSvg()}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;
}

function renderOnOffTableHtml(
  tableId: string,
  captionId: string,
  teamName: string,
  splits: readonly PlayerOnOff[],
): string {
  const sorted = splits
    .slice()
    .sort((a, b) => b.netPlusMinus - a.netPlusMinus || b.onSeconds - a.onSeconds);

  const rowsHtml =
    sorted.length === 0
      ? `<tr><td colspan="5" class="empty-table-cell">No Player On/Off splits available for this selection.</td></tr>`
      : sorted
          .map((player) => {
            const onTone = getPlusMinusTone(player.onPlusMinus);
            const offTone = getPlusMinusTone(player.offPlusMinus);
            const netTone = getPlusMinusTone(player.netPlusMinus);

            return `
              <tr>
                <th scope="row" class="player-name-cell" data-value="${escapeHtml(player.playerName)}">
                  ${escapeHtml(player.playerName)}
                </th>
                <td class="num-cell tabular-nums" data-value="${player.onSeconds}">
                  ${escapeHtml(formatMinutes(player.onSeconds))}
                </td>
                <td class="num-cell tabular-nums" data-value="${player.onPlusMinus}">
                  <span class="pm-inline is-${onTone}">${escapeHtml(formatSignedInt(player.onPlusMinus))}</span>
                </td>
                <td class="num-cell tabular-nums" data-value="${player.offPlusMinus}">
                  <span class="pm-inline is-${offTone}">${escapeHtml(formatSignedInt(player.offPlusMinus))}</span>
                </td>
                <td class="num-cell tabular-nums" data-value="${player.netPlusMinus}">
                  <span class="pm-badge is-${netTone}">${escapeHtml(formatSignedInt(player.netPlusMinus))}</span>
                </td>
              </tr>
            `;
          })
          .join("");

  return `
    <div
      class="table-wrapper"
      tabindex="0"
      role="region"
      aria-labelledby="${captionId}"
    >
      <table id="${tableId}" class="data-table onoff-data-table">
        <caption id="${captionId}" class="sr-only">
          ${escapeHtml(teamName)} Player On/Off Raw Plus-Minus Splits
        </caption>
        <thead>
          <tr>
            <th scope="col" data-type="text">
              <button
                type="button"
                class="sort-btn"
                commandfor="${tableId}"
                command="--sort"
                aria-description="Sortable"
              >
                <span>Player</span>
                ${getSortIconSvg()}
              </button>
            </th>
            <th scope="col" class="num-col" data-type="number">
              <button
                type="button"
                class="sort-btn is-num"
                commandfor="${tableId}"
                command="--sort"
                aria-description="Sortable"
              >
                <span>On Min</span>
                ${getSortIconSvg()}
              </button>
            </th>
            <th scope="col" class="num-col" data-type="number">
              <button
                type="button"
                class="sort-btn is-num"
                commandfor="${tableId}"
                command="--sort"
                aria-description="Sortable"
              >
                <span>On +/-</span>
                ${getSortIconSvg()}
              </button>
            </th>
            <th scope="col" class="num-col" data-type="number">
              <button
                type="button"
                class="sort-btn is-num"
                commandfor="${tableId}"
                command="--sort"
                aria-description="Sortable"
              >
                <span>Off +/-</span>
                ${getSortIconSvg()}
              </button>
            </th>
            <th scope="col" class="num-col" data-type="number" aria-sort="descending">
              <button
                type="button"
                class="sort-btn is-num"
                commandfor="${tableId}"
                command="--sort"
                aria-description="Sortable"
              >
                <span>Net +/-</span>
                ${getSortIconSvg()}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;
}

export function renderLineupTableCard(
  container: HTMLElement,
  params: LineupCardRenderParams,
): void {
  const { teams, lineups, onOff, scopeLabel, state, onChangeState } = params;
  const activeTeam = teams.find((t) => t.id === state.teamId) ?? teams[0];
  const teamLineups = lineups[activeTeam.id] ?? [];
  const teamOnOff = onOff[activeTeam.id] ?? [];

  const teamSwitcherHtml = teams
    .map((team) => {
      const active = team.id === activeTeam.id;
      const dotClass = team.id === teams[0].id ? "team-dot-a" : "team-dot-b";
      return `
        <button
          type="button"
          class="seg-btn${active ? " is-active" : ""}"
          data-action="lineup-team"
          data-team-id="${escapeHtml(team.id)}"
          aria-pressed="${active ? "true" : "false"}"
        >
          <span class="team-dot ${dotClass}" aria-hidden="true"></span>
          <span>${escapeHtml(team.shortName)}</span>
        </button>
      `;
    })
    .join("");

  const minOptionsHtml = MIN_MINUTE_OPTIONS.map((mins) => {
    const label = mins === 0 ? "All Min" : `${mins}+ Min`;
    return `<option value="${mins}"${state.minMinutes === mins ? " selected" : ""}>${label}</option>`;
  }).join("");

  const tableId = state.tab === "lineups" ? "lineups-sortable-table" : "onoff-sortable-table";
  const captionId = state.tab === "lineups" ? "lineups-table-caption" : "onoff-table-caption";
  const minSelectId = "lineups-min-filter";

  const tableSectionHtml =
    state.tab === "lineups"
      ? renderLineupTableHtml(
          tableId,
          captionId,
          activeTeam.shortName,
          teamLineups,
          state.minMinutes,
        )
      : renderOnOffTableHtml(tableId, captionId, activeTeam.shortName, teamOnOff);

  container.innerHTML = `
    <header class="card-header">
      <div>
        <h2 class="card-title">Lineups &amp; On/Off Impact</h2>
        <p class="card-subtitle">
          Short-series Raw +/- &amp; rotation minutes (Q2–Q4 sub-recovered)
        </p>
      </div>
      <span class="scope-chip">${escapeHtml(scopeLabel)}</span>
    </header>

    <div class="card-controls">
      <div class="segmented-group" role="group" aria-label="Select team for lineup impact">
        ${teamSwitcherHtml}
      </div>

      <div class="segmented-group" role="tablist" aria-label="Lineup view mode">
        <button
          type="button"
          role="tab"
          class="seg-btn${state.tab === "lineups" ? " is-active" : ""}"
          data-action="lineup-tab"
          data-tab="lineups"
          aria-selected="${state.tab === "lineups" ? "true" : "false"}"
        >
          5-Man Lineups
        </button>
        <button
          type="button"
          role="tab"
          class="seg-btn${state.tab === "onoff" ? " is-active" : ""}"
          data-action="lineup-tab"
          data-tab="onoff"
          aria-selected="${state.tab === "onoff" ? "true" : "false"}"
        >
          Player On/Off
        </button>
      </div>

      ${
        state.tab === "lineups"
          ? `
            <div class="control-field">
              <label class="sr-only" for="${minSelectId}">Minimum minutes played</label>
              <select id="${minSelectId}" class="select-control">
                ${minOptionsHtml}
              </select>
            </div>
          `
          : ""
      }
    </div>

    <div role="status" class="sr-only-status" id="lineup-sort-status"></div>

    ${tableSectionHtml}
  `;

  for (const btn of container.querySelectorAll<HTMLButtonElement>('[data-action="lineup-team"]')) {
    btn.addEventListener("click", () => {
      const nextTeamId = btn.dataset.teamId;
      if (!nextTeamId || nextTeamId === activeTeam.id) {
        return;
      }
      onChangeState({
        ...state,
        teamId: nextTeamId,
      });
    });
  }

  for (const btn of container.querySelectorAll<HTMLButtonElement>('[data-action="lineup-tab"]')) {
    btn.addEventListener("click", () => {
      const nextTab = btn.dataset.tab === "onoff" ? "onoff" : "lineups";
      if (nextTab === state.tab) {
        return;
      }
      onChangeState({
        ...state,
        tab: nextTab,
      });
    });
  }

  const minSelect = container.querySelector<HTMLSelectElement>(`#${minSelectId}`);
  minSelect?.addEventListener("change", () => {
    const parsed = Number(minSelect.value);
    onChangeState({
      ...state,
      minMinutes: Number.isFinite(parsed) ? parsed : 0,
    });
  });

  const tableEl = container.querySelector<HTMLTableElement>(`#${tableId}`);
  const statusEl = container.querySelector<HTMLElement>("#lineup-sort-status");
  if (tableEl) {
    attachSortableBehavior(tableEl, statusEl);
  }
}
