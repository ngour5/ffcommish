import Link from 'next/link';
import { USE_MOCK_DATA, mockLeague } from '@/lib/mock-data';
import { getLeague } from '@/lib/sleeper';
import { computeSurvivorState } from '@/lib/survivor';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ rootLeagueId?: string }>;
}

export default async function SurvivorPage({ params, searchParams }: Props) {
  const [{ leagueId }, { rootLeagueId }] = await Promise.all([params, searchParams]);

  let totalTeams: number;
  let leagueSeason: string | undefined;

  if (USE_MOCK_DATA) {
    totalTeams = mockLeague.total_rosters;
    leagueSeason = mockLeague.season;
  } else {
    const league = await getLeague(leagueId);
    totalTeams = league.total_rosters;
    leagueSeason = league.season;
  }

  const state = await computeSurvivorState(leagueId, totalTeams, USE_MOCK_DATA, leagueSeason);

  const backHref = rootLeagueId
    ? `/league/${leagueId}?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}`;

  const backLink = (
    <div className="mb-2">
      <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
        &larr; Back to League
      </Link>
    </div>
  );

  if (state.isComplete && state.winner) {
    const eliminatedDesc = [...state.eliminated].sort((a, b) => a.week - b.week).reverse();
    return (
      <main className="flex-1 flex flex-col items-center px-4 py-16">
        <div className="w-full max-w-2xl">
          {backLink}
          <h1 className="text-3xl font-bold text-green-400 mb-8 tracking-tight">Survivor</h1>
          <div className="bg-green-900/40 border-2 border-green-500 rounded-2xl p-6 text-center mb-8">
            <p className="text-xs font-semibold uppercase tracking-widest text-green-400 mb-2">Winner</p>
            <p className="text-2xl font-bold text-white mb-0.5">{state.winner.teamName}</p>
            {state.winner.ownerName !== state.winner.teamName && (
              <p className="text-sm text-gray-400 mb-1">{state.winner.ownerName}</p>
            )}
            <p className="text-gray-400 text-sm">Last team standing</p>
          </div>
          {eliminatedDesc.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-4">Eliminated</p>
              <div>
                {eliminatedDesc.map((t, i, arr) => (
                  <div key={t.rosterId} className="flex gap-4">
                    <div className="flex flex-col items-center">
                      <div className="w-2 h-2 rounded-full bg-red-700 mt-1.5 shrink-0" />
                      {i < arr.length - 1 && <div className="w-px flex-1 bg-gray-800 mt-1" />}
                    </div>
                    <div className="pb-4">
                      <p className="text-xs text-gray-500 mb-0.5">Week {t.week}</p>
                      <p className="text-sm font-medium text-gray-200">{t.teamName}</p>
                      {t.ownerName !== t.teamName && (
                        <p className="text-xs text-gray-500">{t.ownerName}</p>
                      )}
                      <p className="text-xs text-gray-600 mt-0.5">{t.score.toFixed(2)} pts</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    );
  }

  const eliminatedSorted = [...state.eliminated].sort((a, b) => a.week - b.week);

  const remainingExcludingAtRisk = state.lowestThisWeek
    ? state.remaining.filter((t) => t.rosterId !== state.lowestThisWeek!.rosterId)
    : state.remaining;

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        {backLink}
        <h1 className="text-3xl font-bold text-green-400 mb-1 tracking-tight">Survivor</h1>
        <p className="text-gray-500 text-sm mb-6">Week {state.currentWeek}</p>

        {state.lowestThisWeek ? (
          <>
            <div className="bg-red-900/40 border-2 border-red-500 rounded-2xl p-5 mb-4">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />
                <p className="text-xs font-semibold uppercase tracking-widest text-red-400">At Risk This Week</p>
              </div>
              <p className="text-xl font-bold text-white mb-0.5">{state.lowestThisWeek.teamName}</p>
              {state.lowestThisWeek.ownerName !== state.lowestThisWeek.teamName && (
                <p className="text-sm text-gray-400 mb-0.5">{state.lowestThisWeek.ownerName}</p>
              )}
              <p className="text-gray-300 text-sm">{state.lowestThisWeek.score} pts — currently lowest remaining</p>
            </div>

            {state.secondLowestThisWeek && (
              <div className="bg-gray-800 border border-gray-600 rounded-xl p-4 mb-8">
                <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-1">Next Closest</p>
                <p className="text-base font-semibold text-white mb-0.5">{state.secondLowestThisWeek.teamName}</p>
                {state.secondLowestThisWeek.ownerName !== state.secondLowestThisWeek.teamName && (
                  <p className="text-sm text-gray-400 mb-0.5">{state.secondLowestThisWeek.ownerName}</p>
                )}
                <p className="text-gray-400 text-sm">{state.secondLowestThisWeek.score} pts</p>
              </div>
            )}
          </>
        ) : (
          <p className="text-gray-500 text-sm mb-8">Waiting for this week&apos;s scores...</p>
        )}

        {eliminatedSorted.length > 0 && (
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-4">Eliminated</p>
            <div>
              {[...eliminatedSorted].reverse().map((t, i, arr) => (
                <div key={t.rosterId} className="flex gap-4">
                  <div className="flex flex-col items-center">
                    <div className="w-2 h-2 rounded-full bg-red-700 mt-1.5 shrink-0" />
                    {i < arr.length - 1 && <div className="w-px flex-1 bg-gray-700 mt-1" />}
                  </div>
                  <div className="pb-4">
                    <p className="text-xs text-gray-400 mb-0.5">Week {t.week}</p>
                    <p className="text-sm font-medium text-gray-200">{t.teamName}</p>
                    {t.ownerName !== t.teamName && (
                      <p className="text-xs text-gray-400">{t.ownerName}</p>
                    )}
                    <p className="text-xs text-gray-400 mt-0.5">{t.score.toFixed(2)} pts</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-3">Still Alive</p>
          <div className="flex flex-wrap gap-2">
            {remainingExcludingAtRisk.map((t) => (
              <span key={t.rosterId} className="px-3 py-1.5 bg-gray-800 border border-gray-700 rounded-full text-sm text-gray-300">
                {t.teamName}
              </span>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
