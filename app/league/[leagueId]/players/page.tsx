import Link from 'next/link';
import PlayerSearch from '@/components/league/PlayerSearch';
import { buildLeaguePlayerIndex } from '@/lib/players';
import { getLeague, getPlayers } from '@/lib/sleeper';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ rootLeagueId?: string }>;
}

export default async function PlayersPage({ params, searchParams }: Props) {
  const [{ leagueId }, { rootLeagueId }] = await Promise.all([params, searchParams]);
  const chainRootId = rootLeagueId ?? leagueId;
  const isCurrentSeason = leagueId === chainRootId;

  const [league, players] = await Promise.all([getLeague(leagueId), getPlayers()]);

  const backHref = isCurrentSeason
    ? `/league/${leagueId}`
    : `/league/${leagueId}?rootLeagueId=${chainRootId}`;

  return (
    <div className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back
          </Link>
        </div>
        <h1 className="text-3xl font-bold text-green-400 tracking-tight mb-1">{league.name}</h1>
        <p className="text-gray-500 text-sm mb-6 font-mono">Player Search</p>

        <PlayerSearch
          leagueId={leagueId}
          players={buildLeaguePlayerIndex(players)}
          rootLeagueId={!isCurrentSeason ? chainRootId : undefined}
        />
      </div>
    </div>
  );
}
