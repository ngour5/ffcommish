import { matchupPairs, getMatchupsThroughWeek } from './matchups';
import type { Matchup } from './sleeper';

export interface Streak {
  result: 'W' | 'L';
  length: number;
}

type WeeklyResult = 'W' | 'L' | 'T';

/** Each roster's results for weeks 1..N, oldest first; weeks a roster didn't play are skipped. */
function resultsByRoster(weeklyMatchups: Matchup[][]): Map<number, WeeklyResult[]> {
  const results = new Map<number, WeeklyResult[]>();
  const push = (rosterId: number, result: WeeklyResult) => {
    const existing = results.get(rosterId);
    if (existing) existing.push(result);
    else results.set(rosterId, [result]);
  };

  for (const matchups of weeklyMatchups) {
    for (const [a, b] of matchupPairs(matchups)) {
      if (a.points > b.points) {
        push(a.roster_id, 'W');
        push(b.roster_id, 'L');
      } else if (b.points > a.points) {
        push(b.roster_id, 'W');
        push(a.roster_id, 'L');
      } else {
        push(a.roster_id, 'T');
        push(b.roster_id, 'T');
      }
    }
  }

  return results;
}

/** Trailing run of identical results. A tie ends a streak, so it yields null. */
function trailingStreak(results: WeeklyResult[]): Streak | null {
  const latest = results.at(-1);
  if (latest === undefined || latest === 'T') return null;

  let length = 0;
  for (let i = results.length - 1; i >= 0 && results[i] === latest; i -= 1) {
    length += 1;
  }
  return { result: latest, length };
}

/**
 * Current win/loss streak per roster through the given week. Rosters with no
 * completed games — or whose latest game was a tie — are absent from the map.
 */
export async function buildStreaks(
  leagueId: string,
  throughWeek: number,
): Promise<Map<number, Streak>> {
  if (throughWeek < 1) return new Map();

  const weeklyMatchups = await getMatchupsThroughWeek(leagueId, throughWeek);
  const streaks = new Map<number, Streak>();

  for (const [rosterId, results] of resultsByRoster(weeklyMatchups)) {
    const streak = trailingStreak(results);
    if (streak) streaks.set(rosterId, streak);
  }

  return streaks;
}
