import Link from 'next/link';
import { auth } from '@/lib/auth-config';
import { getLeaguesByIds } from '@/lib/leagues';
import { getRecentLeagueIds } from '@/lib/recent-leagues';
import { HomeSearch } from '@/components/HomeSearch';
import { LeagueCard } from '@/components/LeagueCard';
import { RemoveLeagueButton } from '@/components/RemoveLeagueButton';

export default async function HomePage() {
  const session = await auth();
  const sleeperUserId = session?.user?.sleeperUserId ?? null;
  const sleeperUsername = session?.user?.sleeperUsername ?? null;

  const recentIds = await getRecentLeagueIds();
  const leagues = await getLeaguesByIds(recentIds, sleeperUserId);

  return (
    <div className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-xl">
        <h1 className="text-4xl font-bold text-green-400 mb-2 tracking-tight">FF Commish</h1>
        <p className="text-gray-400 mb-8">
          Paste a Sleeper league ID to add it to your list.
          {session?.user && (
            <>
              {' '}Linked Sleeper:{' '}
              <span className="text-gray-200">{sleeperUsername ?? 'not linked'}</span>{' '}
              &middot;{' '}
              <Link href="/account" className="text-green-400 hover:underline">
                {sleeperUsername ? 'Change' : 'Link'}
              </Link>
            </>
          )}
        </p>

        <HomeSearch />

        {leagues.length === 0 ? (
          <p className="text-gray-400 text-center">No leagues yet.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {leagues.map((league) => (
              <div key={league.league_id} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <LeagueCard league={league} />
                </div>
                <RemoveLeagueButton leagueId={league.league_id} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
