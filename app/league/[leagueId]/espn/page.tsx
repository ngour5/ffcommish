import Link from 'next/link';
import { redirect } from 'next/navigation';
import { removeEspnLinkAction, saveEspnLinkAction } from '@/app/actions/espn-link';
import { isLeagueCommissioner } from '@/lib/auth';
import {
  discoverEspnSeasons,
  espnAllowedLeagueIds,
  espnCookiesConfigured,
  suggestOwnerMap,
  type EspnSeasonSummary,
} from '@/lib/espn';
import { isEspnLeagueId } from '@/lib/espn-id';
import { getEspnLinkForLeagues } from '@/lib/espn-links';
import { getLeagueChain, getLeagueUsers, type LeagueUser } from '@/lib/sleeper';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ espnLeagueId?: string }>;
}

/**
 * Commissioner setup for an older ESPN league: which ESPN league and seasons
 * come before this Sleeper league, and which Sleeper user each ESPN owner is,
 * so their ESPN and Sleeper seasons add up to one career everywhere.
 */
export default async function EspnLinkPage({ params, searchParams }: Props) {
  const [{ leagueId }, { espnLeagueId: requestedEspnId }] = await Promise.all([params, searchParams]);

  if (isEspnLeagueId(leagueId) || !(await isLeagueCommissioner(leagueId))) {
    redirect(`/league/${leagueId}`);
  }

  const sleeperChain = (await getLeagueChain(leagueId)).filter((entry) => !isEspnLeagueId(entry.leagueId));
  const firstSleeperSeason = Number(sleeperChain[0].season);
  const existing = await getEspnLinkForLeagues(sleeperChain.map((entry) => entry.leagueId));
  const espnLeagueId = (requestedEspnId ?? existing?.espnLeagueId ?? '').trim();

  let seasons: EspnSeasonSummary[] = [];
  let lookupError: string | null = null;
  if (espnLeagueId) {
    if (!/^\d+$/.test(espnLeagueId)) {
      lookupError = 'ESPN league IDs are numeric — copy the leagueId= value from your ESPN league URL.';
    } else {
      try {
        seasons = await discoverEspnSeasons(espnLeagueId, firstSleeperSeason);
        if (seasons.length === 0) lookupError = `No ESPN seasons found before ${firstSleeperSeason}.`;
      } catch (error) {
        lookupError = error instanceof Error ? error.message : 'Could not load that ESPN league.';
      }
    }
  }

  // Everyone who has owned a team in the Sleeper league, newest name wins.
  const sleeperUsers = new Map<string, LeagueUser>();
  const usersBySeason = await Promise.all(
    sleeperChain.map((entry) => getLeagueUsers(entry.leagueId).catch((): LeagueUser[] => [])),
  );
  for (const users of usersBySeason) for (const user of users) sleeperUsers.set(user.user_id, user);
  const sleeperOptions = [...sleeperUsers.values()].sort((a, b) => a.display_name.localeCompare(b.display_name));

  const espnMembers = new Map<string, { id: string; name: string; seasons: number[] }>();
  for (const season of seasons) {
    for (const member of season.members) {
      const known = espnMembers.get(member.id);
      if (known) known.seasons.push(season.season);
      else espnMembers.set(member.id, { ...member, seasons: [season.season] });
    }
  }
  const sameLeague = existing?.espnLeagueId === espnLeagueId;
  const suggested = suggestOwnerMap([...espnMembers.values()], sleeperOptions);
  const ownerDefault = (memberId: string) =>
    (sameLeague ? existing?.ownerMap[memberId] : undefined) ?? suggested[memberId] ?? '';
  const seasonChecked = (season: number) => (sameLeague ? existing!.seasons.includes(season) : true);
  const hasCookies = espnCookiesConfigured() && espnAllowedLeagueIds().size > 0;

  const save = saveEspnLinkAction.bind(null, leagueId);
  const remove = removeEspnLinkAction.bind(null, leagueId);

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href={`/league/${leagueId}`} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back
          </Link>
        </div>
        <h1 className="text-3xl font-bold text-green-400 tracking-tight mb-2">ESPN league history</h1>
        <p className="text-gray-400 text-sm mb-8">
          Add the seasons your league played on ESPN before moving to Sleeper. Records, rivalries, the owner hub,
          player pages and the season pages then cover ESPN and Sleeper together. Your first Sleeper season is{' '}
          {firstSleeperSeason}, so ESPN seasons before it can be added.
        </p>

        {existing && (
          <div className="mb-8 rounded-xl border border-green-500/30 bg-green-500/10 p-4 flex items-center justify-between gap-4">
            <p className="text-sm text-green-300">
              Linked to ESPN league <span className="font-mono">{existing.espnLeagueId}</span>:{' '}
              {existing.seasons.join(', ')}
            </p>
            <form action={remove}>
              <button type="submit" className="text-sm text-red-400 hover:text-red-300">Remove link</button>
            </form>
          </div>
        )}

        <form method="get" className="flex gap-3 mb-3">
          <input
            name="espnLeagueId"
            defaultValue={espnLeagueId}
            placeholder="ESPN league ID"
            inputMode="numeric"
            className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-green-500"
          />
          <button type="submit" className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg text-sm font-medium">
            Look up
          </button>
        </form>
        <p className="text-xs text-gray-500 mb-8">
          It&apos;s the <span className="font-mono">leagueId=</span> number in your ESPN league&apos;s URL.
          {!hasCookies && (
            <> Private ESPN leagues also need the <span className="font-mono">ESPN_S2</span> and{' '}
              <span className="font-mono">ESPN_SWID</span> cookies of a league member set on the server, and the
              league ID listed in <span className="font-mono">ESPN_ALLOWED_LEAGUE_IDS</span>.</>
          )}
        </p>

        {lookupError && (
          <p className="mb-8 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{lookupError}</p>
        )}

        {seasons.length > 0 && (
          <form action={save} className="space-y-8">
            <input type="hidden" name="espnLeagueId" value={espnLeagueId} />

            <section>
              <h2 className="text-lg font-semibold text-gray-200 mb-3">Seasons</h2>
              <div className="flex flex-wrap gap-3">
                {seasons.map((season) => (
                  <label key={season.season} className="flex items-center gap-2 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200">
                    <input type="checkbox" name="season" value={season.season} defaultChecked={seasonChecked(season.season)} />
                    {season.season}
                    <span className="text-gray-500">· {season.name} · {season.teams} teams</span>
                  </label>
                ))}
              </div>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-gray-200 mb-1">Owners</h2>
              <p className="text-sm text-gray-500 mb-3">
                Match each ESPN owner to their Sleeper account so their records carry across. Matches by name are
                filled in; anyone who never joined the Sleeper league keeps their ESPN name.
              </p>
              <div className="space-y-2">
                {[...espnMembers.values()]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((member) => (
                    <div key={member.id} className="flex items-center justify-between gap-4 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2">
                      <div>
                        <div className="text-white text-sm">{member.name}</div>
                        <div className="text-xs text-gray-500">ESPN {member.seasons.sort().join(', ')}</div>
                      </div>
                      <select
                        name={`owner:${member.id}`}
                        defaultValue={ownerDefault(member.id)}
                        className="bg-gray-900 border border-gray-700 rounded-md px-2 py-1 text-sm text-white"
                      >
                        <option value="">Not on Sleeper</option>
                        {sleeperOptions.map((user) => (
                          <option key={user.user_id} value={user.user_id}>{user.display_name}</option>
                        ))}
                      </select>
                    </div>
                  ))}
              </div>
            </section>

            <button type="submit" className="bg-green-600 hover:bg-green-500 text-white px-5 py-2 rounded-lg font-medium">
              {existing ? 'Update ESPN link' : 'Link ESPN league'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
