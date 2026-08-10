import Link from 'next/link';
import { notFound } from 'next/navigation';
import RivalriesView from '@/components/rivalries/RivalriesView';
import { computeRivalry, listRivalryMembers } from '@/lib/rivalries';
import { getLeague } from '@/lib/sleeper';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ rootLeagueId?: string; a?: string; b?: string }>;
}

export default async function RivalriesPage({ params, searchParams }: Props) {
  const [{ leagueId }, { rootLeagueId, a, b }] = await Promise.all([params, searchParams]);
  const chainRootId = rootLeagueId ?? leagueId;

  const league = await getLeague(leagueId).catch(() => null);
  if (!league) notFound();

  const members = await listRivalryMembers(chainRootId);
  const rivalry =
    a && b && a !== b ? await computeRivalry(chainRootId, a, b) : null;

  const backHref = rootLeagueId
    ? `/league/${leagueId}?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}`;

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back to League
          </Link>
        </div>
        <h1 className="text-3xl font-bold text-green-400 mb-8 tracking-tight">Rivalries</h1>
        <RivalriesView
          members={members}
          rivalry={rivalry}
          selectedA={a ?? ''}
          selectedB={b ?? ''}
          rootLeagueId={rootLeagueId}
        />
      </div>
    </main>
  );
}
