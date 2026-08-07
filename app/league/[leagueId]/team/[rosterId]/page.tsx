import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLeague, getLeagueChain, getLeagueRosters, getLeagueUsers } from '@/lib/sleeper';
import { getAllRankedWeeks, getRankings } from '@/lib/rankings-store';
import RankingChart from '@/components/team/RankingChart';

interface Props {
  params: Promise<{ leagueId: string; rosterId: string }>;
  searchParams: Promise<{ rootLeagueId?: string }>;
}

export default async function TeamHomePage({ params, searchParams }: Props) {
  const [{ leagueId, rosterId: rosterIdParam }, { rootLeagueId }] = await Promise.all([
    params,
    searchParams,
  ]);
  const rosterId = parseInt(rosterIdParam, 10);
  if (Number.isNaN(rosterId)) notFound();

  const chainRootId = rootLeagueId ?? leagueId;

  const [league, rosters, users, chain, weekMetas] = await Promise.all([
    getLeague(leagueId),
    getLeagueRosters(leagueId),
    getLeagueUsers(leagueId),
    getLeagueChain(chainRootId),
    getAllRankedWeeks(leagueId),
  ]);

  const roster = rosters.find((r) => r.roster_id === rosterId);
  if (!roster) notFound();
  const owner = users.find((u) => u.user_id === roster.owner_id);
  const ownerName = owner?.display_name ?? `Roster ${rosterId}`;
  const teamName = owner?.metadata?.team_name || ownerName;
  const ownerAvatar = owner?.avatar
    ? `https://sleepercdn.com/avatars/thumbs/${owner.avatar}`
    : league.avatar
      ? `https://sleepercdn.com/avatars/thumbs/${league.avatar}`
      : null;

  // Build year links by mapping owner_id → rosterId per season in the chain.
  const yearLinks =
    chain.length > 1 && owner?.user_id
      ? await Promise.all(
          chain.map(async ({ season, leagueId: yearLeagueId }) => {
            if (yearLeagueId === leagueId) {
              return { season, leagueId: yearLeagueId, rosterId };
            }
            try {
              const yearRosters = await getLeagueRosters(yearLeagueId);
              const match = yearRosters.find((r) => r.owner_id === owner.user_id);
              return { season, leagueId: yearLeagueId, rosterId: match?.roster_id ?? null };
            } catch {
              return { season, leagueId: yearLeagueId, rosterId: null };
            }
          }),
        )
      : [];

  // Rank per week for this roster (published only).
  const publishedWeeks = weekMetas.filter((w) => !w.isDraft).map((w) => w.week);
  const weekData = await Promise.all(publishedWeeks.map((w) => getRankings(leagueId, w)));
  const chartPoints = weekData
    .map((data, i) => {
      if (!data) return null;
      const team = data.teams.find((t) => t.rosterId === rosterId);
      if (!team) return null;
      return { week: publishedWeeks[i], rank: team.rank };
    })
    .filter((p): p is { week: number; rank: number } => p !== null);

  const backHref = rootLeagueId
    ? `/league/${leagueId}/rankings?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}/rankings`;

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back to Rankings
          </Link>
        </div>

        <div className="flex items-center gap-4 mb-8">
          {ownerAvatar ? (
            <img
              src={ownerAvatar}
              alt=""
              className="w-16 h-16 rounded-full object-cover bg-gray-700 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-gray-700 flex items-center justify-center shrink-0 text-3xl">
              🏈
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-3xl font-bold text-green-400 tracking-tight truncate">
              {teamName}
            </h1>
            <p className="text-sm text-gray-400 truncate">
              {ownerName} &middot; {league.name}
            </p>
          </div>
        </div>

        <details className="group bg-gray-800 border border-gray-700 rounded-xl overflow-hidden" open>
          <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between hover:bg-gray-700/40">
            <span className="font-semibold text-white">{league.season} Power Rankings</span>
            <span className="text-gray-400 group-open:rotate-180 transition-transform">▾</span>
          </summary>
          <div className="border-t border-gray-700 px-5 py-5 flex flex-col gap-5">
            {yearLinks.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {yearLinks.map(({ season, leagueId: yearLeagueId, rosterId: yearRosterId }) => {
                  const active = yearLeagueId === leagueId;
                  if (yearRosterId === null) {
                    return (
                      <span
                        key={season}
                        className="px-4 py-1.5 rounded-full text-sm font-medium bg-gray-800 text-gray-600 cursor-not-allowed flex-shrink-0"
                        title="Owner not in this season"
                      >
                        {season}
                      </span>
                    );
                  }
                  const href =
                    yearLeagueId === chainRootId
                      ? `/league/${yearLeagueId}/team/${yearRosterId}`
                      : `/league/${yearLeagueId}/team/${yearRosterId}?rootLeagueId=${chainRootId}`;
                  return (
                    <Link
                      key={season}
                      href={href}
                      className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors flex-shrink-0 ${
                        active ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-300 hover:text-white'
                      }`}
                    >
                      {season}
                    </Link>
                  );
                })}
              </div>
            )}
            <RankingChart points={chartPoints} teamCount={rosters.length} />
          </div>
        </details>
      </div>
    </main>
  );
}
