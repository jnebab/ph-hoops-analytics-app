import type { PlayerMeta, TeamMeta } from "../../src/types/analytics.js";

/**
 * Raw player entry inside Genius Sports FIBA LiveStats `tm["1"].pl` or `tm["2"].pl`.
 */
export interface RawFibaPlayer {
  pno?: number | string;
  shirtNumber?: number | string;
  name?: string;
  firstName?: string;
  familyName?: string;
  scoreboardName?: string;
  internationalReference?: string | null;
  starter?: number | boolean;
  active?: number | boolean;
  playingPosition?: string;
  sMinutes?: string;
  sPoints?: number;
}

/**
 * Raw shot entry inside Genius Sports FIBA LiveStats `tm["1"].shot` or `tm["2"].shot`.
 */
export interface RawFibaShot {
  id?: string | number;
  actionNumber?: number;
  period?: number;
  per?: number;
  clock?: string;
  pno?: number | string;
  tno?: number | string;
  player?: string;
  actionType?: string;
  subType?: string;
  x?: number;
  y?: number;
  r?: number | boolean;
  success?: number | boolean;
}

/**
 * Raw play-by-play entry inside Genius Sports FIBA LiveStats `pbp`.
 */
export interface RawFibaPbpEvent {
  period?: number;
  clock?: string;
  actionNumber?: number;
  tno?: number | string;
  pno?: number | string;
  actionType?: string;
  subType?: string;
  scoring?: number | boolean;
  s1?: number | string;
  s2?: number | string;
  success?: number | boolean;
  r?: number | boolean;
  x?: number;
  y?: number;
  player?: string;
  scoreboardName?: string;
  qualifier?: string[];
}

/**
 * Raw team object (`tm["1"]` or `tm["2"]`) in Genius Sports FIBA LiveStats `data.json`.
 */
export interface RawFibaTeam {
  name?: string;
  shortName?: string;
  code?: string;
  color?: string;
  score?: number;
  tot_sFieldGoalsMade?: number;
  tot_sFieldGoalsAttempted?: number;
  tot_sTwoPointersMade?: number;
  tot_sTwoPointersAttempted?: number;
  tot_sThreePointersMade?: number;
  tot_sThreePointersAttempted?: number;
  tot_sFreeThrowsMade?: number;
  tot_sFreeThrowsAttempted?: number;
  tot_sReboundsOffensive?: number;
  tot_sReboundsDefensive?: number;
  tot_sTurnovers?: number;
  tot_sPointsInThePaint?: number;
  tot_sPointsFromTurnovers?: number;
  tot_sPointsSecondChance?: number;
  tot_sPointsFastBreak?: number;
  tot_sBenchPoints?: number;
  pl?: Record<string, RawFibaPlayer>;
  shot?: RawFibaShot[];
}

/**
 * Top-level Genius Sports FIBA LiveStats `data.json` structure.
 */
export interface RawFibaData {
  gameId?: string | number;
  matchId?: string | number;
  date?: string;
  localDate?: string;
  utcDate?: string;
  label?: string;
  tm?: Record<string, RawFibaTeam>;
  pbp?: RawFibaPbpEvent[];
}

export interface NormalizedTeamTotals {
  score: number;
  fieldGoalsMade: number;
  fieldGoalsAttempted: number;
  twoPointersMade: number;
  twoPointersAttempted: number;
  threePointersMade: number;
  threePointersAttempted: number;
  freeThrowsMade: number;
  freeThrowsAttempted: number;
  reboundsOffensive: number;
  reboundsDefensive: number;
  turnovers: number;
  pointsInThePaint: number;
  pointsFromTurnovers: number;
  pointsSecondChance: number;
  pointsFastBreak: number;
  benchPoints: number;
}

export interface NormalizedPlayer {
  pno: string;
  meta: PlayerMeta;
  starter: boolean;
}

export interface NormalizedTeam {
  tno: 1 | 2;
  meta: TeamMeta;
  totals: NormalizedTeamTotals;
  playersByPno: Map<string, NormalizedPlayer>;
  shots: RawFibaShot[];
}

export interface NormalizedPbpEvent {
  period: number;
  clock: string;
  clockSeconds: number;
  actionNumber: number;
  tno: 0 | 1 | 2;
  pno: string;
  actionType: string;
  subType: string;
  scoring: boolean;
  s1: number | null;
  s2: number | null;
  success: boolean;
  x: number | null;
  y: number | null;
}

export interface NormalizedFibaGame {
  gameId: string;
  label: string;
  date: string;
  homeTeam: NormalizedTeam;
  awayTeam: NormalizedTeam;
  pbp: NormalizedPbpEvent[];
}

const TEAM_CANONICAL_MAP: Record<
  string,
  { id: string; name: string; shortName: string; color: string }
> = {
  ABRA: {
    id: "ABRA",
    name: "Abra Weavers",
    shortName: "Abra",
    color: "#3b82f6",
  },
  ABR: {
    id: "ABRA",
    name: "Abra Weavers",
    shortName: "Abra",
    color: "#3b82f6",
  },
  "ABRA WEAVERS": {
    id: "ABRA",
    name: "Abra Weavers",
    shortName: "Abra",
    color: "#3b82f6",
  },
  "ABRA SOLID NORTH WEAVERS": {
    id: "ABRA",
    name: "Abra Weavers",
    shortName: "Abra",
    color: "#3b82f6",
  },
  QUE: {
    id: "QUE",
    name: "Quezon Huskers",
    shortName: "Quezon",
    color: "#f59e0b",
  },
  QZN: {
    id: "QUE",
    name: "Quezon Huskers",
    shortName: "Quezon",
    color: "#f59e0b",
  },
  QUEZON: {
    id: "QUE",
    name: "Quezon Huskers",
    shortName: "Quezon",
    color: "#f59e0b",
  },
  "QUEZON HUSKERS": {
    id: "QUE",
    name: "Quezon Huskers",
    shortName: "Quezon",
    color: "#f59e0b",
  },
};

const FALLBACK_COLORS = ["#3b82f6", "#f59e0b", "#10b981", "#ec4899", "#8b5cf6", "#06b6d4"];

function toFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function toBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

function isValidHexColor(value: string | undefined): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

/**
 * Normalizes Genius Sports clock strings ("MM:SS", "M:SS", "PT09M45.00S") into "MM:SS" and seconds.
 */
export function normalizeClock(rawClock: unknown): {
  clock: string;
  seconds: number;
} {
  if (typeof rawClock !== "string") {
    return { clock: "00:00", seconds: 0 };
  }
  const trimmed = rawClock.trim();
  if (trimmed === "") {
    return { clock: "00:00", seconds: 0 };
  }

  const isoMatch = /^PT(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(trimmed);
  if (isoMatch) {
    const mins = Number(isoMatch[1] ?? "0");
    const secs = Math.floor(Number(isoMatch[2] ?? "0"));
    const total = Math.max(0, mins * 60 + secs);
    return {
      clock: formatClock(total),
      seconds: total,
    };
  }

  const colonMatch = /^(\d+):(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (colonMatch) {
    const mins = Number(colonMatch[1] ?? "0");
    const secs = Math.floor(Number(colonMatch[2] ?? "0"));
    const total = Math.max(0, mins * 60 + secs);
    return {
      clock: formatClock(total),
      seconds: total,
    };
  }

  return { clock: "00:00", seconds: 0 };
}

export function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function canonicalizeTeamMeta(rawTeam: RawFibaTeam, tno: 1 | 2): TeamMeta {
  const rawCode = (rawTeam.code ?? "").trim().toUpperCase();
  const rawName = (rawTeam.name ?? "").trim();
  const rawShort = (rawTeam.shortName ?? "").trim();

  const lookupKeys = [rawCode, rawName.toUpperCase(), rawShort.toUpperCase()].filter(
    (k) => k !== "",
  );

  for (const key of lookupKeys) {
    const mapped = TEAM_CANONICAL_MAP[key];
    if (mapped) {
      return {
        id: mapped.id,
        name: rawName || mapped.name,
        shortName: rawShort || mapped.shortName,
        color: isValidHexColor(rawTeam.color) ? rawTeam.color.trim() : mapped.color,
      };
    }
  }

  const fallbackIdSource = rawCode || rawShort || rawName || `TEAM${tno}`;
  const id =
    fallbackIdSource
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "")
      .slice(0, 8) || `TEAM${tno}`;

  const colorIdx =
    id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % FALLBACK_COLORS.length;
  const fallbackColor = FALLBACK_COLORS[colorIdx] ?? "#3b82f6";

  return {
    id,
    name: rawName || rawShort || id,
    shortName: rawShort || rawCode || rawName || id,
    color: isValidHexColor(rawTeam.color) ? rawTeam.color.trim() : fallbackColor,
  };
}

function normalizeFamilyName(rawPlayer: RawFibaPlayer): string {
  const family = (rawPlayer.familyName ?? "").trim();
  if (family !== "") {
    return family.toLowerCase().replace(/[^a-z0-9]+/g, "");
  }
  const fullName = (rawPlayer.name ?? rawPlayer.scoreboardName ?? "").trim();
  if (fullName === "") {
    return "unknown";
  }
  const parts = fullName.split(/\s+/);
  const last = parts[parts.length - 1] ?? fullName;
  return last.toLowerCase().replace(/[^a-z0-9]+/g, "") || "unknown";
}

export function resolvePlayerDisplayName(rawPlayer: RawFibaPlayer, pno: string): string {
  const name = (rawPlayer.name ?? "").trim();
  if (name !== "") {
    return name;
  }
  const first = (rawPlayer.firstName ?? "").trim();
  const family = (rawPlayer.familyName ?? "").trim();
  if (first !== "" || family !== "") {
    return `${first} ${family}`.trim();
  }
  const sb = (rawPlayer.scoreboardName ?? "").trim();
  if (sb !== "") {
    return sb;
  }
  const shirt = String(rawPlayer.shirtNumber ?? "").trim();
  return shirt !== "" ? `#${shirt}` : `Player ${pno}`;
}

/**
 * Generates a persistent cross-game PlayerMeta.id.
 * Uses `internationalReference` when non-empty; otherwise `${teamId}:${shirtNumber}:${normalizedFamilyName}`.
 * Never uses the per-game `pl` dictionary key ("1".."15").
 */
export function buildPersistentPlayerId(canonicalTeamId: string, rawPlayer: RawFibaPlayer): string {
  const intlRef =
    typeof rawPlayer.internationalReference === "string"
      ? rawPlayer.internationalReference.trim()
      : "";
  if (intlRef !== "") {
    return intlRef;
  }
  const shirt = String(rawPlayer.shirtNumber ?? "").trim() || "0";
  const family = normalizeFamilyName(rawPlayer);
  return `${canonicalTeamId}:${shirt}:${family}`;
}

export function normalizeTeamTotals(rawTeam: RawFibaTeam): NormalizedTeamTotals {
  const twoMade = toFiniteNumber(rawTeam.tot_sTwoPointersMade, 0);
  const twoAtt = toFiniteNumber(rawTeam.tot_sTwoPointersAttempted, 0);
  const threeMade = toFiniteNumber(rawTeam.tot_sThreePointersMade, 0);
  const threeAtt = toFiniteNumber(rawTeam.tot_sThreePointersAttempted, 0);

  const fgMade =
    rawTeam.tot_sFieldGoalsMade !== undefined
      ? toFiniteNumber(rawTeam.tot_sFieldGoalsMade, 0)
      : twoMade + threeMade;
  const fgAtt =
    rawTeam.tot_sFieldGoalsAttempted !== undefined
      ? toFiniteNumber(rawTeam.tot_sFieldGoalsAttempted, 0)
      : twoAtt + threeAtt;
  const ftMade = toFiniteNumber(rawTeam.tot_sFreeThrowsMade, 0);

  const computedScore = twoMade * 2 + threeMade * 3 + ftMade;
  const score =
    rawTeam.score !== undefined ? toFiniteNumber(rawTeam.score, computedScore) : computedScore;

  return {
    score,
    fieldGoalsMade: fgMade,
    fieldGoalsAttempted: fgAtt,
    twoPointersMade: twoMade,
    twoPointersAttempted: twoAtt,
    threePointersMade: threeMade,
    threePointersAttempted: threeAtt,
    freeThrowsMade: ftMade,
    freeThrowsAttempted: toFiniteNumber(rawTeam.tot_sFreeThrowsAttempted, 0),
    reboundsOffensive: toFiniteNumber(rawTeam.tot_sReboundsOffensive, 0),
    reboundsDefensive: toFiniteNumber(rawTeam.tot_sReboundsDefensive, 0),
    turnovers: toFiniteNumber(rawTeam.tot_sTurnovers, 0),
    pointsInThePaint: toFiniteNumber(rawTeam.tot_sPointsInThePaint, 0),
    pointsFromTurnovers: toFiniteNumber(rawTeam.tot_sPointsFromTurnovers, 0),
    pointsSecondChance: toFiniteNumber(rawTeam.tot_sPointsSecondChance, 0),
    pointsFastBreak: toFiniteNumber(rawTeam.tot_sPointsFastBreak, 0),
    benchPoints: toFiniteNumber(rawTeam.tot_sBenchPoints, 0),
  };
}

function normalizeTeam(rawTeam: RawFibaTeam | undefined, tno: 1 | 2): NormalizedTeam {
  const safeTeam: RawFibaTeam = rawTeam ?? {};
  const meta = canonicalizeTeamMeta(safeTeam, tno);
  const totals = normalizeTeamTotals(safeTeam);
  const playersByPno = new Map<string, NormalizedPlayer>();

  const plDict = safeTeam.pl ?? {};
  for (const [dictKey, rawPlayer] of Object.entries(plDict)) {
    if (!rawPlayer || typeof rawPlayer !== "object") {
      continue;
    }
    const pno = String(rawPlayer.pno ?? dictKey).trim();
    const jersey = String(rawPlayer.shirtNumber ?? "").trim() || "0";
    const id = buildPersistentPlayerId(meta.id, rawPlayer);
    const name = resolvePlayerDisplayName(rawPlayer, pno);

    playersByPno.set(pno, {
      pno,
      meta: {
        id,
        teamId: meta.id,
        name,
        jersey,
      },
      starter: toBoolean(rawPlayer.starter),
    });
  }

  return {
    tno,
    meta,
    totals,
    playersByPno,
    shots: Array.isArray(safeTeam.shot) ? safeTeam.shot : [],
  };
}

function normalizePbpEvent(raw: RawFibaPbpEvent, idx: number): NormalizedPbpEvent | null {
  const period = toFiniteNumber(raw.period, 0);
  if (period < 1) {
    return null;
  }
  const { clock, seconds } = normalizeClock(raw.clock);
  const rawTno = toFiniteNumber(raw.tno, 0);
  const tno: 0 | 1 | 2 = rawTno === 1 ? 1 : rawTno === 2 ? 2 : 0;

  return {
    period,
    clock,
    clockSeconds: seconds,
    actionNumber: toFiniteNumber(raw.actionNumber, idx + 1),
    tno,
    pno: raw.pno !== undefined && raw.pno !== null ? String(raw.pno).trim() : "",
    actionType: (raw.actionType ?? "").trim().toLowerCase(),
    subType: (raw.subType ?? "").trim().toLowerCase(),
    scoring: toBoolean(raw.scoring),
    s1: toNullableNumber(raw.s1),
    s2: toNullableNumber(raw.s2),
    success: toBoolean(raw.success ?? raw.r),
    x: toNullableNumber(raw.x),
    y: toNullableNumber(raw.y),
  };
}

export function normalizeFibaGame(
  raw: RawFibaData,
  fallbackGameId: string,
  fallbackLabel: string,
): NormalizedFibaGame {
  const tm = raw.tm ?? {};
  const homeTeam = normalizeTeam(tm["1"], 1);
  const awayTeam = normalizeTeam(tm["2"], 2);

  const rawPbp = Array.isArray(raw.pbp) ? raw.pbp : [];
  const pbp: NormalizedPbpEvent[] = [];
  for (let i = 0; i < rawPbp.length; i++) {
    const entry = rawPbp[i];
    if (!entry) {
      continue;
    }
    const normalized = normalizePbpEvent(entry, i);
    if (normalized) {
      pbp.push(normalized);
    }
  }

  const rawDate = raw.localDate ?? raw.date ?? raw.utcDate ?? "";
  const date = typeof rawDate === "string" ? rawDate.slice(0, 10) : "";

  return {
    gameId: String(raw.gameId ?? raw.matchId ?? fallbackGameId),
    label: (raw.label ?? "").trim() || fallbackLabel,
    date,
    homeTeam,
    awayTeam,
    pbp,
  };
}
