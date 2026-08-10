'use client';

import { useRouter, usePathname } from 'next/navigation';
import type { RivalryMember, RivalryResult } from '@/lib/rivalries';
import RivalryResultView from './RivalryResultView';

interface Props {
  members: RivalryMember[];
  rivalry: RivalryResult | null;
  selectedA: string;
  selectedB: string;
  rootLeagueId?: string;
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

  function updateParam(key: 'a' | 'b', value: string) {
    const params = new URLSearchParams();
    const nextA = key === 'a' ? value : a;
    const nextB = key === 'b' ? value : b;
    if (nextA) params.set('a', nextA);
    if (nextB) params.set('b', nextB);
    if (rootLeagueId) params.set('rootLeagueId', rootLeagueId);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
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
      ) : !rivalry ? (
        <p className="text-gray-500 text-sm">No head-to-head matchups.</p>
      ) : (
        <RivalryResultView rivalry={rivalry} />
      )}
    </div>
  );
}
