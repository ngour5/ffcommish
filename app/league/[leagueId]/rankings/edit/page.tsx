import { redirect } from 'next/navigation';
import { isCommissioner } from '@/lib/auth';
import { getRankings, getAllRankedWeeks } from '@/lib/local-storage';
import { USE_MOCK_DATA, mockRosters, mockUsers } from '@/lib/mock-data';
import { getLeagueRosters, getLeagueUsers } from '@/lib/sleeper';
import { buildWritersNotes } from '@/lib/writers-notes';
import RankingsEditor from '@/components/rankings/RankingsEditor';
import WritersNotes from '@/components/rankings/WritersNotes';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ week?: string }>;
}

export default async function RankingsEditPage({ params, searchParams }: Props) {
  const [{ leagueId }, { week: weekParam }] = await Promise.all([params, searchParams]);

  if (!(await isCommissioner())) {
    redirect(`/league/${leagueId}/rankings`);
  }

  const rankedWeeks = USE_MOCK_DATA ? [2, 3, 4] : getAllRankedWeeks(leagueId);
  const latestRankedWeek = rankedWeeks.length > 0 ? rankedWeeks[rankedWeeks.length - 1] : 0;

  const parsedWeek = weekParam ? parseInt(weekParam, 10) : NaN;
  const newWeek = !isNaN(parsedWeek) ? parsedWeek : latestRankedWeek + 1;

  const previousData = getRankings(leagueId, newWeek - 1);
  const draftData = getRankings(leagueId, newWeek);

  let rosters: Awaited<ReturnType<typeof getLeagueRosters>>;
  let users: Awaited<ReturnType<typeof getLeagueUsers>>;

  if (USE_MOCK_DATA) {
    rosters = mockRosters;
    users = mockUsers;
  } else {
    [rosters, users] = await Promise.all([
      getLeagueRosters(leagueId),
      getLeagueUsers(leagueId),
    ]);
  }

  const writersNotes = await buildWritersNotes(leagueId, newWeek - 1, USE_MOCK_DATA);

  const userMap = new Map<string, string>();
  for (const u of users) {
    userMap.set(u.user_id, u.display_name);
  }

  const ownerMap = new Map<number, string>();
  for (const r of rosters) {
    ownerMap.set(r.roster_id, userMap.get(r.owner_id) ?? `Roster ${r.roster_id}`);
  }

  const prevRankMap = new Map<number, number>();
  if (previousData) {
    for (const t of previousData.teams) {
      prevRankMap.set(t.rosterId, t.rank);
    }
  }

  type TeamItem = {
    rosterId: number;
    ownerName: string;
    rank: number;
    description: string;
    previousRank: number | null;
  };

  let initialTeams: TeamItem[];

  if (draftData) {
    const sorted = [...draftData.teams].sort((a, b) => a.rank - b.rank);
    initialTeams = sorted.map((t) => ({
      rosterId: t.rosterId,
      ownerName: ownerMap.get(t.rosterId) ?? `Roster ${t.rosterId}`,
      rank: t.rank,
      description: t.description,
      previousRank: prevRankMap.get(t.rosterId) ?? null,
    }));
  } else if (previousData) {
    const sorted = [...previousData.teams].sort((a, b) => a.rank - b.rank);
    initialTeams = sorted.map((t, i) => ({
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

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <RankingsEditor leagueId={leagueId} week={newWeek} initialTeams={initialTeams} />
        <div className="mt-6">
          <WritersNotes notes={writersNotes} />
        </div>
      </div>
    </main>
  );
}
