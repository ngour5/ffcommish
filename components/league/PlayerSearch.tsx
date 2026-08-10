'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { LeaguePlayerSearchEntry } from '@/lib/players';

interface Props {
  leagueId: string;
  players: LeaguePlayerSearchEntry[];
  rootLeagueId?: string;
}

export default function PlayerSearch({ leagueId, players, rootLeagueId }: Props) {
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      normalizedQuery.length === 0
        ? []
        : players.filter((player) => player.name.toLowerCase().includes(normalizedQuery)).slice(0, 8),
    [normalizedQuery, players],
  );

  return (
    <section className="mt-5 bg-gray-800 border border-gray-700 rounded-2xl p-6">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2 className="text-xl font-bold text-white">Player search</h2>
          <p className="text-gray-400 text-sm mt-1">Search the full player directory, whether rostered or not.</p>
        </div>
        <span className="text-2xl" aria-hidden="true">🔎</span>
      </div>

      <label htmlFor="league-player-search" className="sr-only">Search players</label>
      <input
        id="league-player-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search by player name..."
        className="w-full bg-gray-900 border border-gray-600 rounded-lg px-4 py-3 text-white placeholder:text-gray-500 outline-none focus:border-green-500 transition-colors"
      />

      {normalizedQuery.length === 0 ? (
        <p className="text-gray-500 text-sm mt-3">Start typing to see players.</p>
      ) : matches.length === 0 ? (
        <p className="text-gray-500 text-sm mt-3">No rostered players match “{query.trim()}”.</p>
      ) : (
        <div className="mt-3 divide-y divide-gray-700 border border-gray-700 rounded-lg overflow-hidden">
          {matches.map((player) => {
            const queryString = rootLeagueId ? `?rootLeagueId=${encodeURIComponent(rootLeagueId)}` : '';
            return (
              <Link
                key={player.playerId}
                href={`/league/${leagueId}/player/${encodeURIComponent(player.playerId)}${queryString}`}
                className="flex items-center justify-between gap-4 px-4 py-3 bg-gray-900/60 hover:bg-gray-700 transition-colors"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-white truncate">{player.name}</span>
                  <span className="block text-xs text-gray-500 mt-0.5">
                    {[player.position, player.team].filter(Boolean).join(' · ') || 'Player'}
                  </span>
                </span>
                <span className="text-gray-500 shrink-0" aria-hidden="true">→</span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
