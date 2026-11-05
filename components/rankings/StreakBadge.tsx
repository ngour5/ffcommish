import type { Streak } from '@/lib/streaks';

export default function StreakBadge({ streak }: { streak: Streak | null }) {
  if (streak === null) return null;
  const tone = streak.result === 'W' ? 'text-green-400' : 'text-red-400';
  // ml-1 (4px) on top of the title row's gap-3 (12px) sits the streak 16px right of the record.
  return (
    <span className={`ml-1 text-xs font-semibold ${tone}`} title={`${streak.length}-game ${streak.result === 'W' ? 'win' : 'loss'} streak`}>
      {streak.result}
      {streak.length}
    </span>
  );
}
