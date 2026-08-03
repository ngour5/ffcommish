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
import ShareButton from '@/components/rankings/ShareButton';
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
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold text-green-400 tracking-tight">Power Rankings</h1>
            <ShareButton />
          </div>
          {commish && isCurrentSeason && (
            <div className="flex items-center gap-2">
              {weekIsVisible && (
                <Link
                  href={`/league/${leagueId}/rankings?week=${selectedWeek}&mode=edit`}
                  className="px-3 py-1.5 bg-gray-800 border border-gray-700 hover:border-green-500 text-sm text-gray-300 hover:text-green-400 rounded-lg transition-colors"
                >
                  Edit Week
                </Link>
              )}
              <Link
                href={`/league/${leagueId}/rankings?week=${nextWeek}&mode=edit`}
                className="px-3 py-1.5 bg-gray-800 border border-gray-700 hover:border-green-500 text-sm text-gray-300 hover:text-green-400 rounded-lg transition-colors"
              >
                + New Week
              </Link>
              <Link
                href={`/league/${leagueId}/rankings/import`}
                className="px-3 py-1.5 bg-gray-800 border border-gray-700 hover:border-green-500 text-sm text-gray-300 hover:text-green-400 rounded-lg transition-colors"
              >
                Import from Sheet
              </Link>
            </div>
          )}
          {commish && !isCurrentSeason && (
            <Link
              href={`/league/${leagueId}/rankings/import?rootLeagueId=${rootLeagueId}`}
              className="px-3 py-1.5 bg-gray-800 border border-gray-700 hover:border-green-500 text-sm text-gray-300 hover:text-green-400 rounded-lg transition-colors"
            >
              Import from Sheet
            </Link>
          )}
        </div>
        {rankedWeeks.length > 0 && (
          <WeekTabs
            weeks={rankedWeeks}
            selectedWeek={selectedWeek}
            leagueId={leagueId}
            rootLeagueId={rootLeagueId}
          />
        )}
        {entries.length === 0 ? (
          <p className="text-gray-500">No rankings published for this week yet.</p>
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
