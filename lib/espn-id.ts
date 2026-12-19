/**
 * Virtual league IDs for linked ESPN seasons. Kept apart from lib/espn.ts so
 * lib/sleeper.ts (and anything rendering a league link) can recognise them
 * without loading the ESPN client or Prisma.
 */
const VIRTUAL_ID = /^espn-(\d+)-(\d{4})$/;

export function isEspnLeagueId(leagueId: string): boolean {
  return VIRTUAL_ID.test(leagueId);
}

export function espnVirtualLeagueId(espnLeagueId: string, season: number | string): string {
  return `espn-${espnLeagueId}-${season}`;
}

export function parseEspnLeagueId(leagueId: string): { espnLeagueId: string; season: number } | null {
  const match = VIRTUAL_ID.exec(leagueId);
  return match ? { espnLeagueId: match[1], season: Number(match[2]) } : null;
}

/** Owner ID for an ESPN member who isn't mapped to a Sleeper user. */
export function espnOwnerId(memberId: string): string {
  return `espn-${memberId.replace(/[{}]/g, '').toLowerCase()}`;
}

/**
 * Owner-map value marking an ESPN member as the same person as another ESPN
 * member (`espn:<memberId>`), for someone who used two ESPN accounts.
 */
export const SAME_AS_PREFIX = 'espn:';
