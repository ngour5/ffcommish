import { getLeague, getLeagueUsers } from './sleeper';

export interface LeagueWithFlag {
  league_id: string;
  name: string;
  season: string;
  total_rosters: number;
  status: string;
  avatar: string | null;
  isCommissioner: boolean;
}

export async function getLeagueWithFlag(
  leagueId: string,
  sleeperUserId: string | null
): Promise<LeagueWithFlag | null> {
  try {
    const league = await getLeague(leagueId);
    if (!league) return null;
    let isCommissioner = false;
    if (sleeperUserId) {
      const users = await getLeagueUsers(leagueId);
      isCommissioner = users.some((u) => u.user_id === sleeperUserId && u.is_owner === true);
    }
    return {
      league_id: league.league_id,
      name: league.name,
      season: league.season,
      total_rosters: league.total_rosters,
      status: league.status,
      avatar: league.avatar,
      isCommissioner,
    };
  } catch {
    return null;
  }
}

export async function getLeaguesByIds(
  leagueIds: string[],
  sleeperUserId: string | null
): Promise<LeagueWithFlag[]> {
  const results = await Promise.all(leagueIds.map((id) => getLeagueWithFlag(id, sleeperUserId)));
  return results.filter((l): l is LeagueWithFlag => l !== null);
}
