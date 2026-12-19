/**
 * Pasted ESPN seasons. A private ESPN league can't be read by the server, so
 * the commissioner opens the season's API URL in a browser signed in to ESPN
 * (which sends their own ESPN login) and pastes the JSON it returns. The paste
 * is trimmed to the fields lib/espn.ts reads, both in the browser (to keep the
 * upload small) and again on the server (never trust the browser's copy).
 *
 * No server dependencies: this module is imported by a client component.
 */
import type { EspnLeagueData } from './espn';

/** Seasons before this live under /leagueHistory, which answers with an array. */
export const ESPN_HISTORY_CUTOFF = 2018;

const ESPN_BASE_URL = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl';

/** Views a pasted season needs: teams, owners, settings, weekly scores and the draft. */
export const ESPN_PASTE_VIEWS = ['mTeam', 'mSettings', 'mMatchup', 'mMatchupScore', 'mDraftDetail'];

/** The URL a commissioner opens while signed in to ESPN to copy one season's data. */
export function espnPasteUrl(espnLeagueId: string, season: number): string {
  const views = ESPN_PASTE_VIEWS.map((view) => `view=${view}`).join('&');
  const id = encodeURIComponent(espnLeagueId);
  return season < ESPN_HISTORY_CUTOFF
    ? `${ESPN_BASE_URL}/leagueHistory/${id}?seasonId=${season}&${views}`
    : `${ESPN_BASE_URL}/seasons/${season}/segments/0/leagues/${id}?${views}`;
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value.slice(0, 200) : undefined;
}

function bool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function list<T>(value: unknown, item: (entry: Json) => T | null): T[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter(isObject).map(item).filter((entry): entry is T => entry !== null);
}

function numberRecord(value: unknown): Record<string, number> | undefined {
  if (!isObject(value)) return undefined;
  const out: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value)) {
    const n = num(entry);
    if (n !== undefined) out[key] = n;
  }
  return out;
}

function numberListRecord(value: unknown): Record<string, number[]> | undefined {
  if (!isObject(value)) return undefined;
  const out: Record<string, number[]> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (Array.isArray(entry)) out[key] = entry.map(num).filter((n): n is number => n !== undefined);
  }
  return out;
}

function side(value: unknown) {
  if (!isObject(value)) return undefined;
  const teamId = num(value.teamId);
  if (teamId === undefined) return undefined;
  return {
    teamId,
    totalPoints: num(value.totalPoints),
    pointsByScoringPeriod: numberRecord(value.pointsByScoringPeriod),
  };
}

/**
 * One season of ESPN league JSON, reduced to the fields lib/espn.ts reads, or
 * null when it isn't a season of a league (no id, season, teams or schedule).
 */
export function trimEspnSeason(raw: unknown): EspnLeagueData | null {
  if (!isObject(raw)) return null;
  const id = num(raw.id);
  const seasonId = num(raw.seasonId);
  if (id === undefined || seasonId === undefined) return null;
  if (!Array.isArray(raw.teams) || !Array.isArray(raw.schedule)) return null;

  const settings = isObject(raw.settings) ? raw.settings : {};
  const schedule = isObject(settings.scheduleSettings) ? settings.scheduleSettings : {};
  const roster = isObject(settings.rosterSettings) ? settings.rosterSettings : {};
  const status = isObject(raw.status) ? raw.status : {};
  const draft = isObject(raw.draftDetail) ? raw.draftDetail : null;

  return {
    id,
    seasonId,
    settings: {
      name: str(settings.name),
      scheduleSettings: {
        matchupPeriodCount: num(schedule.matchupPeriodCount),
        playoffTeamCount: num(schedule.playoffTeamCount),
        matchupPeriods: numberListRecord(schedule.matchupPeriods),
        divisions: list(schedule.divisions, (division) => {
          const divisionId = num(division.id);
          return divisionId === undefined ? null : { id: divisionId, name: str(division.name) };
        }),
      },
      rosterSettings: { lineupSlotCounts: numberRecord(roster.lineupSlotCounts) },
    },
    status: {
      previousSeasons: Array.isArray(status.previousSeasons)
        ? status.previousSeasons.map(num).filter((n): n is number => n !== undefined)
        : undefined,
    },
    members: list(raw.members, (member) => {
      const memberId = str(member.id);
      if (!memberId) return null;
      return {
        id: memberId,
        displayName: str(member.displayName),
        firstName: str(member.firstName),
        lastName: str(member.lastName),
        isLeagueManager: bool(member.isLeagueManager),
      };
    }),
    teams: list(raw.teams, (team) => {
      const teamId = num(team.id);
      if (teamId === undefined) return null;
      const record = isObject(team.record) && isObject(team.record.overall) ? team.record.overall : {};
      return {
        id: teamId,
        name: str(team.name),
        location: str(team.location),
        nickname: str(team.nickname),
        abbrev: str(team.abbrev),
        owners: Array.isArray(team.owners) ? team.owners.map(str).filter((o): o is string => !!o) : undefined,
        primaryOwner: str(team.primaryOwner),
        divisionId: num(team.divisionId),
        record: {
          overall: {
            wins: num(record.wins),
            losses: num(record.losses),
            ties: num(record.ties),
            pointsFor: num(record.pointsFor),
          },
        },
      };
    }),
    schedule: list(raw.schedule, (game) => {
      const matchupPeriodId = num(game.matchupPeriodId);
      if (matchupPeriodId === undefined) return null;
      return {
        id: num(game.id),
        matchupPeriodId,
        home: side(game.home),
        away: side(game.away),
        winner: str(game.winner),
        playoffTierType: str(game.playoffTierType),
      };
    }),
    draftDetail: draft
      ? {
        drafted: bool(draft.drafted),
        picks: list(draft.picks, (pick) => {
          const playerId = num(pick.playerId);
          const teamId = num(pick.teamId);
          if (playerId === undefined || teamId === undefined) return null;
          return {
            playerId,
            teamId,
            memberId: str(pick.memberId),
            roundId: num(pick.roundId),
            roundPickNumber: num(pick.roundPickNumber),
            overallPickNumber: num(pick.overallPickNumber),
            keeper: bool(pick.keeper),
          };
        }),
      }
      : undefined,
  };
}

/**
 * Every season in a paste: one season's object, or the array /leagueHistory
 * answers with. Throws a readable error when the text isn't ESPN league JSON.
 */
export function parseEspnPaste(text: string): EspnLeagueData[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That isn\'t the page\'s JSON. Copy everything the ESPN link shows, from the first { to the last }.');
  }
  const seasons = (Array.isArray(parsed) ? parsed : [parsed]).map(trimEspnSeason);
  if (seasons.length === 0 || seasons.some((season) => season === null)) {
    throw new Error('That doesn\'t look like an ESPN league season. Make sure you were signed in to ESPN when you opened the link.');
  }
  return seasons as EspnLeagueData[];
}
