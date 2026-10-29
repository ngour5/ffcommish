import Link from 'next/link';
import SeasonValueView from '@/components/season-value/SeasonValueView';
import { completedWeeksForSeason } from '@/lib/season-data';
import { buildSeasonSimInput, pooledStdDev, type PayoutStructure } from '@/lib/season-sim';
import {
  getLeague,
  getLeagueMatchups,
  getLeagueRosters,
  getLeagueUsers,
  getLeagueWinnersBracket,
  getNFLState,
  type BracketGame,
} from '@/lib/sleeper';

const DEFAULT_PAYOUTS = [600, 300, 100];
const DEFAULT_VIG = 5;

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{
    rootLeagueId?: string;
    payouts?: string;
    seedBonus?: string;
    pointsBonus?: string;
    vig?: string;
  }>;
}

function parseAmount(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function parsePayouts(query: Awaited<Props['searchParams']>): PayoutStructure {
  const places = query.payouts
    ?.split(',')
    .map((value) => parseAmount(value, 0))
    .slice(0, 12);
  return {
    places: places?.length ? places : DEFAULT_PAYOUTS,
    topSeed: parseAmount(query.seedBonus, 0),
    mostPoints: parseAmount(query.pointsBonus, 0),
  };
}

export default async function SeasonValuePage({ params, searchParams }: Props) {
  const [{ leagueId }, query] = await Promise.all([params, searchParams]);

  const [league, nflState] = await Promise.all([getLeague(leagueId), getNFLState()]);
  const playoffWeekStart = league.settings?.playoff_week_start ?? 15;
  const completedWeeks = completedWeeksForSeason({
    leagueSeason: league.season,
    nflSeason: nflState.season,
    displayWeek: nflState.display_week,
  });
  const options = league.season < nflState.season ? { revalidate: 86400 } : undefined;

  const [rosters, users, winnersBracket, regularSeasonMatchups] = await Promise.all([
    getLeagueRosters(leagueId, options),
    getLeagueUsers(leagueId, options),
    completedWeeks >= playoffWeekStart
      ? getLeagueWinnersBracket(leagueId, options)
      : Promise.resolve<BracketGame[]>([]),
    Promise.all(Array.from({ length: playoffWeekStart - 1 }, (_, index) =>
      getLeagueMatchups(leagueId, index + 1, options),
    )),
  ]);

  const input = buildSeasonSimInput({
    league,
    rosters,
    users,
    regularSeasonMatchups,
    completedWeeks,
    winnersBracket,
  });

  const backHref = query.rootLeagueId
    ? `/league/${leagueId}?rootLeagueId=${query.rootLeagueId}`
    : `/league/${leagueId}`;
  const roundLabel = input.weeksPerRound.some((weeks) => weeks > 1)
    ? input.weeksPerRound.every((weeks) => weeks > 1) ? ', two-week rounds' : ', two-week final'
    : '';
  const format = [
    `${input.playoffTeams}-team playoff${roundLabel}`,
    input.reseed ? 're-seeded each round' : 'fixed bracket',
    input.medianMatch ? 'median game' : null,
    input.teams.some((team) => team.division !== null) ? 'division winners seeded first' : null,
  ].filter(Boolean).join(' · ');

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-5xl">
        <div className="mb-2">
          <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back to League
          </Link>
        </div>
        <h1 className="text-3xl font-bold text-green-400 mb-1 tracking-tight">Season Value</h1>
        <p className="text-gray-500 text-sm mb-1">
          {league.season} · through week {input.completedRegularWeeks} of {input.regularSeasonWeeks}
          {input.decidedPlayoffGames.length > 0 && ` · ${input.decidedPlayoffGames.length} playoff games final`}
        </p>
        <p className="text-gray-500 text-sm mb-6">{format}</p>

        <SeasonValueView
          input={input}
          defaultStdDev={pooledStdDev(input.teams)}
          initialPayouts={parsePayouts(query)}
          initialVig={parseAmount(query.vig, DEFAULT_VIG)}
        />

        <details className="mt-8 rounded-2xl border border-gray-700 bg-gray-800 p-5 text-sm text-gray-400">
          <summary className="cursor-pointer font-semibold text-gray-300">How this works</summary>
          <ol className="mt-3 list-decimal space-y-2 pl-5">
            <li>
              Each team&apos;s expected weekly score is its average so far, shrunk toward the league average as if it
              had also scored the league average for a few extra weeks. Week-to-week noise uses one standard deviation
              for everyone, defaulting to how much teams in this league have actually swung around their own average.
            </li>
            <li>
              Every simulation plays out the rest of the real schedule by drawing a score for each team each week,
              then seeds the playoffs the way Sleeper does: division winners first, then wins, then points for.
            </li>
            <li>
              The league&apos;s bracket is walked with fresh draws (summing two weeks for two-week rounds). Playoff
              games that are already final keep their real result.
            </li>
            <li>
              A team&apos;s fair value is its average payout across all simulations. Bid and ask widen that by the
              vig on each side.
            </li>
          </ol>
        </details>
      </div>
    </main>
  );
}
