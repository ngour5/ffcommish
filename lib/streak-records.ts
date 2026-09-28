import type { BracketGame, LeagueYearEntry, Matchup } from './sleeper';
import { loadSeasonHistory, ownerIds, type SeasonData } from './season-data';
import type { RecordBookTimeframe } from './season-records';

export type StreakRecordFormat = 'count' | 'points';
export type StreakRecordGroup = 'Weekly Streaks' | 'Droughts' | 'Season Streaks' | 'Milestone Wall';

export interface StreakRecordRow {
  key: string;
  managerIds: string[];
  managerName: string;
  context: string;
  value: number;
}

export interface StreakRecord {
  id: string;
  group: StreakRecordGroup;
  title: string;
  description: string;
  format: StreakRecordFormat;
  rows: StreakRecordRow[];
}

export interface StreakRecordBookData {
  records: StreakRecord[];
  managers: { id: string; name: string }[];
  seasons: string[];
}

type Result = 'win' | 'loss' | 'tie' | null;

interface WeeklyResult {
  cohort: string;
  rosterId: number;
  managerIds: string[];
  managerName: string;
  season: string;
  week: number;
  points: number;
  result: Result;
  rank: number;
  topHalf: boolean;
}

interface SeasonResult {
  cohort: string;
  managerIds: string[];
  managerName: string;
  season: string;
  regularKnown: boolean;
  winningSeason: boolean;
  bracketKnown: boolean;
  playoffAppearance: boolean;
  championshipAppearance: boolean;
  champion: boolean;
}

interface Run<T> {
  items: T[];
}

const definitions: Omit<StreakRecord, 'rows'>[] = [
  { id: 'ST01', group: 'Weekly Streaks', title: 'Longest Win Streak', description: 'Most consecutive regular-season matchup wins in one season. Ties, missing weeks, and season boundaries break the run.', format: 'count' },
  { id: 'ST02', group: 'Weekly Streaks', title: 'Longest Losing Skid', description: 'Most consecutive regular-season matchup losses in one season. Ties, missing weeks, and season boundaries break the run.', format: 'count' },
  { id: 'ST03', group: 'Weekly Streaks', title: 'High-Score Streak', description: 'Most consecutive completed regular-season weeks tied for or leading the league in scoring.', format: 'count' },
  { id: 'ST04', group: 'Weekly Streaks', title: 'Top-Three Streak', description: 'Most consecutive completed regular-season weeks ranked in the top three by score. Tied scores share a rank.', format: 'count' },
  { id: 'ST05', group: 'Weekly Streaks', title: 'Top-Half Streak', description: 'Most consecutive completed regular-season weeks ranked in the top half by score. Tied scores share a rank.', format: 'count' },
  { id: 'ST06', group: 'Droughts', title: 'High-Score Drought', description: 'Most consecutive completed regular-season weeks without tying or leading the league in scoring.', format: 'count' },
  { id: 'ST07', group: 'Droughts', title: 'Top-Half Drought', description: 'Most consecutive completed regular-season weeks outside the top half by score.', format: 'count' },
  { id: 'ST08', group: 'Season Streaks', title: 'Winning-Season Streak', description: 'Most consecutive completed seasons with a regular-season winning record. Ties count as half a win.', format: 'count' },
  { id: 'ST09', group: 'Season Streaks', title: 'Playoff Appearance Streak', description: 'Most consecutive completed seasons with a winners-bracket appearance. Seasons without a completed final are unknown.', format: 'count' },
  { id: 'ST10', group: 'Droughts', title: 'Playoff Drought', description: 'Most consecutive completed seasons without a playoff appearance, using seasons with a completed winners-bracket final.', format: 'count' },
  { id: 'ST11', group: 'Season Streaks', title: 'Championship Appearance Streak', description: 'Most consecutive completed seasons reaching the winners-bracket final.', format: 'count' },
  { id: 'ST12', group: 'Droughts', title: 'Championship Drought', description: 'Most consecutive completed seasons without a championship appearance, using seasons with a completed final.', format: 'count' },
  { id: 'ST13', group: 'Season Streaks', title: 'Championship Streak', description: 'Most consecutive completed seasons won. Only a completed winners-bracket final establishes a champion.', format: 'count' },
  { id: 'ST14', group: 'Milestone Wall', title: 'Win Milestones', description: 'Every 10 regular-season matchup wins, reached during the selected history.', format: 'count' },
  { id: 'ST15', group: 'Milestone Wall', title: 'Points Milestones', description: 'Every 2,500 regular-season fantasy points, reached during the selected history.', format: 'points' },
  { id: 'ST16', group: 'Milestone Wall', title: 'High-Score Milestones', description: 'Every five regular-season weeks tied for or leading the league in scoring.', format: 'count' },
];

function ownerCohort(ids: string[]): string {
  return [...ids].sort().join('|');
}

function managerNameFor(ids: string[], names: Map<string, string>): string {
  return ids.map((id) => names.get(id) ?? id).join(' & ');
}

function matchupGroups(matchups: Matchup[]): [Matchup, Matchup][] {
  const byId = new Map<number, Matchup[]>();
  for (const row of matchups) {
    if (row.matchup_id === 0 || !Number.isFinite(row.points)) continue;
    const group = byId.get(row.matchup_id) ?? [];
    group.push(row);
    byId.set(row.matchup_id, group);
  }
  return [...byId.values()].filter((group): group is [Matchup, Matchup] => group.length === 2);
}

function completeWeeklyResults(season: SeasonData, weekIndex: number): WeeklyResult[] {
  const matchups = season.weeklyMatchups[weekIndex] ?? [];
  const rosterIds = season.rosters.map(({ roster_id }) => roster_id);
  const rosterIdSet = new Set(rosterIds);
  const scoreRows = matchups.filter((row) => rosterIdSet.has(row.roster_id) && Number.isFinite(row.points));
  const scoresByRoster = new Map(scoreRows.map((row) => [row.roster_id, row]));
  if (scoresByRoster.size !== rosterIds.length || scoreRows.length !== rosterIds.length) return [];

  const names = new Map(season.users.map((user) => [user.user_id, user.display_name || user.username || user.user_id]));
  const ownersByRoster = new Map(season.rosters.map((roster) => [roster.roster_id, ownerIds(roster)]));
  const resultsByRoster = new Map<number, Result>();
  for (const [first, second] of matchupGroups(matchups)) {
    if (first.points > second.points) {
      resultsByRoster.set(first.roster_id, 'win');
      resultsByRoster.set(second.roster_id, 'loss');
    } else if (first.points < second.points) {
      resultsByRoster.set(first.roster_id, 'loss');
      resultsByRoster.set(second.roster_id, 'win');
    } else {
      resultsByRoster.set(first.roster_id, 'tie');
      resultsByRoster.set(second.roster_id, 'tie');
    }
  }

  const sortedScores = scoreRows.map(({ points }) => points).sort((first, second) => second - first);
  const topHalfCutoff = Math.ceil(rosterIds.length / 2);
  return rosterIds.flatMap((rosterId) => {
    const row = scoresByRoster.get(rosterId);
    const managerIds = ownersByRoster.get(rosterId) ?? [];
    if (!row || managerIds.length === 0) return [];
    const rank = 1 + sortedScores.filter((score) => score > row.points).length;
    return [{
      cohort: ownerCohort(managerIds),
      rosterId,
      managerIds,
      managerName: managerNameFor(managerIds, names),
      season: season.entry.season,
      week: weekIndex + 1,
      points: row.points,
      result: resultsByRoster.get(rosterId) ?? null,
      rank,
      topHalf: rank <= topHalfCutoff,
    }];
  });
}

function allWeeklyResults(seasons: SeasonData[]): WeeklyResult[] {
  return seasons.flatMap((season) => {
    const playoffWeekStart = season.entry.playoffWeekStart ?? 15;
    return season.weeklyMatchups.flatMap((_, weekIndex) =>
      weekIndex + 1 < playoffWeekStart ? completeWeeklyResults(season, weekIndex) : [],
    );
  });
}

function bestRun<T>(items: T[], continues: (item: T) => boolean, adjacent: (previous: T, current: T) => boolean): Run<T> | null {
  let current: T[] = [];
  let best: T[] = [];
  let previous: T | undefined;
  for (const item of items) {
    if (previous !== undefined && !adjacent(previous, item)) current = [];
    if (continues(item)) current.push(item);
    else current = [];
    if (current.length > best.length) best = [...current];
    previous = item;
  }
  return best.length > 0 ? { items: best } : null;
}

function weeklyAdjacent(previous: WeeklyResult, current: WeeklyResult): boolean {
  return previous.season === current.season && current.week === previous.week + 1;
}

function seasonAdjacent(previous: SeasonResult, current: SeasonResult): boolean {
  return Number(current.season) === Number(previous.season) + 1;
}

function weeklyContext(run: Run<WeeklyResult>): string {
  const first = run.items[0];
  const last = run.items[run.items.length - 1];
  return first.season === last.season
    ? `${first.season} · Weeks ${first.week}–${last.week}`
    : `${first.season} Week ${first.week}–${last.season} Week ${last.week}`;
}

function seasonContext(run: Run<SeasonResult>): string {
  const first = run.items[0].season;
  const last = run.items[run.items.length - 1].season;
  return first === last ? first : `${first}–${last}`;
}

function addBestWeeklyRuns(
  rowsById: Map<string, StreakRecordRow[]>,
  results: WeeklyResult[],
  id: string,
  qualifies: (result: WeeklyResult) => boolean,
): void {
  const byCohort = groupBy(results, (item) => item.cohort);
  for (const items of byCohort.values()) {
    const run = bestRun(items, qualifies, weeklyAdjacent);
    if (!run) continue;
    const first = run.items[0];
    rowsById.get(id)?.push({
      key: `${id}:${first.cohort}:${first.season}:${first.week}`,
      managerIds: first.managerIds,
      managerName: first.managerName,
      context: weeklyContext(run),
      value: run.items.length,
    });
  }
}

function groupBy<T>(items: T[], keyFor: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyFor(item);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return groups;
}

function resolveSlot(slot: BracketGame['t1'], gamesById: Map<number, BracketGame>): number | null {
  if (typeof slot === 'number') return slot;
  const source = gamesById.get('w' in slot ? slot.w : slot.l);
  const rosterId = 'w' in slot ? source?.w : source?.l;
  return typeof rosterId === 'number' ? rosterId : null;
}

function completedBracket(season: SeasonData): {
  known: boolean;
  appearances: Set<number>;
  finalists: Set<number>;
  champion: number | null;
} {
  const gamesById = new Map(season.winnersBracket.map((game) => [game.m, game]));
  const appearances = new Set<number>();
  for (const game of season.winnersBracket) {
    const first = resolveSlot(game.t1, gamesById);
    const second = resolveSlot(game.t2, gamesById);
    if (first !== null && second !== null) {
      appearances.add(first);
      appearances.add(second);
    }
  }
  const finals = season.winnersBracket.filter((game) => game.p === 1);
  if (!season.completedSeason || finals.length !== 1) {
    return { known: false, appearances, finalists: new Set(), champion: null };
  }
  const final = finals[0];
  const first = resolveSlot(final.t1, gamesById);
  const second = resolveSlot(final.t2, gamesById);
  if (first === null || second === null || final.w == null || final.l == null) {
    return { known: false, appearances, finalists: new Set(), champion: null };
  }
  return {
    known: true,
    appearances,
    finalists: new Set([first, second]),
    champion: final.w,
  };
}

function seasonResults(seasons: SeasonData[], weeklyResults: WeeklyResult[]): SeasonResult[] {
  const facts: SeasonResult[] = [];
  for (const season of seasons) {
    const playoffWeekStart = season.entry.playoffWeekStart ?? 15;
    const expectedWeeks = playoffWeekStart - 1;
    const bracket = completedBracket(season);
    const names = new Map(season.users.map((user) => [user.user_id, user.display_name || user.username || user.user_id]));
    const regularResultsByRoster = new Map<number, WeeklyResult[]>();
    for (const result of weeklyResults) {
      if (result.season !== season.entry.season) continue;
      const rows = regularResultsByRoster.get(result.rosterId) ?? [];
      rows.push(result);
      regularResultsByRoster.set(result.rosterId, rows);
    }

    for (const roster of season.rosters) {
      const managerIds = ownerIds(roster);
      if (managerIds.length === 0) continue;
      const rosterWeeks = regularResultsByRoster.get(roster.roster_id) ?? [];
      const complete = season.completedSeason
        && expectedWeeks > 0
        && rosterWeeks.length === expectedWeeks
        && rosterWeeks.every((row) => row.result !== null);
      const wins = rosterWeeks.filter((row) => row.result === 'win').length;
      const ties = rosterWeeks.filter((row) => row.result === 'tie').length;
      const games = wins + ties + rosterWeeks.filter((row) => row.result === 'loss').length;
      const namesById = names;
      facts.push({
        cohort: ownerCohort(managerIds),
        managerIds,
        managerName: managerNameFor(managerIds, namesById),
        season: season.entry.season,
        regularKnown: complete && games === expectedWeeks,
        winningSeason: wins + ties / 2 > games / 2,
        bracketKnown: bracket.known,
        playoffAppearance: bracket.appearances.has(roster.roster_id),
        championshipAppearance: bracket.finalists.has(roster.roster_id),
        champion: bracket.champion === roster.roster_id,
      });
    }
  }
  return facts;
}

function addSeasonRuns(rowsById: Map<string, StreakRecordRow[]>, results: SeasonResult[], id: string, known: (result: SeasonResult) => boolean, qualifies: (result: SeasonResult) => boolean): void {
  const knownResults = results.filter(known);
  for (const items of groupBy(knownResults, (item) => item.cohort).values()) {
    const run = bestRun(items, qualifies, seasonAdjacent);
    if (!run) continue;
    const first = run.items[0];
    rowsById.get(id)?.push({
      key: `${id}:${first.cohort}:${first.season}`,
      managerIds: first.managerIds,
      managerName: first.managerName,
      context: seasonContext(run),
      value: run.items.length,
    });
  }
}

function addMilestones(rowsById: Map<string, StreakRecordRow[]>, results: WeeklyResult[], id: string, step: number, read: (result: WeeklyResult) => number): void {
  for (const [cohort, items] of groupBy(results, (item) => item.cohort)) {
    items.sort((first, second) => Number(first.season) - Number(second.season) || first.week - second.week);
    let total = 0;
    let nextMilestone = step;
    for (const item of items) {
      total += read(item);
      while (total >= nextMilestone) {
        rowsById.get(id)?.push({
          key: `${id}:${cohort}:${nextMilestone}`,
          managerIds: item.managerIds,
          managerName: item.managerName,
          context: `${item.season} · Week ${item.week}`,
          value: nextMilestone,
        });
        nextMilestone += step;
      }
    }
  }
}

function sortRows(rows: StreakRecordRow[]): StreakRecordRow[] {
  return rows.sort((first, second) => second.value - first.value
    || first.managerName.localeCompare(second.managerName)
    || first.key.localeCompare(second.key));
}

export function calculateStreakRecords(seasons: SeasonData[]): StreakRecord[] {
  const rowsById = new Map(definitions.map(({ id }) => [id, [] as StreakRecordRow[]]));
  const weeklyResults = allWeeklyResults(seasons).sort((first, second) =>
    Number(first.season) - Number(second.season) || first.week - second.week || first.cohort.localeCompare(second.cohort),
  );
  addBestWeeklyRuns(rowsById, weeklyResults, 'ST01', (row) => row.result === 'win');
  addBestWeeklyRuns(rowsById, weeklyResults, 'ST02', (row) => row.result === 'loss');
  addBestWeeklyRuns(rowsById, weeklyResults, 'ST03', (row) => row.rank === 1);
  addBestWeeklyRuns(rowsById, weeklyResults, 'ST04', (row) => row.rank <= 3);
  addBestWeeklyRuns(rowsById, weeklyResults, 'ST05', (row) => row.topHalf);
  addBestWeeklyRuns(rowsById, weeklyResults, 'ST06', (row) => row.rank > 1);
  addBestWeeklyRuns(rowsById, weeklyResults, 'ST07', (row) => !row.topHalf);

  const seasonsForStreaks = seasonResults(seasons, weeklyResults);
  addSeasonRuns(rowsById, seasonsForStreaks, 'ST08', (row) => row.regularKnown, (row) => row.winningSeason);
  addSeasonRuns(rowsById, seasonsForStreaks, 'ST09', (row) => row.bracketKnown, (row) => row.playoffAppearance);
  addSeasonRuns(rowsById, seasonsForStreaks, 'ST10', (row) => row.bracketKnown, (row) => !row.playoffAppearance);
  addSeasonRuns(rowsById, seasonsForStreaks, 'ST11', (row) => row.bracketKnown, (row) => row.championshipAppearance);
  addSeasonRuns(rowsById, seasonsForStreaks, 'ST12', (row) => row.bracketKnown, (row) => !row.championshipAppearance);
  addSeasonRuns(rowsById, seasonsForStreaks, 'ST13', (row) => row.bracketKnown, (row) => row.champion);
  addMilestones(rowsById, weeklyResults, 'ST14', 10, (row) => Number(row.result === 'win'));
  addMilestones(rowsById, weeklyResults, 'ST15', 2500, (row) => row.points);
  addMilestones(rowsById, weeklyResults, 'ST16', 5, (row) => Number(row.rank === 1));

  return definitions.map((definition) => ({
    ...definition,
    rows: sortRows(rowsById.get(definition.id) ?? []),
  }));
}

function selectedChain(leagueChain: LeagueYearEntry[], timeframe: RecordBookTimeframe): LeagueYearEntry[] {
  return timeframe === 'all' ? leagueChain : leagueChain.slice(-Number(timeframe.slice(4)));
}

export async function getStreakRecords(leagueChain: LeagueYearEntry[], timeframe: RecordBookTimeframe): Promise<StreakRecordBookData> {
  const seasons = await loadSeasonHistory(selectedChain(leagueChain, timeframe));
  const managers = new Map<string, string>();
  for (const season of seasons) {
    const names = new Map(season.users.map((user) => [user.user_id, user.display_name || user.username || user.user_id]));
    for (const roster of season.rosters) {
      for (const id of ownerIds(roster)) managers.set(id, names.get(id) ?? id);
    }
  }
  return {
    records: calculateStreakRecords(seasons),
    managers: [...managers].map(([id, name]) => ({ id, name })).sort((first, second) => first.name.localeCompare(second.name)),
    seasons: seasons.map(({ entry }) => entry.season),
  };
}
