'use client';

import { useState, useTransition } from 'react';
import { addLeagueAction } from '@/app/actions/recent-leagues';

export function HomeSearch({ submitLabel = 'Add league' }: { submitLabel?: string }) {
  const [leagueId, setLeagueId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const id = leagueId.trim();
    if (!id) return;
    setError(null);
    startTransition(async () => {
      const res = await addLeagueAction(id);
      if (!res.ok) {
        setError(res.error);
      } else {
        setLeagueId('');
      }
    });
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="flex gap-3 mb-8">
        <input
          type="text"
          value={leagueId}
          onChange={(e) => setLeagueId(e.target.value)}
          placeholder="Sleeper league ID"
          inputMode="numeric"
          className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-green-500 transition-colors"
        />
        <button
          type="submit"
          disabled={pending || !leagueId.trim()}
          className="bg-green-600 hover:bg-green-500 disabled:bg-gray-700 disabled:text-gray-500 text-white font-semibold px-6 py-3 rounded-lg transition-colors"
        >
          {pending ? 'Loading...' : submitLabel}
        </button>
      </form>

      {error && (
        <div className="bg-red-900/40 border border-red-700 text-red-300 px-4 py-3 rounded-lg mb-6">
          {error}
        </div>
      )}
    </>
  );
}
