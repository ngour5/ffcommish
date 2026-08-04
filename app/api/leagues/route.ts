import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getUser, getUserLeagues, getLeagueUsers, getNFLState } from '@/lib/sleeper';
import { USE_MOCK_DATA, mockLeague, mockUsers } from '@/lib/mock-data';
import { auth } from '@/lib/auth-config';
import { prisma } from '@/lib/db';

export async function GET(req: NextRequest) {
  const username = req.nextUrl.searchParams.get('username');
  if (!username) {
    return NextResponse.json({ error: 'username is required' }, { status: 400 });
  }

  const cookieStore = await cookies();
  const cookieOptions = { httpOnly: true, path: '/', maxAge: 60 * 60 * 24 * 7 } as const;

  if (USE_MOCK_DATA) {
    const mockCommissionerId = mockLeague.commissioner_id;
    const mockUser = mockUsers.find((u) => u.user_id === mockCommissionerId);
    cookieStore.set('sleeper_user_id', mockCommissionerId, cookieOptions);
    return NextResponse.json([
      {
        ...mockLeague,
        isCommissioner: true,
        commissioner_display_name: mockUser?.display_name ?? 'Unknown',
      },
    ]);
  }

  try {
    const [user, nflState] = await Promise.all([getUser(username), getNFLState()]);
    if (!user) {
      return NextResponse.json({ error: 'Sleeper user not found' }, { status: 404 });
    }
    const leagues = await getUserLeagues(user.user_id, nflState.season);
    const leagueUsersAll = await Promise.all(leagues.map((l) => getLeagueUsers(l.league_id)));
    const leaguesWithFlag = leagues.map((league, i) => ({
      ...league,
      isCommissioner: leagueUsersAll[i].some((u) => u.user_id === user.user_id && u.is_owner === true),
    }));

    leaguesWithFlag.sort((a, b) => (b.isCommissioner ? 1 : 0) - (a.isCommissioner ? 1 : 0));

    cookieStore.set('sleeper_user_id', user.user_id, cookieOptions);

    const session = await auth();
    if (session?.user?.id && !session.user.sleeperUsername) {
      await prisma.user.update({
        where: { id: session.user.id },
        data: { sleeperUsername: user.username, sleeperUserId: user.user_id },
      });
    }

    return NextResponse.json(leaguesWithFlag);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
