import type { LeagueYearEntry, Matchup, SleeperPlayer } from './sleeper';
import { getPlayers } from './sleeper';
import { loadSeasonHistory, ownerIds, type SeasonData } from './season-data';
import type { RecordBookTimeframe } from './season-records';
import type { MatchupStage } from './matchup-records';
import { getNflversePlayerStats } from './nflverse-player-stats';

export type PlayerRecordFormat = 'count' | 'points' | 'percentage';
export type PlayerRecordStage = 'all' | MatchupStage;

export interface PlayerRecordRow {
  key: string;
  managerIds: string[];
  subject: PlayerRecordSubject;
  context: string;
  value: number;
}

export type PlayerRecordSubject =
  | { kind: 'player'; playerId: string; label: string; position: string | null }
  | { kind: 'team'; label: string; position: string | null }
  | { kind: 'manager'; label: string; position?: string };

export interface PlayerRecord {
  id: string;
  group: string;
  title: string;
  description: string;
  format: PlayerRecordFormat;
  direction: 'high' | 'low';
  rows: PlayerRecordRow[];
}

export interface PlayerRecordBookData {
  records: PlayerRecord[];
  managers: { id: string; name: string }[];
  positions: string[];
  seasons: string[];
  rawStatsUnavailable: boolean;
}

export interface PlayerObservation {
  playerId: string;
  rosterId: number;
  playerName: string;
  position: string | null;
  managerIds: string[];
  managerName: string;
  cohort: string;
  season: string;
  week: number;
  stage: MatchupStage;
  points: number;
  started: boolean;
}

export interface PlayerObservationRosterWeek {
  leagueId: string;
  season: string;
  week: number;
  rosterId: number;
}

interface PositionWeek {
  rosterId: number;
  managerIds: string[];
  managerName: string;
  cohort: string;
  season: string;
  week: number;
  stage: MatchupStage;
  pointsByPosition: Map<string, number>;
}

interface LineupWeek {
  managerIds: string[];
  managerName: string;
  cohort: string;
  season: string;
  week: number;
  stage: MatchupStage;
  actual: number;
  optimal: number;
}

interface RecordDefinition {
  number: number;
  group: string;
  title: string;
  description: string;
  format: PlayerRecordFormat;
  direction: 'high' | 'low';
}

const RAW_STATS = [
  { key: 'passing_yards', label: 'Passing Yards' },
  { key: 'passing_tds', label: 'Passing TDs' },
  { key: 'passing_interceptions', label: 'Interceptions Thrown' },
  { key: 'rushing_yards', label: 'Rushing Yards' },
  { key: 'rushing_tds', label: 'Rushing TDs' },
  { key: 'receptions', label: 'Receptions' },
  { key: 'receiving_yards', label: 'Receiving Yards' },
  { key: 'receiving_tds', label: 'Receiving TDs' },
  { key: 'defensive_tds', label: 'Defensive TDs' },
  { key: 'fg_made', label: 'Field Goals Made' },
  { key: 'fumbles', label: 'Fumbles' },
] as const;

export type RawStatKey = typeof RAW_STATS[number]['key'];
export type RawStatValues = Partial<Record<RawStatKey, number>>;

export interface PlayerRawStatObservation {
  playerId: string;
  season: string;
  week: number;
  values: RawStatValues;
}

const FIRST_RAW_STAT_RECORD_NUMBER = 13;

function rawStatDefinitions(): RecordDefinition[] {
  const rows: RecordDefinition[] = [];
  RAW_STATS.forEach((stat, index) => {
    const number = FIRST_RAW_STAT_RECORD_NUMBER + index * 6;
    rows.push({ number, group: 'Team Raw Stats', title: `Career ${stat.label}`, description: 'Raw NFL production from submitted starters, summed across the selected league history.', format: 'count', direction: 'high' });
    rows.push({ number: number + 1, group: 'Team Raw Stats', title: `Most ${stat.label} in a Season`, description: 'Raw NFL production from submitted starters in one league season.', format: 'count', direction: 'high' });
    rows.push({ number: number + 2, group: 'Team Raw Stats', title: `Most ${stat.label} in a Week`, description: 'Raw NFL production from submitted starters in one league week.', format: 'count', direction: 'high' });
    rows.push({ number: number + 3, group: 'Player Raw Stats', title: `Player Career ${stat.label}`, description: 'NFL production in games from weeks when the player appeared in this league’s roster archive.', format: 'count', direction: 'high' });
    rows.push({ number: number + 4, group: 'Player Raw Stats', title: `Player Season ${stat.label}`, description: 'NFL production in games from weeks when the player appeared in this league’s roster archive.', format: 'count', direction: 'high' });
    rows.push({ number: number + 5, group: 'Player Raw Stats', title: `Player Game ${stat.label}`, description: 'NFL production in the week when the player appeared in this league’s roster archive.', format: 'count', direction: 'high' });
  });
  return rows;
}

const definitions: RecordDefinition[] = [
  { number: 1, group: 'Player Performances', title: 'Best Player Game', description: 'The highest fantasy score by one player in one week while rostered in the league.', format: 'points', direction: 'high' },
  { number: 2, group: 'Player Performances', title: 'Best Player Season', description: 'Total fantasy points scored while the player appeared in this league’s weekly roster archive in one season.', format: 'points', direction: 'high' },
  { number: 3, group: 'Player Performances', title: 'Most Career Player Points', description: 'Total fantasy production captured while a player appeared in this league’s weekly roster archive.', format: 'points', direction: 'high' },
  { number: 4, group: 'Player Performances', title: 'League Workhorses', description: 'The players with the most starts in league history.', format: 'count', direction: 'high' },
  { number: 5, group: 'Position Crowns', title: 'Career Position Crown', description: 'Most starter fantasy points above the league average for that position, summed across the selected history.', format: 'points', direction: 'high' },
  { number: 6, group: 'Position Crowns', title: 'Best Position Season', description: 'Most starter fantasy points above the league average for that position in one season.', format: 'points', direction: 'high' },
  { number: 7, group: 'Player Performances', title: 'Franchise Players', description: 'Most started points delivered by one player to one manager.', format: 'points', direction: 'high' },
  { number: 8, group: 'Lineup Management', title: 'Lineup Efficiency', description: 'A manager’s started points as a share of the legal optimal points available in those lineup weeks.', format: 'percentage', direction: 'high' },
  { number: 9, group: 'Lineup Management', title: 'Perfect-Lineup Rate', description: 'The share of lineup weeks when a manager used the highest-scoring legal lineup available.', format: 'percentage', direction: 'high' },
  { number: 10, group: 'Lineup Management', title: 'Best Bench Discipline', description: 'Fewest optimal points left unused per evaluable lineup week.', format: 'points', direction: 'low' },
  { number: 11, group: 'Lineup Management', title: 'Most Points Left on the Bench', description: 'The largest difference between a legal optimal lineup and the submitted lineup in one week.', format: 'points', direction: 'high' },
  { number: 12, group: 'Lineup Management', title: 'Highest Optimal Lineup', description: 'The highest-scoring legal lineup a roster could have used in one week.', format: 'points', direction: 'high' },
  ...rawStatDefinitions(),
];

function idFor(number: number): string {
  return `P${String(number).padStart(2, '0')}`;
}

function isEmptyStarterId(playerId: string): boolean {
  return playerId === '0';
}

function cohortFor(managerIds: string[]): string {
  return [...managerIds].sort().join('|');
}

function namesById(season: SeasonData): Map<string, string> {
  return new Map(season.users.map((user) => [user.user_id, user.display_name || user.username || user.user_id]));
}

function managerName(managerIds: string[], names: Map<string, string>): string {
  return managerIds.map((id) => names.get(id) ?? id).join(' & ');
}

function bracketRosterPairs(season: SeasonData): Set<string> {
  const gamesById = new Map(season.winnersBracket.map((game) => [game.m, game]));
  const resolve = (slot: typeof season.winnersBracket[number]['t1']): number | null => {
    if (typeof slot === 'number') return slot;
    const source = gamesById.get('w' in slot ? slot.w : slot.l);
    const rosterId = 'w' in slot ? source?.w : source?.l;
    return typeof rosterId === 'number' ? rosterId : null;
  };
  return new Set(season.winnersBracket.flatMap((game) => {
    const first = resolve(game.t1);
    const second = resolve(game.t2);
    return first === null || second === null ? [] : [pairKey(first, second)];
  }));
}

function pairKey(first: number, second: number): string {
  return first < second ? `${first}:${second}` : `${second}:${first}`;
}

function matchupGroups(matchups: Matchup[]): [Matchup, Matchup][] {
  const groups = new Map<number, Matchup[]>();
  for (const row of matchups) {
    if (row.matchup_id === 0 || !Number.isFinite(row.points)) continue;
    const group = groups.get(row.matchup_id) ?? [];
    group.push(row);
    groups.set(row.matchup_id, group);
  }
  return [...groups.values()].filter((group): group is [Matchup, Matchup] => group.length === 2);
}

function rowsForStage(season: SeasonData, week: number, stage: PlayerRecordStage, includeConsolation = false): Matchup[] {
  const playoffWeekStart = season.entry.playoffWeekStart ?? 15;
  const currentStage: MatchupStage = week < playoffWeekStart ? 'regular' : 'playoffs';
  if (stage !== 'all' && currentStage !== stage) return [];
  const bracketPairs = currentStage === 'playoffs' && !includeConsolation ? bracketRosterPairs(season) : null;
  return matchupGroups(season.weeklyMatchups[week - 1] ?? []).flatMap(([first, second]) => {
    if (bracketPairs && !bracketPairs.has(pairKey(first.roster_id, second.roster_id))) return [];
    return [first, second];
  });
}

function observationsFor(
  seasons: SeasonData[],
  players: Record<string, SleeperPlayer>,
  stage: PlayerRecordStage,
  includeConsolation = false,
): PlayerObservation[] {
  const observations: PlayerObservation[] = [];
  for (const season of seasons) {
    const ownersByRoster = new Map(season.rosters.map((roster) => [roster.roster_id, ownerIds(roster)]));
    const names = namesById(season);
    for (let week = 1; week <= season.weeklyMatchups.length; week += 1) {
      const playoffWeekStart = season.entry.playoffWeekStart ?? 15;
      const gameStage: MatchupStage = week < playoffWeekStart ? 'regular' : 'playoffs';
      for (const team of rowsForStage(season, week, stage, includeConsolation)) {
        const managerIds = ownersByRoster.get(team.roster_id) ?? [];
        if (managerIds.length === 0) continue;
        const manager = managerName(managerIds, names);
        const starterSet = new Set((team.starters ?? []).filter((playerId) => !isEmptyStarterId(playerId)));
        const rosteredPlayerIds = (team.players ?? []).filter((playerId) => !isEmptyStarterId(playerId));
        for (const playerId of new Set([...rosteredPlayerIds, ...starterSet])) {
          const points = team.players_points?.[playerId];
          if (!Number.isFinite(points)) continue;
          const player = players[playerId];
          observations.push({
            playerId,
            rosterId: team.roster_id,
            playerName: player?.full_name?.trim() || playerId,
            position: player?.position?.toUpperCase() ?? null,
            managerIds,
            managerName: manager,
            cohort: cohortFor(managerIds),
            season: season.entry.season,
            week,
            stage: gameStage,
            points,
            started: starterSet.has(playerId),
          });
        }
      }
    }
  }
  return observations;
}

export function getPlayerObservations({
  seasons,
  players,
  includeConsolation = false,
}: {
  seasons: SeasonData[];
  players: Record<string, SleeperPlayer>;
  includeConsolation?: boolean;
}): PlayerObservation[] {
  return observationsFor(seasons, players, 'all', includeConsolation);
}

export function getPlayerObservationRosterWeeks({
  seasons,
  includeConsolation = false,
}: {
  seasons: SeasonData[];
  includeConsolation?: boolean;
}): PlayerObservationRosterWeek[] {
  const rosterWeeks: PlayerObservationRosterWeek[] = [];
  for (const season of seasons) {
    const ownersByRoster = new Map(season.rosters.map((roster) => [roster.roster_id, ownerIds(roster)]));
    for (let week = 1; week <= season.weeklyMatchups.length; week += 1) {
      for (const team of rowsForStage(season, week, 'all', includeConsolation)) {
        if ((ownersByRoster.get(team.roster_id) ?? []).length === 0) continue;
        rosterWeeks.push({
          leagueId: season.entry.leagueId,
          season: season.entry.season,
          week,
          rosterId: team.roster_id,
        });
      }
    }
  }
  return rosterWeeks;
}

function uniquePlayerWeeks(observations: PlayerObservation[]): PlayerObservation[] {
  const byPlayerWeek = new Map<string, PlayerObservation[]>();
  for (const row of observations) {
    const key = `${row.season}:${row.week}:${row.playerId}`;
    const rows = byPlayerWeek.get(key) ?? [];
    rows.push(row);
    byPlayerWeek.set(key, rows);
  }
  return [...byPlayerWeek.values()].map((rows) => {
    const best = rows.reduce((highest, row) => row.points > highest.points ? row : highest);
    return {
      ...best,
      managerIds: [...new Set(rows.flatMap((row) => row.managerIds))],
      managerName: [...new Set(rows.map((row) => row.managerName))].join(' / '),
    };
  });
}

function row({
  key,
  managerIds,
  managerName: label,
  context,
  value,
  position = null,
  playerId,
}: {
  key: string;
  managerIds: string[];
  managerName: string;
  context: string;
  value: number;
  position?: string | null;
  playerId?: string;
}): PlayerRecordRow {
  return {
    key,
    managerIds,
    subject: playerId
      ? { kind: 'player', playerId, label, position }
      : { kind: 'manager', label, ...(position ? { position } : {}) },
    context,
    value,
  };
}

function aggregatePlayers(
  observations: PlayerObservation[],
  gameObservations: PlayerObservation[],
  players: Record<string, SleeperPlayer>,
): Map<string, PlayerRecordRow[]> {
  const uniqueWeeks = uniquePlayerWeeks(observations);
  const bestGames = uniquePlayerWeeks(gameObservations).map((item) => row({
    key: `game:${item.season}:${item.week}:${item.playerId}`,
    managerIds: item.managerIds,
    managerName: item.playerName,
    context: `${item.managerName} · ${item.season} · Week ${item.week} · ${item.stage === 'regular' ? 'Regular season' : 'Playoffs'}`,
    value: item.points,
    position: item.position,
    playerId: item.playerId,
  }));

  const byPlayerSeason = new Map<string, PlayerObservation[]>();
  const byPlayer = new Map<string, PlayerObservation[]>();
  for (const item of uniqueWeeks) {
    const seasonKey = `${item.playerId}:${item.season}`;
    const seasonRows = byPlayerSeason.get(seasonKey) ?? [];
    seasonRows.push(item);
    byPlayerSeason.set(seasonKey, seasonRows);
    const careerRows = byPlayer.get(item.playerId) ?? [];
    careerRows.push(item);
    byPlayer.set(item.playerId, careerRows);
  }
  const seasons = [...new Set(uniqueWeeks.map((item) => item.season))].sort();
  const seasonTotals = [...byPlayerSeason.entries()].map(([key, items]) => {
    const first = items[0];
    const player = players[first.playerId];
    const total = items.reduce((sum, item) => sum + item.points, 0);
    return row({
      key: `season:${key}`,
      managerIds: [...new Set(items.flatMap((item) => item.managerIds))],
      managerName: player?.full_name?.trim() || first.playerName,
      context: `${first.season} · ${items.length} rostered weeks`,
      value: total,
      position: first.position,
      playerId: first.playerId,
    });
  });
  const careerTotals = [...byPlayer.entries()].map(([playerId, items]) => {
    const first = items[0];
    const player = players[playerId];
    return row({
      key: `career:${playerId}`,
      managerIds: [...new Set(items.flatMap((item) => item.managerIds))],
      managerName: player?.full_name?.trim() || first.playerName,
      context: `${seasons[0] ?? first.season}–${seasons[seasons.length - 1] ?? first.season} · ${items.length} rostered weeks`,
      value: items.reduce((sum, item) => sum + item.points, 0),
      position: first.position,
      playerId,
    });
  });

  const startsByPlayer = new Map<string, PlayerObservation[]>();
  const franchiseByPlayerManager = new Map<string, PlayerObservation[]>();
  for (const item of observations.filter((observation) => observation.started)) {
    const starts = startsByPlayer.get(item.playerId) ?? [];
    starts.push(item);
    startsByPlayer.set(item.playerId, starts);
    const key = `${item.playerId}:${item.cohort}`;
    const franchise = franchiseByPlayerManager.get(key) ?? [];
    franchise.push(item);
    franchiseByPlayerManager.set(key, franchise);
  }
  const workhorses = [...startsByPlayer.entries()].map(([playerId, items]) => {
    const first = items[0];
    return row({
      key: `starts:${playerId}`,
      managerIds: [...new Set(items.flatMap((item) => item.managerIds))],
      managerName: players[playerId]?.full_name?.trim() || first.playerName,
      context: `${items.length} starts · ${first.position ?? 'Position unknown'}`,
      value: items.length,
      position: first.position,
      playerId,
    });
  });
  const franchisePlayers = [...franchiseByPlayerManager.entries()].map(([key, items]) => {
    const first = items[0];
    return row({
      key: `franchise:${key}`,
      managerIds: first.managerIds,
      managerName: players[first.playerId]?.full_name?.trim() || first.playerName,
      context: `${first.managerName} · ${items.length} starts · ${first.position ?? 'Position unknown'}`,
      value: items.reduce((sum, item) => sum + item.points, 0),
      position: first.position,
      playerId: first.playerId,
    });
  });

  return new Map([
    ['P01', bestGames],
    ['P02', seasonTotals],
    ['P03', careerTotals],
    ['P04', workhorses],
    ['P07', franchisePlayers],
  ]);
}

function positionWeeks(seasons: SeasonData[], observations: PlayerObservation[], stage: PlayerRecordStage): PositionWeek[] {
  const observationsByRosterWeek = new Map<string, PlayerObservation[]>();
  for (const item of observations) {
    const key = `${item.season}:${item.week}:${item.rosterId}`;
    const items = observationsByRosterWeek.get(key) ?? [];
    items.push(item);
    observationsByRosterWeek.set(key, items);
  }
  const weeks: PositionWeek[] = [];
  for (const season of seasons) {
    const ownersByRoster = new Map(season.rosters.map((roster) => [roster.roster_id, ownerIds(roster)]));
    const names = namesById(season);
    for (let week = 1; week <= season.weeklyMatchups.length; week += 1) {
      const rows = rowsForStage(season, week, stage, true);
      for (const team of rows) {
        const managerIds = ownersByRoster.get(team.roster_id) ?? [];
        const cohort = cohortFor(managerIds);
        const players = observationsByRosterWeek.get(`${season.entry.season}:${week}:${team.roster_id}`) ?? [];
        const pointsByPosition = new Map<string, number>();
        for (const item of players.filter((player) => player.started && player.position)) {
          pointsByPosition.set(item.position!, (pointsByPosition.get(item.position!) ?? 0) + item.points);
        }
        weeks.push({
          rosterId: team.roster_id,
          managerIds,
          managerName: managerName(managerIds, names),
          cohort,
          season: season.entry.season,
          week,
          stage: week < (season.entry.playoffWeekStart ?? 15) ? 'regular' : 'playoffs',
          pointsByPosition,
        });
      }
    }
  }
  return weeks;
}

function positionCrownRows(weeks: PositionWeek[]): Map<string, PlayerRecordRow[]> {
  const career = new Map<string, { total: number; managerIds: string[]; managerName: string; position: string; weeks: number }>();
  const seasonTotals = new Map<string, { total: number; managerIds: string[]; managerName: string; position: string; season: string; weeks: number }>();
  const byWeek = new Map<string, PositionWeek[]>();
  for (const week of weeks) {
    const key = `${week.season}:${week.week}`;
    const rows = byWeek.get(key) ?? [];
    rows.push(week);
    byWeek.set(key, rows);
  }
  for (const rows of byWeek.values()) {
    const positions = new Set(rows.flatMap((item) => [...item.pointsByPosition.keys()]));
    for (const position of positions) {
      const leagueAverage = rows.reduce((sum, item) => sum + (item.pointsByPosition.get(position) ?? 0), 0) / rows.length;
      for (const item of rows) {
        const difference = (item.pointsByPosition.get(position) ?? 0) - leagueAverage;
        const careerKey = `${item.cohort}:${position}`;
        const careerRow = career.get(careerKey) ?? { total: 0, managerIds: item.managerIds, managerName: item.managerName, position, weeks: 0 };
        careerRow.total += difference;
        careerRow.weeks += 1;
        career.set(careerKey, careerRow);

        const seasonKey = `${item.season}:${item.cohort}:${position}`;
        const seasonRow = seasonTotals.get(seasonKey) ?? { total: 0, managerIds: item.managerIds, managerName: item.managerName, position, season: item.season, weeks: 0 };
        seasonRow.total += difference;
        seasonRow.weeks += 1;
        seasonTotals.set(seasonKey, seasonRow);
      }
    }
  }
  const toRow = (key: string, item: { total: number; managerIds: string[]; managerName: string; position: string; weeks: number; season?: string }) => row({
    key,
    managerIds: item.managerIds,
    managerName: item.managerName,
    context: `${item.position}${item.season ? ` · ${item.season}` : ''} · ${item.weeks} weeks · ${item.total >= 0 ? '+' : ''}${item.total.toFixed(1)} vs league average`,
    value: item.total,
    position: item.position,
  });
  return new Map([
    ['P05', [...career.entries()].map(([key, item]) => toRow(`position-career:${key}`, item))],
    ['P06', [...seasonTotals.entries()].map(([key, item]) => toRow(`position-season:${key}`, item))],
  ]);
}

const IDP_POSITIONS = new Set(['DE', 'DT', 'LB', 'OLB', 'ILB', 'CB', 'S', 'FS', 'SS', 'DB', 'DL']);

function eligible(slotValue: string, position: string | null): boolean {
  if (!position) return false;
  const slot = slotValue.toUpperCase().replaceAll('-', '_').replaceAll('/', '_');
  const normalizedPosition = position.toUpperCase();
  if (slot === normalizedPosition || (slot === 'DEF' && normalizedPosition === 'DST') || (slot === 'DST' && normalizedPosition === 'DEF')) return true;
  if (['FLEX', 'W_R_T', 'WR_RB_TE'].includes(slot)) return ['RB', 'WR', 'TE'].includes(normalizedPosition);
  if (slot === 'REC_FLEX') return ['RB', 'WR', 'TE'].includes(normalizedPosition);
  if (['SUPER_FLEX', 'QB_FLEX'].includes(slot)) return ['QB', 'RB', 'WR', 'TE'].includes(normalizedPosition);
  if (slot === 'WR_RB') return ['WR', 'RB'].includes(normalizedPosition);
  if (slot === 'IDP_FLEX') return IDP_POSITIONS.has(normalizedPosition);
  return false;
}

function maxLegalLineup(slots: string[], candidates: { id: string; points: number; position: string | null }[]): number | null {
  const starterSlots = slots.filter((slot) => !['BN', 'IR', 'TAXI', 'PUP'].includes(slot.toUpperCase()));
  if (starterSlots.length === 0) return null;
  const columnCount = candidates.length + starterSlots.length;
  const costs = starterSlots.map((slot) => [
    ...candidates.map((player) => eligible(slot, player.position) ? -player.points : 1_000_000),
    ...Array.from({ length: starterSlots.length }, () => 0),
  ]);
  const rowCount = starterSlots.length;
  const u = Array(rowCount + 1).fill(0) as number[];
  const v = Array(columnCount + 1).fill(0) as number[];
  const p = Array(columnCount + 1).fill(0) as number[];
  const way = Array(columnCount + 1).fill(0) as number[];
  for (let i = 1; i <= rowCount; i += 1) {
    p[0] = i;
    let column0 = 0;
    const minValues = Array(columnCount + 1).fill(Number.POSITIVE_INFINITY) as number[];
    const used = Array(columnCount + 1).fill(false) as boolean[];
    do {
      used[column0] = true;
      const row0 = p[column0];
      let delta = Number.POSITIVE_INFINITY;
      let column1 = 0;
      for (let column = 1; column <= columnCount; column += 1) {
        if (used[column]) continue;
        const cost = costs[row0 - 1][column - 1] - u[row0] - v[column];
        if (cost < minValues[column]) {
          minValues[column] = cost;
          way[column] = column0;
        }
        if (minValues[column] < delta) {
          delta = minValues[column];
          column1 = column;
        }
      }
      for (let column = 0; column <= columnCount; column += 1) {
        if (used[column]) {
          u[p[column]] += delta;
          v[column] -= delta;
        } else {
          minValues[column] -= delta;
        }
      }
      column0 = column1;
    } while (p[column0] !== 0);
    do {
      const column1 = way[column0];
      p[column0] = p[column1];
      column0 = column1;
    } while (column0 !== 0);
  }
  let total = 0;
  for (let column = 1; column <= columnCount; column += 1) {
    if (p[column] === 0 || column > candidates.length) continue;
    const player = candidates[column - 1];
    const slot = starterSlots[p[column] - 1];
    if (player && eligible(slot, player.position)) total += Math.max(0, player.points);
  }
  return total;
}

function lineupWeeks(seasons: SeasonData[], observations: PlayerObservation[], players: Record<string, SleeperPlayer>, stage: PlayerRecordStage): LineupWeek[] {
  const rows: LineupWeek[] = [];
  for (const season of seasons) {
    const slots = season.entry.rosterPositions;
    if (!slots || slots.length === 0) continue;
    const names = namesById(season);
    const ownersByRoster = new Map(season.rosters.map((roster) => [roster.roster_id, ownerIds(roster)]));
    for (let week = 1; week <= season.weeklyMatchups.length; week += 1) {
      for (const team of rowsForStage(season, week, stage, true)) {
        const managerIds = ownersByRoster.get(team.roster_id) ?? [];
        if (managerIds.length === 0) continue;
        const cohort = cohortFor(managerIds);
        const teamPlayers = new Set((team.players ?? []).filter((playerId) => !isEmptyStarterId(playerId)));
        const starterIds = [...new Set((team.starters ?? []).filter((playerId) => !isEmptyStarterId(playerId)))];
        if (teamPlayers.size === 0 || starterIds.length === 0) continue;
        if (starterIds.some((playerId) => !players[playerId]?.position)) continue;
        const pointMap = team.players_points ?? {};
        const actualScores = starterIds.map((playerId) => pointMap[playerId]);
        if (actualScores.some((value) => !Number.isFinite(value))) continue;
        const actual = actualScores.reduce((sum, value) => sum + value, 0);
        const candidates = [...teamPlayers].flatMap((id) => {
          const points = pointMap[id];
          if (!Number.isFinite(points)) return [];
          return [{ id, points, position: players[id]?.position ?? null }];
        });
        if (candidates.length === 0) continue;
        const optimal = maxLegalLineup(slots, candidates);
        if (optimal === null) continue;
        rows.push({
          managerIds,
          managerName: managerName(managerIds, names),
          cohort,
          season: season.entry.season,
          week,
          stage: week < (season.entry.playoffWeekStart ?? 15) ? 'regular' : 'playoffs',
          actual,
          optimal,
        });
      }
    }
  }
  return rows;
}

function lineupRecords(weeks: LineupWeek[]): Map<string, PlayerRecordRow[]> {
  const byCohort = new Map<string, LineupWeek[]>();
  for (const item of weeks) {
    const group = byCohort.get(item.cohort) ?? [];
    group.push(item);
    byCohort.set(item.cohort, group);
  }
  const efficiency: PlayerRecordRow[] = [];
  const perfect: PlayerRecordRow[] = [];
  const discipline: PlayerRecordRow[] = [];
  const leftOnBench: PlayerRecordRow[] = [];
  const highestOptimal: PlayerRecordRow[] = [];
  for (const [cohort, items] of byCohort) {
    const optimalPoints = items.reduce((sum, item) => sum + item.optimal, 0);
    const actualPoints = items.reduce((sum, item) => sum + item.actual, 0);
    const pointsLeft = items.map((item) => Math.max(0, item.optimal - item.actual));
    const averageLeft = pointsLeft.reduce((sum, value) => sum + value, 0) / items.length;
    const first = items[0];
    efficiency.push(row({ key: `efficiency:${cohort}`, managerIds: first.managerIds, managerName: first.managerName, context: `${items.length} lineup weeks · ${actualPoints.toFixed(1)} of ${optimalPoints.toFixed(1)} optimal points`, value: optimalPoints > 0 ? Math.min(actualPoints / optimalPoints, 1) : 0 }));
    perfect.push(row({ key: `perfect:${cohort}`, managerIds: first.managerIds, managerName: first.managerName, context: `${items.filter((item) => item.optimal - item.actual <= 0.01).length} of ${items.length} lineup weeks`, value: items.filter((item) => item.optimal - item.actual <= 0.01).length / items.length }));
    discipline.push(row({ key: `discipline:${cohort}`, managerIds: first.managerIds, managerName: first.managerName, context: `${items.length} lineup weeks`, value: averageLeft }));
    const bestWeek = items.reduce((best, item) => item.optimal - item.actual > best.optimal - best.actual ? item : best);
    leftOnBench.push(row({ key: `bench:${cohort}:${bestWeek.season}:${bestWeek.week}`, managerIds: bestWeek.managerIds, managerName: bestWeek.managerName, context: `${bestWeek.season} · Week ${bestWeek.week} · ${bestWeek.stage === 'regular' ? 'Regular season' : 'Playoffs'} · ${bestWeek.actual.toFixed(1)} started of ${bestWeek.optimal.toFixed(1)} optimal`, value: Math.max(0, bestWeek.optimal - bestWeek.actual) }));
    const high = items.reduce((best, item) => item.optimal > best.optimal ? item : best);
    highestOptimal.push(row({ key: `optimal:${cohort}:${high.season}:${high.week}`, managerIds: high.managerIds, managerName: high.managerName, context: `${high.season} · Week ${high.week} · ${high.stage === 'regular' ? 'Regular season' : 'Playoffs'}`, value: high.optimal }));
  }
  return new Map([['P08', efficiency], ['P09', perfect], ['P10', discipline], ['P11', leftOnBench], ['P12', highestOptimal]]);
}

function sortRows(definition: RecordDefinition, rows: PlayerRecordRow[]): PlayerRecordRow[] {
  return rows.sort((first, second) => (definition.direction === 'high' ? second.value - first.value : first.value - second.value)
    || first.subject.label.localeCompare(second.subject.label)
    || first.key.localeCompare(second.key));
}

function emptyRecordRows(): Map<string, PlayerRecordRow[]> {
  return new Map(definitions.slice(12).map((definition) => [idFor(definition.number), []]));
}

interface TeamRawStatWeek {
  managerIds: string[];
  managerName: string;
  cohort: string;
  season: string;
  week: number;
  stage: MatchupStage;
  valuesByPosition: Map<string | null, RawStatValues>;
}

interface PlayerRawStatWeek {
  managerIds: Set<string>;
  playerId: string;
  season: string;
  week: number;
  stage: MatchupStage;
  values: RawStatValues;
}

function rawStatValue(values: RawStatValues, key: RawStatKey): number {
  const value = values[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function addRawStatValues(target: RawStatValues, source: RawStatValues): void {
  for (const stat of RAW_STATS) {
    target[stat.key] = rawStatValue(target, stat.key) + rawStatValue(source, stat.key);
  }
}

function totalRawStat(weeks: { values: RawStatValues }[], key: RawStatKey): number {
  return weeks.reduce((sum, item) => sum + rawStatValue(item.values, key), 0);
}

function totalTeamRawStat(weeks: TeamRawStatWeek[], key: RawStatKey, position: string | null): number {
  return weeks.reduce((sum, item) => {
    if (position !== null) return sum + rawStatValue(item.valuesByPosition.get(position) ?? {}, key);
    return sum + [...item.valuesByPosition.values()].reduce((positionTotal, values) => positionTotal + rawStatValue(values, key), 0);
  }, 0);
}

function teamRow({
  key,
  managerIds,
  managerName,
  context,
  value,
  position,
}: {
  key: string;
  managerIds: string[];
  managerName: string;
  context: string;
  value: number;
  position: string | null;
}): PlayerRecordRow {
  return {
    key,
    managerIds,
    subject: { kind: 'team', label: managerName, position },
    context,
    value,
  };
}

function teamRawStatRows(weeks: TeamRawStatWeek[], stat: typeof RAW_STATS[number], period: 'career' | 'season' | 'week'): PlayerRecordRow[] {
  const groups = new Map<string, TeamRawStatWeek[]>();
  for (const item of weeks) {
    const groupKey = period === 'career'
      ? item.cohort
      : period === 'season'
        ? `${item.season}:${item.cohort}`
        : `${item.season}:${item.week}:${item.cohort}`;
    const group = groups.get(groupKey) ?? [];
    group.push(item);
    groups.set(groupKey, group);
  }

  return [...groups.entries()].flatMap(([groupKey, group]) => {
    const first = group[0];
    if (!first) return [];
    const positions = [...new Set(group.flatMap((item) => [...item.valuesByPosition.keys()].filter((position): position is string => position !== null)))].sort();
    const context = period === 'career'
      ? `${new Set(group.map((item) => item.season)).size} seasons · ${group.length} lineup weeks`
      : period === 'season'
        ? `${first.season} · ${group.length} lineup weeks`
        : `${first.season} · Week ${first.week} · ${first.stage === 'regular' ? 'Regular season' : 'Playoffs'}`;
    const rows = [null, ...positions].flatMap((position) => {
      const value = totalTeamRawStat(group, stat.key, position);
      if (value === 0) return [];
      return [teamRow({
        key: `team-raw:${stat.key}:${period}:${groupKey}:${position ?? 'all'}`,
        managerIds: first.managerIds,
        managerName: first.managerName,
        context: position ? `${context} · ${position}` : context,
        value,
        position,
      })];
    });
    return rows;
  });
}

function playerRawStatRows(weeks: PlayerRawStatWeek[], players: Record<string, SleeperPlayer>, stat: typeof RAW_STATS[number], period: 'career' | 'season' | 'week'): PlayerRecordRow[] {
  const groups = new Map<string, PlayerRawStatWeek[]>();
  for (const item of weeks) {
    const groupKey = period === 'career'
      ? item.playerId
      : period === 'season'
        ? `${item.season}:${item.playerId}`
        : `${item.season}:${item.week}:${item.playerId}`;
    const group = groups.get(groupKey) ?? [];
    group.push(item);
    groups.set(groupKey, group);
  }

  return [...groups.entries()].flatMap(([groupKey, group]) => {
    const first = group[0];
    if (!first) return [];
    const value = totalRawStat(group, stat.key);
    if (value === 0) return [];
    const player = players[first.playerId];
    const managerIds = [...new Set(group.flatMap((item) => [...item.managerIds]))];
    const context = period === 'career'
      ? `${new Set(group.map((item) => item.season)).size} seasons · ${group.length} rostered weeks`
      : period === 'season'
        ? `${first.season} · ${group.length} rostered weeks`
        : `${first.season} · Week ${first.week} · ${first.stage === 'regular' ? 'Regular season' : 'Playoffs'}`;
    return [row({
      key: `player-raw:${stat.key}:${period}:${groupKey}`,
      managerIds,
      managerName: player?.full_name?.trim() || first.playerId,
      context,
      value,
      position: player?.position?.toUpperCase() ?? null,
      playerId: first.playerId,
    })];
  });
}

function rawStatRecords({ seasons, players, rawStats, stage }: {
  seasons: SeasonData[];
  players: Record<string, SleeperPlayer>;
  rawStats: PlayerRawStatObservation[];
  stage: PlayerRecordStage;
}): Map<string, PlayerRecordRow[]> {
  const statsByWeek = new Map<string, Map<string, RawStatValues>>();
  for (const item of rawStats) {
    const weekKey = `${item.season}:${item.week}`;
    const playerStats = statsByWeek.get(weekKey) ?? new Map<string, RawStatValues>();
    playerStats.set(item.playerId, item.values);
    statsByWeek.set(weekKey, playerStats);
  }

  const teamWeeks: TeamRawStatWeek[] = [];
  const playerWeeks = new Map<string, PlayerRawStatWeek>();
  for (const season of seasons) {
    const ownersByRoster = new Map(season.rosters.map((roster) => [roster.roster_id, ownerIds(roster)]));
    const names = namesById(season);
    for (let week = 1; week <= season.weeklyMatchups.length; week += 1) {
      const statsForWeek = statsByWeek.get(`${season.entry.season}:${week}`);
      if (!statsForWeek) continue;
      const currentStage: MatchupStage = week < (season.entry.playoffWeekStart ?? 15) ? 'regular' : 'playoffs';
      for (const team of rowsForStage(season, week, stage, true)) {
        const managerIds = ownersByRoster.get(team.roster_id) ?? [];
        if (managerIds.length === 0) continue;
        const valuesByPosition = new Map<string | null, RawStatValues>();
        const starterIds = new Set((team.starters ?? []).filter((playerId) => !isEmptyStarterId(playerId)));
        let completeStarterStats = starterIds.size > 0;
        for (const playerId of starterIds) {
          const values = statsForWeek.get(playerId);
          if (!values) {
            completeStarterStats = false;
            continue;
          }
          const position = players[playerId]?.position?.toUpperCase() ?? null;
          const positionValues = valuesByPosition.get(position) ?? {};
          addRawStatValues(positionValues, values);
          valuesByPosition.set(position, positionValues);
        }
        if (completeStarterStats) {
          teamWeeks.push({
            managerIds,
            managerName: managerName(managerIds, names),
            cohort: cohortFor(managerIds),
            season: season.entry.season,
            week,
            stage: currentStage,
            valuesByPosition,
          });
        }

        for (const playerId of new Set([...(team.players ?? []), ...(team.starters ?? [])])) {
          const values = statsForWeek.get(playerId);
          if (!values) continue;
          const playerWeekKey = `${season.entry.season}:${week}:${playerId}`;
          const existing = playerWeeks.get(playerWeekKey);
          if (existing) {
            for (const managerId of managerIds) existing.managerIds.add(managerId);
          } else {
            playerWeeks.set(playerWeekKey, {
              managerIds: new Set(managerIds),
              playerId,
              season: season.entry.season,
              week,
              stage: currentStage,
              values,
            });
          }
        }
      }
    }
  }

  const rowsById = new Map<string, PlayerRecordRow[]>();
  const playerWeekRows = [...playerWeeks.values()];
  RAW_STATS.forEach((stat, index) => {
    const firstNumber = FIRST_RAW_STAT_RECORD_NUMBER + index * 6;
    rowsById.set(idFor(firstNumber), teamRawStatRows(teamWeeks, stat, 'career'));
    rowsById.set(idFor(firstNumber + 1), teamRawStatRows(teamWeeks, stat, 'season'));
    rowsById.set(idFor(firstNumber + 2), teamRawStatRows(teamWeeks, stat, 'week'));
    rowsById.set(idFor(firstNumber + 3), playerRawStatRows(playerWeekRows, players, stat, 'career'));
    rowsById.set(idFor(firstNumber + 4), playerRawStatRows(playerWeekRows, players, stat, 'season'));
    rowsById.set(idFor(firstNumber + 5), playerRawStatRows(playerWeekRows, players, stat, 'week'));
  });
  return rowsById;
}

export function calculatePlayerRecords({ seasons, players, rawStats = [], stage = 'all' }: {
  seasons: SeasonData[];
  players: Record<string, SleeperPlayer>;
  rawStats?: PlayerRawStatObservation[];
  stage?: PlayerRecordStage;
}): PlayerRecord[] {
  const observations = observationsFor(seasons, players, stage, true);
  const gameObservations = observationsFor(seasons, players, stage);
  const rowsById = new Map([
    ...emptyRecordRows(),
    ...aggregatePlayers(observations, gameObservations, players),
    ...positionCrownRows(positionWeeks(seasons, observations, stage)),
    ...rawStatRecords({ seasons, players, rawStats, stage }),
  ]);
  for (const [id, rows] of lineupRecords(lineupWeeks(seasons, observations, players, stage))) rowsById.set(id, rows);
  return definitions.map((definition) => ({
    id: idFor(definition.number),
    group: definition.group,
    title: definition.title,
    description: definition.description,
    format: definition.format,
    direction: definition.direction,
    rows: sortRows(definition, rowsById.get(idFor(definition.number)) ?? []),
  }));
}

function selectedChain(leagueChain: LeagueYearEntry[], timeframe: RecordBookTimeframe): LeagueYearEntry[] {
  return timeframe === 'all' ? leagueChain : leagueChain.slice(-Number(timeframe.slice(4)));
}

export async function getPlayerRecords(leagueChain: LeagueYearEntry[], timeframe: RecordBookTimeframe, stage: PlayerRecordStage): Promise<PlayerRecordBookData> {
  const chain = selectedChain(leagueChain, timeframe);
  const [seasons, players] = await Promise.all([loadSeasonHistory(chain), getPlayers()]);
  const playerIds = [...new Set(seasons.flatMap((season) => season.weeklyMatchups.flatMap((week) =>
    week.flatMap((matchup) => [...(matchup.players ?? []), ...(matchup.starters ?? [])].filter((playerId) => !isEmptyStarterId(playerId))),
  )))];
  let rawStats: PlayerRawStatObservation[] = [];
  let rawStatsUnavailable = false;
  try {
    rawStats = await getNflversePlayerStats({
      seasons: seasons.map(({ entry }) => entry.season),
      players,
      playerIds,
    });
  } catch (error) {
    rawStatsUnavailable = true;
    console.error('Failed to load nflverse raw statistics for the player record book', error);
  }
  const managers = new Map<string, string>();
  for (const season of seasons) {
    const names = namesById(season);
    for (const roster of season.rosters) {
      for (const managerId of ownerIds(roster)) managers.set(managerId, names.get(managerId) ?? managerId);
    }
  }
  const positions = [...new Set(Object.values(players).flatMap((player) => player.position ? [player.position.toUpperCase()] : []))]
    .sort((first, second) => first.localeCompare(second));
  return {
    records: calculatePlayerRecords({ seasons, players, rawStats, stage }),
    managers: [...managers].map(([id, name]) => ({ id, name })).sort((first, second) => first.name.localeCompare(second.name)),
    positions,
    seasons: seasons.map(({ entry }) => entry.season),
    rawStatsUnavailable,
  };
}

export function filterPlayerRecords({ records, managerId, position }: { records: PlayerRecord[]; managerId: string; position: string }): PlayerRecord[] {
  return records.map((record) => ({
    ...record,
    rows: record.rows.filter((item) => {
      if (managerId !== 'everyone' && !item.managerIds.includes(managerId)) return false;
      if (position === 'all') return item.subject.kind !== 'team' || item.subject.position === null;
      switch (item.subject.kind) {
        case 'manager': return !item.subject.position || item.subject.position === position;
        case 'player':
        case 'team': return item.subject.position === position;
      }
    }).sort((first, second) => (record.direction === 'high' ? second.value - first.value : first.value - second.value)
      || first.subject.label.localeCompare(second.subject.label)
      || first.key.localeCompare(second.key)),
  }));
}
