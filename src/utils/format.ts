import type { ShotEvent, ShotZone, ZoneSummary } from "../types/analytics";

export interface ShotZoneMeta {
  zone: ShotZone;
  label: string;
  shortLabel: string;
}

export const SHOT_ZONE_ORDER: readonly ShotZoneMeta[] = [
  { zone: "rim", label: "Restricted Area", shortLabel: "Rim" },
  { zone: "paint_non_ra", label: "Paint (Non-RA)", shortLabel: "Paint" },
  { zone: "mid_range", label: "Mid-Range", shortLabel: "Mid" },
  { zone: "corner_3", label: "Corner 3", shortLabel: "Corner 3" },
  { zone: "above_break_3", label: "Above Break 3", shortLabel: "ATB 3" },
] as const;

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

export function formatPct(ratio: number, decimals = 1): string {
  if (!Number.isFinite(ratio)) {
    return "—";
  }
  return `${(ratio * 100).toFixed(decimals)}%`;
}

export function formatSignedPctDiff(diffRatio: number, decimals = 1): string {
  if (!Number.isFinite(diffRatio)) {
    return "—";
  }
  const pct = diffRatio * 100;
  const rounded = Number(pct.toFixed(decimals));
  if (rounded > 0) {
    return `+${pct.toFixed(decimals)}%`;
  }
  if (rounded < 0) {
    return `${pct.toFixed(decimals)}%`;
  }
  return `0.${"0".repeat(decimals)}%`;
}

export function formatRating(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  return value.toFixed(decimals);
}

export function formatSignedInt(value: number): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const rounded = Math.round(value);
  if (rounded > 0) {
    return `+${rounded}`;
  }
  return `${rounded}`;
}

export function formatMinutes(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "0:00";
  }
  const totalSeconds = Math.round(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatPps(value: number): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  return value.toFixed(2);
}

export function formatPeriodLabel(period: number): string {
  if (period <= 4) {
    return `Q${period}`;
  }
  const otNum = period - 4;
  return otNum === 1 ? "OT" : `OT${otNum}`;
}

export function formatElapsedClock(elapsedSeconds: number): string {
  const clamped = Math.max(0, Math.round(elapsedSeconds));
  if (clamped <= 2400) {
    const period = Math.min(4, Math.floor(clamped / 600) + 1);
    const remaining = period * 600 - clamped;
    return `${formatPeriodLabel(period)} ${formatMinutes(remaining)}`;
  }
  const otElapsed = clamped - 2400;
  const otIndex = Math.floor(otElapsed / 300) + 1;
  const remaining = otIndex * 300 - otElapsed;
  return `${formatPeriodLabel(4 + otIndex)} ${formatMinutes(remaining)}`;
}

export function computeZoneSummaries(shots: readonly ShotEvent[]): ZoneSummary[] {
  const counts: Record<ShotZone, { fga: number; fgm: number; points: number }> = {
    rim: { fga: 0, fgm: 0, points: 0 },
    paint_non_ra: { fga: 0, fgm: 0, points: 0 },
    mid_range: { fga: 0, fgm: 0, points: 0 },
    corner_3: { fga: 0, fgm: 0, points: 0 },
    above_break_3: { fga: 0, fgm: 0, points: 0 },
  };

  for (const shot of shots) {
    const bucket = counts[shot.zone];
    bucket.fga += 1;
    if (shot.made) {
      bucket.fgm += 1;
      bucket.points += shot.value;
    }
  }

  const totalFga = shots.length;

  return SHOT_ZONE_ORDER.map(({ zone }) => {
    const bucket = counts[zone];
    const fgPct = bucket.fga > 0 ? bucket.fgm / bucket.fga : 0;
    const freqPct = totalFga > 0 ? bucket.fga / totalFga : 0;
    const pps = bucket.fga > 0 ? bucket.points / bucket.fga : 0;
    return {
      zone,
      fga: bucket.fga,
      fgm: bucket.fgm,
      fgPct,
      freqPct,
      pps,
    };
  });
}

export function getZoneLabel(zone: ShotZone): string {
  return SHOT_ZONE_ORDER.find((item) => item.zone === zone)?.label ?? zone;
}

export function sanitizeCssColor(color: string, fallback: string): string {
  const trimmed = color.trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return trimmed;
  }
  if (/^(rgb|hsl|oklch|oklab)\([^;{}]+\)$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}
