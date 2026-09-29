import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { parse } from 'csv-parse';
import type { PlayerRawStatObservation, RawStatKey } from './player-records';
import type { SleeperPlayer } from './sleeper';

type CsvRow = Record<string, string>;
type SleeperIdsByGsis = Map<string, Set<string>>;

const PLAYER_STAT_FIELDS = [
  ['passing_yards', 'passing_yards'],
  ['passing_tds', 'passing_tds'],
  ['passing_interceptions', 'passing_interceptions'],
  ['rushing_yards', 'rushing_yards'],
  ['rushing_tds', 'rushing_tds'],
  ['receptions', 'receptions'],
  ['receiving_yards', 'receiving_yards'],
  ['receiving_tds', 'receiving_tds'],
  ['fg_made', 'fg_made'],
  ['fumbles_total', 'fumbles'],
] satisfies [string, Exclude<RawStatKey, 'defensive_tds'>][];

const PLAYER_COLUMNS = [
  'player_id',
  'season',
  'week',
  'season_type',
  ...PLAYER_STAT_FIELDS.map(([field]) => field),
];

const TEAM_COLUMNS = ['season', 'week', 'team', 'season_type', 'def_tds'];
const ROSTER_COLUMNS = ['season', 'gsis_id', 'sleeper_id'];
const NFLVERSE_BASE_URL = 'https://github.com/nflverse/nflverse-data/releases/download';
const DATA_REVALIDATE_SECONDS = 86_400;
const PLAYER_STATS_CACHE_TTL_MS = DATA_REVALIDATE_SECONDS * 1000;
const PLAYER_STATS_REQUEST_TIMEOUT_MS = 12_000;
const MAX_PLAYER_STATS_CACHE_ENTRIES = 4;
const FIRST_SUPPORTED_SEASON = 1999;
const TEAM_CODE_ALIASES: Readonly<Record<string, string>> = {
  LA: 'LAR',
  STL: 'LAR',
  SD: 'LAC',
  JAC: 'JAX',
  OAK: 'LV',
  WAS: 'WSH',
};

const playerStatsCache = new Map<string, {
  expiresAt: number;
  promise: Promise<PlayerRawStatObservation[]>;
}>();

export function canonicalNflverseTeamCode(team: string): string {
  const code = team.trim().toUpperCase();
  return TEAM_CODE_ALIASES[code] ?? code;
}

function isCsvRow(value: unknown): value is CsvRow {
  return value !== null
    && typeof value === 'object'
    && !Array.isArray(value)
    && Object.values(value).every((item) => typeof item === 'string');
}

async function* responseChunks(body: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = body.getReader();
  let completed = false;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) {
        completed = true;
        return;
      }
      yield chunk.value;
    }
  } finally {
    if (!completed) await reader.cancel();
    reader.releaseLock();
  }
}

async function readCsvRows(response: Response, url: string, requiredColumns: string[], visit: (row: CsvRow) => void, compressed = false): Promise<void> {
  if (!response.body) throw new Error(`nflverse response has no body: ${url}`);

  const parser = parse({ columns: true, bom: true, skip_empty_lines: true });
  const consumeRows = async () => {
    let rowCount = 0;
    for await (const candidate of parser) {
      if (!isCsvRow(candidate)) throw new Error(`nflverse CSV row is not a string record: ${url}`);
      if (rowCount === 0) {
        const missingColumns = requiredColumns.filter((column) => !Object.hasOwn(candidate, column));
        if (missingColumns.length > 0) {
          throw new Error(`nflverse CSV is missing columns (${missingColumns.join(', ')}): ${url}`);
        }
      }
      rowCount += 1;
      visit(candidate);
    }
    if (rowCount === 0) throw new Error(`nflverse CSV has no data rows: ${url}`);
  };

  const source = Readable.from(responseChunks(response.body));
  const parsePipeline = compressed
    ? pipeline(source, createGunzip(), parser)
    : pipeline(source, parser);
  await Promise.all([parsePipeline, consumeRows()]);
}

async function fetchNflverseCsv(url: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(url, { next: { revalidate: DATA_REVALIDATE_SECONDS }, signal });
  if (!response.ok) throw new Error(`nflverse fetch failed: ${response.status} ${response.statusText} for ${url}`);
  return response;
}

function addCandidate(map: SleeperIdsByGsis, gsisIdValue: string | null | undefined, sleeperIdValue: string | null | undefined): void {
  const gsisId = typeof gsisIdValue === 'string' ? gsisIdValue.trim() : '';
  const sleeperId = typeof sleeperIdValue === 'string' ? sleeperIdValue.trim() : '';
  if (!gsisId || !sleeperId || gsisId === '0') return;
  const candidates = map.get(gsisId) ?? new Set<string>();
  candidates.add(sleeperId);
  map.set(gsisId, candidates);
}

function playerIdsByGsis({
  rosterCandidates,
  fallbackRosterCandidates,
  sleeperCandidates,
}: {
  rosterCandidates: SleeperIdsByGsis;
  fallbackRosterCandidates: SleeperIdsByGsis;
  sleeperCandidates: SleeperIdsByGsis;
}): Map<string, string> {
  const result = new Map<string, string>();
  const gsisIds = new Set([...rosterCandidates.keys(), ...fallbackRosterCandidates.keys(), ...sleeperCandidates.keys()]);
  for (const gsisId of gsisIds) {
    const candidates = rosterCandidates.get(gsisId)
      ?? fallbackRosterCandidates.get(gsisId)
      ?? sleeperCandidates.get(gsisId);
    if (candidates?.size === 1) {
      const [playerId] = candidates;
      if (playerId) result.set(gsisId, playerId);
    }
  }
  return result;
}

function numberField(row: CsvRow, field: string, season: string, week: number): number | undefined {
  const value = row[field]?.trim();
  if (value === undefined || value === '' || value.toUpperCase() === 'NA') return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`Invalid nflverse ${field} value for ${season} week ${week}: ${value}`);
  return parsed;
}

function seasonWeek(row: CsvRow, expectedSeason: string): { season: string; week: number } | null {
  if (row.season?.trim() !== expectedSeason || row.season_type?.trim().toUpperCase() !== 'REG') return null;
  const week = Number(row.week);
  if (!Number.isInteger(week) || week < 1 || week > 18) {
    throw new Error(`Invalid nflverse week for ${expectedSeason}: ${row.week ?? 'missing'}`);
  }
  return { season: expectedSeason, week };
}

export function parseNflversePlayerRow(row: CsvRow, season: string, playerIdByGsis: Map<string, string>): PlayerRawStatObservation | null {
  const period = seasonWeek(row, season);
  if (!period) return null;
  const playerId = playerIdByGsis.get(row.player_id?.trim() ?? '');
  if (!playerId) return null;

  const values: PlayerRawStatObservation['values'] = {};
  for (const [sourceField, targetField] of PLAYER_STAT_FIELDS) {
    const value = numberField(row, sourceField, period.season, period.week);
    if (value !== undefined) values[targetField] = value;
  }
  return { playerId, ...period, values };
}

export function parseNflverseTeamRow(row: CsvRow, season: string, playerIdsByTeam: Map<string, string[]>): PlayerRawStatObservation[] {
  const period = seasonWeek(row, season);
  if (!period) return [];
  const team = canonicalNflverseTeamCode(row.team ?? '');
  const playerIds = playerIdsByTeam.get(team) ?? [];
  if (playerIds.length === 0) return [];
  const defensiveTouchdowns = numberField(row, 'def_tds', period.season, period.week);
  if (defensiveTouchdowns === undefined) return [];
  return playerIds.map((playerId) => ({
    playerId,
    ...period,
    values: { defensive_tds: defensiveTouchdowns },
  }));
}

function trackedDefenseIdsByTeam(playerIds: Set<string>, players: Record<string, SleeperPlayer>): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const playerId of playerIds) {
    const player = players[playerId];
    const team = player?.position?.toUpperCase() === 'DEF' && typeof player.team === 'string' ? canonicalNflverseTeamCode(player.team) : '';
    if (!team) continue;
    const teamPlayerIds = result.get(team) ?? [];
    teamPlayerIds.push(playerId);
    result.set(team, teamPlayerIds);
  }
  return result;
}

async function loadSeasonStats({
  season,
  playerIds,
  players,
  defenseIdsByTeam,
  rosterCandidates,
  fallbackRosterCandidates,
  signal,
}: {
  season: string;
  playerIds: string[];
  players: Record<string, SleeperPlayer>;
  defenseIdsByTeam: Map<string, string[]>;
  rosterCandidates: SleeperIdsByGsis;
  fallbackRosterCandidates: SleeperIdsByGsis;
  signal: AbortSignal;
}): Promise<PlayerRawStatObservation[]> {
  const playerUrl = `${NFLVERSE_BASE_URL}/stats_player/stats_player_week_${season}.csv.gz`;
  const teamUrl = `${NFLVERSE_BASE_URL}/stats_team/stats_team_week_${season}.csv.gz`;
  const [playerResponse, teamResponse] = await Promise.all([
    fetchNflverseCsv(playerUrl, signal),
    fetchNflverseCsv(teamUrl, signal),
  ]);

  const sleeperCandidates: SleeperIdsByGsis = new Map();
  for (const playerId of playerIds) {
    const player = players[playerId];
    if (player && typeof player.gsis_id === 'string') addCandidate(sleeperCandidates, player.gsis_id, playerId);
  }
  const gsisToSleeperId = playerIdsByGsis({ rosterCandidates, fallbackRosterCandidates, sleeperCandidates });

  const result: PlayerRawStatObservation[] = [];
  await Promise.all([
    readCsvRows(playerResponse, playerUrl, PLAYER_COLUMNS, (row) => {
      const observation = parseNflversePlayerRow(row, season, gsisToSleeperId);
      if (observation) result.push(observation);
    }, true),
    readCsvRows(teamResponse, teamUrl, TEAM_COLUMNS, (row) => {
      result.push(...parseNflverseTeamRow(row, season, defenseIdsByTeam));
    }, true),
  ]);
  return result;
}

async function loadSeasonRosterCandidates({ season, playerIdSet, signal }: {
  season: string;
  playerIdSet: Set<string>;
  signal: AbortSignal;
}): Promise<SleeperIdsByGsis> {
  const rosterUrl = `${NFLVERSE_BASE_URL}/rosters/roster_${season}.csv`;
  const rosterResponse = await fetchNflverseCsv(rosterUrl, signal);
  const candidates: SleeperIdsByGsis = new Map();
  await readCsvRows(rosterResponse, rosterUrl, ROSTER_COLUMNS, (row) => {
    if (row.season?.trim() !== season) return;
    const sleeperId = row.sleeper_id?.trim();
    if (sleeperId && playerIdSet.has(sleeperId)) addCandidate(candidates, row.gsis_id, sleeperId);
  });
  return candidates;
}

interface NflversePlayerStatsInput {
  seasons: string[];
  players: Record<string, SleeperPlayer>;
  playerIds: string[];
}

function playerStatsCacheKey({ seasons, players, playerIds }: NflversePlayerStatsInput): string {
  const playerMetadata = [...new Set(playerIds)].sort().map((playerId) => {
    const player = players[playerId];
    return [playerId, player?.gsis_id ?? null, player?.position ?? null, player?.team ?? null];
  });
  return JSON.stringify({ seasons: [...new Set(seasons)].sort(), playerMetadata });
}

async function loadNflversePlayerStats({ seasons, players, playerIds }: NflversePlayerStatsInput, signal: AbortSignal): Promise<PlayerRawStatObservation[]> {
  const playerIdSet = new Set(playerIds);
  if (playerIdSet.size === 0) return [];
  const defenseIdsByTeam = trackedDefenseIdsByTeam(playerIdSet, players);
  const supportedSeasons = [...new Set(seasons)].filter((season) => {
    const year = Number(season);
    return /^\d{4}$/.test(season) && Number.isInteger(year) && year >= FIRST_SUPPORTED_SEASON && year <= new Date().getUTCFullYear();
  });
  const seasonRosterResults = await Promise.all(supportedSeasons.map(async (season) => ({
    season,
    candidates: await loadSeasonRosterCandidates({ season, playerIdSet, signal }),
  })));
  const rosterCandidatesBySeason = new Map<string, SleeperIdsByGsis>();
  const allRosterCandidates: SleeperIdsByGsis = new Map();
  for (const { season, candidates } of seasonRosterResults) {
    rosterCandidatesBySeason.set(season, candidates);
    for (const [gsisId, sleeperIds] of candidates) {
      for (const sleeperId of sleeperIds) addCandidate(allRosterCandidates, gsisId, sleeperId);
    }
  }
  const perSeason = await Promise.all(supportedSeasons.map((season) => loadSeasonStats({
    season,
    playerIds,
    players,
    defenseIdsByTeam,
    rosterCandidates: rosterCandidatesBySeason.get(season) ?? new Map<string, Set<string>>(),
    fallbackRosterCandidates: allRosterCandidates,
    signal,
  })));
  return perSeason.flat();
}

export function getNflversePlayerStats(input: NflversePlayerStatsInput): Promise<PlayerRawStatObservation[]> {
  if (input.playerIds.length === 0) return Promise.resolve([]);

  const now = Date.now();
  for (const [key, entry] of playerStatsCache) {
    if (entry.expiresAt <= now) playerStatsCache.delete(key);
  }

  const key = playerStatsCacheKey(input);
  const cached = playerStatsCache.get(key);
  if (cached) return cached.promise;

  if (playerStatsCache.size >= MAX_PLAYER_STATS_CACHE_ENTRIES) {
    const oldestKey = playerStatsCache.keys().next().value;
    if (oldestKey !== undefined) playerStatsCache.delete(oldestKey);
  }

  const promise = loadNflversePlayerStats(input, AbortSignal.timeout(PLAYER_STATS_REQUEST_TIMEOUT_MS));
  const entry = { expiresAt: now + PLAYER_STATS_CACHE_TTL_MS, promise };
  playerStatsCache.set(key, entry);
  void promise.catch(() => {
    if (playerStatsCache.get(key) === entry) playerStatsCache.delete(key);
  });
  return promise;
}
