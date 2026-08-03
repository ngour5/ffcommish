import { NextRequest, NextResponse } from 'next/server';
import { isLeagueCommissioner } from '@/lib/auth';
import { getRankings, saveRankings, deleteRankings } from '@/lib/local-storage';

export async function POST(req: NextRequest) {
  const body = await req.json() as {
    leagueId: string;
    week: number;
    teams: Array<{ rosterId: number; rank: number; description: string }>;
    isDraft?: boolean;
  };

  const { leagueId, week, teams, isDraft } = body;

  if (!(await isLeagueCommissioner(leagueId))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const now = new Date().toISOString();
  const existing = getRankings(leagueId, week);

  saveRankings(leagueId, week, {
    week,
    teams,
    isDraft: isDraft ?? false,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const { leagueId, week } = await req.json() as { leagueId: string; week: number };

  if (!(await isLeagueCommissioner(leagueId))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    deleteRankings(leagueId, week);
  } catch {
    return NextResponse.json({ error: 'Week not found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
