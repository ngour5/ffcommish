import Link from 'next/link';
import { getAllRankedWeeks, getRankings } from '@/lib/local-storage';
import { buildRankingEntries } from '@/lib/rankings';
import { buildWritersNotes } from '@/lib/writers-notes';
import { USE_MOCK_DATA, mockLeague, mockRosters, mockUsers } from '@/lib/mock-data';
import { isLeagueCommissioner } from '@/lib/auth';
import { getLeagueRosters, getLeagueUsers } from '@/lib/sleeper';
import WeekTabs from '@/components/rankings/WeekTabs';
import TeamCard from '@/components/rankings/TeamCard';
import RankingsEditor from '@/components/rankings/RankingsEditor';
import WritersNotes from '@/components/rankings/WritersNotes';
import CommissionerMenu from '@/components/rankings/CommissionerMenu';
import type { WeekMeta } from '@/lib/local-storage';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ week?: string; rootLeagueId?: string; mode?: string }>;
}

export default async function RankingsPage({ params, searchParams }: Props) {
  const [{ leagueId }, { week: weekParam, rootLeagueId, mode }] = await Promise.all([params, searchParams]);

  const isCurrentSeason = !rootLeagueId;
  const commish = await isLeagueCommissioner(leagueId);
  const editMode = commish && isCurrentSeason && mode === 'edit';

  const mockWeeksMeta: WeekMeta[] = [
    { week: 2, isDraft: false },
    { week: 3, isDraft: false },
    { week: 4, isDraft: false },
  ];
  const allRankedWeeks = USE_MOCK_DATA ? mockWeeksMeta : getAllRankedWeeks(leagueId);
  // Viewers only see published weeks; commissioners see all (including drafts)
  const rankedWeeks = commish ? allRankedWeeks : allRankedWeeks.filter((w) => !w.isDraft);

  const latestWeek = rankedWeeks.length > 0 ? rankedWeeks[rankedWeeks.length - 1].week : null;
  const parsedWeek = weekParam ? parseInt(weekParam, 10) : NaN;
  // If a viewer navigates to a draft week via URL, fall back to latest visible week
  const requestedWeek = !isNaN(parsedWeek) ? parsedWeek : (latestWeek ?? 2);
  const requestedIsDraft = !commish && allRankedWeeks.find((w) => w.week === requestedWeek)?.isDraft;
  const selectedWeek = requestedIsDraft ? (latestWeek ?? requestedWeek) : requestedWeek;

  const nextWeek = (allRankedWeeks.length > 0 ? allRankedWeeks[allRankedWeeks.length - 1].week : 1) + 1;

  const backHref = rootLeagueId
    ? `/league/${leagueId}?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}`;

  const viewHref = rootLeagueId
    ? `/league/${leagueId}/rankings?week=${selectedWeek}&rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}/rankings?week=${selectedWeek}`;

  // ── Edit mode ────────────────────────────────────────────────────────────
  if (editMode) {
    let rosters: Awaited<ReturnType<typeof getLeagueRosters>>;
    let users: Awaited<ReturnType<typeof getLeagueUsers>>;

    if (USE_MOCK_DATA) {
      rosters = mockRosters;
      users = mockUsers;
    } else {
      [rosters, users] = await Promise.all([getLeagueRosters(leagueId), getLeagueUsers(leagueId)]);
    }

    const userMap = new Map(users.map((u) => [u.user_id, u.display_name]));
    const ownerMap = new Map(rosters.map((r) => [r.roster_id, userMap.get(r.owner_id) ?? `Roster ${r.roster_id}`]));

    const previousData = getRankings(leagueId, selectedWeek - 1);
    const draftData = getRankings(leagueId, selectedWeek);

    const prevRankMap = new Map<number, number>();
    if (previousData) {
      for (const t of previousData.teams) prevRankMap.set(t.rosterId, t.rank);
    }

    type TeamItem = { rosterId: number; ownerName: string; rank: number; description: string; previousRank: number | null };
    let initialTeams: TeamItem[];

    if (draftData) {
      initialTeams = [...draftData.teams]
        .sort((a, b) => a.rank - b.rank)
        .map((t) => ({
          rosterId: t.rosterId,
          ownerName: ownerMap.get(t.rosterId) ?? `Roster ${t.rosterId}`,
          rank: t.rank,
          description: t.description,
          previousRank: prevRankMap.get(t.rosterId) ?? null,
        }));
    } else if (previousData) {
      initialTeams = [...previousData.teams]
        .sort((a, b) => a.rank - b.rank)
        .map((t, i) => ({
          rosterId: t.rosterId,
          ownerName: ownerMap.get(t.rosterId) ?? `Roster ${t.rosterId}`,
          rank: i + 1,
          description: '',
          previousRank: t.rank,
        }));
    } else {
      initialTeams = rosters.map((r, i) => ({
        rosterId: r.roster_id,
        ownerName: ownerMap.get(r.roster_id) ?? `Roster ${r.roster_id}`,
        rank: i + 1,
        description: '',
        previousRank: null,
      }));
    }

    const writersNotes = await buildWritersNotes(leagueId, selectedWeek - 1, USE_MOCK_DATA);

    const isAlreadyPublished = draftData !== null && draftData.isDraft === false;

    const weeksForTabs = rankedWeeks.some((m) => m.week === selectedWeek)
      ? rankedWeeks
      : [...rankedWeeks, { week: selectedWeek, isDraft: true }].sort((a, b) => a.week - b.week);

    return (
      <main className="flex-1 flex flex-col items-center px-4 py-16">
        <div className="w-full max-w-2xl">
          <div className="mb-2">
            <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
              &larr; Back to League
            </Link>
          </div>
          <WeekTabs
            weeks={weeksForTabs}
            selectedWeek={selectedWeek}
            leagueId={leagueId}
            rootLeagueId={rootLeagueId}
          />
          <RankingsEditor leagueId={leagueId} week={selectedWeek} initialTeams={initialTeams} viewHref={viewHref} isAlreadyPublished={isAlreadyPublished} />
          <div className="mt-8">
            <WritersNotes notes={writersNotes} />
          </div>
        </div>
      </main>
    );
  }

  // ── View mode ─────────────────────────────────────────────────────────────
  const weekIsVisible = rankedWeeks.some((w) => w.week === selectedWeek);
  const prevWeek = rankedWeeks.filter((w) => w.week < selectedWeek).at(-1);
  const deleteRedirectHref = prevWeek
    ? `/league/${leagueId}/rankings?week=${prevWeek.week}${rootLeagueId ? `&rootLeagueId=${rootLeagueId}` : ''}`
    : `/league/${leagueId}/rankings${rootLeagueId ? `?rootLeagueId=${rootLeagueId}` : ''}`;
  const allNotes = weekIsVisible ? await buildWritersNotes(leagueId, selectedWeek, USE_MOCK_DATA) : [];
  const notesByRosterId = new Map(allNotes.map((n) => [n.rosterId, n]));

  const entries = weekIsVisible
    ? await buildRankingEntries(leagueId, selectedWeek, USE_MOCK_DATA, notesByRosterId)
    : [];

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back to League
          </Link>
        </div>
        <div className="flex items-center justify-between mb-5">
          <h1 className="text-3xl font-bold text-green-400 tracking-tight">Power Rankings</h1>
          {commish && (
            <CommissionerMenu
              leagueId={leagueId}
              week={selectedWeek}
              weekIsVisible={weekIsVisible}
              editHref={`/league/${leagueId}/rankings?week=${selectedWeek}&mode=edit`}
              newWeekHref={isCurrentSeason ? `/league/${leagueId}/rankings?week=${nextWeek}&mode=edit` : ''}
              importHref={rootLeagueId
                ? `/league/${leagueId}/rankings/import?rootLeagueId=${rootLeagueId}`
                : `/league/${leagueId}/rankings/import`}
              deleteRedirectHref={deleteRedirectHref}
            />
          )}
        </div>
        {rankedWeeks.length > 0 && (
          <div className="sticky top-0 z-20 bg-gray-950 -mx-4 px-4 pt-2">
            <WeekTabs
              weeks={rankedWeeks}
              selectedWeek={selectedWeek}
              leagueId={leagueId}
              rootLeagueId={rootLeagueId}
            />
          </div>
        )}
        {entries.length === 0 ? (
          <div className="mt-12 flex flex-col items-center text-center gap-3">
            <span className="text-5xl">📋</span>
            <p className="text-gray-400 font-medium">No rankings yet for this week</p>
            <p className="text-sm text-gray-600">Check back once the commissioner publishes Week {selectedWeek}.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {entries.map((entry) => (
              <TeamCard key={entry.rosterId} entry={entry} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
