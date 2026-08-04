import { getUserLeagues, getLeagueUsers, getNFLState } from './sleeper';

export interface LeagueWithFlag {
  league_id: string;
  name: string;
  season: string;
  total_rosters: number;
  status: string;
  avatar: string | null;
  isCommissioner: boolean;
}

export async function getLeaguesForSleeperUser(sleeperUserId: string): Promise<LeagueWithFlag[]> {
  const nflState = await getNFLState();
  const leagues = await getUserLeagues(sleeperUserId, nflState.season);
  const leagueUsersAll = await Promise.all(leagues.map((l) => getLeagueUsers(l.league_id)));

  const withFlag: LeagueWithFlag[] = leagues.map((league, i) => ({
    league_id: league.league_id,
    name: league.name,
    season: league.season,
    total_rosters: league.total_rosters,
    status: league.status,
    avatar: league.avatar,
    isCommissioner: leagueUsersAll[i].some(
      (u) => u.user_id === sleeperUserId && u.is_owner === true
    ),
  }));

  withFlag.sort((a, b) => (b.isCommissioner ? 1 : 0) - (a.isCommissioner ? 1 : 0));
  return withFlag;
}
