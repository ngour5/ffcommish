import { cookies } from 'next/headers';
import { USE_MOCK_DATA } from './mock-data';
import { getLeagueUsers } from './sleeper';

export async function getSleeperUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get('sleeper_user_id')?.value ?? null;
}

export async function isLeagueCommissioner(leagueId: string): Promise<boolean> {
  if (USE_MOCK_DATA) return true;
  const userId = await getSleeperUserId();
  if (!userId) return false;
  const users = await getLeagueUsers(leagueId);
  return users.some((u) => u.user_id === userId && u.is_owner === true);
}
