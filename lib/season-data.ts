import {
  getLeagueLosersBracket,
  getLeagueMatchups,
  getLeagueRosters,
  getLeagueUsers,
  getLeagueWinnersBracket,
  getNFLState,
  type BracketGame,
  type LeagueYearEntry,
  type LeagueUser,
  type Matchup,
  type Roster,
} from './sleeper';

export interface SeasonData {
  entry: LeagueYearEntry;
  completedSeason: boolean;
  rosters: Roster[];
  users: LeagueUser[];
  weeklyMatchups: Matchup[][];
  winnersBracket: BracketGame[];
  losersBracket?: BracketGame[];
}

export function ownerIds(roster: Roster): string[] {
  return [...new Set([roster.owner_id, ...(roster.co_owners ?? [])].filter(Boolean))];
}

export function completedWeeksForSeason({
  leagueSeason,
  nflSeason,
  displayWeek,
  maxWeeks = 18,
}: {
  leagueSeason: string;
  nflSeason: string;
  displayWeek: number;
  maxWeeks?: number;
}): number {
  if (leagueSeason < nflSeason) return maxWeeks;
  if (leagueSeason > nflSeason) return 0;
  return Math.min(Math.max(displayWeek - 1, 0), maxWeeks);
}

export async function loadSeasonData(
  entry: LeagueYearEntry,
  currentNFLSeason: string,
  displayWeek: number,
  includeLosersBracket = false,
): Promise<SeasonData> {
  const options = entry.season < currentNFLSeason ? { revalidate: 86400 } : undefined;
  const completedWeeks = completedWeeksForSeason({
    leagueSeason: entry.season,
    nflSeason: currentNFLSeason,
    displayWeek,
  });
  const playoffWeekStart = entry.playoffWeekStart ?? 15;
  const [rosters, users, winnersBracket, losersBracket, weeklyMatchups] = await Promise.all([
    getLeagueRosters(entry.leagueId, options),
    getLeagueUsers(entry.leagueId, options),
    completedWeeks >= playoffWeekStart
      ? getLeagueWinnersBracket(entry.leagueId, options)
      : Promise.resolve<BracketGame[]>([]),
    includeLosersBracket && completedWeeks >= playoffWeekStart
      ? getLeagueLosersBracket(entry.leagueId, options).catch((error: unknown) => {
          console.error('Failed to load consolation bracket', entry.leagueId, error);
          return undefined;
        })
      : undefined,
    Promise.all(Array.from({ length: completedWeeks }, (_, index) =>
      getLeagueMatchups(entry.leagueId, index + 1, options),
    )),
  ]);

  return {
    entry,
    completedSeason: entry.season < currentNFLSeason,
    rosters,
    users,
    weeklyMatchups,
    winnersBracket,
    ...(losersBracket ? { losersBracket } : {}),
  };
}

export async function loadSeasonHistory(entries: LeagueYearEntry[], includeLosersBracket = false): Promise<SeasonData[]> {
  const nflState = await getNFLState();
  return Promise.all(entries.map((entry) =>
    loadSeasonData(entry, nflState.season, nflState.display_week, includeLosersBracket),
  ));
}
