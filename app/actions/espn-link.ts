'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isLeagueCommissioner } from '@/lib/auth';
import { auth } from '@/lib/auth-config';
import { SAME_AS_PREFIX, isEspnLeagueId } from '@/lib/espn-id';
import { deleteEspnLink, getEspnLinkByEspnId, saveEspnLink, saveEspnSnapshots } from '@/lib/espn-links';
import { parseEspnPaste } from '@/lib/espn-snapshot';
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
  // Or to another ESPN owner on this form, for someone with two ESPN accounts.
  const memberIds = new Set(
    [...formData.keys()].filter((key) => key.startsWith('owner:')).map((key) => key.slice('owner:'.length)),
  );
  const ownerMap: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith('owner:') || typeof value !== 'string') continue;
    const memberId = key.slice('owner:'.length);
    const sameAs = value.startsWith(SAME_AS_PREFIX) ? value.slice(SAME_AS_PREFIX.length) : null;
    const valid = sameAs !== null ? sameAs !== memberId && memberIds.has(sameAs) : sleeperUserIds.has(value);
    if (valid) ownerMap[memberId] = value;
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

/** Under the 4 MB server action limit (next.config.ts); a trimmed season is a few hundred KB. */
const MAX_PASTE_CHARS = 4_000_000;

/**
 * Store seasons of a private ESPN league that the commissioner copied from
 * their own signed-in browser. The text is parsed and trimmed here again,
 * whatever the browser sent, and must be this ESPN league's seasons from
 * before the first Sleeper season.
 */
export async function pasteEspnSeasonsAction(leagueId: string, espnLeagueId: string, formData: FormData): Promise<void> {
  const authorId = await requireCommissioner(leagueId);
  if (!/^\d+$/.test(espnLeagueId)) redirect(`/league/${leagueId}/link?error=invalid-id`);
  const back = `/league/${leagueId}/link/espn/${espnLeagueId}`;

  const chain = await sleeperChain(leagueId);
  if (chain.length === 0) throw new Error('League not found');
  const linkedTo = await getEspnLinkByEspnId(espnLeagueId);
  if (linkedTo && linkedTo.sleeperLeagueId !== chain[0].leagueId) redirect(`${back}?error=linked-elsewhere`);

  const text = String(formData.get('paste') ?? '').trim();
  if (!text) redirect(`${back}?error=paste-empty`);
  if (text.length > MAX_PASTE_CHARS) redirect(`${back}?error=paste-too-big`);

  let seasons;
  try {
    seasons = parseEspnPaste(text);
  } catch {
    redirect(`${back}?error=paste-invalid`);
  }
  if (seasons.some((season) => String(season.id) !== espnLeagueId)) redirect(`${back}?error=paste-wrong-league`);
  const firstSeason = Number(chain[0].season);
  if (seasons.some((season) => season.seasonId! >= firstSeason)) redirect(`${back}?error=paste-too-new`);

  await saveEspnSnapshots(espnLeagueId, seasons, authorId);
  revalidatePath('/league', 'layout');
  redirect(`${back}?pasted=${seasons.map((season) => season.seasonId).join(',')}`);
}

export async function removeEspnLinkAction(leagueId: string): Promise<void> {
  await requireCommissioner(leagueId);
  const chain = await sleeperChain(leagueId);
  if (chain[0]) await deleteEspnLink(chain[0].leagueId);
  revalidatePath('/league', 'layout');
  redirect(`/league/${leagueId}/link`);
}
