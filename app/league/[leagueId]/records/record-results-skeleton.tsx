import type { RecordBookCategory } from '@/lib/record-book-category-href';

export default function RecordResultsSkeleton({ category }: { category: RecordBookCategory }) {
  const hasStage = category === 'career' || category === 'matchups' || category === 'players';
  const filters = ['Timeframe', 'Manager'];
  if (hasStage) filters.push('Stage');
  if (category === 'players') filters.push('Position');

  return (
    <div role="status">
      <span className="sr-only">Loading records…</span>
      <div aria-hidden="true" className="motion-safe:animate-pulse">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="h-4 w-32 rounded bg-gray-800" />
          <div className="h-11 w-40 rounded-xl bg-gray-800" />
        </div>
        <div className={`mb-8 grid gap-3 rounded-2xl border border-gray-700 bg-gray-900 p-4 ${hasStage ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
          {filters.map((filter) => (
            <div key={filter}>
              <div className="mb-2 h-4 w-16 rounded bg-gray-800" />
              <div className="h-11 rounded-lg bg-gray-800" />
            </div>
          ))}
          <div className={`h-10 w-28 rounded-lg bg-gray-800 sm:justify-self-end ${hasStage ? 'sm:col-span-3' : 'sm:col-span-2'}`} />
        </div>
        <div className="mb-3 border-b border-gray-700 pb-2">
          <div className="h-7 w-40 rounded bg-gray-800" />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map((card) => (
            <div key={card} className="flex min-h-32 items-center gap-3 rounded-xl border border-gray-700 bg-gray-900 p-4">
              <div className="h-3 w-7 rounded bg-gray-800" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-2/3 rounded bg-gray-800" />
                <div className="h-3 w-full rounded bg-gray-800" />
                <div className="h-3 w-1/2 rounded bg-gray-800" />
              </div>
              <div className="h-6 w-10 rounded bg-gray-800" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
