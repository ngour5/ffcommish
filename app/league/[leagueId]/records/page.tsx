import Link from 'next/link';
import { filterCareerRecords, formatCareerValue, getCareerRecords } from '@/lib/career-records';
import { getLeagueChain } from '@/lib/sleeper';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{
    rootLeagueId?: string | string[];
    timeframe?: string | string[];
    manager?: string | string[];
    stage?: string | string[];
  }>;
}

function queryValue(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : value?.[0];
}

export default async function CareerRecordsPage({ params, searchParams }: Props) {
  const [{ leagueId }, query] = await Promise.all([params, searchParams]);
  const rootLeagueId = queryValue(query.rootLeagueId) ?? leagueId;
  const timeframeValue = queryValue(query.timeframe);
  const timeframe = timeframeValue === 'last3' || timeframeValue === 'last5' ? timeframeValue : 'all';
  const managerId = queryValue(query.manager) ?? 'everyone';
  const stageValue = queryValue(query.stage);
  const stage = stageValue === 'regular' || stageValue === 'playoffs' ? stageValue : 'all';
  const chain = await getLeagueChain(rootLeagueId);
  const { records, managers, seasons } = await getCareerRecords(chain, timeframe);
  const visibleRecords = filterCareerRecords({ records, managerId, stage });
  const backHref = rootLeagueId === leagueId ? `/league/${leagueId}` : `/league/${leagueId}?rootLeagueId=${rootLeagueId}`;

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-10 sm:py-14">
      <div className="w-full max-w-5xl">
        <Link href={backHref} className="text-sm text-gray-400 hover:text-green-400 transition-colors">
          &larr; Back to league
        </Link>

        <div className="mt-5 mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.24em] text-amber-400">League history</p>
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">Record book</h1>
            <p className="mt-2 text-sm text-gray-400">
              {seasons[0]}–{seasons[seasons.length - 1]} · {seasons.length} {seasons.length === 1 ? 'season' : 'seasons'}
            </p>
          </div>
          <div className="rounded-xl border border-gray-700 bg-gray-800 px-4 py-3 text-sm text-gray-300">
            25 career records
          </div>
        </div>

        <form action={`/league/${leagueId}/records`} method="get" className="mb-8 grid gap-3 rounded-2xl border border-gray-700 bg-gray-900 p-4 sm:grid-cols-3">
          <input type="hidden" name="rootLeagueId" value={rootLeagueId} />
          <label className="block">
            <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.18em] text-gray-500">Timeframe</span>
            <select name="timeframe" defaultValue={timeframe} className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2.5 text-sm font-medium text-gray-100 outline-none focus:border-green-500">
              <option value="all">All history</option>
              <option value="last5">Last 5 seasons</option>
              <option value="last3">Last 3 seasons</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.18em] text-gray-500">Manager</span>
            <select name="manager" defaultValue={managerId} className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2.5 text-sm font-medium text-gray-100 outline-none focus:border-green-500">
              <option value="everyone">Everyone</option>
              {managers.map((manager) => <option key={manager.id} value={manager.id}>{manager.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.18em] text-gray-500">Stage</span>
            <select name="stage" defaultValue={stage} className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2.5 text-sm font-medium text-gray-100 outline-none focus:border-green-500">
              <option value="all">All stages</option>
              <option value="regular">Regular season</option>
              <option value="playoffs">Playoffs</option>
            </select>
          </label>
          <button type="submit" className="rounded-lg bg-green-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-green-500 sm:col-span-3 sm:justify-self-end">
            Apply filters
          </button>
        </form>

        <div className="space-y-9">
          {['Winning', 'Scoring', 'Playoffs', 'Hardware', 'Luck & Schedule'].map((category) => {
            const categoryRecords = visibleRecords.filter((record) => record.category === category);
            if (categoryRecords.length === 0) return null;

            return (
              <section key={category}>
                <div className="mb-3 flex items-center justify-between border-b border-gray-700 pb-2">
                  <h2 className="text-lg font-bold uppercase tracking-wide text-white">{category}</h2>
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">{categoryRecords.length} records</span>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {categoryRecords.map((record) => {
                    const leader = record.rows[0];
                    return (
                      <details key={record.id} className="group overflow-hidden rounded-xl border border-gray-700 bg-gray-900 open:border-green-700/70">
                        <summary className="flex min-h-32 cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
                          <span className="w-7 shrink-0 text-xs font-bold text-gray-600">{record.id}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-base font-bold uppercase leading-tight text-gray-100">{record.title}</span>
                            <span className="mt-1.5 block text-sm leading-snug text-gray-400">{record.description}</span>
                            <span className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-gray-500">
                              Record holder <span className="ml-1 text-gray-200">{leader?.managerName ?? 'No result yet'}</span>
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <span className="text-xl font-bold tabular-nums text-green-300">
                              {leader ? formatCareerValue(leader.value, record.format) : '—'}
                            </span>
                            <span aria-hidden="true" className="text-xl text-amber-400 transition-transform group-open:rotate-90">›</span>
                          </span>
                        </summary>
                        <div className="border-t border-gray-800 px-4 py-3">
                          {record.rows.length > 0 ? (
                            <ol className="space-y-2">
                              {record.rows.map((row, index) => (
                                <li key={row.managerId} className="flex items-center gap-3 text-sm">
                                  <span className="w-6 text-xs font-semibold tabular-nums text-gray-600">{index + 1}</span>
                                  <span className="min-w-0 flex-1 truncate text-gray-300">{row.managerName}</span>
                                  <span className="font-semibold tabular-nums text-gray-100">{formatCareerValue(row.value, record.format)}</span>
                                </li>
                              ))}
                            </ol>
                          ) : (
                            <p className="text-sm text-gray-500">No result for this manager in the selected timeframe.</p>
                          )}
                        </div>
                      </details>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
