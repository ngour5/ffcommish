import { cookies } from 'next/headers';

const COOKIE_NAME = 'recent_leagues';
const MAX_LEAGUES = 20;
const ONE_YEAR = 60 * 60 * 24 * 365;

function parse(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string' && v.length > 0);
  } catch {
    return [];
  }
}

export async function getRecentLeagueIds(): Promise<string[]> {
  const store = await cookies();
  return parse(store.get(COOKIE_NAME)?.value);
}

async function writeRecentLeagueIds(ids: string[]) {
  const store = await cookies();
  store.set(COOKIE_NAME, JSON.stringify(ids.slice(0, MAX_LEAGUES)), {
    path: '/',
    maxAge: ONE_YEAR,
    sameSite: 'lax',
  });
}

export async function addRecentLeagueId(leagueId: string) {
  const ids = await getRecentLeagueIds();
  const next = [leagueId, ...ids.filter((id) => id !== leagueId)];
  await writeRecentLeagueIds(next);
}

export async function removeRecentLeagueId(leagueId: string) {
  const ids = await getRecentLeagueIds();
  await writeRecentLeagueIds(ids.filter((id) => id !== leagueId));
}
