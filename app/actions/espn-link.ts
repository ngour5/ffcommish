'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isLeagueCommissioner } from '@/lib/auth';
import { auth } from '@/lib/auth-config';
import { isEspnLeagueId } from '@/lib/espn-id';
import { deleteEspnLink, saveEspnLink } from '@/lib/espn-links';
import { getLeagueChain } from '@/lib/sleeper';

/** The league's Sleeper seasons, oldest first (any linked ESPN seasons dropped). */
async function sleeperChain(leagueId: string) {
  const chain = await getLeagueChain(leagueId);
  return chain.filter((entry) => !isEspnLeagueId(entry.leagueId));
}

async function requireCommissioner(leagueId: string): Promise<string> {
  if (isEspnLeagueId(leagueId)) throw new Error('Link ESPN seasons from the Sleeper league');
  const session = await auth();
  if (!session?.user?.id) throw new Error('Sign in to link an ESPN league');
  if (!(await isLeagueCommissioner(leagueId))) throw new Error('Only the commissioner can link an ESPN league');
  return session.user.id;
}

export async function saveEspnLinkAction(leagueId: string, formData: FormData): Promise<void> {
  const authorId = await requireCommissioner(leagueId);

  const espnLeagueId = String(formData.get('espnLeagueId') ?? '').trim();
  if (!/^\d+$/.test(espnLeagueId)) throw new Error('ESPN league ID must be numeric');

  const chain = await sleeperChain(leagueId);
  if (chain.length === 0) throw new Error('League not found');
  const firstSeason = Number(chain[0].season);
  const seasons = formData.getAll('season')
    .map((value) => Number(value))
    .filter((season) => Number.isInteger(season) && season < firstSeason);
  if (seasons.length === 0) throw new Error('Pick at least one ESPN season to include');

  const ownerMap: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith('owner:') || typeof value !== 'string' || !value) continue;
    ownerMap[key.slice('owner:'.length)] = value;
  }

  await saveEspnLink({ sleeperLeagueId: chain[0].leagueId, espnLeagueId, seasons, ownerMap }, authorId);
  revalidatePath('/league', 'layout');
  redirect(`/league/${leagueId}`);
}

export async function removeEspnLinkAction(leagueId: string): Promise<void> {
  await requireCommissioner(leagueId);
  const chain = await sleeperChain(leagueId);
  if (chain[0]) await deleteEspnLink(chain[0].leagueId);
  revalidatePath('/league', 'layout');
  redirect(`/league/${leagueId}/espn`);
}
