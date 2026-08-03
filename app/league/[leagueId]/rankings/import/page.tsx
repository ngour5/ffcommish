import { redirect } from 'next/navigation';
import { isLeagueCommissioner } from '@/lib/auth';
import SheetImporter from '@/components/rankings/SheetImporter';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ rootLeagueId?: string }>;
}

export default async function RankingsImportPage({ params, searchParams }: Props) {
  const [{ leagueId }, { rootLeagueId }] = await Promise.all([params, searchParams]);

  if (!(await isLeagueCommissioner(leagueId))) {
    redirect(`/league/${leagueId}/rankings${rootLeagueId ? `?rootLeagueId=${rootLeagueId}` : ''}`);
  }

  const backHref = rootLeagueId
    ? `/league/${leagueId}/rankings?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}/rankings`;

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <SheetImporter leagueId={leagueId} backHref={backHref} />
      </div>
    </main>
  );
}
