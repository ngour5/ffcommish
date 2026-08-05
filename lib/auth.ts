import { auth } from './auth-config';
import { USE_MOCK_DATA } from './mock-data';
import { getLeagueUsers } from './sleeper';

export async function isLeagueCommissioner(leagueId: string): Promise<boolean> {
  if (USE_MOCK_DATA) return true;
  const session = await auth();
  const sleeperUserId = session?.user?.sleeperUserId;
  if (!sleeperUserId) return false;
  const users = await getLeagueUsers(leagueId);
  return users.some((u) => u.user_id === sleeperUserId && u.is_owner === true);
}
