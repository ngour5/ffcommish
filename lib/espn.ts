/**
 * ESPN fantasy football, served in Sleeper's shapes.
 *
 * A league that moved from ESPN to Sleeper keeps its old seasons on ESPN. The
 * rest of the app only speaks Sleeper (League / Roster / LeagueUser / Matchup /
 * bracket / draft / transaction), so rather than teach every feature a second
 * data model, each linked ESPN season is exposed under a virtual league ID
 * (`espn-<espnLeagueId>-<season>`) and `lib/sleeper.ts` routes those IDs here.
 * `getLeagueChain` then walks from the first Sleeper season into the ESPN
 * seasons via `previous_league_id`, so records, rivalries, owners, players and
 * the season pages all see one combined history.
 *
 * ⚠️ ESPN's fantasy API (lm-api-reads.fantasy.espn.com/apis/v3) is
 * UNDOCUMENTED. Field paths here follow the community clients (cwendt94's
 * espn-api, ffscrapr). The server reads public leagues live and never holds
 * an ESPN login. ESPN refuses private leagues (and most seasons before 2019),
 * so for those the commissioner pastes each season's JSON from their own
 * signed-in browser (lib/espn-snapshot.ts); a pasted season is used instead of
 * a live read, without per-week lineups or transactions.
 *
 * Identity: ESPN members are SWID GUIDs, not Sleeper user IDs. The league's
 * link row maps each ESPN member to a Sleeper user so an owner's ESPN and
 * Sleeper seasons count as one career; an unmapped member gets a stable
 * `espn-<guid>` ID of their own. ESPN players are matched to Sleeper player
 * IDs by name + position (team defenses by NFL team); a player with no single
 * match keeps an `espn-p<id>` ID.
 */
import type {
  BracketMatch,
  League,
  LeagueUser,
  Matchup,
  Roster,
  SleeperDraft,
  SleeperDraftPick,
  SleeperPlayer,
  SleeperTransaction,
} from './sleeper';
import { getEspnLinkByEspnId, getEspnSnapshots, type EspnLink } from './espn-links';
import { SAME_AS_PREFIX, espnOwnerId, espnVirtualLeagueId, parseEspnLeagueId } from './espn-id';
import { ESPN_HISTORY_CUTOFF } from './espn-snapshot';

const ESPN_BASE_URL = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl';
const MEMORY_TTL_MS = 10 * 60 * 1000;

export { SAME_AS_PREFIX, espnOwnerId, espnVirtualLeagueId, isEspnLeagueId, parseEspnLeagueId } from './espn-id';

// ---------------------------------------------------------------------------
// Raw ESPN shapes (only the fields read here)

export interface EspnMember {
  id: string;
  displayName?: string;
  firstName?: string;
  lastName?: string;
  isLeagueManager?: boolean;
}

export interface EspnTeam {
  id: number;
  name?: string;
  location?: string;
  nickname?: string;
  abbrev?: string;
  owners?: string[];
  primaryOwner?: string;
  divisionId?: number;
  rankFinal?: number;
  rankCalculatedFinal?: number;
  record?: { overall?: { wins?: number; losses?: number; ties?: number; pointsFor?: number } };
}

export interface EspnPlayerInfo {
  id: number;
  fullName?: string;
  defaultPositionId?: number;
  proTeamId?: number;
  stats?: { scoringPeriodId?: number; statSourceId?: number; statSplitTypeId?: number; appliedTotal?: number }[];
}

export interface EspnRosterEntry {
  playerId: number;
  lineupSlotId: number;
  playerPoolEntry?: { appliedStatTotal?: number; player?: EspnPlayerInfo };
}

export interface EspnMatchupSide {
  teamId: number;
  totalPoints?: number;
  pointsByScoringPeriod?: Record<string, number>;
  rosterForCurrentScoringPeriod?: { entries?: EspnRosterEntry[] };
}

export interface EspnScheduleGame {
  id?: number;
  matchupPeriodId: number;
  home?: EspnMatchupSide;
  away?: EspnMatchupSide;
  winner?: string;
  playoffTierType?: string;
}

export interface EspnLeagueData {
  id?: number;
  seasonId?: number;
  settings?: {
    name?: string;
    scheduleSettings?: {
      matchupPeriodCount?: number;
      playoffTeamCount?: number;
      matchupPeriods?: Record<string, number[]>;
      divisions?: { id: number; name?: string }[];
    };
    rosterSettings?: { lineupSlotCounts?: Record<string, number> };
  };
  status?: { previousSeasons?: number[] };
  teams?: EspnTeam[];
  members?: EspnMember[];
  schedule?: EspnScheduleGame[];
  draftDetail?: {
    drafted?: boolean;
    picks?: {
      playerId: number;
      teamId: number;
      memberId?: string;
      roundId?: number;
      roundPickNumber?: number;
      overallPickNumber?: number;
      keeper?: boolean;
    }[];
  };
  transactions?: {
    id: string;
    type?: string;
    status?: string;
    bidAmount?: number;
    items?: { playerId: number; type?: string; fromTeamId?: number; toTeamId?: number }[];
  }[];
}

// ---------------------------------------------------------------------------
// Fetching

export class EspnAccessError extends Error {}

const memoryCache = new Map<string, { expiresAt: number; promise: Promise<unknown> }>();

function leagueUrl(espnLeagueId: string, season: number, historical: boolean, params: [string, string][]): string {
  const id = encodeURIComponent(espnLeagueId);
  const search = new URLSearchParams(params);
  if (historical) {
    search.set('seasonId', String(season));
    return `${ESPN_BASE_URL}/leagueHistory/${id}?${search}`;
  }
  return `${ESPN_BASE_URL}/seasons/${season}/segments/0/leagues/${id}?${search}`;
}

async function fetchJson(url: string, filter: unknown, cacheable: boolean): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (filter !== undefined) headers['x-fantasy-filter'] = JSON.stringify(filter);
  const res = await fetch(url, {
    headers,
    ...(cacheable ? { next: { revalidate: 86400 } } : { cache: 'no-store' as const }),
  });
  if (!res.ok) return { status: res.status, body: null };
  return { status: res.status, body: await res.json() };
}

/**
 * One ESPN league read for a season. Seasons before 2018 live under
 * /leagueHistory (which answers with an array); ESPN has moved seasons between
 * the two forms before, so a 401/404 retries on the other one.
 */
function espnLeagueGet(
  espnLeagueId: string,
  season: number,
  params: [string, string][],
  { filter, cacheable = true }: { filter?: unknown; cacheable?: boolean } = {},
): Promise<EspnLeagueData> {
  const key = JSON.stringify([espnLeagueId, season, params, filter ?? null]);
  const hit = memoryCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.promise as Promise<EspnLeagueData>;

  const promise = (async () => {
    const preferHistory = season < ESPN_HISTORY_CUTOFF;
    let status = 0;
    for (const historical of [preferHistory, !preferHistory]) {
      const result = await fetchJson(leagueUrl(espnLeagueId, season, historical, params), filter, cacheable);
      status = result.status;
      if (result.body !== null) {
        const body = Array.isArray(result.body) ? result.body[0] : result.body;
        if (body && typeof body === 'object') return body as EspnLeagueData;
      }
      if (status !== 401 && status !== 404) break;
    }
    if (status === 401 || status === 404) {
      // ESPN answers 401 for a private league and 404 for most seasons before
      // 2019 (and for seasons a league didn't play); both need a paste.
      throw new EspnAccessError(`ESPN won't share league ${espnLeagueId} (${season}) with this site.`);
    }
    throw new Error(`ESPN API error ${status} for league ${espnLeagueId} season ${season}`);
  })();

  const entry = { expiresAt: Date.now() + MEMORY_TTL_MS, promise };
  memoryCache.set(key, entry);
  void promise.catch(() => {
    if (memoryCache.get(key) === entry) memoryCache.delete(key);
  });
  return promise;
}

/** A season the commissioner pasted, if any (private leagues). */
async function pastedSeason(espnLeagueId: string, season: number): Promise<EspnLeagueData | null> {
  return (await getEspnSnapshots(espnLeagueId)).get(season) ?? null;
}

/**
 * Teams, members, settings and the full schedule with per-week points: the
 * pasted copy when there is one, otherwise read live.
 */
export async function fetchEspnSeason(espnLeagueId: string, season: number): Promise<EspnLeagueData> {
  const pasted = await pastedSeason(espnLeagueId, season);
  if (pasted) return pasted;
  return espnLeagueGet(espnLeagueId, season, [
    ['view', 'mTeam'],
    ['view', 'mSettings'],
    ['view', 'mMatchup'],
    ['view', 'mMatchupScore'],
  ]);
}

function fetchEspnBoxscores(espnLeagueId: string, season: number, week: number, matchupPeriodId: number) {
  return espnLeagueGet(
    espnLeagueId,
    season,
    [['view', 'mMatchupScore'], ['view', 'mBoxscore'], ['scoringPeriodId', String(week)]],
    { filter: { schedule: { filterMatchupPeriodIds: { value: [matchupPeriodId] } } }, cacheable: false },
  );
}

/** Player names/positions for a season, to resolve draft and transaction player IDs. */
async function fetchEspnPlayerInfo(season: number): Promise<EspnPlayerInfo[]> {
  const key = `players:${season}`;
  const hit = memoryCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.promise as Promise<EspnPlayerInfo[]>;
  const promise = (async () => {
    // Without a limit ESPN answers with only the first 50 players.
    const { body } = await fetchJson(
      `${ESPN_BASE_URL}/seasons/${season}/players?view=players_wl`,
      { players: { limit: 10000 } },
      false,
    );
    return Array.isArray(body) ? (body as EspnPlayerInfo[]) : [];
  })().catch((): EspnPlayerInfo[] => []);
  memoryCache.set(key, { expiresAt: Date.now() + MEMORY_TTL_MS, promise });
  return promise;
}

// ---------------------------------------------------------------------------
// Players: ESPN → Sleeper IDs

const ESPN_POSITIONS: Record<number, string> = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'DEF' };

/** ESPN proTeamId → Sleeper team abbreviation (Sleeper uses LV/LAR/LAC/WAS for relocated/renamed teams). */
export const ESPN_PRO_TEAMS: Record<number, string> = {
  1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN',
  11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ',
  21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WAS', 29: 'CAR', 30: 'JAX',
  33: 'BAL', 34: 'HOU',
};

export function normalizePersonName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.'’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export type SleeperPlayerIndex = Map<string, SleeperPlayer[]>;

export function buildSleeperPlayerIndex(players: Record<string, SleeperPlayer>): SleeperPlayerIndex {
  const index: SleeperPlayerIndex = new Map();
  for (const player of Object.values(players)) {
    if (!player?.full_name || !player.position) continue;
    const key = `${normalizePersonName(player.full_name)}|${player.position}`;
    const bucket = index.get(key);
    if (bucket) bucket.push(player);
    else index.set(key, [player]);
  }
  return index;
}

/** The Sleeper player ID for an ESPN player, or `espn-p<id>` when there's no single match. */
export function resolveSleeperPlayerId(player: EspnPlayerInfo, index: SleeperPlayerIndex): string {
  const fallback = `espn-p${player.id}`;
  const position = player.defaultPositionId !== undefined ? ESPN_POSITIONS[player.defaultPositionId] : undefined;
  // Team defenses have IDs -16001..-16034 (other negative IDs are head coaches).
  const isDefense = position === 'DEF' || (player.id <= -16000 && player.id > -17000);
  if (isDefense) {
    const proTeamId = player.proTeamId ?? -(player.id + 16000);
    return (proTeamId !== undefined && ESPN_PRO_TEAMS[proTeamId]) || fallback;
  }
  if (!position || !player.fullName) return fallback;
  const candidates = index.get(`${normalizePersonName(player.fullName)}|${position}`) ?? [];
  if (candidates.length === 1) return candidates[0].player_id;
  const team = player.proTeamId !== undefined ? ESPN_PRO_TEAMS[player.proTeamId] : undefined;
  const sameTeam = candidates.filter((candidate) => team && candidate.team === team);
  return sameTeam.length === 1 ? sameTeam[0].player_id : fallback;
}

let sleeperIndexCache: { expiresAt: number; promise: Promise<SleeperPlayerIndex> } | null = null;

async function sleeperPlayerIndex(): Promise<SleeperPlayerIndex> {
  if (sleeperIndexCache && sleeperIndexCache.expiresAt > Date.now()) return sleeperIndexCache.promise;
  // Imported lazily: lib/sleeper.ts imports this module to route ESPN IDs.
  const promise = import('./sleeper')
    .then(({ getPlayers }) => getPlayers())
    .then(buildSleeperPlayerIndex)
    .catch((): SleeperPlayerIndex => new Map());
  sleeperIndexCache = { expiresAt: Date.now() + MEMORY_TTL_MS, promise };
  return promise;
}

// ---------------------------------------------------------------------------
// Conversions (pure)

const BENCH_SLOT = 20;
const IR_SLOT = 21;

/** ESPN lineup slot → Sleeper roster_positions name, in Sleeper's display order. */
const SLOT_ORDER: [number, string][] = [
  [0, 'QB'], [2, 'RB'], [4, 'WR'], [6, 'TE'], [23, 'FLEX'], [3, 'WRRB_FLEX'], [5, 'REC_FLEX'],
  [7, 'SUPER_FLEX'], [17, 'K'], [16, 'DEF'], [11, 'DL'], [10, 'LB'], [14, 'DB'], [15, 'IDP_FLEX'],
];
const SLOT_RANK = new Map(SLOT_ORDER.map(([slot], rank) => [slot, rank]));

export function rosterPositionsFromSlots(counts: Record<string, number> | undefined): string[] | undefined {
  if (!counts) return undefined;
  const positions: string[] = [];
  for (const [slot, name] of SLOT_ORDER) {
    for (let i = 0; i < (counts[String(slot)] ?? 0); i += 1) positions.push(name);
  }
  for (let i = 0; i < (counts[String(BENCH_SLOT)] ?? 0); i += 1) positions.push('BN');
  return positions.length > 0 ? positions : undefined;
}

export function teamName(team: EspnTeam): string {
  return team.name?.trim()
    || [team.location, team.nickname].filter(Boolean).join(' ').trim()
    || team.abbrev
    || `Team ${team.id}`;
}

/**
 * An ESPN owner's real name as the site shows it: first name and last
 * initial ("Jack W."), for privacy. Null when ESPN has no name.
 */
export function shortRealName(member: Pick<EspnMember, 'firstName' | 'lastName'> | undefined): string | null {
  const first = member?.firstName?.trim();
  const lastInitial = member?.lastName?.trim().charAt(0).toUpperCase();
  if (!first) return lastInitial ? `${lastInitial}.` : null;
  return lastInitial ? `${first} ${lastInitial}.` : first;
}

/** ESPN's default username (ESPNFAN1234567890), which says nothing about who someone is. */
export function isDefaultEspnName(name: string): boolean {
  return /^espnfan\d+$/i.test(name.trim());
}

function memberName(member: EspnMember | undefined): string | null {
  if (!member) return null;
  const displayName = member.displayName?.trim();
  if (displayName && !isDefaultEspnName(displayName)) return displayName;
  return shortRealName(member) ?? (displayName || null);
}

/**
 * The owner ID an ESPN member's teams go under: their Sleeper account, or
 * (for someone with two ESPN accounts) wherever the account they're marked
 * as the same person as goes, or else an ESPN-only owner ID.
 */
function mapOwner(memberId: string, link: Pick<EspnLink, 'ownerMap'>): string {
  const path: string[] = [];
  let current = memberId;
  while (!path.includes(current)) {
    path.push(current);
    const target = link.ownerMap[current];
    if (!target) return espnOwnerId(current);
    if (!target.startsWith(SAME_AS_PREFIX)) return target;
    current = target.slice(SAME_AS_PREFIX.length);
  }
  // Accounts marked as each other: every one of them lands on the same ID.
  return espnOwnerId(path.slice(path.indexOf(current)).sort()[0]);
}

function regularSeasonPeriods(data: EspnLeagueData): number {
  const scheduled = data.settings?.scheduleSettings?.matchupPeriodCount;
  if (scheduled) return scheduled;
  const playoffPeriods = (data.schedule ?? [])
    .filter((game) => game.playoffTierType && game.playoffTierType !== 'NONE')
    .map((game) => game.matchupPeriodId);
  if (playoffPeriods.length > 0) return Math.min(...playoffPeriods) - 1;
  return Math.max(0, ...(data.schedule ?? []).map((game) => game.matchupPeriodId));
}

/** Scoring periods (NFL weeks) in each matchup period; 1:1 when ESPN doesn't say. */
function scoringPeriodsFor(data: EspnLeagueData, matchupPeriodId: number): number[] {
  // ESPN doesn't always list a period's weeks in order (e.g. "15": [16, 15]).
  const weeks = data.settings?.scheduleSettings?.matchupPeriods?.[String(matchupPeriodId)];
  return weeks && weeks.length > 0 ? [...weeks].sort((a, b) => a - b) : [matchupPeriodId];
}

export function matchupPeriodForWeek(data: EspnLeagueData, week: number): number | null {
  const periods = data.settings?.scheduleSettings?.matchupPeriods;
  if (!periods) {
    return (data.schedule ?? []).some((game) => game.matchupPeriodId === week) ? week : null;
  }
  for (const [matchupPeriodId, weeks] of Object.entries(periods)) {
    if (weeks.includes(week)) return Number(matchupPeriodId);
  }
  return null;
}

export function playoffWeekStart(data: EspnLeagueData): number {
  const regular = regularSeasonPeriods(data);
  return scoringPeriodsFor(data, regular + 1)[0] ?? regular + 1;
}

/** The last NFL week the league scored. */
export function finalWeek(data: EspnLeagueData): number {
  const lastPeriod = Math.max(0, ...(data.schedule ?? []).map((game) => game.matchupPeriodId));
  const weeks = scoringPeriodsFor(data, lastPeriod);
  return weeks[weeks.length - 1] ?? lastPeriod;
}

export function toSleeperLeague(
  data: EspnLeagueData,
  link: Pick<EspnLink, 'espnLeagueId' | 'seasons'>,
  season: number,
): League {
  const divisions = [...(data.settings?.scheduleSettings?.divisions ?? [])].sort((a, b) => a.id - b.id);
  const metadata: Record<string, string> = {};
  divisions.forEach((division, index) => {
    if (division.name) metadata[`division_${index + 1}`] = division.name;
  });
  const previousSeason = [...link.seasons].sort((a, b) => b - a).find((linked) => linked < season);
  return {
    league_id: espnVirtualLeagueId(link.espnLeagueId, season),
    name: data.settings?.name ?? `ESPN league ${link.espnLeagueId}`,
    season: String(season),
    total_rosters: data.teams?.length ?? 0,
    status: 'complete',
    commissioner_id: '',
    avatar: null,
    previous_league_id: previousSeason !== undefined ? espnVirtualLeagueId(link.espnLeagueId, previousSeason) : null,
    settings: {
      playoff_week_start: playoffWeekStart(data),
      playoff_teams: data.settings?.scheduleSettings?.playoffTeamCount,
      divisions: divisions.length > 1 ? divisions.length : 0,
      league_average_match: 0,
    },
    metadata,
    roster_positions: rosterPositionsFromSlots(data.settings?.rosterSettings?.lineupSlotCounts),
  };
}

function seasonPointsFor(data: EspnLeagueData, teamId: number): number {
  const regular = regularSeasonPeriods(data);
  let total = 0;
  for (const game of data.schedule ?? []) {
    if (game.matchupPeriodId > regular) continue;
    if (game.home?.teamId === teamId) total += game.home.totalPoints ?? 0;
    if (game.away?.teamId === teamId) total += game.away.totalPoints ?? 0;
  }
  return total;
}

export function toSleeperRosters(data: EspnLeagueData, link: Pick<EspnLink, 'ownerMap'>): Roster[] {
  const divisionIds = [...(data.settings?.scheduleSettings?.divisions ?? [])].map((d) => d.id).sort((a, b) => a - b);
  return (data.teams ?? []).map((team) => {
    const memberIds = [...new Set([team.primaryOwner, ...(team.owners ?? [])].filter((id): id is string => !!id))];
    // Two ESPN accounts of one person can co-own a team: list them once.
    const ownerIds = [...new Set(memberIds.map((id) => mapOwner(id, link)))];
    const record = team.record?.overall ?? {};
    const points = record.pointsFor ?? seasonPointsFor(data, team.id);
    const finalFinish = team.rankFinal || team.rankCalculatedFinal;
    const divisionIndex = team.divisionId !== undefined ? divisionIds.indexOf(team.divisionId) : -1;
    return {
      roster_id: team.id,
      owner_id: ownerIds[0] ?? `espn-team-${team.id}`,
      co_owners: ownerIds.length > 1 ? ownerIds.slice(1) : null,
      ...(finalFinish ? { finalFinish } : {}),
      settings: {
        wins: record.wins ?? 0,
        losses: record.losses ?? 0,
        ties: record.ties ?? 0,
        fpts: Math.floor(points),
        fpts_decimal: Math.round((points - Math.floor(points)) * 100),
        ...(divisionIds.length > 1 && divisionIndex >= 0 ? { division: divisionIndex + 1 } : {}),
      },
    };
  });
}

/** A Sleeper account's public profile, for ESPN owners matched to it. */
export type SleeperProfile = Pick<LeagueUser, 'user_id' | 'username' | 'display_name' | 'avatar'>;

/**
 * The season's owners as Sleeper users. An owner matched to a Sleeper account
 * takes that account's name and avatar (when `profiles` has it), so they read
 * the same in ESPN years as in Sleeper years; the team name stays ESPN's.
 * Anyone else keeps their ESPN username, or "First L." when they have none.
 */
export function toSleeperUsers(
  data: EspnLeagueData,
  link: Pick<EspnLink, 'ownerMap'>,
  profiles: Map<string, SleeperProfile> = new Map(),
): LeagueUser[] {
  const members = new Map((data.members ?? []).map((member) => [member.id, member]));
  const users = new Map<string, LeagueUser>();
  for (const team of data.teams ?? []) {
    const memberIds = [...new Set([team.primaryOwner, ...(team.owners ?? [])].filter((id): id is string => !!id))];
    memberIds.forEach((memberId, index) => {
      const userId = mapOwner(memberId, link);
      if (users.has(userId)) return;
      const profile = profiles.get(userId);
      const name = memberName(members.get(memberId)) ?? teamName(team);
      users.set(userId, {
        user_id: userId,
        username: profile?.username || name,
        display_name: profile?.display_name || name,
        avatar: profile?.avatar ?? null,
        is_owner: members.get(memberId)?.isLeagueManager === true,
        metadata: index === 0 ? { team_name: teamName(team) } : {},
      });
    });
  }
  return [...users.values()];
}

function sidePoints(side: EspnMatchupSide, week: number, weeks: number[]): number | null {
  const byPeriod = side.pointsByScoringPeriod?.[String(week)];
  if (typeof byPeriod === 'number') return byPeriod;
  // Without a per-week split, a multi-week matchup's total lands on its last week.
  if (week === weeks[weeks.length - 1]) return side.totalPoints ?? null;
  return null;
}

function entryPoints(entry: EspnRosterEntry, week: number): number {
  const stat = entry.playerPoolEntry?.player?.stats?.find(
    (line) => line.scoringPeriodId === week && line.statSourceId === 0,
  );
  return stat?.appliedTotal ?? entry.playerPoolEntry?.appliedStatTotal ?? 0;
}

function lineupFor(
  side: EspnMatchupSide | undefined,
  week: number,
  index: SleeperPlayerIndex,
): Pick<Matchup, 'players' | 'starters' | 'players_points'> {
  const entries = side?.rosterForCurrentScoringPeriod?.entries ?? [];
  const players: string[] = [];
  const starters: { id: string; rank: number }[] = [];
  const playersPoints: Record<string, number> = {};
  for (const entry of entries) {
    const info = entry.playerPoolEntry?.player ?? { id: entry.playerId };
    const playerId = resolveSleeperPlayerId(info, index);
    players.push(playerId);
    playersPoints[playerId] = Math.round(entryPoints(entry, week) * 100) / 100;
    if (entry.lineupSlotId !== BENCH_SLOT && entry.lineupSlotId !== IR_SLOT) {
      starters.push({ id: playerId, rank: SLOT_RANK.get(entry.lineupSlotId) ?? SLOT_ORDER.length });
    }
  }
  starters.sort((a, b) => a.rank - b.rank);
  return { players, starters: starters.map(({ id }) => id), players_points: playersPoints };
}

/**
 * One NFL week of matchups in Sleeper's shape. ESPN schedules by matchup
 * period, which can span two weeks in the playoffs; Sleeper (and this app)
 * works per week, so each week of a two-week matchup is its own game with that
 * week's points. Byes are left out, as `matchupPairs` would drop them anyway.
 */
export function toSleeperMatchups(
  data: EspnLeagueData,
  week: number,
  boxscores: EspnLeagueData | null,
  index: SleeperPlayerIndex,
): Matchup[] {
  const matchupPeriodId = matchupPeriodForWeek(data, week);
  if (matchupPeriodId === null) return [];
  const weeks = scoringPeriodsFor(data, matchupPeriodId);
  const boxByTeam = new Map<number, EspnMatchupSide>();
  for (const game of boxscores?.schedule ?? []) {
    if (game.matchupPeriodId !== matchupPeriodId) continue;
    for (const side of [game.home, game.away]) if (side) boxByTeam.set(side.teamId, side);
  }

  const matchups: Matchup[] = [];
  let matchupId = 0;
  for (const game of data.schedule ?? []) {
    if (game.matchupPeriodId !== matchupPeriodId || !game.home || !game.away) continue;
    const homePoints = sidePoints(game.home, week, weeks);
    const awayPoints = sidePoints(game.away, week, weeks);
    if (homePoints === null || awayPoints === null) continue;
    matchupId += 1;
    for (const [side, points] of [[game.home, homePoints], [game.away, awayPoints]] as const) {
      matchups.push({
        roster_id: side.teamId,
        matchup_id: matchupId,
        points,
        ...lineupFor(boxByTeam.get(side.teamId), week, index),
      });
    }
  }
  return matchups;
}

function gameWinnerLoser(game: EspnScheduleGame): { w: number | null; l: number | null } {
  if (!game.home || !game.away) return { w: null, l: null };
  if (game.winner === 'HOME') return { w: game.home.teamId, l: game.away.teamId };
  if (game.winner === 'AWAY') return { w: game.away.teamId, l: game.home.teamId };
  return { w: null, l: null };
}

/**
 * Sleeper-style winners bracket from ESPN's playoff games: every head-to-head
 * WINNERS_BRACKET game (byes have no opponent and are skipped), the last
 * round's game marked p=1, and the third-place game (a consolation game in the
 * final round between the two semifinal losers) marked p=3.
 */
export function toSleeperWinnersBracket(data: EspnLeagueData): BracketMatch[] {
  const regular = regularSeasonPeriods(data);
  const bracketGames = (data.schedule ?? [])
    .filter((game) => game.playoffTierType === 'WINNERS_BRACKET' && game.home && game.away)
    .sort((a, b) => a.matchupPeriodId - b.matchupPeriodId || (a.id ?? 0) - (b.id ?? 0));
  if (bracketGames.length === 0) return [];

  const finalPeriod = Math.max(...bracketGames.map((game) => game.matchupPeriodId));
  const bracket: BracketMatch[] = bracketGames.map((game, index) => ({
    r: game.matchupPeriodId - regular,
    m: index + 1,
    t1: game.home!.teamId,
    t2: game.away!.teamId,
    ...gameWinnerLoser(game),
    p: game.matchupPeriodId === finalPeriod ? 1 : null,
  }));

  const semifinalLosers = new Set(
    bracket.filter((match) => match.r === finalPeriod - regular - 1).map((match) => match.l),
  );
  const thirdPlace = (data.schedule ?? []).find((game) =>
    game.matchupPeriodId === finalPeriod
    && game.playoffTierType !== 'WINNERS_BRACKET'
    && game.home && game.away
    && semifinalLosers.has(game.home.teamId)
    && semifinalLosers.has(game.away.teamId));
  if (thirdPlace) {
    bracket.push({
      r: finalPeriod - regular,
      m: bracket.length + 1,
      t1: thirdPlace.home!.teamId,
      t2: thirdPlace.away!.teamId,
      ...gameWinnerLoser(thirdPlace),
      p: 3,
    });
  }
  return bracket;
}

export function toSleeperDraftPicks(
  data: EspnLeagueData,
  link: Pick<EspnLink, 'ownerMap'>,
  playerIds: (espnPlayerId: number) => string,
): { draft: Omit<SleeperDraft, 'draft_id' | 'season'>; picks: SleeperDraftPick[] } {
  const picks = data.draftDetail?.picks ?? [];
  const slotToRoster: Record<string, number> = {};
  for (const pick of picks) {
    if (pick.roundId === 1 && pick.roundPickNumber !== undefined) slotToRoster[String(pick.roundPickNumber)] = pick.teamId;
  }
  const slotByTeam = new Map(Object.entries(slotToRoster).map(([slot, teamId]) => [teamId, Number(slot)]));
  const ownerByTeam = new Map(
    (data.teams ?? []).map((team) => [team.id, team.primaryOwner ?? team.owners?.[0]]),
  );
  return {
    draft: {
      status: picks.length > 0 ? 'complete' : 'pre_draft',
      slot_to_roster_id: Object.keys(slotToRoster).length > 0 ? slotToRoster : null,
    },
    picks: picks.map((pick) => {
      const memberId = pick.memberId ?? ownerByTeam.get(pick.teamId);
      return {
        player_id: playerIds(pick.playerId),
        picked_by: memberId ? mapOwner(memberId, link) : null,
        roster_id: pick.teamId,
        round: pick.roundId ?? null,
        draft_slot: slotByTeam.get(pick.teamId) ?? pick.roundPickNumber ?? null,
        pick_no: pick.overallPickNumber ?? null,
        is_keeper: pick.keeper ?? null,
      };
    }),
  };
}

const TRANSACTION_TYPES: Record<string, SleeperTransaction['type']> = {
  FREEAGENT: 'free_agent',
  WAIVER: 'waiver',
  TRADE_ACCEPT: 'trade',
  TRADE_UPHOLD: 'trade',
};

export function toSleeperTransactions(
  data: EspnLeagueData,
  playerIds: (espnPlayerId: number) => string,
): SleeperTransaction[] {
  const result: SleeperTransaction[] = [];
  for (const transaction of data.transactions ?? []) {
    const type = TRANSACTION_TYPES[transaction.type ?? ''];
    if (!type) continue;
    const adds: Record<string, number> = {};
    const drops: Record<string, number> = {};
    const rosterIds = new Set<number>();
    for (const item of transaction.items ?? []) {
      const playerId = playerIds(item.playerId);
      // Team IDs start at 1; 0 / -1 stand for the free-agent pool.
      const to = item.toTeamId !== undefined && item.toTeamId > 0 ? item.toTeamId : null;
      const from = item.fromTeamId !== undefined && item.fromTeamId > 0 ? item.fromTeamId : null;
      if ((item.type === 'ADD' || item.type === 'TRADE') && to !== null) { adds[playerId] = to; rosterIds.add(to); }
      if ((item.type === 'DROP' || item.type === 'TRADE') && from !== null) { drops[playerId] = from; rosterIds.add(from); }
    }
    if (rosterIds.size === 0) continue;
    result.push({
      transaction_id: `espn-${transaction.id}`,
      type,
      status: transaction.status === 'EXECUTED' ? 'complete' : (transaction.status ?? '').toLowerCase(),
      roster_ids: [...rosterIds],
      adds: Object.keys(adds).length > 0 ? adds : undefined,
      drops: Object.keys(drops).length > 0 ? drops : undefined,
      draft_picks: [],
      settings: type === 'waiver' ? { waiver_bid: transaction.bidAmount ?? null } : undefined,
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Sleeper-shaped API for virtual league IDs (called from lib/sleeper.ts)

async function linkedSeason(
  leagueId: string,
): Promise<{ link: EspnLink; season: number; data: EspnLeagueData; pasted: boolean }> {
  const parsed = parseEspnLeagueId(leagueId);
  if (!parsed) throw new Error(`Not an ESPN league ID: ${leagueId}`);
  // An ESPN season is only reachable through a commissioner's link; without
  // one there's no owner mapping and no reason to serve it.
  const link = await getEspnLinkByEspnId(parsed.espnLeagueId);
  if (!link || !link.seasons.includes(parsed.season)) {
    throw new Error(`ESPN league ${parsed.espnLeagueId} season ${parsed.season} is not linked`);
  }
  const pasted = await pastedSeason(parsed.espnLeagueId, parsed.season);
  const data = pasted ?? (await fetchEspnSeason(parsed.espnLeagueId, parsed.season));
  return { link, season: parsed.season, data, pasted: !!pasted };
}

async function playerIdResolver(season: number, data: EspnLeagueData): Promise<(espnPlayerId: number) => string> {
  const [index, catalog] = await Promise.all([sleeperPlayerIndex(), fetchEspnPlayerInfo(season)]);
  const infoById = new Map(catalog.map((player) => [player.id, player]));
  for (const game of data.schedule ?? []) {
    for (const side of [game.home, game.away]) {
      for (const entry of side?.rosterForCurrentScoringPeriod?.entries ?? []) {
        const info = entry.playerPoolEntry?.player;
        if (info && !infoById.has(info.id)) infoById.set(info.id, info);
      }
    }
  }
  return (espnPlayerId) => resolveSleeperPlayerId(infoById.get(espnPlayerId) ?? { id: espnPlayerId }, index);
}

export async function getEspnLeague(leagueId: string): Promise<League> {
  const { link, season, data } = await linkedSeason(leagueId);
  return toSleeperLeague(data, link, season);
}

export async function getEspnRosters(leagueId: string): Promise<Roster[]> {
  const { link, data } = await linkedSeason(leagueId);
  return toSleeperRosters(data, link);
}

export async function getEspnUsers(leagueId: string): Promise<LeagueUser[]> {
  const { link, data } = await linkedSeason(leagueId);
  return toSleeperUsers(data, link, await sleeperProfiles(Object.values(link.ownerMap).filter((value) => !value.startsWith(SAME_AS_PREFIX))));
}

/**
 * Sleeper profiles of matched owners, cached for an hour (every ESPN season's
 * users ask). One that fails to load keeps its ESPN name.
 */
async function sleeperProfiles(userIds: string[]): Promise<Map<string, SleeperProfile>> {
  const { getUser } = await import('./sleeper');
  const profiles = await Promise.all(
    [...new Set(userIds)].map((userId) => getUser(userId, { revalidate: 3600 }).catch(() => null)),
  );
  return new Map(
    profiles
      .filter((profile): profile is SleeperProfile => !!profile?.user_id)
      .map((profile) => [profile.user_id, profile]),
  );
}

export async function getEspnMatchups(leagueId: string, week: number): Promise<Matchup[]> {
  const { link, season, data, pasted } = await linkedSeason(leagueId);
  const matchupPeriodId = matchupPeriodForWeek(data, week);
  if (matchupPeriodId === null) return [];
  const [boxscores, index] = await Promise.all([
    // Per-player lineups; ESPN doesn't serve them for every old season, and a
    // pasted season has none, so either way the week keeps its scores.
    pasted ? null : fetchEspnBoxscores(link.espnLeagueId, season, week, matchupPeriodId).catch(() => null),
    sleeperPlayerIndex(),
  ]);
  return toSleeperMatchups(data, week, boxscores, index);
}

export async function getEspnWinnersBracket(leagueId: string): Promise<BracketMatch[]> {
  const { data } = await linkedSeason(leagueId);
  return toSleeperWinnersBracket(data);
}

function espnDraftData(espnLeagueId: string, season: number): Promise<EspnLeagueData> {
  return espnLeagueGet(espnLeagueId, season, [['view', 'mDraftDetail'], ['view', 'mTeam']]);
}

export async function getEspnDrafts(leagueId: string): Promise<SleeperDraft[]> {
  const { link, season, data, pasted } = await linkedSeason(leagueId);
  const draftData = pasted ? data : await espnDraftData(link.espnLeagueId, season);
  const { draft } = toSleeperDraftPicks(draftData, link, (id) => String(id));
  return [{ draft_id: leagueId, season: String(season), ...draft }];
}

export async function getEspnDraft(draftId: string): Promise<SleeperDraft> {
  const [draft] = await getEspnDrafts(draftId);
  return draft;
}

export async function getEspnDraftPicks(draftId: string): Promise<SleeperDraftPick[]> {
  const { link, season, data, pasted } = await linkedSeason(draftId);
  const [draftData, playerIds] = await Promise.all([
    pasted ? data : espnDraftData(link.espnLeagueId, season),
    playerIdResolver(season, data),
  ]);
  return toSleeperDraftPicks(draftData, link, playerIds).picks;
}

export async function getEspnTransactions(leagueId: string, week: number): Promise<SleeperTransaction[]> {
  const { link, season, data, pasted } = await linkedSeason(leagueId);
  // ESPN only serves transactions one week per request, so a paste has none.
  if (pasted) return [];
  try {
    const [transactionData, playerIds] = await Promise.all([
      espnLeagueGet(link.espnLeagueId, season, [['view', 'mTransactions2'], ['scoringPeriodId', String(week)]], {
        cacheable: false,
      }),
      playerIdResolver(season, data),
    ]);
    return toSleeperTransactions(transactionData, playerIds);
  } catch {
    // ESPN doesn't keep transactions for every old season; treat as none.
    return [];
  }
}

// ---------------------------------------------------------------------------
// Linking helpers (commissioner setup page)

/** An ESPN owner in one season, with what a commissioner would recognise them by. */
export interface EspnOwnerSummary {
  id: string;
  /** ESPN username, often a default like ESPNFAN1234567890. */
  name: string;
  /** First name and last initial ("Jack W."), when ESPN includes them. */
  realName: string | null;
  /**
   * Full first and last name, only to suggest a Sleeper match on the server.
   * Never render it.
   */
  matchName: string | null;
  /** That season's team name(s). */
  teams: string[];
}

export interface EspnSeasonSummary {
  season: number;
  name: string;
  teams: number;
  members: EspnOwnerSummary[];
  /** Loaded from a commissioner's paste rather than read live. */
  pasted: boolean;
}

export interface EspnDiscovery {
  /** Seasons before the first Sleeper season that loaded, newest first. */
  seasons: EspnSeasonSummary[];
  /** Seasons ESPN wouldn't share with the server: paste them to include them. */
  needsPaste: number[];
}

function summarize(espnLeagueId: string, season: number, data: EspnLeagueData, pasted: boolean): EspnSeasonSummary {
  const members = new Map((data.members ?? []).map((member) => [member.id, member]));
  const owners = new Map<string, string[]>();
  for (const team of data.teams ?? []) {
    for (const id of new Set([team.primaryOwner, ...(team.owners ?? [])])) {
      if (id) owners.set(id, [...(owners.get(id) ?? []), teamName(team)]);
    }
  }
  return {
    season,
    name: data.settings?.name ?? `ESPN league ${espnLeagueId}`,
    teams: data.teams?.length ?? 0,
    members: [...owners].map(([id, teams]) => {
      const member = members.get(id);
      const fullName = [member?.firstName, member?.lastName].map((part) => part?.trim()).filter(Boolean).join(' ');
      return { id, name: memberName(member) ?? id, realName: shortRealName(member), matchName: fullName || null, teams };
    }),
    pasted,
  };
}

/**
 * The ESPN seasons of a league before `beforeSeason`: finds the latest one
 * (looking back a few years, in case the league sat out), then every season
 * it or a pasted season lists in `previousSeasons`. Seasons ESPN refuses (a
 * private league, or most seasons before 2019) come back in `needsPaste`.
 */
export async function discoverEspnSeasons(espnLeagueId: string, beforeSeason: number): Promise<EspnDiscovery> {
  const pasted = await getEspnSnapshots(espnLeagueId);
  let latest: { season: number; data: EspnLeagueData } | null = null;
  let refused = false;
  let lastError: unknown = null;
  for (let season = beforeSeason - 1; season >= beforeSeason - 5 && !latest; season -= 1) {
    try {
      latest = { season, data: await fetchEspnSeason(espnLeagueId, season) };
    } catch (error) {
      if (error instanceof EspnAccessError) refused = true;
      else lastError = error;
    }
  }
  if (!latest && pasted.size === 0) {
    // Nothing readable: a private league needs its latest season pasted first,
    // and that season's previousSeasons then lists the rest.
    if (refused) return { seasons: [], needsPaste: [beforeSeason - 1] };
    throw lastError instanceof Error ? lastError : new Error('ESPN league not found');
  }

  const known = new Set<number>(pasted.keys());
  if (latest) known.add(latest.season);
  for (const data of [...pasted.values(), ...(latest ? [latest.data] : [])]) {
    for (const season of data.status?.previousSeasons ?? []) known.add(season);
  }
  const seasons = [...known].filter((season) => season < beforeSeason).sort((a, b) => b - a);

  const loaded = await Promise.all(seasons.map(async (season) => {
    const data = pasted.get(season)
      ?? (season === latest?.season ? latest.data : await fetchEspnSeason(espnLeagueId, season).catch(() => null));
    return { season, data };
  }));
  return {
    seasons: loaded
      .filter((entry): entry is { season: number; data: EspnLeagueData } => entry.data !== null)
      .map(({ season, data }) => summarize(espnLeagueId, season, data, pasted.has(season))),
    needsPaste: loaded.filter((entry) => entry.data === null).map((entry) => entry.season),
  };
}

/** Best guess at which Sleeper user each ESPN member is, by display or real name. */
export function suggestOwnerMap(
  espnMembers: { id: string; name: string; matchName?: string | null }[],
  sleeperUsers: { user_id: string; display_name: string; username?: string }[],
): Record<string, string> {
  const byName = new Map<string, string>();
  for (const user of sleeperUsers) {
    for (const name of [user.display_name, user.username]) {
      if (!name) continue;
      const key = normalizePersonName(name).replace(/ /g, '');
      if (key && !byName.has(key)) byName.set(key, user.user_id);
    }
  }
  const result: Record<string, string> = {};
  for (const member of espnMembers) {
    const match = [member.name, member.matchName]
      .filter((name): name is string => !!name)
      .map((name) => byName.get(normalizePersonName(name).replace(/ /g, '')))
      .find(Boolean);
    if (match) result[member.id] = match;
  }
  // ESPN accounts with the same full name are likely one person who signed up
  // twice: give them the same Sleeper match, or mark them as the same person.
  const byFullName = new Map<string, string[]>();
  for (const member of espnMembers) {
    const key = member.matchName ? normalizePersonName(member.matchName).replace(/ /g, '') : '';
    if (key) byFullName.set(key, [...(byFullName.get(key) ?? []), member.id]);
  }
  for (const ids of byFullName.values()) {
    if (ids.length < 2) continue;
    const sleeperMatch = ids.map((id) => result[id]).find(Boolean);
    for (const id of ids.slice(1)) result[id] ??= sleeperMatch ?? `${SAME_AS_PREFIX}${ids[0]}`;
    if (sleeperMatch) result[ids[0]] ??= sleeperMatch;
  }
  return result;
}
