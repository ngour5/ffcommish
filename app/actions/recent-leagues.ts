'use server';

import { revalidatePath } from 'next/cache';
import { getLeague } from '@/lib/sleeper';
import { addRecentLeagueId, removeRecentLeagueId } from '@/lib/recent-leagues';

export async function addLeagueAction(leagueId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const id = leagueId.trim();
  if (!id) return { ok: false, error: 'League ID is required' };
  if (!/^\d+$/.test(id)) return { ok: false, error: 'League ID must be numeric' };

  try {
    await getLeague(id);
  } catch {
    return { ok: false, error: 'League not found' };
  }

  await addRecentLeagueId(id);
  revalidatePath('/');
  return { ok: true };
}

export async function removeLeagueAction(leagueId: string) {
  await removeRecentLeagueId(leagueId);
  revalidatePath('/');
}
