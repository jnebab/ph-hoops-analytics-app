# PH Hoops Analytics — MVP Development Plan

## 1. Project Overview
**Objective:** Build a fast, zero-backend, static-first basketball analytics web application starting with the **2026 MPBL National Finals (Abra Weavers vs. Quezon Huskers)**.  
**Strategic Goal:** Prove the value of NBA-style advanced analytics using publicly available **FIBA LiveStats** JSON feeds. Because the MPBL, UAAP, PBA, and Gilas Pilipinas all share the underlying FIBA LiveStats schema, this engine will serve as a league-agnostic foundation that can immediately expand to UAAP Season 89 and beyond.

---

## 2. Tech Stack & Architecture
* **Architecture:** Static-first pipeline. A TypeScript CLI script ingests raw FIBA LiveStats JSON files, computes advanced metrics, and outputs lightweight static JSON files served directly from the edge.
* **Build & Tooling:** Vite, Vanilla TypeScript, **Biome** (linting & formatting).
* **UI & Styling:** Native **Web Components** (zero-dependency), Modern CSS (CSS Grid, Flexbox, CSS Custom Properties).
* **Visualizations:**
  * **Custom Native SVG:** FIBA half-court shot chart and 5-man rotation stint Gantt chart.
  * **ECharts:** Four Factors diverging bar chart and Lead-Tracker area chart.
* **Card Export:** Native SVG-to-Canvas / `html-to-image` for 1-click "Download Card as PNG" social/broadcast sharing.
* **Hosting:** Cloudflare Pages (unlimited static requests and bandwidth on free tier).

---

## 3. Repository Structure
```text
ph-hoops-analytics/
├── raw/                          # Raw FIBA LiveStats data.json files (e.g., mpbl-finals-g1.json)
├── public/
│   └── data/                     # Pre-computed analytics JSON (e.g., finals-2026.json)
├── scripts/
│   ├── ingest.ts                 # Main CLI script: parses raw/*.json -> public/data/finals-2026.json
│   └── lib/
│       ├── four-factors.ts       # Dean Oliver possession & Four Factors calculations
│       ├── shot-zones.ts         # FIBA half-court 5-zone coordinate classifier
│       └── lineups.ts            # 5-man lineup stint & On/Off net rating engine
├── src/
│   ├── types/
│   │   └── analytics.ts          # Shared canonical TypeScript interfaces
│   ├── components/
│   │   ├── four-factors-card.ts  # Module 1: Diverging bar chart + game filter
│   │   ├── shot-chart-card.ts    # Module 2: Custom FIBA SVG shot chart + player filter
│   │   ├── lineup-table-card.ts  # Module 3: Sortable 5-man lineup table + stint Gantt
│   │   └── game-flow-card.ts     # Module 4: Lead-tracker area chart + points by source
│   ├── utils/
│   │   └── export-png.ts         # PNG card export utility
│   ├── styles/
│   │   └── main.css              # Global design tokens & responsive layout
│   └── main.ts                   # App entry point & state coordination
├── index.html
├── biome.json
├── tsconfig.json
└── package.json
```

---

## 4. Canonical Data Schema (`src/types/analytics.ts`)
All ingestion scripts and frontend Web Components must strictly adhere to these interfaces:

```typescript
export type ShotZone =
  | "rim"
  | "paint_non_ra"
  | "mid_range"
  | "corner_3"
  | "above_break_3";

export interface FourFactors {
  teamId: string;
  teamName: string;
  points: number;
  possessions: number;
  ortg: number;     // Points per 100 possessions
  efgPct: number;   // (FGM + 0.5 * 3PM) / FGA
  tovPct: number;   // TOV / Possessions
  orbPct: number;   // ORB / (ORB + Opp DRB)
  ftr: number;      // FTA / FGA
}

export interface ShotEvent {
  id: string;
  period: number;
  clock: string;    // "MM:SS"
  teamId: string;
  playerId: string;
  playerName: string;
  x: number;        // Normalized 0-100 court width
  y: number;        // Normalized 0-100 court length
  made: boolean;
  value: 2 | 3;
  zone: ShotZone;
}

export interface LineupStint {
  teamId: string;
  playerIds: string[];     // Sorted array of 5 player IDs
  playerNames: string[];
  secondsPlayed: number;
  pointsFor: number;
  pointsAgainst: number;
  possessions: number;
  netRating: number;       // ((PtsFor - PtsAgainst) / Poss) * 100
}

export interface LeadPoint {
  elapsedSeconds: number;  // 0 to 2400 (4x10m FIBA regulation)
  period: number;
  clock: string;
  homeScore: number;
  awayScore: number;
  margin: number;          // homeScore - awayScore
}

export interface GameAnalytics {
  gameId: string;
  date: string;
  homeTeam: { id: string; name: string; score: number };
  awayTeam: { id: string; name: string; score: number };
  fourFactors: { home: FourFactors; away: FourFactors };
  shots: ShotEvent[];
  lineups: { home: LineupStint[]; away: LineupStint[] };
  leadFlow: LeadPoint[];
}
```

---

## 5. Step-by-Step Implementation Roadmap

### Phase 1: Project Scaffolding & Data Acquisition
- [ ] Initialize Vite + Vanilla TypeScript project (`npm create vite@latest`).
- [ ] Configure **Biome** (`biome.json`) for strict formatting and linting.
- [ ] Create `src/types/analytics.ts` with the canonical schema.
- [ ] Acquire sample raw JSON files from the MPBL Genius Sports FIBA LiveStats portal (`Network -> Fetch/XHR -> data.json`) and save them into `raw/mpbl-finals-g1.json`, `raw/mpbl-finals-g2.json`, etc.

### Phase 2: Data Ingestion & Analytics Engine (`scripts/`)
- [ ] **Four Factors (`scripts/lib/four-factors.ts`):**
  - Implement Dean Oliver possession formula: $\text{Poss} = \text{FGA} - \text{ORB} + \text{TOV} + 0.44 \times \text{FTA}$.
  - Compute ORtg, eFG%, TOV%, ORB%, and FTr per game and aggregated across the series.
- [ ] **Shot Zone Classifier (`scripts/lib/shot-zones.ts`):**
  - Normalize FIBA LiveStats `x, y` coordinates to a 0–100 half-court grid (hoop at `x=50, y=5.5`).
  - Classify every 2PT and 3PT attempt into `rim`, `paint_non_ra`, `mid_range`, `corner_3`, or `above_break_3`.
- [ ] **5-Man Lineup & On/Off Engine (`scripts/lib/lineups.ts`):**
  - Parse starting 5 from `raw.tm["1"].pl` / `raw.tm["2"].pl` (`starter === 1`).
  - Walk chronological play-by-play (`pbp`) events, updating active 5-man units on every `substitution` (`subType: "in" | "out"`).
  - Add data-validation guardrails to flag/handle dirty scorer's table logs (e.g., ensuring exactly 5 active players per team during possession intervals).
  - Aggregate seconds played, points for/against, estimated possessions, and Net Rating per unique 5-man unit, plus individual player On/Off splits.
- [ ] **Lead Flow & Series Aggregator (`scripts/ingest.ts`):**
  - Convert FIBA period + `"MM:SS"` clock into `elapsedSeconds`.
  - Output a single combined `public/data/finals-2026.json` containing individual game objects and series-wide rollups.

### Phase 3: Frontend Dashboard Modules (`src/components/`)
Build a single-page, mobile-first dashboard with a top-level **Game Selector** (`Series Total`, `Game 1`, `Game 2`, etc.):

- [ ] **Module 1: Four Factors Series Snapshot (`<four-factors-card>`)**
  - Horizontal diverging bar chart (ECharts) comparing Abra vs. Quezon on ORtg, eFG%, TOV%, ORB%, and FTr.
- [ ] **Module 2: Shot Profile & Zone Efficiency (`<shot-chart-card>`)**
  - Custom native SVG FIBA half-court (15m $\times$ 14m proportions).
  - Render individual makes/misses AND toggleable zone-efficiency shading (green = above playoff average, red = below average).
  - Include a **Player Filter** dropdown and zone breakdown summary (Frequency %, FG%, Points Per Shot).
- [ ] **Module 3: 5-Man Lineups & On/Off Impact (`<lineup-table-card>`)**
  - Sortable table of 5-man units (filtered by minimum minutes played) showing Minutes, Possessions, ORtg, DRtg, and Net Rating.
  - Toggleable tab for **On/Off Court Splits** per player.
  - Optional: Simple SVG **Rotation Stint Gantt Chart** aligned with game clock.
- [ ] **Module 4: Game Flow & Momentum (`<game-flow-card>`)**
  - Lead-Tracker Area Chart (ECharts) plotting score margin over `elapsedSeconds`, shaded by leading team color.
  - Highlight major scoring runs (e.g., 10–0 runs) and display Points by Source (Paint, Second-Chance, Fast Break, Off Turnovers).

### Phase 4: Polish, Export & Deployment
- [ ] **PNG Card Export (`src/utils/export-png.ts`):** Add a "Download Card as PNG" button to Modules 1 and 2 with clean branding/watermarks for social media and broadcast use.
- [ ] **Methodology Tooltip:** Add a concise info modal/tooltip explaining the Dean Oliver possession formula and official FIBA LiveStats data source.
- [ ] **Responsive QA:** Verify layout and touch interactions on mobile viewports (375px–430px).
- [ ] **Deploy:** Connect repository to **Cloudflare Pages** with `npm run build` outputting `dist/`.

---

## 6. Post-MVP Expansion Roadmap
1. **UAAP Season 89 Expansion:** Reuse `scripts/ingest.ts` on UAAP Season 89 FIBA LiveStats game IDs to launch a public Final Four hub.
2. **MPBL Integrity Anomaly Detector:** Add a post-processing module to flag statistical outliers (e.g., 6+ minute scoreless droughts, abnormal live-ball turnover spikes, or unexplained starter benchings in close 4th quarters).
3. **Automated Ingestion:** Add a GitHub Action to fetch new `data.json` payloads and rebuild `public/data/` automatically after each game.