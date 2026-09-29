import type { LeagueYearEntry } from './sleeper';
import { loadSeasonHistory, ownerIds, type SeasonData } from './season-data';

export type SeasonValueFormat = 'count' | 'percentage' | 'points' | 'wins';
export type RecordBookTimeframe = 'all' | 'last3' | 'last5';

export interface SeasonRecordRow {
  key: string;
  managerIds: string[];
  managerName: string;
  context: string;
  value: number;
}

export interface SeasonRecord {
  id: string;
  group: 'Best Seasons' | 'Lowlights' | 'Luck & Schedule';
  title: string;
  description: string;
  format: SeasonValueFormat;
  rows: SeasonRecordRow[];
}

export interface SeasonRecordBookData {
  records: SeasonRecord[];
  managers: { id: string; name: string }[];
  seasons: string[];
}

interface SeasonTeamStats {
  rosterId: number;
  season: string;
  managerIds: string[];
  wins: number;
  losses: number;
  ties: number;
  points: number;
  allPlayWins: number;
  allPlayLosses: number;
  allPlayTies: number;
  allPlayComparisons: number;
  medianWins: number;
  medianLosses: number;
  medianTies: number;
  medianGames: number;
  highScoreWeeks: number;
  sampledWeeks: number;
  topHalfWeeks: number;
  opponentPoints: number;
  opponentGames: number;
  pointDifferential: number;
  blowoutLosses: number;
  scheduleLuck: number;
  scheduleIndex: number | null;
}

type Metric = Pick<SeasonRecord, 'id' | 'group' | 'title' | 'description' | 'format'> & {
  direction: 'high' | 'low';
  read: (team: SeasonTeamStats) => number | null;
};

function emptyTeam(rosterId: number, season: string, managerIds: string[]): SeasonTeamStats {
  return {
    rosterId,
    season,
    managerIds,
    wins: 0,
    losses: 0,
    ties: 0,
    points: 0,
    allPlayWins: 0,
    allPlayLosses: 0,
    allPlayTies: 0,
    allPlayComparisons: 0,
    medianWins: 0,
    medianLosses: 0,
    medianTies: 0,
    medianGames: 0,
    highScoreWeeks: 0,
    sampledWeeks: 0,
    topHalfWeeks: 0,
    opponentPoints: 0,
    opponentGames: 0,
    pointDifferential: 0,
    blowoutLosses: 0,
    scheduleLuck: 0,
    scheduleIndex: null,
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function matchupGroups(matchups: SeasonData['weeklyMatchups'][number]): [typeof matchups[number], typeof matchups[number]][] {
  const byId = new Map<number, typeof matchups>();
  for (const row of matchups) {
    if (!Number.isFinite(row.points) || row.matchup_id === 0) continue;
    const group = byId.get(row.matchup_id) ?? [];
    group.push(row);
    byId.set(row.matchup_id, group);
  }
  return [...byId.values()].filter((group): group is [typeof group[number], typeof group[number]] => group.length === 2);
}

function seasonStats(season: SeasonData): SeasonTeamStats[] {
  const managerIdsByRoster = new Map(season.rosters.map((roster) => [roster.roster_id, ownerIds(roster)]));
  const teams = new Map<number, SeasonTeamStats>();
  const playoffWeekStart = season.entry.playoffWeekStart ?? 15;
  let leaguePointTotal = 0;
  let leagueScoreCount = 0;

  for (const [weekIndex, matchups] of season.weeklyMatchups.entries()) {
    if (weekIndex + 1 >= playoffWeekStart) continue;
    const weeklyRows = matchups.filter((row) => Number.isFinite(row.points));
    if (weeklyRows.length === 0) continue;

    const scores = weeklyRows.map((row) => row.points);
    const weekMedian = median(scores);
    const topScore = Math.max(...scores);
    const topHalfCutoff = Math.ceil(weeklyRows.length / 2);
    leaguePointTotal += scores.reduce((total, score) => total + score, 0);
    leagueScoreCount += scores.length;
    const allPlay = new Map<number, { wins: number; losses: number; ties: number }>();
    for (const row of weeklyRows) allPlay.set(row.roster_id, { wins: 0, losses: 0, ties: 0 });

    for (let firstIndex = 0; firstIndex < weeklyRows.length; firstIndex += 1) {
      const first = weeklyRows[firstIndex];
      for (let secondIndex = firstIndex + 1; secondIndex < weeklyRows.length; secondIndex += 1) {
        const second = weeklyRows[secondIndex];
        const firstCount = allPlay.get(first.roster_id);
        const secondCount = allPlay.get(second.roster_id);
        if (!firstCount || !secondCount) continue;
        if (first.points > second.points) {
          firstCount.wins += 1;
          secondCount.losses += 1;
        } else if (first.points < second.points) {
          firstCount.losses += 1;
          secondCount.wins += 1;
        } else {
          firstCount.ties += 1;
          secondCount.ties += 1;
        }
      }
    }

    for (const row of weeklyRows) {
      const team = teams.get(row.roster_id) ?? emptyTeam(
        row.roster_id,
        season.entry.season,
        managerIdsByRoster.get(row.roster_id) ?? [],
      );
      const allPlayRecord = allPlay.get(row.roster_id);
      team.points += row.points;
      team.sampledWeeks += 1;
      team.topHalfWeeks += Number(1 + scores.filter((score) => score > row.points).length <= topHalfCutoff);
      team.medianGames += 1;
      team.highScoreWeeks += Number(row.points === topScore);
      if (row.points > weekMedian) team.medianWins += 1;
      else if (row.points < weekMedian) team.medianLosses += 1;
      else team.medianTies += 1;
      if (allPlayRecord) {
        team.allPlayWins += allPlayRecord.wins;
        team.allPlayLosses += allPlayRecord.losses;
        team.allPlayTies += allPlayRecord.ties;
        team.allPlayComparisons += allPlayRecord.wins + allPlayRecord.losses + allPlayRecord.ties;
      }
      teams.set(row.roster_id, team);
    }

    for (const [first, second] of matchupGroups(weeklyRows)) {
      const firstTeam = teams.get(first.roster_id);
      const secondTeam = teams.get(second.roster_id);
      const firstAllPlay = allPlay.get(first.roster_id);
      const secondAllPlay = allPlay.get(second.roster_id);
      if (!firstTeam || !secondTeam || !firstAllPlay || !secondAllPlay) continue;

      firstTeam.opponentPoints += second.points;
      secondTeam.opponentPoints += first.points;
      firstTeam.opponentGames += 1;
      secondTeam.opponentGames += 1;
      firstTeam.pointDifferential += first.points - second.points;
      secondTeam.pointDifferential += second.points - first.points;

      if (first.points > second.points) {
        firstTeam.wins += 1;
        secondTeam.losses += 1;
        if (first.points - second.points >= 30) secondTeam.blowoutLosses += 1;
      } else if (first.points < second.points) {
        firstTeam.losses += 1;
        secondTeam.wins += 1;
        if (second.points - first.points >= 30) firstTeam.blowoutLosses += 1;
      } else {
        firstTeam.ties += 1;
        secondTeam.ties += 1;
      }

      const comparisonCount = weeklyRows.length - 1;
      if (comparisonCount > 0) {
        const firstExpectedWins = (firstAllPlay.wins + firstAllPlay.ties / 2) / comparisonCount;
        const secondExpectedWins = (secondAllPlay.wins + secondAllPlay.ties / 2) / comparisonCount;
        firstTeam.scheduleLuck += (first.points > second.points ? 1 : first.points === second.points ? 0.5 : 0) - firstExpectedWins;
        secondTeam.scheduleLuck += (second.points > first.points ? 1 : second.points === first.points ? 0.5 : 0) - secondExpectedWins;
      }
    }
  }

  const leagueAveragePoints = leagueScoreCount > 0 ? leaguePointTotal / leagueScoreCount : 0;
  for (const team of teams.values()) {
    if (team.opponentGames > 0 && leagueAveragePoints > 0) {
      team.scheduleIndex = (team.opponentPoints / team.opponentGames / leagueAveragePoints) * 100;
    }
  }

  return [...teams.values()].filter((team) => team.managerIds.length > 0);
}

function metrics(): Metric[] {
  return [
    { id: 'S01', group: 'Best Seasons', title: 'Most Wins in a Season', description: 'The strongest regular-season records in league history.', format: 'count', direction: 'high', read: (team) => team.wins },
    { id: 'S02', group: 'Best Seasons', title: 'Best Season Win Percentage', description: 'Regular-season wins plus half of ties, divided by games played.', format: 'percentage', direction: 'high', read: (team) => {
      const games = team.wins + team.losses + team.ties;
      return games > 0 ? (team.wins + team.ties / 2) / games : null;
    } },
    { id: 'S03', group: 'Best Seasons', title: 'Most Points in a Season', description: 'Regular-season points in the league’s scoring system.', format: 'points', direction: 'high', read: (team) => team.points },
    { id: 'S04', group: 'Best Seasons', title: 'Best Season vs the Median', description: 'Schedule-free weekly performance.', format: 'percentage', direction: 'high', read: (team) => team.medianGames > 0 ? (team.medianWins + team.medianTies / 2) / team.medianGames : null },
    { id: 'S05', group: 'Best Seasons', title: 'Best All-Play Season', description: 'Every week played against the entire league.', format: 'percentage', direction: 'high', read: (team) => team.allPlayComparisons > 0 ? (team.allPlayWins + team.allPlayTies / 2) / team.allPlayComparisons : null },
    { id: 'S06', group: 'Best Seasons', title: 'Most All-Play Wins in a Season', description: 'Most weekly head-to-head comparisons won against the field.', format: 'count', direction: 'high', read: (team) => team.allPlayComparisons > 0 ? team.allPlayWins : null },
    { id: 'S07', group: 'Lowlights', title: 'Most All-Play Losses in a Season', description: 'Most weekly head-to-head comparisons lost against the field.', format: 'count', direction: 'high', read: (team) => team.allPlayComparisons > 0 ? team.allPlayLosses : null },
    { id: 'S08', group: 'Best Seasons', title: 'Best Point Differential', description: 'Average scoring margin across the regular season.', format: 'points', direction: 'high', read: (team) => team.opponentGames > 0 ? team.pointDifferential / team.opponentGames : null },
    { id: 'S09', group: 'Best Seasons', title: 'Most High-Score Weeks', description: 'League-leading scoring weeks in one season.', format: 'count', direction: 'high', read: (team) => team.highScoreWeeks },
    { id: 'S10', group: 'Best Seasons', title: 'Most Consistent Season', description: 'Highest share of sampled weeks in the league’s top half.', format: 'percentage', direction: 'high', read: (team) => team.sampledWeeks > 0 ? team.topHalfWeeks / team.sampledWeeks : null },
    { id: 'S11', group: 'Luck & Schedule', title: 'Luckiest Season', description: 'The schedule added the most wins relative to weekly performance.', format: 'wins', direction: 'high', read: (team) => team.scheduleLuck },
    { id: 'S12', group: 'Luck & Schedule', title: 'Unluckiest Season', description: 'The schedule cost the most wins relative to weekly performance.', format: 'wins', direction: 'low', read: (team) => team.scheduleLuck },
    { id: 'S13', group: 'Luck & Schedule', title: 'Toughest Schedule', description: 'Opponent scoring indexed to that season’s league average.', format: 'points', direction: 'high', read: (team) => team.scheduleIndex },
    { id: 'S14', group: 'Luck & Schedule', title: 'Easiest Schedule', description: 'The lowest opponent scoring relative to the league that season.', format: 'points', direction: 'low', read: (team) => team.scheduleIndex },
    { id: 'S15', group: 'Lowlights', title: 'Most Losses in a Season', description: 'The roughest regular-season records.', format: 'count', direction: 'high', read: (team) => team.losses },
    { id: 'S16', group: 'Lowlights', title: 'Fewest Points in a Season', description: 'Lowest full-season scoring totals.', format: 'points', direction: 'low', read: (team) => team.points },
    { id: 'S17', group: 'Lowlights', title: 'Most Blowout Losses', description: 'Losses by 30 points or more in one season.', format: 'count', direction: 'high', read: (team) => team.blowoutLosses },
  ];
}

function namesForSeason(season: SeasonData): Map<string, string> {
  return new Map(season.users.map((user) => [
    user.user_id,
    user.display_name || user.username || user.user_id,
  ]));
}

function contextFor(team: SeasonTeamStats): string {
  return `${team.season} · ${team.wins}-${team.losses}-${team.ties}`;
}

function buildSeasonRecords(seasons: SeasonData[]): SeasonRecord[] {
  const rowsByMetric = new Map(metrics().map((metric) => [metric.id, { metric, rows: [] as SeasonRecordRow[] }]));

  for (const season of seasons) {
    const names = namesForSeason(season);
    for (const team of seasonStats(season)) {
      const managerName = team.managerIds.map((id) => names.get(id) ?? id).join(' & ');
      for (const metric of metrics()) {
        const value = metric.read(team);
        if (value === null || !Number.isFinite(value)) continue;
        rowsByMetric.get(metric.id)?.rows.push({
          key: `${team.season}:${team.rosterId}`,
          managerIds: team.managerIds,
          managerName,
          context: contextFor(team),
          value,
        });
      }
    }
  }

  return [...rowsByMetric.values()].map(({ metric, rows }) => ({
    id: metric.id,
    group: metric.group,
    title: metric.title,
    description: metric.description,
    format: metric.format,
    rows: rows.sort((first, second) => {
      const scoreDifference = metric.direction === 'high'
        ? second.value - first.value
        : first.value - second.value;
      return scoreDifference || first.managerName.localeCompare(second.managerName) || first.key.localeCompare(second.key);
    }),
  }));
}

export function calculateSeasonRecords(seasons: SeasonData[]): SeasonRecord[] {
  return buildSeasonRecords(seasons.filter((season) => season.completedSeason));
}

export async function getSeasonRecords(
  leagueChain: LeagueYearEntry[],
  timeframe: RecordBookTimeframe,
): Promise<SeasonRecordBookData> {
  const selectedChain = timeframe === 'all' ? leagueChain : leagueChain.slice(-Number(timeframe.slice(4)));
  const seasons = await loadSeasonHistory(selectedChain);
  const managers = new Map<string, string>();

  for (const season of seasons) {
    const names = namesForSeason(season);
    for (const roster of season.rosters) {
      for (const managerId of ownerIds(roster)) {
        managers.set(managerId, names.get(managerId) ?? managerId);
      }
    }
  }

  return {
    records: calculateSeasonRecords(seasons),
    managers: [...managers].map(([id, name]) => ({ id, name })).sort((first, second) => first.name.localeCompare(second.name)),
    seasons: seasons.map(({ entry }) => entry.season),
  };
}
