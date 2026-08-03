import Link from 'next/link';
import { isLeagueCommissioner } from '@/lib/auth';
import { getLeague, getLeagueChain } from '@/lib/sleeper';
import { USE_MOCK_DATA, mockLeague } from '@/lib/mock-data';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ rootLeagueId?: string }>;
}

export default async function LeaguePage({ params, searchParams }: Props) {
  const [{ leagueId }, { rootLeagueId }] = await Promise.all([params, searchParams]);

  const chainRootId = rootLeagueId ?? leagueId;

  let leagueName: string;
  let currentSeason: string;
  let chain: Array<{ season: string; leagueId: string }>;
  let commish: boolean;

  if (USE_MOCK_DATA) {
    leagueName = mockLeague.name;
    currentSeason = mockLeague.season;
    chain = [{ season: mockLeague.season, leagueId }];
    commish = await isLeagueCommissioner(leagueId);
  } else {
    const [league, resolvedChain] = await Promise.all([
      getLeague(leagueId),
      getLeagueChain(chainRootId),
    ]);
    leagueName = league.name;
    currentSeason = league.season;
    chain = resolvedChain;
    commish = await isLeagueCommissioner(leagueId);
  }

  const isCurrentSeason = leagueId === chainRootId;

  return (
    <div className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href="/" className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back
          </Link>
        </div>

        <div className="flex items-center gap-3 mb-1">
          <h1 className="text-3xl font-bold text-green-400 tracking-tight">{leagueName}</h1>
          {commish && (
            <span className="text-xs font-semibold text-green-400 bg-green-500/10 border border-green-500/30 px-2 py-0.5 rounded-md">
              Commissioner
            </span>
          )}
        </div>
        <p className="text-gray-500 text-sm mb-6 font-mono">{currentSeason}</p>

        {chain.length > 1 && (
          <div className="flex gap-2 mb-8 overflow-x-auto pb-1">
            {chain.map(({ season, leagueId: yearLeagueId }) => {
              const active = yearLeagueId === leagueId;
              const href =
                yearLeagueId === chainRootId
                  ? `/league/${chainRootId}`
                  : `/league/${yearLeagueId}?rootLeagueId=${chainRootId}`;
              return (
                <Link
                  key={season}
                  href={href}
                  className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors flex-shrink-0 ${
                    active
                      ? 'bg-green-600 text-white'
                      : 'bg-gray-800 text-gray-400 hover:text-white'
                  }`}
                >
                  {season}
                </Link>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Link
            href={`/league/${leagueId}/rankings${!isCurrentSeason ? `?rootLeagueId=${chainRootId}` : ''}`}
            className="group bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500 rounded-2xl p-8 transition-all"
          >
            <div className="text-4xl mb-4">🏆</div>
            <h2 className="text-xl font-bold text-white group-hover:text-green-400 transition-colors mb-2">
              Power Rankings
            </h2>
            <p className="text-gray-400 text-sm">
              Weekly commissioner power rankings with custom commentary.
            </p>
          </Link>

          <Link
            href={`/league/${leagueId}/survivor${!isCurrentSeason ? `?rootLeagueId=${chainRootId}` : ''}`}
            className="group bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500 rounded-2xl p-8 transition-all"
          >
            <div className="text-4xl mb-4">☠️</div>
            <h2 className="text-xl font-bold text-white group-hover:text-green-400 transition-colors mb-2">
              Survivor
            </h2>
            <p className="text-gray-400 text-sm">
              Track who&apos;s still alive in the survivor pool week by week.
            </p>
          </Link>
        </div>
      </div>
    </div>
  );
}
