'use client';

import { useState } from 'react';
import { USE_MOCK_DATA, mockLeague } from '@/lib/mock-data';
import type { LeagueWithFlag } from '@/lib/leagues';
import { LeagueCard } from './LeagueCard';

export function HomeSearch({ submitLabel }: { submitLabel: string }) {
  const [username, setUsername] = useState('');
  const [leagues, setLeagues] = useState<LeagueWithFlag[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim()) return;

    setLoading(true);
    setError(null);
    setLeagues(null);

    try {
      if (USE_MOCK_DATA) {
        await new Promise((r) => setTimeout(r, 400));
        setLeagues([{ ...mockLeague, isCommissioner: true }]);
      } else {
        const res = await fetch(`/api/leagues?username=${encodeURIComponent(username.trim())}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to fetch leagues');
        }
        const data: LeagueWithFlag[] = await res.json();
        setLeagues(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="flex gap-3 mb-8">
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Sleeper username"
          className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-green-500 transition-colors"
        />
        <button
          type="submit"
          disabled={loading || !username.trim()}
          className="bg-green-600 hover:bg-green-500 disabled:bg-gray-700 disabled:text-gray-500 text-white font-semibold px-6 py-3 rounded-lg transition-colors"
        >
          {loading ? 'Loading...' : submitLabel}
        </button>
      </form>

      {error && (
        <div className="bg-red-900/40 border border-red-700 text-red-300 px-4 py-3 rounded-lg mb-6">
          {error}
        </div>
      )}

      {leagues !== null && leagues.length === 0 && (
        <p className="text-gray-400 text-center">No leagues found for this user.</p>
      )}

      {leagues !== null && leagues.length > 0 && (
        <div className="flex flex-col gap-3">
          {leagues.map((league) => (
            <LeagueCard key={league.league_id} league={league} />
          ))}
        </div>
      )}
    </>
  );
}
