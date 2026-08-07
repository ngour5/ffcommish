'use client';

import { useTransition } from 'react';
import { removeLeagueAction } from '@/app/actions/recent-leagues';

export function RemoveLeagueButton({ leagueId }: { leagueId: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      aria-label="Remove league"
      title="Remove league"
      disabled={pending}
      onClick={() => startTransition(() => removeLeagueAction(leagueId))}
      className="shrink-0 text-gray-500 hover:text-red-400 disabled:opacity-50 px-2 py-1 rounded transition-colors"
    >
      ✕
    </button>
  );
}
