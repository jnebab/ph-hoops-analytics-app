# PH Hoops Analytics — MVP Development Plan

## 1. Project Overview
**Objective:** Build a fast, zero-backend, static-first basketball analytics web application starting with the **2026 MPBL National Finals (Abra Weavers vs. Quezon Huskers)**, calibrated against true **2026 MPBL Playoff baselines** ingested from earlier playoff rounds.  
**Strategic Goal:** Prove the value of NBA-style advanced analytics using publicly available Genius Sports **FIBA LiveStats** JSON feeds. Because the MPBL, UAAP, PBA, and Gilas Pilipinas all share the underlying FIBA LiveStats schema, this engine will serve as a league-agnostic foundation that can immediately expand to UAAP Season 89 and beyond.  
**Repository:** https://github.com/jnebab/ph-hoops-analytics-app

---

## 2. Tech Stack & Architecture
* **Architecture:** Static-first offline pipeline. A TypeScript CLI script ingests raw FIBA LiveStats `data.json` files (both earlier playoff rounds for league-wide playoff benchmarks and National Finals games for full series/game dashboards), computes advanced metrics, and outputs a lightweight static JSON payload served directly from the edge.
* **Build & CLI Tooling:** Vite, Vanilla TypeScript, **tsx** (for running offline Node TypeScript CLI scripts), **Biome** (strict linting & formatting).
* **UI & Styling:** Zero-dependency TypeScript render modules / **Light-DOM Custom Elements** (no Shadow DOM, allowing shared global CSS tokens and simple DOM styling), Modern CSS (CSS Grid, Flexbox, CSS Custom Properties).
* **Visualizations (100% Zero-Dependency CSS & Native SVG):**
  * **CSS Grid / Flexbox:** Four Factors & Offensive Rating diverging horizontal comparison bars and Points-by-Source breakdowns.
  * **Custom Native SVG:** Proportional FIBA half-court (`15m × 14m`) shot chart with playoff-relative zone shading, and score-margin Lead-Tracker area/step chart.
* **Hosting:** Cloudflare Pages (unlimited static requests and bandwidth on free tier).

---

## 3. Repository Structure
```text
ph-hoops-analytics-app/
├── raw/
│   ├── playoffs/                 # Earlier 2026 MPBL Playoff data.json files (for playoff efficiency baselines)
│   └── finals/                   # 2026 MPBL National Finals data.json files (g1.json, g2.json, ...)
├── public/
│   └── data/                     # Pre-computed analytics JSON (finals-2026.json)
├── scripts/
│   ├── ingest.ts                 # Main CLI script: parses raw/{playoffs,finals}/*.json -> public/data/finals-2026.json
│   └── lib/
│       ├── four-factors.ts       # Team-total Dean Oliver possession & Four Factors calculations
│       ├── shot-zones.ts         # FIBA meter normalizer (15m x 14m) & 5-zone classifier
│       ├── lineups.ts            # PBP 5-man lineup & player On/Off raw +/- engine (with Q2-Q4 sub recovery)
│       └── game-flow.ts          # Lead-tracker timeline, OT clock normalization, scoring runs & points by source
├── src/
│   ├── types/
│   │   └── analytics.ts          # Shared canonical TypeScript interfaces
│   ├── components/
│   │   ├── four-factors-card.ts  # Module 1: CSS diverging bar chart (ORtg + Four Factors)
│   │   ├── shot-chart-card.ts    # Module 2: Native SVG FIBA half-court + playoff zone shading + player filter
│   │   ├── lineup-table-card.ts  # Module 3: Sortable 5-man lineup & player On/Off raw +/- tables
│   │   └── game-flow-card.ts     # Module 4: Native SVG lead-tracker area chart + runs + points by source
│   ├── styles/
│   │   └── main.css              # Global design tokens, screenshot-clean card framing & mobile layout
│   └── main.ts                   # App entry point, static JSON loader & game/series state coordination
├── index.html
├── biome.json
├── tsconfig.json
└── package.json
```

---

## 4. Canonical Data Schema (`src/types/analytics.ts`)
All ingestion scripts and frontend modules must strictly adhere to these interfaces. Notice that team-level collections use canonical `teamId` keys rather than `home`/`away` so multi-game series rollups remain consistent when home court flips:

```typescript
export type ShotZone =
  | "rim"
  | "paint_non_ra"
  | "mid_range"
  | "corner_3"
  | "above_break_3";

export interface TeamMeta {
  id: string;          // Canonical team code across games (e.g., "ABRA", "QUE")
  name: string;
  shortName: string;
  color: string;
}

export interface PlayerMeta {
  id: string;          // Persistent player ID across games (not per-game table row index)
  teamId: string;
  name: string;
  jersey: string;
}

export interface FourFactors {
  teamId: string;
  points: number;
  possessions: number; // Opponent-stabilized possessions using team totals (tot_s*)
  ortg: number;        // (points / possessions) * 100
  drtg: number;        // (oppPoints / oppPossessions) * 100
  efgPct: number;      // (FGM + 0.5 * 3PM) / FGA
  tovPct: number;      // Team TOV / Possessions
  orbPct: number;      // Team ORB / (Team ORB + Opp Team DRB)
  ftr: number;         // FTA / FGA
}

export interface ZoneSummary {
  zone: ShotZone;
  fga: number;
  fgm: number;
  fgPct: number;       // fgm / fga (0 when fga === 0)
  freqPct: number;     // Zone FGA / Total FGA
  pps: number;         // Points scored in zone / fga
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
  clock: string;       // "MM:SS"
  teamId: string;
  playerId: string;
  playerName: string;
  x: number;           // FIBA half-court width in meters: 0 to 15 (hoop center at x = 7.5)
  y: number;           // FIBA half-court length in meters: 0 to 14 (hoop center at y = 1.575)
  made: boolean;
  value: 2 | 3;
  subType?: string;    // e.g., "layup", "dunk", "jumpshot" from raw.shot
  zone: ShotZone;
}

export interface LineupUnit {
  teamId: string;
  playerIds: [string, string, string, string, string]; // Sorted canonical 5-player IDs
  playerNames: [string, string, string, string, string];
  secondsPlayed: number;
  pointsFor: number;
  pointsAgainst: number;
  plusMinus: number;   // pointsFor - pointsAgainst (primary impact metric for short series)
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
  paint: number;         // tot_sPointsInThePaint
  offTurnovers: number;  // tot_sPointsFromTurnovers
  secondChance: number;  // tot_sPointsSecondChance
  fastBreak: number;     // tot_sPointsFastBreak
  bench: number;         // tot_sBenchPoints
}

export interface ScoringRun {
  teamId: string;
  startElapsedSeconds: number;
  endElapsedSeconds: number;
  period: number;
  pointsFor: number;     // e.g., 10 in a 10-0 run
  pointsAgainst: number; // e.g., 0 in a 10-0 run
  label: string;         // e.g., "10-0 Run"
}

export interface LeadPoint {
  elapsedSeconds: number; // 0 to totalSeconds (2400 regulation + 300 per OT period)
  period: number;
  clock: string;
  homeScore: number;
  awayScore: number;
  margin: number;         // homeScore - awayScore
}

export interface GameAnalytics {
  gameId: string;
  label: string;          // e.g., "Game 1"
  date: string;
  totalSeconds: number;   // 2400 + (otPeriods * 300)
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
  title: string;                                  // "2026 MPBL National Finals"
  teams: [TeamMeta, TeamMeta];
  rosters: Record<string, PlayerMeta[]>;
  benchmarks: PlayoffBenchmarks;                  // Computed across raw/playoffs/ + raw/finals/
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
```

---

## 5. Step-by-Step Implementation Roadmap

### Phase 1: Project Scaffolding & Data Acquisition
- [ ] Initialize Vite + Vanilla TypeScript project (`npm create vite@latest`) with `tsx` for CLI scripts (`"ingest": "tsx scripts/ingest.ts"`).
- [ ] Configure **Biome** (`biome.json`) for strict formatting and linting.
- [ ] Create `src/types/analytics.ts` with the canonical `SeriesDataset` schema.
- [ ] Acquire raw JSON files from the MPBL Genius Sports FIBA LiveStats portal (`Network -> Fetch/XHR -> data.json`):
  - Save earlier 2026 MPBL Playoff games into `raw/playoffs/` (used to compute league-wide playoff efficiency benchmarks without bloating the frontend bundle).
  - Save 2026 MPBL National Finals games into `raw/finals/` (`g1.json`, `g2.json`, etc.).

### Phase 2: Data Ingestion & Analytics Engine (`scripts/`)
- [ ] **Canonical Identity Mapping (`scripts/ingest.ts`):**
  - Map Genius Sports per-game player row keys (`tm["1"].pl["1"..]`) to persistent player IDs across games (using `internationalReference` or normalized `teamId + shirtNumber + familyName`).
- [ ] **Four Factors & Playoff Benchmarks (`scripts/lib/four-factors.ts`):**
  - Implement Dean Oliver possession formula using **team totals** (`tot_s*`, which include shot-clock/team turnovers and team rebounds): $\text{Poss} = \text{FGA} - \text{ORB} + \text{TOV} + 0.44 \times \text{FTA}$, stabilized with opponent possessions.
  - Compute ORtg, DRtg, eFG%, TOV%, ORB%, and FTr per Finals game, across the Finals series, and across `raw/playoffs/` for `PlayoffBenchmarks`.
- [ ] **FIBA Meter Shot Classifier (`scripts/lib/shot-zones.ts`):**
  - Read `raw.shot` events, fold full-court `x, y` coordinates onto a single **FIBA half-court in meters** (`x` in `0..15m` width, `y` in `0..14m` length, hoop center at `x = 7.5m, y = 1.575m`), verifying axis orientation against layup/free-throw events.
  - Use official `actionType` (`2pt` vs `3pt`) for point-value truth while classifying coordinates by FIBA geometry:
    - `rim`: Restricted area (`r <= 1.25m` from `(7.5, 1.575)`).
    - `paint_non_ra`: 2PT inside the `4.90m × 5.80m` key (`x` in `5.05..9.95`, `y <= 5.80`) outside `1.25m`.
    - `corner_3`: 3PT along the `0.90m` sideline corridors up to the arc break (`y <= 2.99m`).
    - `above_break_3`: 3PT beyond `y > 2.99m` (`6.75m` arc).
    - `mid_range`: All remaining 2PT attempts outside the paint.
- [ ] **5-Man Lineup & On/Off Raw `+/-` Engine (`scripts/lib/lineups.ts`):**
  - Parse Period 1 starters from `starter === 1` and walk chronological `pbp` events, updating active 5-man units on substitutions (`subType: "in" | "out"`).
  - Recover missing between-quarter (`Q2`/`Q3`/`Q4`/`OT`) scorer's table substitutions by inferring period-start lineups when non-active players log events before substituting in, enforcing 5 active players per team.
  - Aggregate `secondsPlayed`, `pointsFor`, `pointsAgainst`, raw `plusMinus`, and estimated `possessions` per 5-man unit and per-player On/Off splits.
- [ ] **Game Flow, OT Clock & Points by Source (`scripts/lib/game-flow.ts`):**
  - Convert FIBA period (`4 × 10m` regulation + `5m` OT periods) and `"MM:SS"` clock into continuous `elapsedSeconds` (`totalSeconds = 2400 + 300 * otPeriods`).
  - Extract pre-computed Genius Sports team totals (`tot_sPointsInThePaint`, `tot_sPointsFromTurnovers`, `tot_sPointsSecondChance`, `tot_sPointsFastBreak`, `tot_sBenchPoints`) and detect major scoring runs (e.g., `8-0` or `10-2` runs).
  - Emit `public/data/finals-2026.json` conforming to `SeriesDataset`.

### Phase 3: Frontend Dashboard Modules (`src/components/`)
Build a single-page, mobile-first dashboard using Light-DOM custom elements / TypeScript render modules with a sticky top-level **View Selector** (`Series Total`, `Game 1`, `Game 2`, etc.):

- [ ] **Module 1: Four Factors Snapshot (`four-factors-card.ts`)**
  - Pure CSS Grid/Flexbox horizontal diverging bars comparing Abra vs. Quezon on ORtg, eFG%, TOV%, ORB%, and FTr (with optional playoff-average tick markers).
- [ ] **Module 2: Shot Profile & Playoff-Relative Zone Efficiency (`shot-chart-card.ts`)**
  - Custom native SVG FIBA half-court (`viewBox="0 0 15 14"` matching meter coordinates).
  - Render individual makes/misses AND toggleable zone-efficiency shading comparing team/player FG% directly against `benchmarks.zones` from the 2026 MPBL Playoffs (green = above playoff average, neutral = near average, red = below average).
  - Include Team & **Player Filter** controls plus a 5-zone breakdown table (Frequency %, FG%, Playoff Avg FG%, PPS).
- [ ] **Module 3: 5-Man Lineups & Player On/Off Impact (`lineup-table-card.ts`)**
  - Sortable table of 5-man units (filterable by minimum minutes played) centered on **Minutes**, **Pts For / Against**, and **Raw `+/-`** (`plusMinus`).
  - Toggleable tab for individual **Player On/Off Splits** (`On +/-`, `Off +/-`, `Net +/-`, and Minutes).
- [ ] **Module 4: Game Flow & Scoring Sources (`game-flow-card.ts`)**
  - **Single-Game View:** Native SVG Lead-Tracker area/step chart plotting score margin across `0..totalSeconds` (with quarter/OT dividers), shaded by leading team color, alongside highlighted **Scoring Runs** and **Points by Source** comparison bars.
  - **Series Total View:** Game-by-game final margin summary strip (clicking a game jumps to its full Lead-Tracker) alongside series-wide aggregated **Points by Source**.

### Phase 4: Polish & Deployment
- [ ] **Methodology & Benchmark Modal:** Add a native `<dialog>` explaining the Dean Oliver team-possession formula, official FIBA LiveStats data source, and the number of 2026 MPBL Playoff games sampled (`benchmarks.gamesSampled`) for shot-zone baselines.
- [ ] **Screenshot-Clean Card Framing & Mobile QA:** Style cards with clean spacing/headers suitable for quick manual screenshots and verify responsive layouts and touch targets across mobile viewports (`375px–430px`).
- [ ] **Deploy:** Connect `ph-hoops-analytics-app` to **Cloudflare Pages** with `npm run build` outputting `dist/`.

---

## 6. Post-MVP Expansion Roadmap
1. **1-Click Social/Broadcast PNG Card Export:** Add a deterministic pure SVG/Canvas card renderer (avoiding fragile `<foreignObject>` DOM cloning) with custom watermarks for X/Facebook/broadcast sharing.
2. **Rotation Stint Gantt Chart & Possession-Adjusted Lineup Ratings:** Add a desktop substitution timeline and minimum-possession-gated ORtg/DRtg/NetRtg columns once full-tournament sample sizes accumulate.
3. **Full Playoff Hub & UAAP Season 89 Expansion:** Expose earlier MPBL playoff series in the frontend selector and reuse `scripts/ingest.ts` on UAAP Season 89, PBA, and Gilas FIBA LiveStats game IDs.
4. **MPBL Integrity Anomaly Detector:** Add a post-processing module to flag statistical outliers (e.g., 6+ minute scoreless droughts, abnormal live-ball turnover spikes, or unexplained starter benchings in close 4th quarters).
5. **Automated Ingestion:** Add a GitHub Action to fetch new `data.json` payloads and rebuild `public/data/` automatically after each game.
