import Link from 'next/link';
import { isCommissioner } from '@/lib/auth';

interface Props {
  params: Promise<{ leagueId: string }>;
}

export default async function LeaguePage({ params }: Props) {
  const { leagueId } = await params;
  const commish = await isCommissioner();

  return (
    <div className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href="/" className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back
          </Link>
        </div>

        <div className="flex items-center gap-3 mb-1">
          <h1 className="text-3xl font-bold text-green-400 tracking-tight">League Hub</h1>
          {commish && (
            <span className="text-xs font-semibold text-green-400 bg-green-500/10 border border-green-500/30 px-2 py-0.5 rounded-md">
              Commissioner
            </span>
          )}
        </div>
        <p className="text-gray-500 text-sm mb-10 font-mono">{leagueId}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Link
            href={`/league/${leagueId}/rankings`}
            className="group bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500 rounded-2xl p-8 transition-all"
          >
            <div className="text-4xl mb-4">🏆</div>
            <h2 className="text-xl font-bold text-white group-hover:text-green-400 transition-colors mb-2">
              Power Rankings
            </h2>
            <p className="text-gray-400 text-sm">
              Weekly commissioner power rankings with custom commentary.
            </p>
          </Link>

          <Link
            href={`/league/${leagueId}/survivor`}
            className="group bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500 rounded-2xl p-8 transition-all"
          >
            <div className="text-4xl mb-4">☠️</div>
            <h2 className="text-xl font-bold text-white group-hover:text-green-400 transition-colors mb-2">
              Survivor
            </h2>
            <p className="text-gray-400 text-sm">
              Track who&apos;s still alive in the survivor pool week by week.
            </p>
          </Link>
        </div>
      </div>
    </div>
  );
}
