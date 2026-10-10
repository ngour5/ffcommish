/**
 * Weekly player projections from Sleeper.
 *
 * ⚠️ This hits an UNDOCUMENTED Sleeper endpoint (note: not under `/v1`, unlike
 * everything in `sleeper.ts`). Sleeper can change or remove it without notice,
 * so every function here degrades to "no projections" rather than throwing —
 * callers are expected to have a fallback. Known quirks, verified 2026-10-10:
 *
 * - `/v1/projections/nfl/{season}/{week}` looks like the obvious endpoint but
 *   returns ~7,600 players with empty stat objects. Use this path instead.
 * - `position[]` is required; omitting it 400s.
 * - Only players with a game that week come back with real stats, so a starter
 *   on bye is simply absent — he contributes 0 and is counted as unprojected.
 * - Rows are single-source (`company: "rotowire"`), one per player.
 */

const PROJECTIONS_URL = 'https://api.sleeper.app/projections/nfl';
const PROJECTION_POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
const REVALIDATE_SECONDS = 3600;

export interface PlayerProjection {
  playerId: string;
  points: number;
  /** Opponent team abbreviation, or null when Sleeper reports no game. */
  opponent: string | null;
}

interface ProjectionRow {
  player_id?: unknown;
  stats?: unknown;
  opponent?: unknown;
}

/**
 * Score a projected stat line with a league's own scoring settings. Sleeper
 * uses the same stat keys in `scoring_settings` and in projections, so this
 * handles custom scoring; keys the projection source doesn't cover contribute
 * nothing. Falls back to Sleeper's precomputed half-PPR/PPR/standard total
 * when a league exposes no usable scoring settings.
 */
function scoreStatLine(
  stats: Record<string, unknown>,
  scoringSettings: Record<string, number> | undefined,
): number | null {
  let total = 0;
  let matched = 0;

  if (scoringSettings) {
    for (const [key, value] of Object.entries(stats)) {
      const weight = scoringSettings[key];
      if (typeof weight !== 'number' || typeof value !== 'number') continue;
      if (!Number.isFinite(weight) || !Number.isFinite(value)) continue;
      total += weight * value;
      matched += 1;
    }
  }

  if (matched > 0) return total;

  for (const key of ['pts_half_ppr', 'pts_ppr', 'pts_std'] as const) {
    const precomputed = stats[key];
    if (typeof precomputed === 'number' && Number.isFinite(precomputed)) return precomputed;
  }

  return null;
}

/**
 * Projected points per player for one week, keyed by Sleeper player id.
 * Returns an empty map if the endpoint is unavailable or shaped unexpectedly.
 */
export async function getWeeklyProjections(
  season: string,
  week: number,
  scoringSettings?: Record<string, number>,
): Promise<Map<string, PlayerProjection>> {
  const projections = new Map<string, PlayerProjection>();
  if (week < 1) return projections;

  const params = new URLSearchParams({ season_type: 'regular', order_by: 'ppr' });
  for (const position of PROJECTION_POSITIONS) params.append('position[]', position);

  let rows: unknown;
  try {
    const res = await fetch(`${PROJECTIONS_URL}/${season}/${week}?${params}`, {
      next: { revalidate: REVALIDATE_SECONDS },
    });
    if (!res.ok) return projections;
    rows = await res.json();
  } catch {
    return projections;
  }

  if (!Array.isArray(rows)) return projections;

  for (const row of rows as ProjectionRow[]) {
    if (typeof row?.player_id !== 'string') continue;
    if (typeof row.stats !== 'object' || row.stats === null) continue;

    const points = scoreStatLine(row.stats as Record<string, unknown>, scoringSettings);
    if (points === null) continue;

    projections.set(row.player_id, {
      playerId: row.player_id,
      points,
      opponent: typeof row.opponent === 'string' ? row.opponent : null,
    });
  }

  return projections;
}
