'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { PlayerHistoryEntry, PlayerHistoryEvent } from '@/lib/player-history';

type Filter = 'all' | 'draft' | 'keeper' | 'pickup';
type SegmentKind = 'draft' | 'keeper' | 'pickup';

interface Props {
  entries: PlayerHistoryEntry[];
  leagueId: string;
  rootLeagueId?: string;
}

const POSITION_COLORS: Record<string, string> = {
  QB: 'bg-red-500/20 text-red-300 border-red-500/40',
  RB: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  WR: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  TE: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  K: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  DEF: 'bg-gray-500/20 text-gray-300 border-gray-500/40',
};

const KIND_LABEL: Record<SegmentKind, string> = {
  draft: 'Drafted',
  keeper: 'Kept',
  pickup: 'Picked up',
};

function summarizeByYear(events: PlayerHistoryEvent[], kind: SegmentKind): string[] {
  const byYear = new Map<string, number[]>();
  for (const e of events) {
    if (e.kind !== kind) continue;
    const weeks = byYear.get(e.season) ?? [];
    if (e.week !== undefined) weeks.push(e.week);
    byYear.set(e.season, weeks);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([year, weeks]) =>
      weeks.length > 1
        ? `${year} (${weeks.sort((a, b) => a - b).map((w) => `week ${w}`).join(', ')})`
        : year,
    );
}

export default function PlayerHistoryChart({ entries, leagueId, rootLeagueId }: Props) {
  const playerHref = (playerId: string): string => {
    const qs = rootLeagueId ? `?rootLeagueId=${encodeURIComponent(rootLeagueId)}` : '';
    return `/league/${leagueId}/player/${encodeURIComponent(playerId)}${qs}`;
  };
  const [filter, setFilter] = useState<Filter>('all');

  const filtered = useMemo(() => {
    const sorted = entries
      .map((e) => {
        const value =
          filter === 'draft'
            ? e.draftCount
            : filter === 'keeper'
              ? e.keeperCount
              : filter === 'pickup'
                ? e.pickupCount
                : e.total;
        return { entry: e, value };
      })
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value || a.entry.name.localeCompare(b.entry.name));
    return sorted;
  }, [entries, filter]);

  const max = filtered[0]?.value ?? 0;
  const visible = filtered;

  const totals = useMemo(
    () =>
      entries.reduce(
        (acc, e) => {
          acc.drafts += e.draftCount;
          acc.keepers += e.keeperCount;
          acc.pickups += e.pickupCount;
          return acc;
        },
        { drafts: 0, keepers: 0, pickups: 0 },
      ),
    [entries],
  );

  if (entries.length === 0) {
    return (
      <p className="text-sm text-gray-400 italic">
        No draft or transaction history found for this owner.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-4 text-xs">
          <span className="flex items-center gap-1.5 text-gray-300">
            <span className="w-3 h-3 rounded-sm bg-green-500" /> Drafted{' '}
            <span className="text-gray-500">({totals.drafts})</span>
          </span>
          <span className="flex items-center gap-1.5 text-gray-300">
            <span className="w-3 h-3 rounded-sm bg-indigo-500" /> Kept{' '}
            <span className="text-gray-500">({totals.keepers})</span>
          </span>
          <span className="flex items-center gap-1.5 text-gray-300">
            <span className="w-3 h-3 rounded-sm bg-amber-500" /> Picked up{' '}
            <span className="text-gray-500">({totals.pickups})</span>
          </span>
        </div>
        <div className="flex gap-1 rounded-full bg-gray-900 p-1">
          {(['all', 'draft', 'keeper', 'pickup'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                filter === f ? 'bg-green-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              {f === 'all'
                ? 'All'
                : f === 'draft'
                  ? 'Drafted'
                  : f === 'keeper'
                    ? 'Kept'
                    : 'Picked up'}
            </button>
          ))}
        </div>
      </div>

      <ul className="flex flex-col gap-2">
        {visible.map(({ entry, value }) => {
          const draftPct = max > 0 ? (entry.draftCount / max) * 100 : 0;
          const keeperPct = max > 0 ? (entry.keeperCount / max) * 100 : 0;
          const pickupPct = max > 0 ? (entry.pickupCount / max) * 100 : 0;
          const posColor =
            (entry.position && POSITION_COLORS[entry.position]) ||
            'bg-gray-500/20 text-gray-300 border-gray-500/40';

          const segment = (kind: SegmentKind, pct: number, count: number, color: string) => {
            if (count === 0) return null;
            const lines = summarizeByYear(entry.events, kind);
            return (
              <div
                className={`${color} h-full transition-all relative group/seg cursor-default`}
                style={{ width: `${pct}%` }}
              >
                <div
                  role="tooltip"
                  className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-10 hidden group-hover/seg:block whitespace-nowrap rounded-md border border-gray-700 bg-gray-950 px-2.5 py-1.5 text-[11px] text-gray-100 shadow-lg"
                >
                  <div className="font-semibold text-white">
                    {KIND_LABEL[kind]} <span className="text-gray-500">×{count}</span>
                  </div>
                  {lines.map((l) => (
                    <div key={l} className="font-mono text-gray-300">
                      {l}
                    </div>
                  ))}
                </div>
              </div>
            );
          };

          return (
            <li key={entry.playerId} className="group">
              <div className="flex items-center gap-2 mb-1 text-sm">
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${posColor}`}>
                  {entry.position ?? '—'}
                </span>
                <Link
                  href={playerHref(entry.playerId)}
                  className="font-medium text-white truncate hover:text-green-400 transition-colors"
                >
                  {entry.name}
                </Link>
                {entry.team && (
                  <span className="text-xs text-gray-500 font-mono">{entry.team}</span>
                )}
                <span className="ml-auto flex items-center gap-2 text-xs text-gray-400">
                  {entry.draftCount > 0 && (
                    <span className="text-green-400">D×{entry.draftCount}</span>
                  )}
                  {entry.keeperCount > 0 && (
                    <span className="text-indigo-400">K×{entry.keeperCount}</span>
                  )}
                  {entry.pickupCount > 0 && (
                    <span className="text-amber-400">P×{entry.pickupCount}</span>
                  )}
                  <span className="text-gray-500">·</span>
                  <span className="text-white font-semibold tabular-nums">{value}</span>
                </span>
              </div>
              <div className="h-2 bg-gray-900 rounded-full overflow-visible flex">
                {(filter === 'all' || filter === 'draft') &&
                  segment('draft', draftPct, entry.draftCount, 'bg-green-500 hover:bg-green-400')}
                {(filter === 'all' || filter === 'keeper') &&
                  segment('keeper', keeperPct, entry.keeperCount, 'bg-indigo-500 hover:bg-indigo-400')}
                {(filter === 'all' || filter === 'pickup') &&
                  segment('pickup', pickupPct, entry.pickupCount, 'bg-amber-500 hover:bg-amber-400')}
              </div>
            </li>
          );
        })}
      </ul>

    </div>
  );
}
