import { redirect } from 'next/navigation';
import { isCommissioner } from '@/lib/auth';
import { getLeagueRosters, getLeagueUsers } from '@/lib/sleeper';
import { USE_MOCK_DATA, mockRosters, mockUsers } from '@/lib/mock-data';
import SheetImporter from '@/components/rankings/SheetImporter';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ rootLeagueId?: string }>;
}

export default async function RankingsImportPage({ params, searchParams }: Props) {
  const [{ leagueId }, { rootLeagueId }] = await Promise.all([params, searchParams]);

  if (!(await isCommissioner())) {
    redirect(`/league/${leagueId}/rankings${rootLeagueId ? `?rootLeagueId=${rootLeagueId}` : ''}`);
  }

  let ownerNames: string[];

  if (USE_MOCK_DATA) {
    const userById = new Map(mockUsers.map((u) => [u.user_id, u.display_name]));
    ownerNames = mockRosters.map((r) => userById.get(r.owner_id) ?? `Roster ${r.roster_id}`);
  } else {
    const [rosters, users] = await Promise.all([getLeagueRosters(leagueId), getLeagueUsers(leagueId)]);
    const userById = new Map(users.map((u) => [u.user_id, u.display_name]));
    ownerNames = rosters.map((r) => userById.get(r.owner_id) ?? `Roster ${r.roster_id}`);
  }

  const backHref = rootLeagueId
    ? `/league/${leagueId}/rankings?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}/rankings`;

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <SheetImporter leagueId={leagueId} ownerNames={ownerNames} backHref={backHref} />
      </div>
    </main>
  );
}
