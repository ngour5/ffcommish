'use client';

import { useState } from 'react';
import Link from 'next/link';
import { USE_MOCK_DATA, mockLeague } from '@/lib/mock-data';

interface LeagueWithFlag {
  league_id: string;
  name: string;
  season: string;
  total_rosters: number;
  status: string;
  avatar: string | null;
  isCommissioner: boolean;
}

export default function HomePage() {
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

  const commissionerLeagues = leagues?.filter((l) => l.isCommissioner) ?? [];
  const memberLeagues = leagues?.filter((l) => !l.isCommissioner) ?? [];

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      {USE_MOCK_DATA && (
        <div className="w-full max-w-xl mb-6 bg-yellow-900/40 border border-yellow-600/50 text-yellow-300 text-sm px-4 py-2 rounded-lg text-center">
          Test Mode — using mock data
        </div>
      )}

      <div className="w-full max-w-xl">
        <h1 className="text-4xl font-bold text-green-400 mb-2 tracking-tight">FF Commish</h1>
        <p className="text-gray-400 mb-8">Enter your Sleeper username to find your leagues.</p>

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
            {loading ? 'Loading...' : 'Search'}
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

        {commissionerLeagues.length > 0 && (
          <section className="mb-6">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-3">
              Commissioner Leagues
            </h2>
            <div className="flex flex-col gap-3">
              {commissionerLeagues.map((league) => (
                <LeagueCard key={league.league_id} league={league} />
              ))}
            </div>
          </section>
        )}

        {memberLeagues.length > 0 && (
          <section>
            <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-3">
              Member Leagues
            </h2>
            <div className="flex flex-col gap-3">
              {memberLeagues.map((league) => (
                <LeagueCard key={league.league_id} league={league} />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function LeagueCard({ league }: { league: LeagueWithFlag }) {
  return (
    <Link
      href={`/league/${league.league_id}`}
      className="block bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500/50 rounded-xl px-5 py-4 transition-all"
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="font-semibold text-white">{league.name}</p>
          <p className="text-sm text-gray-400 mt-0.5">
            {league.season} &middot; {league.total_rosters} teams &middot; {league.status.replace('_', ' ')}
          </p>
        </div>
        {league.isCommissioner && (
          <span className="text-xs font-bold bg-green-500/20 text-green-400 border border-green-500/40 px-2 py-1 rounded-md">
            COMMISSIONER
          </span>
        )}
      </div>
    </Link>
  );
}
