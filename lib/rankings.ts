import { getRankings } from './rankings-store';
import { buildStreaks, type Streak } from './streaks';
import { getTeamIdentities, type TeamIdentity } from './team-identity';

export interface TeamRankingEntry {
  rosterId: number;
  rank: number;
  previousRank: number | null;
  teamName: string;
  owners: string[];
  ownerName: string;
  record: string;
  score: number;
  description: string;
  streak: Streak | null;
}

export async function buildRankingEntries(
  leagueId: string,
  week: number,
): Promise<TeamRankingEntry[]> {
  // A week's ranking reflects results through the prior week, so the streak does too.
  const [current, previous, streaks, identities] = await Promise.all([
    getRankings(leagueId, week),
    getRankings(leagueId, week - 1),
    buildStreaks(leagueId, week - 1),
    // Names and owners come from Sleeper, not the saved row — see team-identity.ts.
    // If Sleeper is unreachable, fall through to the stored copy rather than
    // failing the whole page.
    getTeamIdentities(leagueId).catch((): Map<number, TeamIdentity> => new Map()),
  ]);
  if (!current) return [];

  const prevRankMap = new Map<number, number>();
  if (previous) {
    for (const t of previous.teams) prevRankMap.set(t.rosterId, t.rank);
  }

  return current.teams
    .map((t) => {
      const live = identities.get(t.rosterId);
      const stored = t.owners && t.owners.length > 0 ? t.owners : null;
      const owners = live?.owners ?? stored ?? [`Roster ${t.rosterId}`];
      const ownerName = owners.join(' & ');
      return {
        rosterId: t.rosterId,
        rank: t.rank,
        previousRank: previous ? (prevRankMap.get(t.rosterId) ?? null) : null,
        teamName: live?.teamName ?? t.teamName ?? ownerName,
        owners,
        ownerName,
        record: t.record ?? '—',
        score: t.score ?? 0,
        description: t.description,
        streak: streaks.get(t.rosterId) ?? null,
      };
    })
    .sort((a, b) => a.rank - b.rank);
}
