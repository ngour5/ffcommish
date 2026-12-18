'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isLeagueCommissioner } from '@/lib/auth';
import { auth } from '@/lib/auth-config';
import { isEspnLeagueId } from '@/lib/espn-id';
import { deleteEspnLink, getEspnLinkByEspnId, saveEspnLink } from '@/lib/espn-links';
import { getLeagueChain, getLeagueUsers } from '@/lib/sleeper';

/** The league's Sleeper seasons, oldest first (any linked ESPN seasons dropped). */
async function sleeperChain(leagueId: string) {
  const chain = await getLeagueChain(leagueId);
  return chain.filter((entry) => !isEspnLeagueId(entry.leagueId));
}

async function requireCommissioner(leagueId: string): Promise<string> {
  if (isEspnLeagueId(leagueId)) throw new Error('Link other leagues from the Sleeper league');
  const session = await auth();
  if (!session?.user?.id) throw new Error('Sign in to link another league');
  if (!(await isLeagueCommissioner(leagueId))) throw new Error('Only the commissioner can link another league');
  return session.user.id;
}

/** Step 1: take an ESPN league ID and move on to matching its seasons and owners. */
export async function startEspnLinkAction(leagueId: string, formData: FormData): Promise<void> {
  await requireCommissioner(leagueId);
  const espnLeagueId = String(formData.get('espnLeagueId') ?? '').trim();
  if (!/^\d+$/.test(espnLeagueId)) redirect(`/league/${leagueId}/link?error=invalid-id`);
  redirect(`/league/${leagueId}/link/espn/${espnLeagueId}`);
}

/** Step 2: save the seasons to include and which Sleeper user each ESPN owner is. */
export async function saveEspnLinkAction(leagueId: string, espnLeagueId: string, formData: FormData): Promise<void> {
  const authorId = await requireCommissioner(leagueId);
  if (!/^\d+$/.test(espnLeagueId)) redirect(`/league/${leagueId}/link?error=invalid-id`);
  const back = `/league/${leagueId}/link/espn/${espnLeagueId}`;

  const chain = await sleeperChain(leagueId);
  if (chain.length === 0) throw new Error('League not found');
  const sleeperLeagueId = chain[0].leagueId;

  const linkedTo = await getEspnLinkByEspnId(espnLeagueId);
  if (linkedTo && linkedTo.sleeperLeagueId !== sleeperLeagueId) redirect(`${back}?error=linked-elsewhere`);

  const firstSeason = Number(chain[0].season);
  const seasons = formData.getAll('season')
    .map((value) => Number(value))
    .filter((season) => Number.isInteger(season) && season < firstSeason);
  if (seasons.length === 0) redirect(`${back}?error=no-seasons`);

  // Owners may only map to people who have been in this Sleeper league.
  const usersBySeason = await Promise.all(chain.map((entry) => getLeagueUsers(entry.leagueId).catch(() => [])));
  const sleeperUserIds = new Set(usersBySeason.flat().map((user) => user.user_id));
  const ownerMap: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith('owner:') || typeof value !== 'string' || !sleeperUserIds.has(value)) continue;
    ownerMap[key.slice('owner:'.length)] = value;
  }

  try {
    await saveEspnLink({ sleeperLeagueId, espnLeagueId, seasons, ownerMap }, authorId);
  } catch (error) {
    // Another league linked it between the check above and this write.
    if ((error as { code?: string }).code === 'P2002') redirect(`${back}?error=linked-elsewhere`);
    throw error;
  }
  revalidatePath('/league', 'layout');
  redirect(`/league/${leagueId}`);
}

export async function removeEspnLinkAction(leagueId: string): Promise<void> {
  await requireCommissioner(leagueId);
  const chain = await sleeperChain(leagueId);
  if (chain[0]) await deleteEspnLink(chain[0].leagueId);
  revalidatePath('/league', 'layout');
  redirect(`/league/${leagueId}/link`);
}
