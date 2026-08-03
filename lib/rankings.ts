import { getRankings } from './local-storage';
import { mockRosters, mockUsers, mockMatchups } from './mock-data';
import { getLeagueRosters, getLeagueUsers, getLeagueMatchups } from './sleeper';
import type { Roster, LeagueUser, Matchup } from './sleeper';
import type { TeamNotes } from './writers-notes';

export interface TeamRankingEntry {
  rosterId: number;
  rank: number;
  previousRank: number | null;
  ownerName: string;
  record: string;
  score: number;
  description: string;
  teamNotes: TeamNotes | null;
}

export async function buildRankingEntries(
  leagueId: string,
  week: number,
  useMock: boolean,
  notesByRosterId?: Map<number, TeamNotes>,
): Promise<TeamRankingEntry[]> {
  const current = getRankings(leagueId, week);
  if (!current) return [];

  const previous = getRankings(leagueId, week - 1);

  let rosters: Roster[];
  let users: LeagueUser[];
  let matchups: Matchup[];

  if (useMock) {
    rosters = mockRosters;
    users = mockUsers;
    matchups = mockMatchups[week - 1] ?? [];
  } else {
    [rosters, users, matchups] = await Promise.all([
      getLeagueRosters(leagueId),
      getLeagueUsers(leagueId),
      getLeagueMatchups(leagueId, week - 1),
    ]);
  }

  const userMap = new Map<string, string>();
  for (const u of users) {
    userMap.set(u.user_id, u.display_name);
  }

  const ownerMap = new Map<number, string>();
  for (const r of rosters) {
    ownerMap.set(r.roster_id, userMap.get(r.owner_id) ?? `Roster ${r.roster_id}`);
  }

  const recordMap = new Map<number, string>();
  for (const r of rosters) {
    recordMap.set(r.roster_id, `${r.settings.wins}-${r.settings.losses}`);
  }

  const scoreMap = new Map<number, number>();
  for (const m of matchups) {
    scoreMap.set(m.roster_id, m.points);
  }

  const prevRankMap = new Map<number, number>();
  if (previous) {
    for (const t of previous.teams) {
      prevRankMap.set(t.rosterId, t.rank);
    }
  }

  const entries: TeamRankingEntry[] = current.teams.map((t) => ({
    rosterId: t.rosterId,
    rank: t.rank,
    previousRank: previous ? (prevRankMap.get(t.rosterId) ?? null) : null,
    ownerName: t.ownerName ?? ownerMap.get(t.rosterId) ?? `Roster ${t.rosterId}`,
    record: t.record ?? recordMap.get(t.rosterId) ?? '—',
    score: t.score ?? scoreMap.get(t.rosterId) ?? 0,
    description: t.description,
    teamNotes: notesByRosterId?.get(t.rosterId) ?? null,
  }));

  entries.sort((a, b) => a.rank - b.rank);

  return entries;
}
