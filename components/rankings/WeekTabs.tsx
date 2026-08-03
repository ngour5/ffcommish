'use client';

import { useRouter } from 'next/navigation';

interface Props {
  weeks: number[];
  selectedWeek: number;
  leagueId: string;
}

export default function WeekTabs({ weeks, selectedWeek, leagueId }: Props) {
  const router = useRouter();

  return (
    <div className="flex gap-2 overflow-x-auto pb-1 mb-6">
      {weeks.map((week) => {
        const active = week === selectedWeek;
        return (
          <button
            key={week}
            onClick={() => router.push(`/league/${leagueId}/rankings?week=${week}`)}
            className={`flex-shrink-0 px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
              active
                ? 'bg-green-600 text-white'
                : 'bg-gray-800 text-gray-400 hover:text-white'
            }`}
          >
            Week {week}
          </button>
        );
      })}
    </div>
  );
}
