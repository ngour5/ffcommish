'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { WeekMeta } from '@/lib/local-storage';

interface Props {
  weeks: WeekMeta[];
  selectedWeek: number;
  leagueId: string;
  commish?: boolean;
  rootLeagueId?: string;
}

export default function WeekTabs({ weeks, selectedWeek, leagueId, commish, rootLeagueId }: Props) {
  const router = useRouter();

  function weekHref(week: number) {
    const base = `/league/${leagueId}/rankings?week=${week}`;
    return rootLeagueId ? `${base}&rootLeagueId=${rootLeagueId}` : base;
  }

  function editHref(week: number) {
    const base = `/league/${leagueId}/rankings?week=${week}&mode=edit`;
    return rootLeagueId ? `${base}&rootLeagueId=${rootLeagueId}` : base;
  }

  return (
    <div className="flex gap-2 overflow-x-auto pb-1 mb-6">
      {weeks.map(({ week, isDraft }) => {
        const active = week === selectedWeek;
        return (
          <div key={week} className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={() => router.push(weekHref(week))}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                active
                  ? 'bg-green-600 text-white'
                  : 'bg-gray-800 text-gray-400 hover:text-white'
              }`}
            >
              {isDraft && <span className="mr-1 opacity-70">✎</span>}
              Week {week}
            </button>
            {commish && (
              <Link
                href={editHref(week)}
                className="text-xs text-gray-600 hover:text-green-400 transition-colors px-1"
                title={`Edit Week ${week}`}
              >
                ✎
              </Link>
            )}
          </div>
        );
      })}
    </div>
  );
}
