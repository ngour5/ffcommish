import { getLeagueMatchups, type Matchup } from './sleeper';

/**
 * Pair up a week's matchups by matchup_id. Rosters on a bye or unscheduled
 * (matchup_id 0) are dropped rather than paired.
 *
 * Scores are required by default, which excludes weeks that haven't been
 * played. Pass `requireScores: false` to pair an upcoming week's schedule,
 * where Sleeper may report no points at all.
 */
export function matchupPairs(
  matchups: Matchup[],
  { requireScores = true }: { requireScores?: boolean } = {},
): [Matchup, Matchup][] {
  const byMatchupId = new Map<number, Matchup[]>();
  for (const m of matchups) {
    if (typeof m.matchup_id !== 'number' || m.matchup_id === 0) continue;
    if (requireScores && !Number.isFinite(m.points)) continue;
    const bucket = byMatchupId.get(m.matchup_id);
    if (bucket) bucket.push(m);
    else byMatchupId.set(m.matchup_id, [m]);
  }
  return [...byMatchupId.values()].filter(
    (group): group is [Matchup, Matchup] => group.length === 2,
  );
}

/** Matchups for weeks 1..throughWeek, indexed by week - 1. A failed week yields []. */
export function getMatchupsThroughWeek(
  leagueId: string,
  throughWeek: number,
): Promise<Matchup[][]> {
  return Promise.all(
    Array.from({ length: Math.max(throughWeek, 0) }, (_, index) =>
      getLeagueMatchups(leagueId, index + 1).catch((): Matchup[] => []),
    ),
  );
}
