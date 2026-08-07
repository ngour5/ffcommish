import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLeague, getLeagueChain, getLeagueRosters, getLeagueUsers } from '@/lib/sleeper';
import { getAllRankedWeeks, getRankings } from '@/lib/rankings-store';
import { getRecentLeagueIds } from '@/lib/recent-leagues';
import RankingChart, { type ChartPoint } from '@/components/team/RankingChart';

interface Props {
  params: Promise<{ leagueId: string; rosterId: string }>;
  searchParams: Promise<{ rootLeagueId?: string }>;
}

async function findRosterIdInSeason(
  yearLeagueId: string,
  ownerSleeperId: string | null,
  ownerName: string | null,
): Promise<number | null> {
  if (ownerSleeperId) {
    try {
      const yearRosters = await getLeagueRosters(yearLeagueId, { revalidate: 300 });
      const match = yearRosters.find((r) => r.owner_id === ownerSleeperId);
      if (match) return match.roster_id;
    } catch {
      // fall through to name-based match
    }
  }
  if (ownerName) {
    const weekMetas = await getAllRankedWeeks(yearLeagueId).catch(() => []);
    for (const meta of weekMetas) {
      const data = await getRankings(yearLeagueId, meta.week);
      if (!data) continue;
      const match = data.teams.find((t) => (t.ownerName ?? '').toLowerCase() === ownerName.toLowerCase());
      if (match) return match.rosterId;
    }
  }
  return null;
}

export default async function OwnerPage({ params, searchParams }: Props) {
  const [{ leagueId, rosterId: rosterIdParam }, { rootLeagueId }] = await Promise.all([
    params,
    searchParams,
  ]);
  const rosterId = parseInt(rosterIdParam, 10);
  if (Number.isNaN(rosterId)) notFound();

  const chainRootId = rootLeagueId ?? leagueId;

  const [league, rosters, users, chain, weekMetas, recentLeagueIds] = await Promise.all([
    getLeague(leagueId, { revalidate: 300 }),
    getLeagueRosters(leagueId, { revalidate: 300 }),
    getLeagueUsers(leagueId, { revalidate: 300 }),
    getLeagueChain(chainRootId, { revalidate: 300 }),
    getAllRankedWeeks(leagueId),
    getRecentLeagueIds(),
  ]);

  // Rank per week for this roster (published only). Also lets us fall back to
  // stored owner/team name when the rosterId isn't a real Sleeper roster (i.e.
  // an imported historical week where rosterId is a synthetic hash of the name).
  const publishedWeeks = weekMetas.filter((w) => !w.isDraft).map((w) => w.week);
  const weekData = await Promise.all(publishedWeeks.map((w) => getRankings(leagueId, w)));

  const chartPoints: ChartPoint[] = weekData
    .map((data, i) => {
      if (!data) return null;
      const team = data.teams.find((t) => t.rosterId === rosterId);
      if (!team) return null;
      return {
        week: publishedWeeks[i],
        rank: team.rank,
        teamName: team.teamName ?? team.ownerName ?? `Roster ${rosterId}`,
        record: team.record ?? '—',
        score: team.score ?? 0,
      };
    })
    .filter((p): p is ChartPoint => p !== null);

  const storedTeam = weekData
    .flatMap((d) => (d?.teams ?? []))
    .find((t) => t.rosterId === rosterId);

  const roster = rosters.find((r) => r.roster_id === rosterId);
  const owner = roster ? users.find((u) => u.user_id === roster.owner_id) : undefined;

  const ownerName =
    owner?.display_name ?? storedTeam?.ownerName ?? (roster ? `Roster ${rosterId}` : null);
  const teamName =
    owner?.metadata?.team_name || storedTeam?.teamName || ownerName || `Roster ${rosterId}`;

  if (!roster && !storedTeam) notFound();

  const ownerAvatar = owner?.avatar
    ? `https://sleepercdn.com/avatars/thumbs/${owner.avatar}`
    : league.avatar
      ? `https://sleepercdn.com/avatars/thumbs/${league.avatar}`
      : null;

  // League selector — leagues from the viewer's recent_leagues cookie where
  // this owner also plays, collapsing chain-linked seasons into one entry
  // (represented by the leagueId the viewer used to reach here for that chain).
  const chainIds = new Set(chain.map((c) => c.leagueId));
  const otherRecentIds = recentLeagueIds.filter((id) => !chainIds.has(id));

  type LeagueTab = { leagueId: string; name: string; rosterId: number };
  const leagueTabs: LeagueTab[] = [{ leagueId, name: league.name, rosterId }];

  await Promise.all(
    otherRecentIds.map(async (otherId) => {
      const [otherLeague, otherRosters, otherUsers] = await Promise.all([
        getLeague(otherId, { revalidate: 300 }).catch(() => null),
        getLeagueRosters(otherId, { revalidate: 300 }).catch(() => []),
        getLeagueUsers(otherId, { revalidate: 300 }).catch(() => []),
      ]);
      if (!otherLeague) return;
      let otherRosterId: number | null = null;
      if (owner?.user_id) {
        const otherOwner = otherUsers.find((u) => u.user_id === owner.user_id);
        if (otherOwner) {
          const r = otherRosters.find((r) => r.owner_id === otherOwner.user_id);
          if (r) otherRosterId = r.roster_id;
        }
      }
      if (otherRosterId === null && ownerName) {
        otherRosterId = await findRosterIdInSeason(otherId, null, ownerName);
      }
      if (otherRosterId !== null) {
        leagueTabs.push({ leagueId: otherId, name: otherLeague.name, rosterId: otherRosterId });
      }
    }),
  );

  const yearLinks =
    chain.length > 1
      ? await Promise.all(
          chain.map(async ({ season, leagueId: yearLeagueId }) => {
            if (yearLeagueId === leagueId) {
              return { season, leagueId: yearLeagueId, rosterId };
            }
            const yearRosterId = await findRosterIdInSeason(
              yearLeagueId,
              owner?.user_id ?? null,
              ownerName,
            );
            return { season, leagueId: yearLeagueId, rosterId: yearRosterId };
          }),
        )
      : [];

  const backHref = rootLeagueId
    ? `/league/${leagueId}/rankings?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}/rankings`;

  const teamCount = rosters.length || (weekData[0]?.teams.length ?? 0);

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back to Rankings
          </Link>
        </div>

        <div className="flex items-center gap-4 mb-6">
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
              {ownerName ?? teamName}
            </h1>
            {ownerName && teamName !== ownerName && (
              <p className="text-sm text-gray-400 truncate">{teamName}</p>
            )}
          </div>
        </div>

        {leagueTabs.length > 0 && (
          <div className="flex gap-2 mb-6 overflow-x-auto pb-1">
            {leagueTabs.map((t) => {
              const active = t.leagueId === leagueId;
              return (
                <Link
                  key={t.leagueId}
                  href={`/league/${t.leagueId}/owner/${t.rosterId}`}
                  className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors flex-shrink-0 ${
                    active ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-300 hover:text-white'
                  }`}
                >
                  {t.name}
                </Link>
              );
            })}
          </div>
        )}

        <details className="group bg-gray-800 border border-gray-700 rounded-xl overflow-hidden" open>
          <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between hover:bg-gray-700/40">
            <span className="font-semibold text-white">Power Rankings</span>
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
                        title="No rankings for this owner in this season"
                      >
                        {season}
                      </span>
                    );
                  }
                  const href =
                    yearLeagueId === chainRootId
                      ? `/league/${yearLeagueId}/owner/${yearRosterId}`
                      : `/league/${yearLeagueId}/owner/${yearRosterId}?rootLeagueId=${chainRootId}`;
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
            <RankingChart points={chartPoints} teamCount={teamCount} />
          </div>
        </details>
      </div>
    </main>
  );
}
