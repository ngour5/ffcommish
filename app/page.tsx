import Link from 'next/link';
import { USE_MOCK_DATA } from '@/lib/mock-data';
import { auth } from '@/lib/auth-config';
import { getLeaguesForSleeperUser } from '@/lib/leagues';
import { HomeSearch } from '@/components/HomeSearch';
import { LeagueCard } from '@/components/LeagueCard';

export default async function HomePage() {
  const session = await auth();
  const sleeperUserId = session?.user?.sleeperUserId ?? null;
  const sleeperUsername = session?.user?.sleeperUsername ?? null;

  if (sleeperUserId) {
    const leagues = await getLeaguesForSleeperUser(sleeperUserId);
    return (
      <div className="flex-1 flex flex-col items-center px-4 py-16">
        <div className="w-full max-w-xl">
          <h1 className="text-4xl font-bold text-green-400 mb-2 tracking-tight">Your leagues</h1>
          <p className="text-gray-400 mb-8">
            Linked Sleeper account:{' '}
            <span className="text-gray-200">{sleeperUsername}</span>{' '}
            &middot;{' '}
            <Link href="/account" className="text-green-400 hover:underline">
              Change
            </Link>
          </p>

          {leagues.length === 0 ? (
            <p className="text-gray-400 text-center">No leagues found for this user.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {leagues.map((league) => (
                <LeagueCard key={league.league_id} league={league} />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const submitLabel = session?.user ? 'Update Sleeper username' : 'Search';

  return (
    <div className="flex-1 flex flex-col items-center px-4 py-16">
      {USE_MOCK_DATA && (
        <div className="w-full max-w-xl mb-6 bg-yellow-900/40 border border-yellow-600/50 text-yellow-300 text-sm px-4 py-2 rounded-lg text-center">
          Test Mode — using mock data
        </div>
      )}

      <div className="w-full max-w-xl">
        <h1 className="text-4xl font-bold text-green-400 mb-2 tracking-tight">FF Commish</h1>
        <p className="text-gray-400 mb-8">Enter your Sleeper username to find your leagues.</p>

        <HomeSearch submitLabel={submitLabel} />
      </div>
    </div>
  );
}
