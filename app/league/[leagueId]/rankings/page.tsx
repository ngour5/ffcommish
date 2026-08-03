import Link from 'next/link';
import { getAllRankedWeeks } from '@/lib/local-storage';
import { buildRankingEntries } from '@/lib/rankings';
import { USE_MOCK_DATA } from '@/lib/mock-data';
import { isCommissioner } from '@/lib/auth';
import WeekTabs from '@/components/rankings/WeekTabs';
import TeamCard from '@/components/rankings/TeamCard';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ week?: string; rootLeagueId?: string }>;
}

export default async function RankingsPage({ params, searchParams }: Props) {
  const [{ leagueId }, { week: weekParam, rootLeagueId }] = await Promise.all([params, searchParams]);

  const isCurrentSeason = !rootLeagueId;

  const rankedWeeks = USE_MOCK_DATA ? [2, 3, 4] : getAllRankedWeeks(leagueId);

  const latestWeek = rankedWeeks.length > 0 ? rankedWeeks[rankedWeeks.length - 1] : null;
  const parsedWeek = weekParam ? parseInt(weekParam, 10) : NaN;
  const selectedWeek = !isNaN(parsedWeek) ? parsedWeek : (latestWeek ?? 2);

  const [entries, commish] = await Promise.all([
    buildRankingEntries(leagueId, selectedWeek, USE_MOCK_DATA),
    isCommissioner(),
  ]);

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
        <div className="flex items-center justify-between mb-5">
          <h1 className="text-3xl font-bold text-green-400 tracking-tight">Power Rankings</h1>
          {commish && (
            <div className="flex items-center gap-2">
              {isCurrentSeason && (
                <Link
                  href={`/league/${leagueId}/rankings/edit`}
                  className="px-3 py-1.5 bg-gray-800 border border-gray-700 hover:border-green-500 text-sm text-gray-300 hover:text-green-400 rounded-lg transition-colors"
                >
                  + New Week
                </Link>
              )}
              <Link
                href={`/league/${leagueId}/rankings/import${rootLeagueId ? `?rootLeagueId=${rootLeagueId}` : ''}`}
                className="px-3 py-1.5 bg-gray-800 border border-gray-700 hover:border-green-500 text-sm text-gray-300 hover:text-green-400 rounded-lg transition-colors"
              >
                Import from Sheet
              </Link>
            </div>
          )}
        </div>
        {rankedWeeks.length > 0 && (
          <WeekTabs
            weeks={rankedWeeks}
            selectedWeek={selectedWeek}
            leagueId={leagueId}
            commish={commish && isCurrentSeason}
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
