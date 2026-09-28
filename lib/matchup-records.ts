import type { BracketGame, LeagueYearEntry, Matchup } from './sleeper';
import { loadSeasonHistory, ownerIds, type SeasonData } from './season-data';
import type { RecordBookTimeframe } from './season-records';

export type MatchupStage = 'regular' | 'playoffs';
export type MatchupRecordFormat = 'points' | 'percentage';

export interface MatchupRecordRow {
  key: string;
  managerIds: string[];
  managerName: string;
  context: string;
  stage: MatchupStage;
  value: number;
}

export interface MatchupRecord {
  id: string;
  group: 'Scoring, Margins & Drama';
  title: string;
  description: string;
  format: MatchupRecordFormat;
  rows: MatchupRecordRow[];
}

export interface MatchupRecordBookData {
  records: MatchupRecord[];
  managers: { id: string; name: string }[];
  seasons: string[];
}

interface TeamResult {
  rosterId: number;
  managerIds: string[];
  managerName: string;
  score: number;
}

interface GameResult {
  first: TeamResult;
  second: TeamResult;
  season: string;
  week: number;
  stage: MatchupStage;
}

type Metric = Pick<MatchupRecord, 'id' | 'group' | 'title' | 'description' | 'format'> & {
  direction: 'high' | 'low';
};

function rosterPairKey(first: number, second: number): string {
  return first < second ? `${first}:${second}` : `${second}:${first}`;
}

function resolveSlot(slot: BracketGame['t1'], gamesById: Map<number, BracketGame>): number | null {
  if (typeof slot === 'number') return slot;
  const source = 'w' in slot ? gamesById.get(slot.w) : gamesById.get(slot.l);
  const rosterId = 'w' in slot ? source?.w : source?.l;
  return typeof rosterId === 'number' ? rosterId : null;
}

function winnersBracketPairs(season: SeasonData): Set<string> {
  const gamesById = new Map(season.winnersBracket.map((game) => [game.m, game]));
  const pairs = new Set<string>();
  for (const game of season.winnersBracket) {
    const first = resolveSlot(game.t1, gamesById);
    const second = resolveSlot(game.t2, gamesById);
    if (first !== null && second !== null) pairs.add(rosterPairKey(first, second));
  }
  return pairs;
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

function gamesForSeason(season: SeasonData): GameResult[] {
  const names = new Map(season.users.map((user) => [
    user.user_id,
    user.display_name || user.username || user.user_id,
  ]));
  const managerIdsByRoster = new Map(season.rosters.map((roster) => [roster.roster_id, ownerIds(roster)]));
  const playoffWeekStart = season.entry.playoffWeekStart ?? 15;
  const playoffPairs = winnersBracketPairs(season);
  const games: GameResult[] = [];

  for (const [weekIndex, matchups] of season.weeklyMatchups.entries()) {
    const week = weekIndex + 1;
    const stage: MatchupStage = week < playoffWeekStart ? 'regular' : 'playoffs';
    for (const [first, second] of matchupGroups(matchups)) {
      if (stage === 'playoffs' && !playoffPairs.has(rosterPairKey(first.roster_id, second.roster_id))) continue;
      const firstManagerIds = managerIdsByRoster.get(first.roster_id) ?? [];
      const secondManagerIds = managerIdsByRoster.get(second.roster_id) ?? [];
      games.push({
        first: {
          rosterId: first.roster_id,
          managerIds: firstManagerIds,
          managerName: firstManagerIds.map((id) => names.get(id) ?? id).join(' & ') || `Roster ${first.roster_id}`,
          score: first.points,
        },
        second: {
          rosterId: second.roster_id,
          managerIds: secondManagerIds,
          managerName: secondManagerIds.map((id) => names.get(id) ?? id).join(' & ') || `Roster ${second.roster_id}`,
          score: second.points,
        },
        season: season.entry.season,
        week,
        stage,
      });
    }
  }

  return games;
}

function formatStage(stage: MatchupStage): string {
  return stage === 'regular' ? 'Regular season' : 'Playoffs';
}

function teamContext(game: GameResult, team: TeamResult, opponent: TeamResult): string {
  return `${game.season} · Week ${game.week} · ${formatStage(game.stage)} · ${team.score.toFixed(1)} vs ${opponent.managerName} (${opponent.score.toFixed(1)})`;
}

function gameContext(game: GameResult): string {
  return `${game.season} · Week ${game.week} · ${formatStage(game.stage)} · ${game.first.score.toFixed(1)}–${game.second.score.toFixed(1)}`;
}

function teamRow(game: GameResult, team: TeamResult, opponent: TeamResult, value: number, suffix: string): MatchupRecordRow {
  return {
    key: `${game.season}:${game.week}:${team.rosterId}:${suffix}`,
    managerIds: team.managerIds,
    managerName: team.managerName,
    context: teamContext(game, team, opponent),
    stage: game.stage,
    value,
  };
}

function metrics(): Metric[] {
  const group = 'Scoring, Margins & Drama' as const;
  return [
    { id: 'M01', group, title: 'Highest Team Score', description: 'Highest score by one team in a completed regular-season or winners-bracket game.', format: 'points', direction: 'high' },
    { id: 'M02', group, title: 'Lowest Team Score', description: 'Lowest score by one team in a completed regular-season or winners-bracket game.', format: 'points', direction: 'low' },
    { id: 'M03', group, title: 'Highest Combined Score', description: 'Highest combined score in a completed game.', format: 'points', direction: 'high' },
    { id: 'M04', group, title: 'Lowest Combined Score', description: 'Lowest combined score in a completed game.', format: 'points', direction: 'low' },
    { id: 'M05', group, title: 'Biggest Blowout', description: 'Largest winning margin in a completed game.', format: 'points', direction: 'high' },
    { id: 'M06', group, title: 'Narrowest Win', description: 'Smallest positive winning margin; tied games are excluded.', format: 'points', direction: 'low' },
    { id: 'M07', group, title: 'Highest Score in a Loss', description: 'Highest score by a team that lost its game.', format: 'points', direction: 'high' },
    { id: 'M08', group, title: 'Lowest Score in a Win', description: 'Lowest score by a team that won its game.', format: 'points', direction: 'low' },
    { id: 'M09', group, title: 'Largest Share of the Game', description: 'Largest share of both teams’ combined points scored by one team.', format: 'percentage', direction: 'high' },
  ];
}

export function calculateMatchupRecords(seasons: SeasonData[]): MatchupRecord[] {
  const definitions = metrics();
  const rowsByMetric = new Map(definitions.map((metric) => [metric.id, [] as MatchupRecordRow[]]));

  for (const season of seasons) {
    for (const game of gamesForSeason(season)) {
      const { first, second } = game;
      const combined = first.score + second.score;
      const winner = first.score === second.score ? null : first.score > second.score ? first : second;
      const loser = winner === first ? second : winner === second ? first : null;
      const firstRow = teamRow(game, first, second, first.score, 'team-score');
      const secondRow = teamRow(game, second, first, second.score, 'team-score');
      rowsByMetric.get('M01')?.push(firstRow, secondRow);
      rowsByMetric.get('M02')?.push(firstRow, secondRow);
      rowsByMetric.get('M03')?.push({
        key: `${game.season}:${game.week}:${first.rosterId}:${second.rosterId}:combined`,
        managerIds: [...new Set([...first.managerIds, ...second.managerIds])],
        managerName: `${first.managerName} vs ${second.managerName}`,
        context: gameContext(game),
        stage: game.stage,
        value: combined,
      });
      rowsByMetric.get('M04')?.push({
        key: `${game.season}:${game.week}:${first.rosterId}:${second.rosterId}:combined`,
        managerIds: [...new Set([...first.managerIds, ...second.managerIds])],
        managerName: `${first.managerName} vs ${second.managerName}`,
        context: gameContext(game),
        stage: game.stage,
        value: combined,
      });

      if (winner && loser) {
        const margin = winner.score - loser.score;
        rowsByMetric.get('M05')?.push(teamRow(game, winner, loser, margin, 'blowout'));
        rowsByMetric.get('M06')?.push(teamRow(game, winner, loser, margin, 'narrow-win'));
        rowsByMetric.get('M07')?.push(teamRow(game, loser, winner, loser.score, 'loss-score'));
        rowsByMetric.get('M08')?.push(teamRow(game, winner, loser, winner.score, 'win-score'));
      }

      if (combined > 0) {
        const leadingTeams = first.score === second.score ? [first, second] : [first.score > second.score ? first : second];
        rowsByMetric.get('M09')?.push({
          key: `${game.season}:${game.week}:${first.rosterId}:${second.rosterId}:share`,
          managerIds: [...new Set(leadingTeams.flatMap((team) => team.managerIds))],
          managerName: leadingTeams.map((team) => team.managerName).join(' & '),
          context: gameContext(game),
          stage: game.stage,
          value: Math.max(first.score, second.score) / combined,
        });
      }
    }
  }

  return definitions.map((metric) => ({
    ...metric,
    rows: (rowsByMetric.get(metric.id) ?? []).sort((first, second) => {
      const difference = metric.direction === 'high' ? second.value - first.value : first.value - second.value;
      return difference || first.managerName.localeCompare(second.managerName) || first.context.localeCompare(second.context);
    }),
  }));
}

export async function getMatchupRecords(
  leagueChain: LeagueYearEntry[],
  timeframe: RecordBookTimeframe,
): Promise<MatchupRecordBookData> {
  const selectedChain = timeframe === 'all' ? leagueChain : leagueChain.slice(-Number(timeframe.slice(4)));
  const seasons = await loadSeasonHistory(selectedChain);
  const managers = new Map<string, string>();

  for (const season of seasons) {
    const names = new Map(season.users.map((user) => [
      user.user_id,
      user.display_name || user.username || user.user_id,
    ]));
    for (const roster of season.rosters) {
      for (const managerId of ownerIds(roster)) managers.set(managerId, names.get(managerId) ?? managerId);
    }
  }

  return {
    records: calculateMatchupRecords(seasons),
    managers: [...managers].map(([id, name]) => ({ id, name })).sort((first, second) => first.name.localeCompare(second.name)),
    seasons: seasons.map(({ entry }) => entry.season),
  };
}

export function filterMatchupRecords({
  records,
  managerId,
  stage,
}: {
  records: MatchupRecord[];
  managerId: string;
  stage: 'all' | MatchupStage;
}): MatchupRecord[] {
  return records.map((record) => ({
    ...record,
    rows: record.rows.filter((row) =>
      (stage === 'all' || row.stage === stage)
      && (managerId === 'everyone' || row.managerIds.includes(managerId)),
    ),
  }));
}
