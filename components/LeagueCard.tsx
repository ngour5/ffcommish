import Link from 'next/link';
import type { LeagueWithFlag } from '@/lib/leagues';

export function LeagueCard({ league }: { league: LeagueWithFlag }) {
  return (
    <Link
      href={`/league/${league.league_id}`}
      className="block bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-green-500/50 rounded-xl px-5 py-4 transition-all"
    >
      <div className="flex items-center gap-4">
        {league.avatar ? (
          <img
            src={`https://sleepercdn.com/avatars/thumbs/${league.avatar}`}
            alt=""
            className="w-11 h-11 rounded-full object-cover bg-gray-700 shrink-0"
          />
        ) : (
          <div className="w-11 h-11 rounded-full bg-gray-700 flex items-center justify-center shrink-0 text-xl">
            🏈
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-white truncate">{league.name}</p>
            {league.isCommissioner && (
              <span className="text-xs font-semibold bg-green-500/20 text-green-400 border border-green-500/40 px-2 py-0.5 rounded-md shrink-0">
                Commissioner
              </span>
            )}
          </div>
          <p className="text-sm text-gray-400 mt-0.5">
            {league.season} &middot; {league.total_rosters} teams &middot; {league.status.replace('_', ' ')}
          </p>
        </div>
      </div>
    </Link>
  );
}
