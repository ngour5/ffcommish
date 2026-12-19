import { Suspense } from 'react';
import Link from 'next/link';
import { filterCareerRecords, formatCareerValue, getCareerRecords, type CareerValueFormat } from '@/lib/career-records';
import { filterMatchupRecords, getMatchupRecords, type MatchupRecordFormat } from '@/lib/matchup-records';
import { getSeasonRecords, type SeasonValueFormat } from '@/lib/season-records';
import { getStreakRecords, type StreakRecordFormat } from '@/lib/streak-records';
import { filterPlayerRecords, getPlayerRecords, type PlayerRecordFormat } from '@/lib/player-records';
import { getFrontOfficeRecords, type FrontOfficeRecordFormat } from '@/lib/front-office-records';
import { recordBookCategoryHref, type RecordBookCategory } from '@/lib/record-book-category-href';
import { getLeagueChain } from '@/lib/sleeper';
import RecordResultsSkeleton from './record-results-skeleton';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{
    rootLeagueId?: string | string[];
    timeframe?: string | string[];
    manager?: string | string[];
    stage?: string | string[];
    category?: string | string[];
    position?: string | string[];
    record?: string | string[];
    page?: string | string[];
  }>;
}

interface DisplayRecordRow {
  key: string;
  managerIds: string[];
  managerName: string;
  subjectLabel?: string;
  context: string;
  value: number;
}

interface DisplayRecord {
  id: string;
  group: string;
  title: string;
  description: string;
  format: CareerValueFormat | SeasonValueFormat | MatchupRecordFormat | StreakRecordFormat | PlayerRecordFormat | FrontOfficeRecordFormat;
  rows: DisplayRecordRow[];
}

function queryValue(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : value?.[0];
}

function formatRecordValue(value: number, format: DisplayRecord['format']): string {
  if (format === 'currency') return `$${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value)}`;
  if (format === 'ratio') return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value)} pts per $1`;
  if (format === 'signed-points') {
    const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value);
    return `${value > 0 ? '+' : ''}${number} pts`;
  }
  return formatCareerValue(value, format);
}

export default async function CareerRecordsPage({ params, searchParams }: Props) {
  const [{ leagueId }, query] = await Promise.all([params, searchParams]);
  const rootLeagueId = queryValue(query.rootLeagueId) ?? leagueId;
  const categoryValue = queryValue(query.category);
  const category = categoryValue === 'seasons' || categoryValue === 'matchups' || categoryValue === 'streaks' || categoryValue === 'players' || categoryValue === 'front-office'
    ? categoryValue
    : 'career';
  const timeframeValue = queryValue(query.timeframe);
  const timeframe = timeframeValue === 'last3' || timeframeValue === 'last5' ? timeframeValue : 'all';
  const managerId = queryValue(query.manager) ?? 'everyone';
  const stageValue = queryValue(query.stage);
  const stage = stageValue === 'regular' || stageValue === 'playoffs' ? stageValue : 'all';
  const positionValue = queryValue(query.position);
  const position = positionValue?.toLowerCase() === 'all' ? 'all' : positionValue?.toUpperCase() ?? 'all';
  const backHref = rootLeagueId === leagueId ? `/league/${leagueId}` : `/league/${leagueId}?rootLeagueId=${rootLeagueId}`;
  const categoryHref = (nextCategory: RecordBookCategory) => recordBookCategoryHref({
    leagueId,
    rootLeagueId,
    category: nextCategory,
    timeframe,
    managerId,
    stage,
    position,
  });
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
          </div>
        </div>

        <nav aria-label="Record categories" className="mb-6 flex flex-wrap gap-2">
          {[
            { id: 'career' as const, label: 'Career', count: 26 },
            { id: 'seasons' as const, label: 'Seasons', count: 17 },
            { id: 'matchups' as const, label: 'Matchups', count: 9 },
            { id: 'players' as const, label: 'Players & Lineups', count: 78 },
            { id: 'streaks' as const, label: 'Streaks & Milestones', count: 16 },
            { id: 'front-office' as const, label: 'Front Office', count: 20 },
          ].map((item) => (
            <Link
              key={item.id}
              href={categoryHref(item.id)}
              prefetch={false}
              aria-current={category === item.id ? 'page' : undefined}
              className={`rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${category === item.id
                ? 'border-green-600 bg-green-950 text-green-200'
                : 'border-gray-700 bg-gray-900 text-gray-400 hover:border-gray-500 hover:text-gray-200'}`}
            >
              {item.label}<span className="ml-2 text-xs opacity-70">{item.count}</span>
            </Link>
          ))}
        </nav>

        <Suspense
          key={categoryHref(category)}
          fallback={<RecordResultsSkeleton category={category} />}
        >
          {RecordResults({ leagueId, rootLeagueId, category, timeframe, managerId, stage, position, query }).catch((error: unknown) => {
            console.error('Failed to load record book results', error);
            return (
              <p role="alert" className="text-sm text-gray-300">
                Couldn’t load these records. <a href={categoryHref(category)} className="text-green-300 underline">Try again</a>.
              </p>
            );
          })}
        </Suspense>
      </div>
    </main>
  );
}

async function RecordResults({
  leagueId, rootLeagueId, category, timeframe, managerId, stage, position, query,
}: {
  leagueId: string;
  rootLeagueId: string;
  category: RecordBookCategory;
  timeframe: 'all' | 'last3' | 'last5';
  managerId: string;
  stage: 'all' | 'regular' | 'playoffs';
  position: string;
  query: Awaited<Props['searchParams']>;
}) {
  const chain = await getLeagueChain(rootLeagueId, { revalidate: 60 });
  let managers: { id: string; name: string }[];
  let seasons: string[];
  let positions: string[] = [];
  let visibleRecords: DisplayRecord[];
  if (category === 'seasons') {
    const data = await getSeasonRecords(chain, timeframe);
    managers = data.managers;
    seasons = data.seasons;
    visibleRecords = data.records.map((record) => ({
      id: record.id,
      group: record.group,
      title: record.title,
      description: record.description,
      format: record.format,
      rows: record.rows.filter((row) => managerId === 'everyone' || row.managerIds.includes(managerId)),
    }));
  } else if (category === 'matchups') {
    const data = await getMatchupRecords(chain, timeframe);
    managers = data.managers;
    seasons = data.seasons;
    visibleRecords = filterMatchupRecords({ records: data.records, managerId, stage }).map((record) => ({
      id: record.id,
      group: record.group,
      title: record.title,
      description: record.description,
      format: record.format,
      rows: record.rows.map((row) => ({
        key: row.key,
        managerIds: row.managerIds,
        managerName: row.managerName,
        context: row.context,
        value: row.value,
      })),
    }));
  } else if (category === 'streaks') {
    const data = await getStreakRecords(chain, timeframe);
    managers = data.managers;
    seasons = data.seasons;
    visibleRecords = data.records.map((record) => ({
      id: record.id,
      group: record.group,
      title: record.title,
      description: record.description,
      format: record.format,
      rows: record.rows.filter((row) => managerId === 'everyone' || row.managerIds.includes(managerId)),
    }));
  } else if (category === 'players') {
    const data = await getPlayerRecords(chain, timeframe, stage);
    managers = data.managers;
    seasons = data.seasons;
    positions = data.positions;
    visibleRecords = filterPlayerRecords({ records: data.records, managerId, position }).map((record) => ({
      id: record.id,
      group: record.group,
      title: record.title,
      description: record.description,
      format: record.format,
      rows: record.rows.map((row) => ({
        key: row.key,
        managerIds: row.managerIds,
        managerName: row.subject.label,
        context: row.context,
        value: row.value,
      })),
    }));
  } else if (category === 'front-office') {
    const data = await getFrontOfficeRecords(chain, timeframe);
    managers = data.managers;
    seasons = data.seasons;
    visibleRecords = data.records.map((record) => ({
      id: record.id,
      group: record.group,
      title: record.title,
      description: record.description,
      format: record.format,
      rows: record.rows.filter((row) => managerId === 'everyone' || row.managerIds.includes(managerId)),
    }));
  } else {
    const data = await getCareerRecords(chain, timeframe);
    managers = data.managers;
    seasons = data.seasons;
    visibleRecords = filterCareerRecords({ records: data.records, managerId, stage }).map((record) => ({
      id: record.id,
      group: record.category,
      title: record.title,
      description: record.description,
      format: record.format,
      rows: record.rows.map((row) => ({
        key: row.managerId,
        managerIds: [row.managerId],
        managerName: row.managerName,
        context: row.context ?? '',
        value: row.value,
      })),
    }));
  }
  const categoryConfig = {
    career: { label: 'career', groups: ['Winning', 'Scoring', 'Playoffs', 'Hardware', 'Luck & Schedule'] },
    seasons: { label: 'season', groups: ['Best Seasons', 'Lowlights', 'Luck & Schedule'] },
    matchups: { label: 'matchup', groups: ['Scoring, Margins & Drama'] },
    streaks: { label: 'streak and milestone', groups: ['Weekly Streaks', 'Droughts', 'Season Streaks', 'Milestone Wall'] },
    players: { label: 'player', groups: ['Player Performances', 'Position Crowns', 'Lineup Management', 'Team Raw Stats', 'Player Raw Stats'] },
    'front-office': { label: 'front office', groups: ['Activity', 'Trades', 'Waivers & FAAB', 'Draft'] },
  } satisfies Record<typeof category, { label: string; groups: string[] }>;
  const { label: categoryLabel, groups: groupNames } = categoryConfig[category];

  const expandedRecord = queryValue(query.record);
  const requestedPage = Number(queryValue(query.page));
  const pageSize = 25;
  const resultsHref = recordBookCategoryHref({ leagueId, rootLeagueId, category, timeframe, managerId, stage, position });
  function leaderboardHref(id: string, page: number) {
    const url = new URL(resultsHref, 'https://record-book.invalid');
    url.searchParams.set('record', id);
    url.searchParams.set('page', String(page));
    return `${url.pathname}${url.search}#record-${id}`;
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-400">
          {seasons.length > 0
            ? `${seasons[0]}–${seasons[seasons.length - 1]} · ${seasons.length} ${seasons.length === 1 ? 'season' : 'seasons'}`
            : 'No season data'}
        </p>
        <div className="rounded-xl border border-gray-700 bg-gray-800 px-4 py-3 text-sm text-gray-300">
          {visibleRecords.length} {categoryLabel} records
        </div>
      </div>
      <form action={`/league/${leagueId}/records`} method="get" className={`mb-8 grid gap-3 rounded-2xl border border-gray-700 bg-gray-900 p-4 ${category === 'seasons' || category === 'streaks' || category === 'front-office' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
        <input type="hidden" name="rootLeagueId" value={rootLeagueId} />
        <input type="hidden" name="category" value={category} />
        {stage !== 'all' && category !== 'career' && category !== 'matchups' && category !== 'players' ? (
          <input type="hidden" name="stage" value={stage} />
        ) : null}
        {position !== 'all' && category !== 'players' ? (
          <input type="hidden" name="position" value={position} />
        ) : null}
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
        {category === 'career' || category === 'matchups' || category === 'players' ? (
          <label className="block">
            <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.18em] text-gray-500">Stage</span>
            <select name="stage" defaultValue={stage} className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2.5 text-sm font-medium text-gray-100 outline-none focus:border-green-500">
              <option value="all">All stages</option>
              <option value="regular">Regular season</option>
              <option value="playoffs">Playoffs</option>
            </select>
          </label>
        ) : null}
        {category === 'players' ? (
          <label className="block">
            <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.18em] text-gray-500">Position</span>
            <select name="position" defaultValue={position} className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2.5 text-sm font-medium text-gray-100 outline-none focus:border-green-500">
              <option value="all">All positions</option>
              {positions.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        ) : null}
        <button type="submit" className={`rounded-lg bg-green-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-green-500 ${category === 'seasons' || category === 'streaks' || category === 'front-office' ? 'sm:col-span-2' : 'sm:col-span-3'} sm:justify-self-end`}>
          Apply filters
        </button>
      </form>

      {category === 'players' ? (
        <p className="-mt-4 mb-8 text-xs leading-relaxed text-gray-500">
          Weekly NFL statistics from <a className="text-gray-300 underline hover:text-white" href="https://github.com/nflverse/nflverse-data">nflverse</a> are aggregated into league records. The license scope and required attribution for these files are under review.
        </p>
      ) : null}

      <div className="space-y-9">
        {groupNames.map((group) => {
          const categoryRecords = visibleRecords.filter((record) => record.group === group);
          if (categoryRecords.length === 0) return null;

          return (
            <section key={group}>
              <div className="mb-3 flex items-center justify-between border-b border-gray-700 pb-2">
                <h2 className="text-lg font-bold uppercase tracking-wide text-white">{group}</h2>
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">{categoryRecords.length} records</span>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {categoryRecords.map((record) => {
                  const leader = record.rows[0];
                  const pageCount = Math.max(1, Math.ceil(record.rows.length / pageSize));
                  const page = record.id === expandedRecord && Number.isSafeInteger(requestedPage)
                    ? Math.max(1, Math.min(requestedPage, pageCount))
                    : 1;
                  const offset = (page - 1) * pageSize;
                  const rows = record.rows.slice(offset, offset + pageSize);
                  return (
                    <details key={`${record.id}:${record.id === expandedRecord ? page : ''}`} id={`record-${record.id}`} open={record.id === expandedRecord || undefined} className="group overflow-hidden rounded-xl border border-gray-700 bg-gray-900 open:border-green-700/70">
                      <summary className="flex min-h-32 cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
                        <span className="w-7 shrink-0 text-xs font-bold text-gray-600">{record.id}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-base font-bold uppercase leading-tight text-gray-100">{record.title}</span>
                          <span className="mt-1.5 block text-sm leading-snug text-gray-400">{record.description}</span>
                          <span className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-gray-500">
                            Record holder <span className="ml-1 text-gray-200">{leader?.subjectLabel ?? leader?.managerName ?? 'No result yet'}</span>
                            {leader?.context ? <span className="ml-1 normal-case text-gray-500">· {leader.context}</span> : null}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-xl font-bold tabular-nums text-green-300">
                            {leader ? formatRecordValue(leader.value, record.format) : '—'}
                          </span>
                          <span aria-hidden="true" className="text-xl text-amber-400 transition-transform group-open:rotate-90">›</span>
                        </span>
                      </summary>
                      <div className="border-t border-gray-800 px-4 py-3">
                        {record.rows.length > 0 ? (
                          <ol className="space-y-2">
                            {rows.map((row, index) => (
                              <li key={row.key} className="flex items-center gap-3 text-sm">
                                <span className="w-6 text-xs font-semibold tabular-nums text-gray-600">{offset + index + 1}</span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-gray-300">{row.subjectLabel ?? row.managerName}</span>
                                  {row.context ? <span className="block truncate text-xs text-gray-500">{row.context}</span> : null}
                                </span>
                                <span className="font-semibold tabular-nums text-gray-100">{formatRecordValue(row.value, record.format)}</span>
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="text-sm text-gray-500">No result for this manager in the selected timeframe.</p>
                        )}
                        {pageCount > 1 ? (
                          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-gray-400">
                            <span>Page {page} of {pageCount}</span>
                            {page > 1 ? <Link prefetch={false} className="text-green-300 underline" href={leaderboardHref(record.id, page - 1)}>Previous</Link> : null}
                            {page < pageCount ? <Link prefetch={false} className="text-green-300 underline" href={leaderboardHref(record.id, page + 1)}>Next</Link> : null}
                          </div>
                        ) : null}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
