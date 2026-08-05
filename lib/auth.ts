import { auth } from './auth-config';
import { getLeagueUsers } from './sleeper';

export async function isLeagueCommissioner(leagueId: string): Promise<boolean> {
  const session = await auth();
  const sleeperUserId = session?.user?.sleeperUserId;
  if (!sleeperUserId) return false;
  const users = await getLeagueUsers(leagueId);
  return users.some((u) => u.user_id === sleeperUserId && u.is_owner === true);
}
