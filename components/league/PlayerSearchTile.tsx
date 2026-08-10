'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { LeaguePlayerSearchEntry } from '@/lib/players';

interface Props {
  leagueId: string;
  players: LeaguePlayerSearchEntry[];
  rootLeagueId?: string;
}

export default function PlayerSearchTile({ leagueId, players, rootLeagueId }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const normalizedQuery = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      normalizedQuery.length === 0
        ? []
        : players.filter((p) => p.name.toLowerCase().includes(normalizedQuery)).slice(0, 6),
    [normalizedQuery, players],
  );

  const rootQs = rootLeagueId ? `?rootLeagueId=${encodeURIComponent(rootLeagueId)}` : '';
  const tileHref = `/league/${leagueId}/players${rootQs}`;

  return (
    <div className="group relative bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500 rounded-2xl p-8 transition-all flex flex-col">
      <Link href={tileHref} className="block">
        <div className="text-4xl mb-4">🔎</div>
        <h2 className="text-xl font-bold text-white group-hover:text-green-400 transition-colors mb-2">
          Player Search
        </h2>
        <p className="text-gray-400 text-sm">
          Search the full player directory, whether rostered or not.
        </p>
      </Link>

      <div className="relative mt-4">
        <label htmlFor="player-search-tile" className="sr-only">Search players</label>
        <input
          id="player-search-tile"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 120)}
          placeholder="Search by player name..."
          className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 outline-none focus:border-green-500 transition-colors"
        />

        {focused && normalizedQuery.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1 z-20 rounded-lg border border-gray-600 bg-gray-950 shadow-xl overflow-hidden">
            {matches.length === 0 ? (
              <p className="px-3 py-2 text-xs text-gray-500">No matches for &ldquo;{query.trim()}&rdquo;.</p>
            ) : (
              matches.map((player) => {
                const href = `/league/${leagueId}/player/${encodeURIComponent(player.playerId)}${rootQs}`;
                return (
                <Link
                  key={player.playerId}
                  href={href}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    router.push(href);
                  }}
                  className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-gray-800 transition-colors"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-white truncate">{player.name}</span>
                    <span className="block text-[11px] text-gray-500">
                      {[player.position, player.team].filter(Boolean).join(' · ') || 'Player'}
                    </span>
                  </span>
                  <span className="text-gray-500 shrink-0 text-xs" aria-hidden="true">→</span>
                </Link>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
