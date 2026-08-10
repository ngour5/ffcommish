'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useTransition } from 'react';
import type { RivalryMember, RivalryResult } from '@/lib/rivalries';
import RivalryResultView from './RivalryResultView';

interface Props {
  opponents: RivalryMember[];
  selectedRivalId: string;
  rivalry: RivalryResult | null;
}

function RivalrySkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="h-24 bg-gray-800 border border-gray-700 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="h-24 bg-gray-800 border border-gray-700 rounded-xl" />
        <div className="h-24 bg-gray-800 border border-gray-700 rounded-xl" />
        <div className="h-24 bg-gray-800 border border-gray-700 rounded-xl" />
      </div>
      <div>
        <div className="h-3 w-32 bg-gray-800 rounded mb-4" />
        <div className="border border-gray-800 rounded-xl overflow-hidden divide-y divide-gray-800">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-14 bg-gray-800/40" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function OwnerRivalrySection({ opponents, selectedRivalId, rivalry }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  function onChange(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set('rival', value);
    else params.delete('rival');
    const qs = params.toString();
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    });
  }

  const showSkeleton = isPending && !!selectedRivalId;

  return (
    <div className="space-y-6">
      <label className="block">
        <span className="text-xs font-semibold uppercase tracking-widest text-gray-500">Opponent</span>
        <select
          className="mt-2 w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white disabled:opacity-60"
          value={selectedRivalId}
          onChange={(e) => onChange(e.target.value)}
          disabled={isPending}
        >
          <option value="">Select an opponent…</option>
          {opponents.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.displayName}
            </option>
          ))}
        </select>
      </label>

      {showSkeleton ? (
        <RivalrySkeleton />
      ) : !selectedRivalId ? (
        <p className="text-gray-500 text-sm">Pick an opponent to see the head-to-head history.</p>
      ) : !rivalry ? (
        <p className="text-gray-500 text-sm">No head-to-head matchups.</p>
      ) : (
        <RivalryResultView rivalry={rivalry} />
      )}
    </div>
  );
}
