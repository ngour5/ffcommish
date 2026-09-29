import {
  getLeagueMatchups,
  getLeagueLosersBracket,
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
  losersBracket: BracketGame[];
}

export type MatchupStage = 'regular' | 'playoffs' | 'championship' | 'consolation';
export type MatchupStageFilter = 'all' | MatchupStage;

function rosterPairKey(firstRosterId: number, secondRosterId: number): string {
  return firstRosterId < secondRosterId
    ? `${firstRosterId}:${secondRosterId}`
    : `${secondRosterId}:${firstRosterId}`;
}

function gamesByRosterPair(bracket: BracketGame[]): Map<string, BracketGame> {
  const gamesById = new Map(bracket.map((game) => [game.m, game]));
  const resolveRosterId = (slot: BracketGame['t1']): number | null => {
    if (typeof slot === 'number') return slot;
    const source = gamesById.get('w' in slot ? slot.w : slot.l);
    const rosterId = 'w' in slot ? source?.w : source?.l;
    return typeof rosterId === 'number' ? rosterId : null;
  };
  const pairs = new Map<string, BracketGame>();
  for (const game of bracket) {
    const firstRosterId = resolveRosterId(game.t1);
    const secondRosterId = resolveRosterId(game.t2);
    if (firstRosterId === null || secondRosterId === null) continue;
    pairs.set(rosterPairKey(firstRosterId, secondRosterId), game);
  }
  return pairs;
}

export function matchupStageFor({
  season,
  week,
  firstRosterId,
  secondRosterId,
}: {
  season: SeasonData;
  week: number;
  firstRosterId: number;
  secondRosterId: number;
}): MatchupStage {
  if (week < (season.entry.playoffWeekStart ?? 15)) return 'regular';

  const key = rosterPairKey(firstRosterId, secondRosterId);
  const winnerGame = gamesByRosterPair(season.winnersBracket).get(key);
  if (winnerGame) return winnerGame.p === 1 ? 'championship' : 'playoffs';
  if (gamesByRosterPair(season.losersBracket).has(key)) return 'consolation';
  return 'playoffs';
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
  { includeLosersBracket = false }: { includeLosersBracket?: boolean } = {},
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
      ? getLeagueLosersBracket(entry.leagueId, options)
      : Promise.resolve<BracketGame[]>([]),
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
    losersBracket,
  };
}

export async function loadSeasonHistory(
  entries: LeagueYearEntry[],
  options?: { includeLosersBracket?: boolean },
): Promise<SeasonData[]> {
  const nflState = await getNFLState();
  return Promise.all(entries.map((entry) =>
    loadSeasonData(entry, nflState.season, nflState.display_week, options),
  ));
}
