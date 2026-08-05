import { NextRequest, NextResponse } from 'next/server';
import { isLeagueCommissioner } from '@/lib/auth';
import { auth } from '@/lib/auth-config';
import { getRankings, saveRankings, deleteRankings } from '@/lib/rankings-store';

export async function POST(req: NextRequest) {
  const body = await req.json() as {
    leagueId: string;
    week: number;
    teams: Array<{
      rosterId: number;
      rank: number;
      description: string;
      teamName?: string;
      ownerName?: string;
      record?: string;
      score?: number;
    }>;
    isDraft?: boolean;
  };

  const { leagueId, week, teams, isDraft } = body;

  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sign-in required' }, { status: 401 });
  }
  if (!(await isLeagueCommissioner(leagueId))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const existing = await getRankings(leagueId, week);

  await saveRankings(
    leagueId,
    week,
    {
      teams,
      isDraft: isDraft ?? existing?.isDraft ?? false,
    },
    session.user.id,
  );

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const { leagueId, week } = await req.json() as { leagueId: string; week: number };

  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sign-in required' }, { status: 401 });
  }
  if (!(await isLeagueCommissioner(leagueId))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    await deleteRankings(leagueId, week);
  } catch {
    return NextResponse.json({ error: 'Week not found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
