import { NextRequest, NextResponse } from 'next/server';
import { getUser, getUserLeagues, getLeagueUsers, getNFLState } from '@/lib/sleeper';
import { USE_MOCK_DATA, mockLeague, mockUsers } from '@/lib/mock-data';
import { auth } from '@/lib/auth-config';
import { prisma } from '@/lib/db';

export async function GET(req: NextRequest) {
  const username = req.nextUrl.searchParams.get('username');
  if (!username) {
    return NextResponse.json({ error: 'username is required' }, { status: 400 });
  }

  if (USE_MOCK_DATA) {
    const mockCommissionerId = mockLeague.commissioner_id;
    const mockUser = mockUsers.find((u) => u.user_id === mockCommissionerId);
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
