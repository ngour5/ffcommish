'use client';

import { useRouter, usePathname } from 'next/navigation';
import { useState } from 'react';
import type {
  GameType,
  RivalryMember,
  RivalryResult,
  RecordSummary,
} from '@/lib/rivalries';

interface Props {
  members: RivalryMember[];
  rivalry: RivalryResult | null;
  selectedA: string;
  selectedB: string;
  rootLeagueId?: string;
}

const TYPE_LABEL: Record<GameType, string> = {
  regular: 'Regular',
  playoffs: 'Playoffs',
  consolation: 'Consolation',
};

function RecordBlock({ title, record }: { title: string; record: RecordSummary }) {
  return (
    <div className="bg-gray-800 border border-gray-700 rounded-xl p-4">
      <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-2">{title}</p>
      <p className="text-2xl font-bold text-white mb-1">
        {record.wins}-{record.losses}-{record.ties}
      </p>
      <p className="text-sm text-gray-400">
        {record.aTotalPoints.toFixed(1)} – {record.bTotalPoints.toFixed(1)} pts
      </p>
      <p className="text-xs text-gray-500 mt-1">
        Avg {record.aAvgPoints.toFixed(1)} – {record.bAvgPoints.toFixed(1)}
      </p>
    </div>
  );
}

export default function RivalriesView({
  members,
  rivalry,
  selectedA: a,
  selectedB: b,
  rootLeagueId,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [openKey, setOpenKey] = useState<string | null>(null);

  function updateParam(key: 'a' | 'b', value: string) {
    const params = new URLSearchParams();
    const nextA = key === 'a' ? value : a;
    const nextB = key === 'b' ? value : b;
    if (nextA) params.set('a', nextA);
    if (nextB) params.set('b', nextB);
    if (rootLeagueId) params.set('rootLeagueId', rootLeagueId);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block">
          <span className="text-xs font-semibold uppercase tracking-widest text-gray-500">Manager A</span>
          <select
            className="mt-2 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
            value={a}
            onChange={(e) => updateParam('a', e.target.value)}
          >
            <option value="">Select…</option>
            {members
              .filter((m) => m.userId !== b)
              .map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.displayName}
                </option>
              ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs font-semibold uppercase tracking-widest text-gray-500">Manager B</span>
          <select
            className="mt-2 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
            value={b}
            onChange={(e) => updateParam('b', e.target.value)}
          >
            <option value="">Select…</option>
            {members
              .filter((m) => m.userId !== a)
              .map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.displayName}
                </option>
              ))}
          </select>
        </label>
      </div>

      {!a || !b ? (
        <p className="text-gray-500 text-sm">Pick two managers to see their head-to-head history.</p>
      ) : !rivalry || rivalry.matchups.length === 0 ? (
        <p className="text-gray-500 text-sm">No head-to-head matchups.</p>
      ) : (
        <>
          <div>
            <p className="text-sm text-gray-400 mb-3">
              {rivalry.a.displayName} vs {rivalry.b.displayName}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <RecordBlock title="Overall" record={rivalry.summary.overall} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['regular', 'playoffs', 'consolation'] as GameType[])
                .filter((t) => rivalry.summary.byType[t])
                .map((t) => (
                  <RecordBlock
                    key={t}
                    title={TYPE_LABEL[t]}
                    record={rivalry.summary.byType[t]!}
                  />
                ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-4">
              Matchup history
            </p>
            <div className="divide-y divide-gray-800 border border-gray-800 rounded-xl overflow-hidden">
              {rivalry.matchups.map((game) => {
                const key = `${game.season}-${game.week}`;
                const open = openKey === key;
                return (
                  <div key={key}>
                    <button
                      type="button"
                      onClick={() => setOpenKey(open ? null : key)}
                      className="w-full text-left px-4 py-3 hover:bg-gray-800/60 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm text-white">
                            {game.season} · Week {game.week}
                          </p>
                          <p className="text-xs text-gray-500">{TYPE_LABEL[game.gameType]}</p>
                        </div>
                        <p className="text-sm font-medium text-gray-200 tabular-nums">
                          {rivalry.a.displayName} {game.aPoints.toFixed(1)} – {game.bPoints.toFixed(1)}{' '}
                          {rivalry.b.displayName}
                        </p>
                      </div>
                    </button>
                    {open && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 px-4 pb-4 bg-gray-900/40">
                        {[
                          { name: rivalry.a.displayName, starters: game.aStarters },
                          { name: rivalry.b.displayName, starters: game.bStarters },
                        ].map((side) => (
                          <div key={side.name}>
                            <p className="text-xs text-gray-500 mb-2">{side.name}</p>
                            <ul className="space-y-1">
                              {side.starters.map((s) => (
                                <li
                                  key={s.playerId}
                                  className="flex justify-between text-sm text-gray-300"
                                >
                                  <span>
                                    <span className="text-gray-500 w-8 inline-block">{s.position}</span>
                                    {s.name}
                                  </span>
                                  <span className="tabular-nums text-gray-400">{s.points.toFixed(1)}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
