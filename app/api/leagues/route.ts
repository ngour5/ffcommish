import { NextRequest, NextResponse } from 'next/server';
import { getUser, getUserLeagues, getNFLState } from '@/lib/sleeper';
import { USE_MOCK_DATA, mockLeague, mockUsers } from '@/lib/mock-data';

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
    const leaguesWithFlag = leagues.map((league) => ({
      ...league,
      isCommissioner: league.commissioner_id === user.user_id,
    }));

    leaguesWithFlag.sort((a, b) => (b.isCommissioner ? 1 : 0) - (a.isCommissioner ? 1 : 0));

    return NextResponse.json(leaguesWithFlag);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
