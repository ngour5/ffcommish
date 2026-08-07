'use client';

import { useState } from 'react';
import RankingChart, { type ChartPoint } from './RankingChart';

export interface YearSeries {
  season: string;
  leagueId: string;
  hasData: boolean;
  teamCount: number;
  points: ChartPoint[];
}

interface Props {
  years: YearSeries[];
  initialLeagueId: string;
}

export default function OwnerRankingsChart({ years, initialLeagueId }: Props) {
  const initial = years.find((y) => y.leagueId === initialLeagueId && y.hasData)
    ?? years.find((y) => y.hasData)
    ?? years[0];
  const [selectedLeagueId, setSelectedLeagueId] = useState<string>(initial?.leagueId ?? initialLeagueId);
  const active = years.find((y) => y.leagueId === selectedLeagueId) ?? initial;

  return (
    <div className="flex flex-col gap-5">
      {years.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {years.map((y) => {
            const isActive = y.leagueId === active?.leagueId;
            if (!y.hasData) {
              return (
                <span
                  key={y.season}
                  className="px-4 py-1.5 rounded-full text-sm font-medium bg-gray-800 text-gray-600 cursor-not-allowed flex-shrink-0"
                  title="No rankings for this owner in this season"
                >
                  {y.season}
                </span>
              );
            }
            return (
              <button
                key={y.season}
                type="button"
                onClick={() => setSelectedLeagueId(y.leagueId)}
                className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors flex-shrink-0 ${
                  isActive ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-300 hover:text-white'
                }`}
              >
                {y.season}
              </button>
            );
          })}
        </div>
      )}
      {active && <RankingChart points={active.points} teamCount={active.teamCount} />}
    </div>
  );
}
