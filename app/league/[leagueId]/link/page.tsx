import Link from 'next/link';
import { redirect } from 'next/navigation';
import { removeEspnLinkAction, startEspnLinkAction } from '@/app/actions/espn-link';
import { isLeagueCommissioner } from '@/lib/auth';
import { espnAllowedLeagueIds, espnCookiesConfigured } from '@/lib/espn';
import { isEspnLeagueId } from '@/lib/espn-id';
import { getEspnLinkForLeagues } from '@/lib/espn-links';
import { getLeagueChain } from '@/lib/sleeper';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ error?: string }>;
}

const ERRORS: Record<string, string> = {
  'invalid-id': 'ESPN league IDs are numeric: copy the leagueId= value from your ESPN league URL.',
};

/**
 * Commissioner hub for linking other platforms' leagues to this Sleeper
 * league. Step 1 takes the other league's ID; step 2 (link/espn/[id]) picks
 * its seasons and matches its owners to Sleeper users.
 */
export default async function LinkLeaguesPage({ params, searchParams }: Props) {
  const [{ leagueId }, { error }] = await Promise.all([params, searchParams]);

  if (isEspnLeagueId(leagueId) || !(await isLeagueCommissioner(leagueId))) {
    redirect(`/league/${leagueId}`);
  }

  const sleeperChain = (await getLeagueChain(leagueId)).filter((entry) => !isEspnLeagueId(entry.leagueId));
  const firstSleeperSeason = sleeperChain[0].season;
  const existing = await getEspnLinkForLeagues(sleeperChain.map((entry) => entry.leagueId));
  const hasCookies = espnCookiesConfigured() && espnAllowedLeagueIds().size > 0;

  const start = startEspnLinkAction.bind(null, leagueId);
  const remove = removeEspnLinkAction.bind(null, leagueId);

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href={`/league/${leagueId}`} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back
          </Link>
        </div>
        <h1 className="text-3xl font-bold text-green-400 tracking-tight mb-2">Link other leagues</h1>
        <p className="text-gray-400 text-sm mb-8">
          Bring in the seasons your league played elsewhere before Sleeper. Records, rivalries, the owner hub, player
          pages and the season pages then cover every season together. Your first Sleeper season is{' '}
          {firstSleeperSeason}, so seasons before it can be linked.
        </p>

        <section className="bg-gray-800 border border-gray-700 rounded-2xl p-6">
          <h2 className="text-xl font-bold text-white mb-4">ESPN</h2>

          {existing ? (
            <div className="space-y-4">
              <p className="text-sm text-gray-300">
                Linked to ESPN league <span className="font-mono">{existing.espnLeagueId}</span>, seasons{' '}
                {existing.seasons.join(', ')}.
              </p>
              <div className="flex items-center gap-4">
                <Link
                  href={`/league/${leagueId}/link/espn/${existing.espnLeagueId}`}
                  className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg text-sm font-medium"
                >
                  Edit seasons &amp; owners
                </Link>
                <form action={remove}>
                  <button type="submit" className="text-sm text-red-400 hover:text-red-300">Remove link</button>
                </form>
              </div>
            </div>
          ) : (
            <>
              <form action={start} className="flex gap-3 mb-3">
                <input
                  name="espnLeagueId"
                  placeholder="ESPN league ID"
                  inputMode="numeric"
                  required
                  className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-green-500"
                />
                <button type="submit" className="bg-green-600 hover:bg-green-500 text-white px-4 py-2 rounded-lg text-sm font-medium">
                  Next
                </button>
              </form>
              <p className="text-xs text-gray-500">
                It&apos;s the <span className="font-mono">leagueId=</span> number in your ESPN league&apos;s URL.
                {!hasCookies && (
                  <> Private ESPN leagues also need the <span className="font-mono">ESPN_S2</span> and{' '}
                    <span className="font-mono">ESPN_SWID</span> cookies of a league member set on the server, and the
                    league ID listed in <span className="font-mono">ESPN_ALLOWED_LEAGUE_IDS</span>.</>
                )}
              </p>
              {error && ERRORS[error] && (
                <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{ERRORS[error]}</p>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
