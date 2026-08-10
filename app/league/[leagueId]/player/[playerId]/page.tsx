import PlayerSearch from '@/components/league/PlayerSearch';
import {
  buildFrequentOwners,
  buildLeaguePlayerIndex,
  combineFrequentOwners,
  completedWeeksForSeason,
} from '@/lib/players';
import {
  getLeague,
  getLeagueChain,
  getLeagueMatchups,
  getLeagueRosters,
  getLeagueUsers,
  getNFLState,
  getPlayers,
  type Matchup,
} from '@/lib/sleeper';
import Link from 'next/link';
import { notFound } from 'next/navigation';

interface Props {
  params: Promise<{ leagueId: string; playerId: string }>;
  searchParams: Promise<{ rootLeagueId?: string; scope?: string }>;
}

function formatPoints(points: number): string {
  return points.toFixed(1);
}

function formatRecord(wins: number, losses: number, ties: number): string {
  return ties > 0 ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`;
}

function rosteredRecordLabel(owner: {
  rosteredWins: number;
  rosteredLosses: number;
  rosteredTies: number;
}): string {
  return `When rostered: ${formatRecord(owner.rosteredWins, owner.rosteredLosses, owner.rosteredTies)}`;
}

export default async function PlayerPage({ params, searchParams }: Props) {
  const [{ leagueId, playerId }, { rootLeagueId, scope }] = await Promise.all([params, searchParams]);
  const decodedPlayerId = decodeURIComponent(playerId);
  const isAllTime = scope !== 'current';
  const chainRootId = rootLeagueId ?? leagueId;

  const [league, rosters, users, players, nflState, chain] = await Promise.all([
    getLeague(leagueId, { revalidate: 300 }),
    getLeagueRosters(leagueId, { revalidate: 300 }),
    getLeagueUsers(leagueId, { revalidate: 300 }),
    getPlayers(),
    getNFLState(),
    getLeagueChain(chainRootId, { revalidate: 300 }),
  ]);
  const player = players[decodedPlayerId];
  if (!player) notFound();

  const seasonsToLoad = isAllTime
    ? chain
    : [{ season: league.season, leagueId }];
  const ownerGroups = await Promise.all(
    seasonsToLoad.map(async ({ season, leagueId: seasonLeagueId }) => {
      const [seasonRosters, seasonUsers] = seasonLeagueId === leagueId
        ? [rosters, users]
        : await Promise.all([
            getLeagueRosters(seasonLeagueId, { revalidate: 300 }),
            getLeagueUsers(seasonLeagueId, { revalidate: 300 }),
          ]);
      const completedWeeks = completedWeeksForSeason({
        leagueSeason: season,
        nflSeason: nflState.season,
        displayWeek: nflState.display_week,
      });
      const weeklyMatchups: Matchup[][] = await Promise.all(
        Array.from({ length: completedWeeks }, (_, index) =>
          getLeagueMatchups(seasonLeagueId, index + 1, { revalidate: 300 }).catch(() => [] as Matchup[]),
        ),
      );
      return buildFrequentOwners({
        playerId: decodedPlayerId,
        rosters: seasonRosters,
        users: seasonUsers,
        weeklyMatchups,
      });
    }),
  );
  const frequentOwners = combineFrequentOwners(ownerGroups);
  const backHref = rootLeagueId
    ? `/league/${leagueId}?rootLeagueId=${encodeURIComponent(rootLeagueId)}`
    : `/league/${leagueId}`;
  const scopeHref = (nextScope: 'current' | 'all-time'): string => {
    const query = new URLSearchParams();
    if (rootLeagueId) query.set('rootLeagueId', rootLeagueId);
    if (nextScope === 'current') query.set('scope', 'current');
    const queryString = query.toString();
    return `/league/${leagueId}/player/${encodeURIComponent(decodedPlayerId)}${queryString ? `?${queryString}` : ''}`;
  };

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-4xl">
        <div className="mb-2">
          <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back to League
          </Link>
        </div>

        <div className="flex items-start justify-between gap-6 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-2">
              {league.name} · {league.season}
            </p>
            <h1 className="text-3xl font-bold text-green-400 tracking-tight">{player.full_name ?? decodedPlayerId}</h1>
            <p className="text-gray-400 text-sm mt-1">
              {[player.position, player.team].filter(Boolean).join(' · ') || 'Player'}
            </p>
          </div>
          <span className="text-4xl" aria-hidden="true">🏈</span>
        </div>

        <PlayerSearch
          leagueId={leagueId}
          players={buildLeaguePlayerIndex(players)}
          rootLeagueId={rootLeagueId}
        />

        <section className="bg-gray-800 border border-gray-700 rounded-2xl overflow-hidden mt-5">
          <div className="px-6 py-5 border-b border-gray-700 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-white">Frequent owners</h2>
              <p className="text-gray-400 text-sm mt-1">
                Starter and bench production through completed weeks{isAllTime ? ' across all seasons' : ` in ${league.season}`}.
              </p>
            </div>
            <div className="flex rounded-lg border border-gray-600 p-1 bg-gray-900/60 self-start" role="group" aria-label="Stats range">
              <Link
                href={scopeHref('current')}
                className={`px-3 py-1.5 rounded-md text-sm transition-colors ${
                  !isAllTime ? 'bg-green-600 text-white' : 'text-gray-400 hover:text-white'
                }`}
              >
                {league.season}
              </Link>
              <Link
                href={scopeHref('all-time')}
                className={`px-3 py-1.5 rounded-md text-sm transition-colors ${
                  isAllTime ? 'bg-green-600 text-white' : 'text-gray-400 hover:text-white'
                }`}
              >
                All time
              </Link>
            </div>
          </div>

          {frequentOwners.length === 0 ? (
            <p className="px-6 py-8 text-gray-500 text-sm">
              No completed matchup data is available for this player yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-gray-900/60 text-xs uppercase tracking-widest text-gray-500">
                  <tr>
                    <th scope="col" className="px-6 py-3 font-semibold">Owner</th>
                    <th scope="col" className="px-6 py-3 font-semibold text-right whitespace-nowrap">Points for</th>
                    <th scope="col" className="px-6 py-3 font-semibold text-right whitespace-nowrap">Points on their bench</th>
                    <th scope="col" className="px-6 py-3 font-semibold text-right whitespace-nowrap">Win/Loss when started</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-700">
                  {frequentOwners.map((owner) => (
                    <tr key={owner.ownerName} className="hover:bg-gray-700/30 transition-colors">
                      <td className="px-6 py-4">
                        <span className="block font-medium text-white">{owner.ownerName}</span>
                        {owner.teamName !== owner.ownerName && (
                          <span className="block text-xs text-gray-500 mt-0.5">{owner.teamName}</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right text-gray-200 tabular-nums">{formatPoints(owner.pointsFor)}</td>
                      <td className="px-6 py-4 text-right text-gray-400 tabular-nums">{formatPoints(owner.benchPoints)}</td>
                      <td className="px-6 py-4 text-right text-gray-200 tabular-nums">
                        <span
                          aria-label={`When started: ${formatRecord(owner.startingWins, owner.startingLosses, owner.startingTies)}. ${rosteredRecordLabel(owner)}`}
                          tabIndex={0}
                          className="group relative inline-flex cursor-help rounded-sm underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-green-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-800"
                        >
                          {formatRecord(owner.startingWins, owner.startingLosses, owner.startingTies)}
                          <span
                            role="tooltip"
                            className="pointer-events-none invisible absolute bottom-full right-0 z-20 mb-2 w-max max-w-52 translate-y-1 scale-95 rounded-lg border border-gray-600 bg-gray-950 px-3 py-2 text-left text-xs font-normal tracking-normal text-white opacity-0 shadow-xl transition-[opacity,transform,visibility] duration-100 ease-out group-hover:visible group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100 group-focus:visible group-focus:translate-y-0 group-focus:scale-100 group-focus:opacity-100"
                          >
                            <span className="block text-[10px] font-semibold uppercase tracking-widest text-gray-500">
                              When rostered
                            </span>
                            <span className="mt-0.5 block font-semibold text-green-400">
                              {formatRecord(owner.rosteredWins, owner.rosteredLosses, owner.rosteredTies)}
                            </span>
                            <span className="absolute -bottom-1 right-4 h-2 w-2 rotate-45 border-r border-b border-gray-600 bg-gray-950" />
                          </span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
