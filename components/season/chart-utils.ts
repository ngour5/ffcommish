import type { SeasonGraphData, SeasonStats } from '@/lib/season-graph-stats';

/** One color per team, assigned by roster order so a team keeps its color across views. */
const TEAM_COLORS = [
  '#60a5fa', '#fb923c', '#4ade80', '#fbbf24', '#f472b6', '#a78bfa',
  '#f87171', '#2dd4bf', '#e879f9', '#38bdf8', '#a3e635', '#e7e5e4',
];

export function teamColor(team: number): string {
  return team < TEAM_COLORS.length ? TEAM_COLORS[team] : `hsl(${(team * 47) % 360} 70% 65%)`;
}

export type Mode = 'seed' | 'wins' | 'points';
export type PointsView = 'vs' | 'total' | 'week' | 'against';
export type Metric = 'seed' | 'wins' | PointsView;

export interface MetricDef {
  value: (team: number, week: number) => number;
  format: (value: number) => string;
}

const signed = (v: number, digits: number) =>
  `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;

export function metricDefs(data: SeasonGraphData, stats: SeasonStats): Record<Metric, MetricDef> {
  return {
    seed: { value: (t, k) => stats.seed[t][k], format: (v) => `#${v}` },
    wins: { value: (t, k) => stats.winValue[t][k], format: (v) => String(v) },
    vs: { value: (t, k) => stats.pointsFor[t][k] - stats.averagePointsFor[k], format: (v) => signed(v, 1) },
    total: { value: (t, k) => stats.pointsFor[t][k], format: (v) => v.toFixed(1) },
    week: { value: (t, k) => data.scores[k][t], format: (v) => v.toFixed(1) },
    against: { value: (t, k) => stats.pointsAgainst[t][k], format: (v) => v.toFixed(1) },
  };
}

/** Y-axis range for a metric across the whole season, so lines don't rescale while scrubbing. */
export function metricDomain(metric: Metric, def: MetricDef, stats: SeasonStats): [number, number] {
  if (metric === 'seed') return [1, stats.teamCount];
  if (metric === 'wins') {
    // Full scale is "won every game", which doubles in leagues with a median game.
    const games = stats.wins.map((_, t) =>
      (stats.wins[t].at(-1) ?? 0) + (stats.losses[t].at(-1) ?? 0) + (stats.ties[t].at(-1) ?? 0));
    return [0, Math.max(...games, 1)];
  }
  let lo = Infinity, hi = -Infinity;
  for (let t = 0; t < stats.teamCount; t++) {
    for (let k = 0; k < stats.weeks; k++) {
      const v = def.value(t, k);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  if (metric === 'vs') {
    const m = Math.max(Math.abs(lo), Math.abs(hi), 1) * 1.08;
    return [-m, m];
  }
  if (metric === 'total' || metric === 'against') return [0, hi * 1.04 || 1];
  return [Math.floor(lo / 10) * 10 - 5, Math.ceil(hi / 10) * 10 + 5];
}

/**
 * Round-number axis ticks between lo and hi, at most about `count` of them.
 * `integer` keeps every tick a whole number (no 2.5 steps), for counts like wins.
 */
export function niceTicks(lo: number, hi: number, count: number, integer = false): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const magnitude = 10 ** Math.floor(Math.log10(span / count));
  const multiples = integer ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  const step = Math.max(
    multiples.map((m) => m * magnitude).find((s) => span / s <= count) ?? magnitude * 10,
    integer ? 1 : 0,
  );
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(+v.toFixed(6));
  return ticks;
}

export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function initials(name: string): string {
  return name
    .replace(/[^A-Za-z ]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/** SVG path through the points, skipping none. */
export function linePath(values: number[], x: (i: number) => number, y: (v: number) => number): string {
  return values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
}
