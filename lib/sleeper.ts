import { isEspnLeagueId } from './espn-id';

const BASE_URL = 'https://api.sleeper.app/v1';

/**
 * Linked ESPN seasons are served under virtual league IDs (`espn-<id>-<season>`)
 * in Sleeper's shapes, so every caller here gets combined Sleeper + ESPN
 * history without knowing about ESPN. Loaded lazily: it pulls in Prisma.
 */
function espn() {
  return import('./espn');
}
const PLAYER_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

let playersCache: {
  expiresAt: number;
  promise: Promise<Record<string, SleeperPlayer>>;
} | null = null;

async function sleeperFetch<T>(path: string, options?: { revalidate?: number }): Promise<T> {
  const fetchOptions: RequestInit = options?.revalidate !== undefined
    ? { next: { revalidate: options.revalidate } }
    : { cache: 'no-store' };
  const res = await fetch(`${BASE_URL}${path}`, fetchOptions);
  if (!res.ok) {
    throw new Error(`Sleeper API error: ${res.status} ${res.statusText} for ${path}`);
  }
  return res.json();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(record: Record<string, unknown>, key: string, context: string): string {
  const value = record[key];
  if (typeof value !== 'string') throw new Error(`Invalid Sleeper ${context}: ${key} must be a string`);
  return value;
}

function optionalNullableString(value: unknown, context: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new Error(`Invalid Sleeper ${context}: expected a string or null`);
  return value;
}

function optionalNullableNumber(value: unknown, context: string): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid Sleeper ${context}: expected a finite number or null`);
  }
  return value;
}

function requiredNumber(record: Record<string, unknown>, key: string, context: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid Sleeper ${context}: ${key} must be a finite number`);
  }
  return value;
}

function optionalNumberMap(value: unknown, context: string): Record<string, number> | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) throw new Error(`Invalid Sleeper ${context}: expected a slot-to-roster map`);
  const result: Record<string, number> = {};
  for (const [slot, rosterId] of Object.entries(value)) {
    if (!/^\d+$/.test(slot) || typeof rosterId !== 'number' || !Number.isFinite(rosterId)) {
      throw new Error(`Invalid Sleeper ${context}: slots and roster IDs must be numeric`);
    }
    result[slot] = rosterId;
  }
  return result;
}

function optionalPlayerRosterMap(value: unknown, context: string): Record<string, number> | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) throw new Error(`Invalid Sleeper ${context}: expected a player-to-roster map`);
  const result: Record<string, number> = {};
  for (const [playerId, rosterId] of Object.entries(value)) {
    if (typeof rosterId !== 'number' || !Number.isFinite(rosterId)) {
      throw new Error(`Invalid Sleeper ${context}: roster IDs must be finite numbers`);
    }
    result[playerId] = rosterId;
  }
  return result;
}

function numberList(value: unknown, context: string): number[] {
  if (!Array.isArray(value)) throw new Error(`Invalid Sleeper ${context}: expected an array`);
  const items: unknown[] = value;
  const result: number[] = [];
  for (const item of items) {
    if (typeof item !== 'number' || !Number.isFinite(item)) {
      throw new Error(`Invalid Sleeper ${context}: expected finite numbers`);
    }
    result.push(item);
  }
  return result;
}

function parseTradedDraftPick(value: unknown): SleeperTradedDraftPick {
  if (!isRecord(value)) throw new Error('Invalid Sleeper traded draft pick: expected an object');
  return {
    season: requiredString(value, 'season', 'traded draft pick'),
    round: requiredNumber(value, 'round', 'traded draft pick'),
    roster_id: requiredNumber(value, 'roster_id', 'traded draft pick'),
    previous_owner_id: requiredNumber(value, 'previous_owner_id', 'traded draft pick'),
    owner_id: requiredNumber(value, 'owner_id', 'traded draft pick'),
  };
}

function parseTransaction(value: unknown): SleeperTransaction {
  if (!isRecord(value)) throw new Error('Invalid Sleeper transaction: expected an object');
  const type = requiredString(value, 'type', 'transaction');
  const rosterIds = numberList(value.roster_ids, 'transaction roster_ids');
  const settingsValue = value.settings;
  let settings: SleeperTransaction['settings'];
  if (settingsValue === undefined || settingsValue === null) {
    settings = undefined;
  } else if (isRecord(settingsValue)) {
    settings = { waiver_bid: optionalNullableNumber(settingsValue.waiver_bid, 'transaction settings.waiver_bid') };
  } else {
    throw new Error('Invalid Sleeper transaction: settings must be an object or null');
  }
  return {
    transaction_id: requiredString(value, 'transaction_id', 'transaction'),
    type: type === 'trade' || type === 'waiver' || type === 'free_agent' ? type : 'other',
    status: requiredString(value, 'status', 'transaction'),
    roster_ids: rosterIds,
    adds: optionalPlayerRosterMap(value.adds, 'transaction adds'),
    drops: optionalPlayerRosterMap(value.drops, 'transaction drops'),
    draft_picks: value.draft_picks === undefined || value.draft_picks === null
      ? []
      : parseList(value.draft_picks, 'transaction draft picks', parseTradedDraftPick),
    settings,
  };
}

function parseDraft(value: unknown): SleeperDraft {
  if (!isRecord(value)) throw new Error('Invalid Sleeper draft: expected an object');
  return {
    draft_id: requiredString(value, 'draft_id', 'draft'),
    season: requiredString(value, 'season', 'draft'),
    status: requiredString(value, 'status', 'draft'),
    slot_to_roster_id: optionalNumberMap(value.slot_to_roster_id, 'draft slot_to_roster_id'),
  };
}

function parseDraftPick(value: unknown): SleeperDraftPick {
  if (!isRecord(value)) throw new Error('Invalid Sleeper draft pick: expected an object');
  const keeper = value.is_keeper;
  if (keeper !== undefined && keeper !== null && typeof keeper !== 'boolean') {
    throw new Error('Invalid Sleeper draft pick: is_keeper must be a boolean or null');
  }
  return {
    player_id: optionalNullableString(value.player_id, 'draft pick player_id'),
    picked_by: optionalNullableString(value.picked_by, 'draft pick picked_by'),
    roster_id: optionalNullableNumber(value.roster_id, 'draft pick roster_id'),
    round: optionalNullableNumber(value.round, 'draft pick round'),
    draft_slot: optionalNullableNumber(value.draft_slot, 'draft pick draft_slot'),
    pick_no: optionalNullableNumber(value.pick_no, 'draft pick pick_no'),
    is_keeper: keeper ?? null,
  };
}

function parseList<T>(value: unknown, context: string, parseItem: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Error(`Invalid Sleeper ${context}: expected an array`);
  const items: unknown[] = value;
  return items.map(parseItem);
}

export async function getLeagueTransactions(leagueId: string, week: number, options?: { revalidate?: number }) {
  if (isEspnLeagueId(leagueId)) return (await espn()).getEspnTransactions(leagueId, week);
  const value = await sleeperFetch<unknown>(`/league/${encodeURIComponent(leagueId)}/transactions/${week}`, options);
  return parseList(value, 'transactions', parseTransaction);
}

export async function getLeagueDrafts(leagueId: string, options?: { revalidate?: number }) {
  if (isEspnLeagueId(leagueId)) return (await espn()).getEspnDrafts(leagueId);
  const value = await sleeperFetch<unknown>(`/league/${encodeURIComponent(leagueId)}/drafts`, options);
  return parseList(value, 'drafts', parseDraft);
}

export async function getDraftPicks(draftId: string, options?: { revalidate?: number }) {
  if (isEspnLeagueId(draftId)) return (await espn()).getEspnDraftPicks(draftId);
  const value = await sleeperFetch<unknown>(`/draft/${encodeURIComponent(draftId)}/picks`, options);
  return parseList(value, 'draft picks', parseDraftPick);
}

export async function getDraft(draftId: string, options?: { revalidate?: number }) {
  if (isEspnLeagueId(draftId)) return (await espn()).getEspnDraft(draftId);
  const value = await sleeperFetch<unknown>(`/draft/${encodeURIComponent(draftId)}`, options);
  return parseDraft(value);
}

/** A Sleeper user by username or user ID. */
export function getUser(usernameOrId: string, options?: { revalidate?: number }) {
  return sleeperFetch<{
    user_id: string;
    username: string;
    display_name: string;
    avatar: string | null;
  } | null>(`/user/${encodeURIComponent(usernameOrId)}`, options);
}

export function getUserLeagues(userId: string, season: string) {
  return sleeperFetch<League[]>(`/user/${userId}/leagues/nfl/${season}`);
}

export async function getLeague(leagueId: string, options?: { revalidate?: number }): Promise<League> {
  if (isEspnLeagueId(leagueId)) return (await espn()).getEspnLeague(leagueId);
  return sleeperFetch<League>(`/league/${leagueId}`, options);
}

export async function getLeagueRosters(leagueId: string, options?: { revalidate?: number }): Promise<Roster[]> {
  if (isEspnLeagueId(leagueId)) return (await espn()).getEspnRosters(leagueId);
  return sleeperFetch<Roster[]>(`/league/${leagueId}/rosters`, options);
}

export async function getLeagueUsers(leagueId: string, options?: { revalidate?: number }): Promise<LeagueUser[]> {
  if (isEspnLeagueId(leagueId)) return (await espn()).getEspnUsers(leagueId);
  return sleeperFetch<LeagueUser[]>(`/league/${leagueId}/users`, options);
}

export async function getLeagueMatchups(leagueId: string, week: number, options?: { revalidate?: number }): Promise<Matchup[]> {
  if (isEspnLeagueId(leagueId)) return (await espn()).getEspnMatchups(leagueId, week);
  return sleeperFetch<Matchup[]>(`/league/${leagueId}/matchups/${week}`, options);
}

export async function getLeagueWinnersBracket(leagueId: string, options?: { revalidate?: number }): Promise<BracketMatch[]> {
  if (isEspnLeagueId(leagueId)) return (await espn()).getEspnWinnersBracket(leagueId);
  return sleeperFetch<BracketMatch[]>(`/league/${leagueId}/winners_bracket`, options);
}

export async function getLeagueLosersBracket(leagueId: string, options?: { revalidate?: number }): Promise<BracketMatch[]> {
  if (isEspnLeagueId(leagueId)) return [];
  return sleeperFetch<BracketMatch[]>(`/league/${leagueId}/losers_bracket`, options);
}

export function getNFLState() {
  return sleeperFetch<NFLState>(`/state/nfl`);
}

export function getPlayers() {
  if (playersCache && playersCache.expiresAt > Date.now()) return playersCache.promise;

  const promise = sleeperFetch<Record<string, SleeperPlayer>>('/players/nfl');
  const cacheEntry = { expiresAt: Date.now() + PLAYER_CACHE_TTL_MS, promise };
  playersCache = cacheEntry;
  void promise.catch(() => {
    if (playersCache === cacheEntry) playersCache = null;
  });
  return promise;
}

export interface League {
  league_id: string;
  name: string;
  season: string;
  total_rosters: number;
  status: string;
  commissioner_id: string;
  avatar: string | null;
  previous_league_id: string | null;
  settings?: {
    playoff_week_start?: number;
    playoff_teams?: number;
    /** Number of divisions; 0 or absent means the league has none. */
    divisions?: number;
    /** 1 when every team also plays the league median each week. */
    league_average_match?: number;
  };
  /** Free-form league metadata; division names live under `division_<n>`. */
  metadata?: Record<string, string> | null;
  /** Stat-key-to-weight map; shares key names with projection/stat lines. */
  scoring_settings?: Record<string, number>;
  roster_positions?: string[];
}

export interface SleeperTransaction {
  transaction_id: string;
  type: 'trade' | 'waiver' | 'free_agent' | 'other';
  status: string;
  roster_ids: number[];
  adds?: Record<string, number>;
  drops?: Record<string, number>;
  draft_picks: SleeperTradedDraftPick[];
  settings?: { waiver_bid?: number | null };
}

export interface SleeperTradedDraftPick {
  season: string;
  round: number;
  roster_id: number;
  previous_owner_id: number;
  owner_id: number;
}

export interface SleeperDraft {
  draft_id: string;
  season: string;
  status: string;
  slot_to_roster_id: Record<string, number> | null;
}

export interface SleeperDraftPick {
  player_id: string | null;
  picked_by: string | null;
  roster_id: number | null;
  round: number | null;
  draft_slot: number | null;
  pick_no: number | null;
  is_keeper: boolean | null;
}

export interface LeagueYearEntry {
  season: string;
  leagueId: string;
  playoffWeekStart?: number;
  playoffTeams?: number;
  rosterPositions?: string[];
}

export async function getLeagueChain(
  leagueId: string,
  options?: { revalidate?: number },
): Promise<LeagueYearEntry[]> {
  const chain: LeagueYearEntry[] = [];
  let currentId: string | null = leagueId;
  const visited = new Set<string>();
  let espnChecked = false;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const thisId: string = currentId;
    let league: League;
    try {
      league = await getLeague(thisId, options);
    } catch (error) {
      // A linked ESPN season that ESPN won't serve shouldn't take down the
      // Sleeper history in front of it: stop the chain there instead.
      if (isEspnLeagueId(thisId) && chain.length > 0) break;
      throw error;
    }
    chain.unshift({
      season: league.season,
      leagueId: thisId,
      playoffWeekStart: league.settings?.playoff_week_start,
      playoffTeams: league.settings?.playoff_teams,
      rosterPositions: league.roster_positions,
    });
    currentId = league.previous_league_id;

    // Past the first Sleeper season, continue into its linked ESPN seasons.
    if (!currentId && !espnChecked && !isEspnLeagueId(thisId)) {
      espnChecked = true;
      currentId = await linkedEspnPredecessor(chain);
    }
  }

  return chain;
}

/** The newest linked ESPN season older than the chain's first Sleeper season. */
async function linkedEspnPredecessor(chain: LeagueYearEntry[]): Promise<string | null> {
  try {
    const [{ getEspnLinkForLeagues }, { espnVirtualLeagueId }] = await Promise.all([
      import('./espn-links'),
      import('./espn-id'),
    ]);
    const link = await getEspnLinkForLeagues(chain.map((entry) => entry.leagueId));
    if (!link) return null;
    const firstSeason = Number(chain[0].season);
    const previous = link.seasons.filter((season) => season < firstSeason).sort((a, b) => b - a)[0];
    return previous !== undefined ? espnVirtualLeagueId(link.espnLeagueId, previous) : null;
  } catch {
    return null;
  }
}

export interface Roster {
  roster_id: number;
  owner_id: string;
  co_owners: string[] | null;
  finalFinish?: number;
  settings: {
    wins: number;
    losses: number;
    ties: number;
    fpts: number;
    fpts_decimal: number;
    /** 1-based division, when the league has divisions. */
    division?: number;
  };
}

export interface LeagueUser {
  user_id: string;
  username: string;
  display_name: string;
  avatar: string | null;
  is_owner: boolean;
  metadata?: { team_name?: string };
}

export interface Matchup {
  roster_id: number;
  matchup_id: number;
  points: number;
  players: string[];
  starters: string[];
  players_points: Record<string, number>;
}

export interface BracketGame {
  r: number;
  m: number;
  t1: number | { w: number } | { l: number };
  t2: number | { w: number } | { l: number };
  w?: number | null;
  l?: number | null;
  p?: number | null;
}

export interface SleeperPlayer {
  player_id: string;
  full_name: string | null;
  gsis_id?: string | null;
  position: string | null;
  team: string | null;
  injury_status: string | null;
}

export interface BracketMatch extends BracketGame {
  w: number | null;
  l: number | null;
}

export interface NFLState {
  season: string;
  week: number;
  season_type: string;
  display_week: number;
}
