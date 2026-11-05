import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLeague, getLeagueChain, getLeagueRosters, getLeagueUsers } from '@/lib/sleeper';
import { getAllRankedWeeks, getRankings } from '@/lib/rankings-store';
import { getRecentLeagueIds } from '@/lib/recent-leagues';
import { computeRivalry, listRivalryMembers } from '@/lib/rivalries';
import type { ChartPoint } from '@/components/team/RankingChart';
import OwnerRankingsChart, { type YearSeries } from '@/components/team/OwnerRankingsChart';
import PlayerHistoryChart from '@/components/team/PlayerHistoryChart';
import BackLink from '@/components/team/BackLink';
import OwnerRivalrySection from '@/components/rivalries/OwnerRivalrySection';
import { buildPlayerHistory } from '@/lib/player-history';
import { getTeamIdentities, type TeamIdentity } from '@/lib/team-identity';

interface Props {
  params: Promise<{ leagueId: string; rosterId: string }>;
  searchParams: Promise<{ rootLeagueId?: string; name?: string; rival?: string }>;
}

function teamOwners(t: { owners?: string[]; ownerName?: string }): string[] {
  if (t.owners && t.owners.length > 0) return t.owners;
  if (t.ownerName) return t.ownerName.split('&').map((s) => s.trim()).filter(Boolean);
  return [];
}

function ownersInclude(t: { owners?: string[]; ownerName?: string }, name: string): boolean {
  const target = name.toLowerCase();
  return teamOwners(t).some((o) => o.toLowerCase() === target);
}

async function findRosterIdInSeason(
  yearLeagueId: string,
  ownerSleeperId: string | null,
  ownerName: string | null,
): Promise<number | null> {
  if (ownerSleeperId) {
    try {
      const yearRosters = await getLeagueRosters(yearLeagueId, { revalidate: 300 });
      const match = yearRosters.find(
        (r) => r.owner_id === ownerSleeperId || (r.co_owners ?? []).includes(ownerSleeperId),
      );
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
      const match = data.teams.find((t) => ownersInclude(t, ownerName));
      if (match) return match.rosterId;
    }
  }
  return null;
}

// Assemble the chart series for one (leagueId, rosterId) pair by reading
// every published week from the DB.
async function buildSeriesForSeason(
  seasonLeagueId: string,
  seasonRosterId: number,
  ownerNameHint: string | null,
): Promise<{ points: ChartPoint[]; teamCount: number }> {
  const metas = await getAllRankedWeeks(seasonLeagueId).catch(() => []);
  const publishedWeeks = metas.filter((m) => !m.isDraft).map((m) => m.week);
  const [weekData, identities] = await Promise.all([
    Promise.all(publishedWeeks.map((w) => getRankings(seasonLeagueId, w))),
    // The stored name is whatever it was the week that row was written, so a
    // renamed team reads wrong in the tooltip. Sleeper is the source of truth.
    getTeamIdentities(seasonLeagueId).catch((): Map<number, TeamIdentity> => new Map()),
  ]);

  // Prefer matching by owner name so co-owned teams whose synthetic rosterId
  // shifted between weeks (e.g. owner order flipped in a sheet import, or a
  // co-owner joined/left mid-season) still line up on one owner's chart.
  const matchTeam = (team: { rosterId: number; owners?: string[]; ownerName?: string }) =>
    ownerNameHint ? ownersInclude(team, ownerNameHint) : team.rosterId === seasonRosterId;

  const points: ChartPoint[] = weekData
    .map((data, i) => {
      if (!data) return null;
      const team = data.teams.find(matchTeam);
      if (!team) return null;
      return {
        week: publishedWeeks[i],
        rank: team.rank,
        teamName:
          identities.get(team.rosterId)?.teamName ??
          team.teamName ??
          (teamOwners(team).join(' & ') || `Roster ${seasonRosterId}`),
        record: team.record ?? '—',
        score: team.score ?? 0,
      };
    })
    .filter((p): p is ChartPoint => p !== null);

  const teamCount = weekData.find((d) => d)?.teams.length ?? 0;
  return { points, teamCount };
}

export default async function OwnerPage({ params, searchParams }: Props) {
  const [{ leagueId, rosterId: rosterIdParam }, { rootLeagueId, name: nameParam, rival: rivalParam }] = await Promise.all([
    params,
    searchParams,
  ]);
  const focusedOwnerName = nameParam?.trim() || null;
  const rosterId = parseInt(rosterIdParam, 10);
  if (Number.isNaN(rosterId)) notFound();

  const chainRootId = rootLeagueId ?? leagueId;

  const [league, rosters, users, chain, recentLeagueIds] = await Promise.all([
    getLeague(leagueId, { revalidate: 300 }),
    getLeagueRosters(leagueId, { revalidate: 300 }),
    getLeagueUsers(leagueId, { revalidate: 300 }),
    getLeagueChain(chainRootId, { revalidate: 300 }),
    getRecentLeagueIds(),
  ]);

  const roster = rosters.find((r) => r.roster_id === rosterId);
  // If ?name= narrows to a specific co-owner, prefer that user for the header /
  // cross-season resolution; otherwise fall back to the roster's primary owner.
  const rosterUserIds = roster ? [roster.owner_id, ...(roster.co_owners ?? [])] : [];
  const rosterUsers = rosterUserIds
    .map((id) => users.find((u) => u.user_id === id))
    .filter((u): u is (typeof users)[number] => !!u);
  const focusedUser = focusedOwnerName
    ? rosterUsers.find((u) => u.display_name.toLowerCase() === focusedOwnerName.toLowerCase())
    : undefined;
  const owner = focusedUser ?? rosterUsers[0];

  // Resolve the rosterId this owner maps to in each season of the chain, then
  // fetch every season's rank series in parallel so the year selector can
  // switch charts client-side without a page navigation.
  const perSeason = await Promise.all(
    chain.map(async ({ season, leagueId: yearLeagueId }) => {
      const seasonRosterId =
        yearLeagueId === leagueId
          ? rosterId
          : await findRosterIdInSeason(
              yearLeagueId,
              owner?.user_id ?? null,
              // ownerName is filled in below once we know it — for the initial
              // resolution pass we can only match by Sleeper user_id. Name-based
              // match is retried in a second pass below.
              null,
            );
      return { season, leagueId: yearLeagueId, seasonRosterId };
    }),
  );

  // Grab a storedTeam fallback for the header name/avatar so we know ownerName.
  const currentSeries = await buildSeriesForSeason(leagueId, rosterId, focusedOwnerName);
  const storedTeam = (await getRankings(
    leagueId,
    (await getAllRankedWeeks(leagueId)).filter((m) => !m.isDraft).at(-1)?.week ?? 0,
  ))?.teams.find((t) => t.rosterId === rosterId);

  const storedOwners = storedTeam ? teamOwners(storedTeam) : [];
  const sleeperOwnersJoined = rosterUsers.length > 0
    ? rosterUsers.map((u) => u.display_name).join(' & ')
    : null;
  const storedOwnersJoined = storedOwners.length > 0 ? storedOwners.join(' & ') : null;
  const ownerName =
    focusedOwnerName ??
    sleeperOwnersJoined ??
    storedOwnersJoined ??
    (roster ? `Roster ${rosterId}` : null);
  const teamName =
    owner?.metadata?.team_name || storedTeam?.teamName || ownerName || `Roster ${rosterId}`;

  if (!roster && !storedTeam && currentSeries.points.length === 0) notFound();

  // Second pass: for any chain season we couldn't resolve by user_id, retry
  // name-based lookup now that ownerName is known.
  const resolvedPerSeason = await Promise.all(
    perSeason.map(async (entry) => {
      if (entry.seasonRosterId !== null) return entry;
      if (!ownerName) return entry;
      const seasonRosterId = await findRosterIdInSeason(entry.leagueId, null, ownerName);
      return { ...entry, seasonRosterId };
    }),
  );

  const years: YearSeries[] = await Promise.all(
    resolvedPerSeason.map(async ({ season, leagueId: yearLeagueId, seasonRosterId }) => {
      if (seasonRosterId === null) {
        return { season, leagueId: yearLeagueId, hasData: false, teamCount: 0, points: [] };
      }
      if (yearLeagueId === leagueId) {
        return {
          season,
          leagueId: yearLeagueId,
          hasData: currentSeries.points.length > 0,
          teamCount: currentSeries.teamCount || rosters.length,
          points: currentSeries.points,
        };
      }
      const series = await buildSeriesForSeason(yearLeagueId, seasonRosterId, focusedOwnerName);
      return {
        season,
        leagueId: yearLeagueId,
        hasData: series.points.length > 0,
        teamCount: series.teamCount,
        points: series.points,
      };
    }),
  );

  const playerHistory = await buildPlayerHistory(chain, owner?.user_id ?? null, ownerName);

  const rivalryMembers = owner?.user_id
    ? await listRivalryMembers(chainRootId).catch(() => [])
    : [];
  const opponents = rivalryMembers.filter((m) => m.userId !== owner?.user_id);
  const selectedRivalId = rivalParam && rivalParam !== owner?.user_id ? rivalParam : '';
  const rivalry = owner?.user_id && selectedRivalId
    ? await computeRivalry(chainRootId, owner.user_id, selectedRivalId).catch(() => null)
    : null;

  const ownerAvatar = owner?.avatar
    ? `https://sleepercdn.com/avatars/thumbs/${owner.avatar}`
    : league.avatar
      ? `https://sleepercdn.com/avatars/thumbs/${league.avatar}`
      : null;

  // League selector — leagues from the viewer's recent_leagues cookie where
  // this owner also plays.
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
          const r = otherRosters.find(
            (r) => r.owner_id === otherOwner.user_id || (r.co_owners ?? []).includes(otherOwner.user_id),
          );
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

  const backHref = rootLeagueId
    ? `/league/${leagueId}/rankings?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}/rankings`;

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <BackLink fallbackHref={backHref} fallbackLabel="Back to Rankings" />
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

        <details className="group bg-gray-800 border border-gray-700 rounded-xl overflow-hidden">
          <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between hover:bg-gray-700/40">
            <span className="font-semibold text-white">Power Rankings</span>
            <span className="text-gray-400 group-open:rotate-180 transition-transform">▾</span>
          </summary>
          <div className="border-t border-gray-700 px-5 py-5">
            <OwnerRankingsChart years={years} initialLeagueId={leagueId} />
          </div>
        </details>

        {opponents.length > 0 && (
          <details className="group bg-gray-800 border border-gray-700 rounded-xl overflow-hidden mt-4" open={!!selectedRivalId}>
            <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between hover:bg-gray-700/40">
              <span className="font-semibold text-white">Rivalries</span>
              <span className="text-gray-400 group-open:rotate-180 transition-transform">▾</span>
            </summary>
            <div className="border-t border-gray-700 px-5 py-5">
              <OwnerRivalrySection
                opponents={opponents}
                selectedRivalId={selectedRivalId}
                rivalry={rivalry}
              />
            </div>
          </details>
        )}

        <details className="group bg-gray-800 border border-gray-700 rounded-xl overflow-hidden mt-4">
          <summary className="cursor-pointer list-none px-5 py-4 flex items-center justify-between hover:bg-gray-700/40">
            <span className="font-semibold text-white">Favorite Players</span>
            <span className="text-gray-400 group-open:rotate-180 transition-transform">▾</span>
          </summary>
          <div className="border-t border-gray-700 px-5 py-5">
            <PlayerHistoryChart
              entries={playerHistory}
              leagueId={leagueId}
              rootLeagueId={rootLeagueId}
            />
          </div>
        </details>
      </div>
    </main>
  );
}
