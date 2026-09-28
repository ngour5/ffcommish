import {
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

export type CareerStage = 'regular' | 'playoffs';
export type CareerCategory = 'Winning' | 'Scoring' | 'Playoffs' | 'Hardware' | 'Luck & Schedule';
export type CareerValueFormat = 'count' | 'percentage' | 'points' | 'wins';

export interface CareerRecordRow {
  managerId: string;
  managerName: string;
  value: number;
}

export interface CareerRecord {
  id: string;
  category: CareerCategory;
  stage: CareerStage;
  title: string;
  description: string;
  format: CareerValueFormat;
  rows: CareerRecordRow[];
}

export interface CareerManagerOption {
  id: string;
  name: string;
}

interface CareerPageData {
  records: CareerRecord[];
  managers: CareerManagerOption[];
  seasons: string[];
}

interface MutableManagerStats {
  id: string;
  name: string;
  activeSeasons: Set<string>;
  regularWeeks: number;
  wins: number;
  losses: number;
  ties: number;
  regularPoints: number;
  allPlayWins: number;
  allPlayLosses: number;
  allPlayTies: number;
  allPlayComparisons: number;
  medianWins: number;
  medianLosses: number;
  medianTies: number;
  medianGames: number;
  topHalfWeeks: number;
  highScoreWeeks: number;
  blowoutWins: number;
  narrowWins: number;
  playoffWins: number;
  playoffLosses: number;
  playoffPoints: number;
  playoffAppearanceSeasons: Set<string>;
  championshipAppearanceSeasons: Set<string>;
  championships: number;
  regularSeasonTitles: number;
  pointsTitles: number;
  allPlayTitles: number;
  scheduleLuck: number;
  opponentPoints: number;
  opponentGames: number;
}

interface SeasonTeamStats {
  rosterId: number;
  managerIds: string[];
  wins: number;
  losses: number;
  ties: number;
  points: number;
  allPlayWins: number;
  allPlayTies: number;
  allPlayComparisons: number;
}

interface SeasonData {
  entry: LeagueYearEntry;
  rosters: Roster[];
  users: LeagueUser[];
  weeklyMatchups: Matchup[][];
  winnersBracket: BracketGame[];
}

type MetricSpec = Pick<CareerRecord, 'id' | 'category' | 'stage' | 'title' | 'description' | 'format'> & {
  direction: 'high' | 'low';
  read: (manager: MutableManagerStats) => number | null;
};

function emptyManager(id: string, name: string): MutableManagerStats {
  return {
    id,
    name,
    activeSeasons: new Set(),
    regularWeeks: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    regularPoints: 0,
    allPlayWins: 0,
    allPlayLosses: 0,
    allPlayTies: 0,
    allPlayComparisons: 0,
    medianWins: 0,
    medianLosses: 0,
    medianTies: 0,
    medianGames: 0,
    topHalfWeeks: 0,
    highScoreWeeks: 0,
    blowoutWins: 0,
    narrowWins: 0,
    playoffWins: 0,
    playoffLosses: 0,
    playoffPoints: 0,
    playoffAppearanceSeasons: new Set(),
    championshipAppearanceSeasons: new Set(),
    championships: 0,
    regularSeasonTitles: 0,
    pointsTitles: 0,
    allPlayTitles: 0,
    scheduleLuck: 0,
    opponentPoints: 0,
    opponentGames: 0,
  };
}

function managerStatsFor(
  managers: Map<string, MutableManagerStats>,
  managerId: string,
  name: string,
): MutableManagerStats {
  const existing = managers.get(managerId);
  if (existing) {
    existing.name = name;
    return existing;
  }

  const created = emptyManager(managerId, name);
  managers.set(managerId, created);
  return created;
}

function ownerIds(roster: Roster): string[] {
  return [...new Set([roster.owner_id, ...(roster.co_owners ?? [])])];
}

function rosterPairKey(first: number, second: number): string {
  return first < second ? `${first}:${second}` : `${second}:${first}`;
}

function completedWeeksForSeason({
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

function matchupGroups(matchups: Matchup[]): Matchup[][] {
  const byId = new Map<number, Matchup[]>();
  for (const row of matchups) {
    if (row.matchup_id === 0) continue;
    const group = byId.get(row.matchup_id) ?? [];
    group.push(row);
    byId.set(row.matchup_id, group);
  }
  return [...byId.values()].filter((group) => group.length === 2);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function activeLeagueManagers(season: SeasonData): Map<number, string[]> {
  const rostersById = new Map(season.rosters.map((roster) => [roster.roster_id, ownerIds(roster)]));
  return rostersById;
}

function addToManagers(
  managers: Map<string, MutableManagerStats>,
  managerIds: string[],
  names: Map<string, string>,
  update: (manager: MutableManagerStats) => void,
): void {
  for (const managerId of managerIds) {
    update(managerStatsFor(managers, managerId, names.get(managerId) ?? managerId));
  }
}

function resolveSlot(
  slot: BracketGame['t1'],
  gamesById: Map<number, BracketGame>,
): number | null {
  if (typeof slot === 'number') return slot;
  const source = gamesById.get('w' in slot ? slot.w : slot.l);
  return source?.['w' in slot ? 'w' : 'l'] ?? null;
}

function processRegularSeason(
  season: SeasonData,
  playoffWeekStart: number,
  managers: Map<string, MutableManagerStats>,
  names: Map<string, string>,
): void {
  const ownersByRosterId = activeLeagueManagers(season);
  const seasonTeams = new Map<number, SeasonTeamStats>();
  const regularWeekCount = Math.min(season.weeklyMatchups.length, playoffWeekStart - 1);

  for (const [weekIndex, matchups] of season.weeklyMatchups.entries()) {
    const weekNumber = weekIndex + 1;
    if (weekNumber >= playoffWeekStart) continue;

    const teams = matchups.map((row) => ({ row, managerIds: ownersByRosterId.get(row.roster_id) ?? [] }));
    const scores = teams.map(({ row }) => row.points);
    const weekMedian = median(scores);
    const topHalfCutoff = Math.ceil(teams.length / 2);
    const highestScore = Math.max(...scores);
    const comparisonCounts = new Map<number, { wins: number; losses: number; ties: number }>();
    for (const { row } of teams) comparisonCounts.set(row.roster_id, { wins: 0, losses: 0, ties: 0 });

    for (let firstIndex = 0; firstIndex < teams.length; firstIndex += 1) {
      const first = teams[firstIndex];
      for (let secondIndex = firstIndex + 1; secondIndex < teams.length; secondIndex += 1) {
        const second = teams[secondIndex];
        const firstCount = comparisonCounts.get(first.row.roster_id)!;
        const secondCount = comparisonCounts.get(second.row.roster_id)!;
        if (first.row.points > second.row.points) {
          firstCount.wins += 1;
          secondCount.losses += 1;
        } else if (first.row.points < second.row.points) {
          firstCount.losses += 1;
          secondCount.wins += 1;
        } else {
          firstCount.ties += 1;
          secondCount.ties += 1;
        }
      }
    }

    for (const { row, managerIds } of teams) {
      const managerRows = managerIds.map((managerId) => managerStatsFor(
        managers,
        managerId,
        names.get(managerId) ?? managerId,
      ));
      const ownSeason = seasonTeams.get(row.roster_id) ?? {
        rosterId: row.roster_id,
        managerIds,
        wins: 0,
        losses: 0,
        ties: 0,
        points: 0,
        allPlayWins: 0,
        allPlayTies: 0,
        allPlayComparisons: 0,
      };
      const allPlay = comparisonCounts.get(row.roster_id)!;
      const rankedPosition = 1 + scores.filter((score) => score > row.points).length;
      ownSeason.points += row.points;
      ownSeason.allPlayWins += allPlay.wins;
      ownSeason.allPlayTies += allPlay.ties;
      ownSeason.allPlayComparisons += teams.length - 1;
      seasonTeams.set(row.roster_id, ownSeason);

      for (const manager of managerRows) {
        manager.activeSeasons.add(season.entry.season);
        manager.regularWeeks += 1;
        manager.regularPoints += row.points;
        manager.allPlayWins += allPlay.wins;
        manager.allPlayLosses += allPlay.losses;
        manager.allPlayTies += allPlay.ties;
        manager.allPlayComparisons += teams.length - 1;
        manager.medianGames += 1;
        if (row.points > weekMedian) manager.medianWins += 1;
        else if (row.points < weekMedian) manager.medianLosses += 1;
        else manager.medianTies += 1;
        if (rankedPosition <= topHalfCutoff) manager.topHalfWeeks += 1;
        if (row.points === highestScore) manager.highScoreWeeks += 1;
      }
    }

    for (const [first, second] of matchupGroups(matchups)) {
      const firstManagers = ownersByRosterId.get(first.roster_id) ?? [];
      const secondManagers = ownersByRosterId.get(second.roster_id) ?? [];
      const firstTeam = seasonTeams.get(first.roster_id)!;
      const secondTeam = seasonTeams.get(second.roster_id)!;
      const firstAllPlay = comparisonCounts.get(first.roster_id)!;
      const secondAllPlay = comparisonCounts.get(second.roster_id)!;
      if (first.points > second.points) {
        firstTeam.wins += 1;
        secondTeam.losses += 1;
        addToManagers(managers, firstManagers, names, (manager) => { manager.wins += 1; });
        addToManagers(managers, secondManagers, names, (manager) => { manager.losses += 1; });
        if (first.points - second.points >= 30) {
          addToManagers(managers, firstManagers, names, (manager) => { manager.blowoutWins += 1; });
        }
        if (first.points - second.points <= 5) {
          addToManagers(managers, firstManagers, names, (manager) => { manager.narrowWins += 1; });
        }
      } else if (first.points < second.points) {
        firstTeam.losses += 1;
        secondTeam.wins += 1;
        addToManagers(managers, firstManagers, names, (manager) => { manager.losses += 1; });
        addToManagers(managers, secondManagers, names, (manager) => { manager.wins += 1; });
        if (second.points - first.points >= 30) {
          addToManagers(managers, secondManagers, names, (manager) => { manager.blowoutWins += 1; });
        }
        if (second.points - first.points <= 5) {
          addToManagers(managers, secondManagers, names, (manager) => { manager.narrowWins += 1; });
        }
      } else {
        firstTeam.ties += 1;
        secondTeam.ties += 1;
        addToManagers(managers, firstManagers, names, (manager) => { manager.ties += 1; });
        addToManagers(managers, secondManagers, names, (manager) => { manager.ties += 1; });
      }

      addToManagers(managers, firstManagers, names, (manager) => {
        manager.opponentPoints += second.points;
        manager.opponentGames += 1;
      });
      addToManagers(managers, secondManagers, names, (manager) => {
        manager.opponentPoints += first.points;
        manager.opponentGames += 1;
      });
      const firstActualWins = first.points > second.points ? 1 : first.points === second.points ? 0.5 : 0;
      const secondActualWins = second.points > first.points ? 1 : second.points === first.points ? 0.5 : 0;
      const firstExpectedWins = (firstAllPlay.wins + firstAllPlay.ties / 2) / (teams.length - 1);
      const secondExpectedWins = (secondAllPlay.wins + secondAllPlay.ties / 2) / (teams.length - 1);
      addToManagers(managers, firstManagers, names, (manager) => {
        manager.scheduleLuck += firstActualWins - firstExpectedWins;
      });
      addToManagers(managers, secondManagers, names, (manager) => {
        manager.scheduleLuck += secondActualWins - secondExpectedWins;
      });
    }
  }

  const regularSeasonComplete = regularWeekCount === playoffWeekStart - 1;
  if (!regularSeasonComplete) return;

  const completedTeams = [...seasonTeams.values()].filter((team) => team.allPlayComparisons > 0);
  if (completedTeams.length === 0) return;
  const bestRecord = Math.max(...completedTeams.map((team) => (team.wins + team.ties / 2) / (team.wins + team.losses + team.ties)));
  const bestRecordPoints = Math.max(...completedTeams
    .filter((team) => (team.wins + team.ties / 2) / (team.wins + team.losses + team.ties) === bestRecord)
    .map((team) => team.points));
  for (const team of completedTeams) {
    const recordPct = (team.wins + team.ties / 2) / (team.wins + team.losses + team.ties);
    if (recordPct === bestRecord && team.points === bestRecordPoints) {
      addToManagers(managers, team.managerIds, names, (manager) => { manager.regularSeasonTitles += 1; });
    }
  }

  const mostPoints = Math.max(...completedTeams.map((team) => team.points));
  for (const team of completedTeams.filter((candidate) => candidate.points === mostPoints)) {
    addToManagers(managers, team.managerIds, names, (manager) => { manager.pointsTitles += 1; });
  }

  const bestAllPlay = Math.max(...completedTeams.map(
    (team) => (team.allPlayWins + team.allPlayTies / 2) / team.allPlayComparisons,
  ));
  for (const team of completedTeams.filter(
    (candidate) => (candidate.allPlayWins + candidate.allPlayTies / 2) / candidate.allPlayComparisons === bestAllPlay,
  )) {
    addToManagers(managers, team.managerIds, names, (manager) => { manager.allPlayTitles += 1; });
  }
}

function processPlayoffs(
  season: SeasonData,
  playoffWeekStart: number,
  managers: Map<string, MutableManagerStats>,
  names: Map<string, string>,
): void {
  const ownersByRosterId = activeLeagueManagers(season);
  const gamesById = new Map(season.winnersBracket.map((game) => [game.m, game]));
  const bracketPairs = new Set<string>();

  for (const game of season.winnersBracket) {
    const first = resolveSlot(game.t1, gamesById);
    const second = resolveSlot(game.t2, gamesById);
    if (first !== null && second !== null) {
      bracketPairs.add(rosterPairKey(first, second));
      for (const rosterId of [first, second]) {
        addToManagers(managers, ownersByRosterId.get(rosterId) ?? [], names, (manager) => {
          manager.playoffAppearanceSeasons.add(season.entry.season);
        });
      }
      if (game.p === 1) {
        for (const rosterId of [first, second]) {
          addToManagers(managers, ownersByRosterId.get(rosterId) ?? [], names, (manager) => {
            manager.championshipAppearanceSeasons.add(season.entry.season);
          });
        }
      }
    }

    if (game.w !== undefined && game.w !== null && game.l !== undefined && game.l !== null) {
      addToManagers(managers, ownersByRosterId.get(game.w) ?? [], names, (manager) => { manager.playoffWins += 1; });
      addToManagers(managers, ownersByRosterId.get(game.l) ?? [], names, (manager) => { manager.playoffLosses += 1; });
      if (game.p === 1) {
        addToManagers(managers, ownersByRosterId.get(game.w) ?? [], names, (manager) => { manager.championships += 1; });
      }
    }
  }

  for (const [weekIndex, matchups] of season.weeklyMatchups.entries()) {
    const weekNumber = weekIndex + 1;
    if (weekNumber < playoffWeekStart) continue;
    for (const [first, second] of matchupGroups(matchups)) {
      if (!bracketPairs.has(rosterPairKey(first.roster_id, second.roster_id))) continue;
      addToManagers(managers, ownersByRosterId.get(first.roster_id) ?? [], names, (manager) => {
        manager.playoffPoints += first.points;
      });
      addToManagers(managers, ownersByRosterId.get(second.roster_id) ?? [], names, (manager) => {
        manager.playoffPoints += second.points;
      });
    }
  }
}

async function loadSeason(
  entry: LeagueYearEntry,
  currentNFLSeason: string,
  displayWeek: number,
): Promise<SeasonData> {
  const options = entry.season < currentNFLSeason ? { revalidate: 86400 } : undefined;
  const completedWeeks = completedWeeksForSeason({
    leagueSeason: entry.season,
    nflSeason: currentNFLSeason,
    displayWeek,
  });
  const playoffWeekStart = entry.playoffWeekStart ?? 15;
  const [rosters, users, winnersBracket, weeklyMatchups] = await Promise.all([
    getLeagueRosters(entry.leagueId, options),
    getLeagueUsers(entry.leagueId, options),
    completedWeeks >= playoffWeekStart
      ? getLeagueWinnersBracket(entry.leagueId, options)
      : Promise.resolve<BracketGame[]>([]),
    Promise.all(Array.from({ length: completedWeeks }, (_, index) =>
      getLeagueMatchups(entry.leagueId, index + 1, options),
    )),
  ]);

  return { entry, rosters, users, weeklyMatchups, winnersBracket };
}

function makeMetrics(): MetricSpec[] {
  const regularWeeks = (manager: MutableManagerStats) => manager.regularWeeks > 0;
  const playoffs = (manager: MutableManagerStats) => manager.playoffAppearanceSeasons.size > 0;
  const regular: Omit<MetricSpec, 'read'> = {
    id: '', category: 'Winning', stage: 'regular', title: '', description: '', format: 'count', direction: 'high',
  };
  const metric = (
    base: Omit<MetricSpec, 'read'>,
    read: MetricSpec['read'],
  ): MetricSpec => ({ ...base, read });
  const stat = (base: Omit<MetricSpec, 'read'>, key: keyof MutableManagerStats) => metric(
    base,
    (manager) => {
      const value = manager[key];
      return typeof value === 'number' ? value : null;
    },
  );
  const specs: MetricSpec[] = [
    stat({ ...regular, id: '01', title: 'Career wins', description: "The league's winningest managers across the selected era.", format: 'count' }, 'wins'),
    stat({ ...regular, id: '02', title: 'Career losses', description: 'The most regular-season losses across the selected era.', format: 'count' }, 'losses'),
    metric({ ...regular, id: '03', title: 'Best win percentage', description: 'Regular-season record, with a three-season minimum.', format: 'percentage' },
      (manager) => manager.activeSeasons.size >= 3 && manager.wins + manager.losses + manager.ties > 0
        ? (manager.wins + manager.ties / 2) / (manager.wins + manager.losses + manager.ties)
        : null),
    stat({ ...regular, id: '04', title: 'Career all-play wins', description: 'Every weekly score compared with every other team in the league.', format: 'count' }, 'allPlayWins'),
    stat({ ...regular, id: '05', title: 'Career all-play losses', description: 'The most weekly head-to-head comparisons lost to the field.', format: 'count' }, 'allPlayLosses'),
    metric({ ...regular, id: '06', title: 'Best record vs the median', description: 'Who won most often after removing the weekly schedule draw.', format: 'percentage' },
      (manager) => manager.medianGames > 0
        ? (manager.medianWins + manager.medianTies / 2) / manager.medianGames
        : null),
    metric({ ...regular, id: '07', title: 'Best all-play record', description: 'Every score compared with every other team that week.', format: 'percentage' },
      (manager) => manager.allPlayComparisons > 0
        ? (manager.allPlayWins + manager.allPlayTies / 2) / manager.allPlayComparisons
        : null),
    stat({ ...regular, id: '08', title: 'Blowout wins', description: 'Regular-season victories by 30 points or more.', format: 'count' }, 'blowoutWins'),
    stat({ ...regular, id: '09', title: 'Narrow wins', description: 'Regular-season victories by five points or fewer.', format: 'count' }, 'narrowWins'),
    stat({ ...regular, id: '10', category: 'Scoring', title: 'Career points', description: "Regular-season points scored in the league's own scoring system.", format: 'points' }, 'regularPoints'),
    stat({ ...regular, id: '11', category: 'Scoring', title: 'High-score weeks', description: "Weeks finished as the league's scoring leader, including tied leaders.", format: 'count' }, 'highScoreWeeks'),
    metric({ ...regular, id: '12', category: 'Scoring', title: 'Top-half consistency', description: "The share of weeks finished in the league's top half; ties at the cutoff count.", format: 'percentage' },
      (manager) => manager.regularWeeks > 0 ? manager.topHalfWeeks / manager.regularWeeks : null),
    stat({ ...regular, id: '13', category: 'Playoffs', stage: 'playoffs', title: 'Playoff wins', description: 'Winners-bracket games only; consolation games are excluded.', format: 'count' }, 'playoffWins'),
    stat({ ...regular, id: '14', category: 'Playoffs', stage: 'playoffs', title: 'Playoff losses', description: 'Losses in the winners bracket, including championship games.', format: 'count' }, 'playoffLosses'),
    stat({ ...regular, id: '15', category: 'Playoffs', stage: 'playoffs', title: 'Career playoff points', description: 'Career scoring in the winners bracket.', format: 'points' }, 'playoffPoints'),
    stat({ ...regular, id: '16', category: 'Hardware', stage: 'playoffs', title: 'Championships', description: 'League titles won.', format: 'count' }, 'championships'),
    metric({ ...regular, id: '17', category: 'Hardware', stage: 'playoffs', title: 'Championship appearances', description: 'Titles plus runner-up finishes.', format: 'count' },
      (manager) => manager.championshipAppearanceSeasons.size),
    metric({ ...regular, id: '18', category: 'Hardware', stage: 'playoffs', title: 'Playoff appearances', description: 'Seasons reaching the winners bracket.', format: 'count' },
      (manager) => manager.playoffAppearanceSeasons.size),
    stat({ ...regular, id: '19', category: 'Hardware', title: 'Regular-season titles', description: 'Best regular-season win percentage; points scored break ties.', format: 'count' }, 'regularSeasonTitles'),
    stat({ ...regular, id: '20', category: 'Hardware', title: 'Points titles', description: 'Most regular-season points in a season.', format: 'count' }, 'pointsTitles'),
    stat({ ...regular, id: '21', category: 'Hardware', title: 'All-play titles', description: 'Best all-play win percentage in a season.', format: 'count' }, 'allPlayTitles'),
    stat({ ...regular, id: '22', category: 'Luck & Schedule', title: 'Luckiest career', description: 'The most wins gained from the weekly schedule draw.', format: 'wins' }, 'scheduleLuck'),
    stat({ ...regular, id: '23', category: 'Luck & Schedule', title: 'Unluckiest career', description: 'The most wins lost to the weekly schedule draw.', format: 'wins' }, 'scheduleLuck'),
    metric({ ...regular, id: '24', category: 'Luck & Schedule', title: 'Hardest career schedule', description: "The strongest opponent scoring across a manager's career.", format: 'points' },
      (manager) => manager.opponentGames > 0 ? manager.opponentPoints / manager.opponentGames : null),
    metric({ ...regular, id: '25', category: 'Luck & Schedule', title: 'Easiest career schedule', description: "The lightest opponent scoring across a manager's career.", format: 'points' },
      (manager) => manager.opponentGames > 0 ? manager.opponentPoints / manager.opponentGames : null),
  ];

  return specs.map((spec) => {
    if (spec.id === '02') return { ...spec, direction: 'high', read: (manager) => regularWeeks(manager) ? manager.losses : null };
    if (spec.id === '05') return { ...spec, direction: 'high', read: (manager) => regularWeeks(manager) ? manager.allPlayLosses : null };
    if (spec.id === '14') return { ...spec, direction: 'high', read: (manager) => playoffs(manager) ? manager.playoffLosses : null };
    if (spec.id === '17') return { ...spec, direction: 'high', read: (manager) => playoffs(manager) ? manager.championshipAppearanceSeasons.size : null };
    if (spec.id === '18') return { ...spec, direction: 'high', read: (manager) => playoffs(manager) ? manager.playoffAppearanceSeasons.size : null };
    if (spec.id === '23') return { ...spec, direction: 'low', read: (manager) => regularWeeks(manager) ? manager.scheduleLuck : null };
    if (spec.id === '24') return { ...spec, direction: 'high', read: (manager) => manager.opponentGames > 0 ? manager.opponentPoints / manager.opponentGames : null };
    if (spec.id === '25') return { ...spec, direction: 'low', read: (manager) => manager.opponentGames > 0 ? manager.opponentPoints / manager.opponentGames : null };
    if (spec.id === '22') return { ...spec, direction: 'high', read: (manager) => regularWeeks(manager) ? manager.scheduleLuck : null };
    if (spec.stage === 'playoffs') return { ...spec, direction: 'high', read: (manager) => playoffs(manager) ? spec.read(manager) : null };
    return { ...spec, direction: 'high', read: (manager) => regularWeeks(manager) ? spec.read(manager) : null };
  });
}

function createRecords(managers: MutableManagerStats[]): CareerRecord[] {
  return makeMetrics().map(({ direction, read, ...record }) => ({
    ...record,
    rows: managers.flatMap((manager) => {
      const value = read(manager);
      return value === null ? [] : [{ managerId: manager.id, managerName: manager.name, value }];
    }).sort((first, second) => {
      const difference = direction === 'high' ? second.value - first.value : first.value - second.value;
      return difference || first.managerName.localeCompare(second.managerName);
    }),
  }));
}

export async function getCareerRecords(
  leagueChain: LeagueYearEntry[],
  timeframe: 'all' | 'last3' | 'last5',
): Promise<CareerPageData> {
  const nflState = await getNFLState();
  const selectedChain = timeframe === 'all' ? leagueChain : leagueChain.slice(-Number(timeframe.slice(4)));
  const seasons = await Promise.all(selectedChain.map((entry) =>
    loadSeason(entry, nflState.season, nflState.display_week),
  ));
  const managers = new Map<string, MutableManagerStats>();
  const names = new Map<string, string>();

  for (const season of seasons) {
    for (const user of season.users) names.set(user.user_id, user.display_name || user.username || user.user_id);
    for (const roster of season.rosters) {
      for (const managerId of ownerIds(roster)) {
        managerStatsFor(managers, managerId, names.get(managerId) ?? managerId);
      }
    }
  }

  for (const season of seasons) {
    const playoffWeekStart = season.entry.playoffWeekStart ?? 15;
    processRegularSeason(season, playoffWeekStart, managers, names);
    processPlayoffs(season, playoffWeekStart, managers, names);
  }

  const rows = [...managers.values()];
  return {
    records: createRecords(rows),
    managers: rows
      .map(({ id, name }) => ({ id, name }))
      .sort((first, second) => first.name.localeCompare(second.name)),
    seasons: seasons.map(({ entry }) => entry.season),
  };
}

export function filterCareerRecords({
  records,
  managerId,
  stage,
}: {
  records: CareerRecord[];
  managerId: string;
  stage: 'all' | CareerStage;
}): CareerRecord[] {
  return records
    .filter((record) => stage === 'all' || record.stage === stage)
    .map((record) => ({
      ...record,
      rows: managerId === 'everyone'
        ? record.rows
        : record.rows.filter((row) => row.managerId === managerId),
    }));
}

export function formatCareerValue(value: number, format: CareerValueFormat): string {
  if (format === 'percentage') return `${(value * 100).toFixed(1)}%`;
  if (format === 'wins') return `${value > 0 ? '+' : ''}${value.toFixed(1)} wins`;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value);
}
