import Link from 'next/link';
import PlayerSearchTile from '@/components/league/PlayerSearchTile';
import { isLeagueCommissioner } from '@/lib/auth';
import { isEspnLeagueId } from '@/lib/espn-id';
import { buildLeaguePlayerIndex } from '@/lib/players';
import { getLeague, getLeagueChain, getPlayers } from '@/lib/sleeper';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ rootLeagueId?: string }>;
}

export default async function LeaguePage({ params, searchParams }: Props) {
  const [{ leagueId }, { rootLeagueId }] = await Promise.all([params, searchParams]);

  const chainRootId = rootLeagueId ?? leagueId;

  const [league, chain, commish, players] = await Promise.all([
    getLeague(leagueId),
    getLeagueChain(chainRootId),
    isLeagueCommissioner(leagueId),
    getPlayers(),
  ]);
  const leagueName = league.name;
  const currentSeason = league.season;

  const isCurrentSeason = leagueId === chainRootId;
  const yearScopedQuery = !isCurrentSeason ? `?rootLeagueId=${chainRootId}` : '';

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
        <p className="text-gray-500 text-sm mb-6 font-mono">
          {currentSeason}
          {isEspnLeagueId(leagueId) && <span className="ml-2 text-xs text-gray-400">· ESPN</span>}
        </p>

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
                  {isEspnLeagueId(yearLeagueId) && <span className="ml-1 text-xs opacity-70">ESPN</span>}
                </Link>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Link
            href={`/league/${leagueId}/records${yearScopedQuery}`}
            className="group bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500 rounded-2xl p-8 transition-all"
          >
            <div className="text-4xl mb-4">📖</div>
            <h2 className="text-xl font-bold text-white group-hover:text-green-400 transition-colors mb-2">
              Record Book
            </h2>
            <p className="text-gray-400 text-sm">
              Career records across every season in your league&apos;s history.
            </p>
          </Link>

          <Link
            href={`/league/${leagueId}/rankings${yearScopedQuery}`}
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
            href={`/league/${leagueId}/survivor${yearScopedQuery}`}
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

          <Link
            href={`/league/${leagueId}/season-graph${yearScopedQuery}`}
            className="group bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500 rounded-2xl p-8 transition-all"
          >
            <div className="text-4xl mb-4">📈</div>
            <h2 className="text-xl font-bold text-white group-hover:text-green-400 transition-colors mb-2">
              Season Graph
            </h2>
            <p className="text-gray-400 text-sm">
              Replay the season week by week: standings, wins and points for every team.
            </p>
          </Link>
        </div>

        <h2 className="text-lg font-semibold text-gray-300 mt-10 mb-4 tracking-tight">
          League History
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Link
            href={`/league/${chainRootId}/owners`}
            className="group bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500 rounded-2xl p-8 transition-all"
          >
            <div className="text-4xl mb-4">👥</div>
            <h2 className="text-xl font-bold text-white group-hover:text-green-400 transition-colors mb-2">
              Owner Hub
            </h2>
            <p className="text-gray-400 text-sm">
              All-time W-L records for every owner across league history.
            </p>
          </Link>

          <PlayerSearchTile
            leagueId={chainRootId}
            players={buildLeaguePlayerIndex(players)}
          />

          <Link
            href={`/league/${chainRootId}/rivalries`}
            className="group bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500 rounded-2xl p-8 transition-all"
          >
            <div className="text-4xl mb-4">⚔️</div>
            <h2 className="text-xl font-bold text-white group-hover:text-green-400 transition-colors mb-2">
              Rivalries
            </h2>
            <p className="text-gray-400 text-sm">
              Head-to-head records and matchup history across every season.
            </p>
          </Link>

          {commish && !isEspnLeagueId(chainRootId) && (
            <Link
              href={`/league/${chainRootId}/link`}
              className="group bg-gray-800 hover:bg-gray-700 border border-dashed border-gray-600 hover:border-green-500 rounded-2xl p-8 transition-all"
            >
              <div className="text-4xl mb-4">🔗</div>
              <h2 className="text-xl font-bold text-white group-hover:text-green-400 transition-colors mb-2">
                Link other leagues
              </h2>
              <p className="text-gray-400 text-sm">
                {chain.some((entry) => isEspnLeagueId(entry.leagueId))
                  ? 'Edit the linked ESPN seasons and owners.'
                  : 'Add your league’s seasons from ESPN so the history covers every year.'}
              </p>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
