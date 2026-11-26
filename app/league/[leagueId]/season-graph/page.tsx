import Link from 'next/link';
import SeasonGraph from '@/components/season/SeasonGraph';
import { auth } from '@/lib/auth-config';
import { buildSeasonGraph, regularSeasonWeeks } from '@/lib/season-graph';
import { completedWeeksForSeason } from '@/lib/season-data';
import {
  getLeague,
  getLeagueMatchups,
  getLeagueRosters,
  getLeagueUsers,
  getNFLState,
  type Matchup,
} from '@/lib/sleeper';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ rootLeagueId?: string }>;
}

export default async function SeasonGraphPage({ params, searchParams }: Props) {
  const [{ leagueId }, { rootLeagueId }] = await Promise.all([params, searchParams]);
  const [league, nflState, session] = await Promise.all([getLeague(leagueId), getNFLState(), auth()]);

  const regularWeeks = regularSeasonWeeks(league);
  const completedWeeks = Math.min(
    completedWeeksForSeason({
      leagueSeason: league.season,
      nflSeason: nflState.season,
      displayWeek: nflState.display_week,
    }),
    regularWeeks,
  );
  // Finished seasons don't change, so cache them; the current one stays live.
  const options = league.season < nflState.season ? { revalidate: 86400 } : undefined;

  // Every regular-season week, played or not: upcoming weeks supply next opponents.
  const [rosters, users, weeklyMatchups] = await Promise.all([
    getLeagueRosters(leagueId, options),
    getLeagueUsers(leagueId, options),
    Promise.all(
      Array.from({ length: regularWeeks }, (_, i) =>
        getLeagueMatchups(leagueId, i + 1, options).catch((): Matchup[] => []),
      ),
    ),
  ]);

  const data = buildSeasonGraph({
    league,
    rosters,
    users,
    weeklyMatchups,
    completedWeeks,
    viewerSleeperId: session?.user?.sleeperUserId,
  });

  const backHref = rootLeagueId
    ? `/league/${leagueId}?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}`;

  return (
    <div className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-4xl">
        <div className="mb-2">
          <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back to League
          </Link>
        </div>
        <h1 className="text-3xl font-bold text-green-400 mb-1 tracking-tight">Season Graph</h1>
        <p className="text-gray-500 text-sm mb-8">
          {league.name} · {league.season}
          {data.completedWeeks > 0 &&
            (data.completedWeeks < regularWeeks
              ? ` · through week ${data.completedWeeks} of ${regularWeeks}`
              : ' · regular season final')}
        </p>

        {data.completedWeeks === 0 || data.teams.length < 2 ? (
          <p className="text-gray-500 text-sm">
            No games have finished yet. The graph fills in once week 1 is final.
          </p>
        ) : (
          <SeasonGraph data={data} />
        )}

        {data.completedWeeks > 0 && (
          <p className="text-xs text-gray-600 mt-8 max-w-prose">
            Seeds follow Sleeper&apos;s rules: division leaders take the top seeds, then everyone else
            by record, with points for breaking ties. The top {data.playoffTeams} make the playoffs.
            {data.medianGame && ' Records include each week’s game against the league median.'}
          </p>
        )}
      </div>
    </div>
  );
}
