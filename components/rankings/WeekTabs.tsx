'use client';

import { useRouter } from 'next/navigation';
import type { WeekMeta } from '@/lib/local-storage';

interface Props {
  weeks: WeekMeta[];
  selectedWeek: number;
  leagueId: string;
  rootLeagueId?: string;
}

export default function WeekTabs({ weeks, selectedWeek, leagueId, rootLeagueId }: Props) {
  const router = useRouter();

  function weekHref(week: number) {
    const base = `/league/${leagueId}/rankings?week=${week}`;
    return rootLeagueId ? `${base}&rootLeagueId=${rootLeagueId}` : base;
  }

  return (
    <div className="flex gap-2 overflow-x-auto pb-1 mb-6">
      {weeks.map(({ week, isDraft }) => {
        const active = week === selectedWeek;
        return (
          <button
            key={week}
            onClick={() => router.push(weekHref(week))}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors flex-shrink-0 ${
              active
                ? 'bg-green-600 text-white'
                : 'bg-gray-800 text-gray-400 hover:text-white'
            }`}
          >
            Week {week}
            {isDraft && <span className="ml-1.5 text-xs opacity-70">Draft</span>}
          </button>
        );
      })}
    </div>
  );
}
