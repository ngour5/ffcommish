import Link from 'next/link';

interface Props {
  params: Promise<{ leagueId: string }>;
}

export default async function RankingsPage({ params }: Props) {
  const { leagueId } = await params;

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link
            href={`/league/${leagueId}`}
            className="text-sm text-gray-500 hover:text-green-400 transition-colors"
          >
            &larr; Back to League
          </Link>
        </div>
        <h1 className="text-3xl font-bold text-green-400 mb-3 tracking-tight">Power Rankings</h1>
        <p className="text-gray-500">Coming soon.</p>
      </div>
    </main>
  );
}
