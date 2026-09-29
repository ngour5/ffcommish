const BASE_URL = 'https://api.sleeper.app/v1';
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

export function getUser(username: string) {
  return sleeperFetch<{
    user_id: string;
    username: string;
    display_name: string;
    avatar: string | null;
  } | null>(`/user/${username}`);
}

export function getUserLeagues(userId: string, season: string) {
  return sleeperFetch<League[]>(`/user/${userId}/leagues/nfl/${season}`);
}

export function getLeague(leagueId: string, options?: { revalidate?: number }) {
  return sleeperFetch<League>(`/league/${leagueId}`, options);
}

export function getLeagueRosters(leagueId: string, options?: { revalidate?: number }) {
  return sleeperFetch<Roster[]>(`/league/${leagueId}/rosters`, options);
}

export function getLeagueUsers(leagueId: string, options?: { revalidate?: number }) {
  return sleeperFetch<LeagueUser[]>(`/league/${leagueId}/users`, options);
}

export function getLeagueMatchups(leagueId: string, week: number, options?: { revalidate?: number }) {
  return sleeperFetch<Matchup[]>(`/league/${leagueId}/matchups/${week}`, options);
}

export function getLeagueWinnersBracket(leagueId: string, options?: { revalidate?: number }) {
  return sleeperFetch<BracketMatch[]>(`/league/${leagueId}/winners_bracket`, options);
}

export function getLeagueLosersBracket(leagueId: string, options?: { revalidate?: number }) {
  return sleeperFetch<BracketGame[]>(`/league/${leagueId}/losers_bracket`, options);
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

export function getLeagueDrafts(leagueId: string, options?: { revalidate?: number }) {
  return sleeperFetch<SleeperDraft[]>(`/league/${leagueId}/drafts`, options);
}

export function getDraftPicks(draftId: string, options?: { revalidate?: number }) {
  return sleeperFetch<SleeperDraftPick[]>(`/draft/${draftId}/picks`, options);
}

export function getLeagueTransactions(
  leagueId: string,
  week: number,
  options?: { revalidate?: number },
) {
  return sleeperFetch<SleeperTransaction[]>(`/league/${leagueId}/transactions/${week}`, options);
}

export interface SleeperDraft {
  draft_id: string;
  league_id: string;
  season: string;
  status: string;
  type: string;
}

export interface SleeperDraftPick {
  player_id: string;
  picked_by: string;
  roster_id: number;
  round: number;
  pick_no: number;
  draft_slot: number;
}

export interface SleeperTransaction {
  type: 'waiver' | 'free_agent' | 'trade' | string;
  status: string;
  status_updated: number;
  roster_ids: number[];
  adds: Record<string, number> | null;
  drops: Record<string, number> | null;
  transaction_id: string;
  leg: number;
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
  };
  roster_positions?: string[];
}

export interface LeagueYearEntry {
  season: string;
  leagueId: string;
  playoffWeekStart?: number;
  rosterPositions?: string[];
}

export async function getLeagueChain(
  leagueId: string,
  options?: { revalidate?: number },
): Promise<LeagueYearEntry[]> {
  const chain: LeagueYearEntry[] = [];
  let currentId: string | null = leagueId;
  const visited = new Set<string>();

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const league = await getLeague(currentId, options);
    chain.unshift({
      season: league.season,
      leagueId: currentId,
      playoffWeekStart: league.settings?.playoff_week_start,
      rosterPositions: league.roster_positions,
    });
    currentId = league.previous_league_id;
  }

  return chain;
}

export interface Roster {
  roster_id: number;
  owner_id: string;
  co_owners: string[] | null;
  settings: {
    wins: number;
    losses: number;
    ties: number;
    fpts: number;
    fpts_decimal: number;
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
