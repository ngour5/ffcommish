import Link from 'next/link';
import { redirect } from 'next/navigation';
import { saveEspnLinkAction } from '@/app/actions/espn-link';
import { isLeagueCommissioner } from '@/lib/auth';
import { discoverEspnSeasons, suggestOwnerMap, type EspnSeasonSummary } from '@/lib/espn';
import { isEspnLeagueId } from '@/lib/espn-id';
import { getEspnLinkByEspnId, getEspnLinkForLeagues } from '@/lib/espn-links';
import { getLeagueChain, getLeagueUsers, type LeagueUser } from '@/lib/sleeper';

interface Props {
  params: Promise<{ leagueId: string; espnLeagueId: string }>;
  searchParams: Promise<{ error?: string }>;
}

const SAVE_ERRORS: Record<string, string> = {
  'no-seasons': 'Pick at least one ESPN season to include.',
  'linked-elsewhere': 'That ESPN league is already linked to another Sleeper league.',
};

/**
 * Step 2 of linking an ESPN league: which of its seasons come before this
 * Sleeper league, and which Sleeper user each ESPN owner is, so their ESPN and
 * Sleeper seasons add up to one career everywhere.
 */
export default async function EspnLinkPage({ params, searchParams }: Props) {
  const [{ leagueId, espnLeagueId }, { error }] = await Promise.all([params, searchParams]);

  if (isEspnLeagueId(leagueId) || !(await isLeagueCommissioner(leagueId))) {
    redirect(`/league/${leagueId}`);
  }
  if (!/^\d+$/.test(espnLeagueId)) redirect(`/league/${leagueId}/link?error=invalid-id`);

  const sleeperChain = (await getLeagueChain(leagueId)).filter((entry) => !isEspnLeagueId(entry.leagueId));
  const firstSleeperSeason = Number(sleeperChain[0].season);
  const [existing, linkedTo] = await Promise.all([
    getEspnLinkForLeagues(sleeperChain.map((entry) => entry.leagueId)),
    getEspnLinkByEspnId(espnLeagueId),
  ]);
  const linkedElsewhere = !!linkedTo && linkedTo.sleeperLeagueId !== sleeperChain[0].leagueId;

  let seasons: EspnSeasonSummary[] = [];
  let lookupError: string | null = null;
  if (linkedElsewhere) {
    lookupError = SAVE_ERRORS['linked-elsewhere'];
  } else {
    try {
      seasons = await discoverEspnSeasons(espnLeagueId, firstSleeperSeason);
      if (seasons.length === 0) lookupError = `No ESPN seasons found before ${firstSleeperSeason}.`;
    } catch (err) {
      lookupError = err instanceof Error ? err.message : 'Could not load that ESPN league.';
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

  const save = saveEspnLinkAction.bind(null, leagueId, espnLeagueId);

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href={`/league/${leagueId}/link`} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back
          </Link>
        </div>
        <h1 className="text-3xl font-bold text-green-400 tracking-tight mb-2">Link ESPN league</h1>
        <p className="text-gray-400 text-sm mb-8">
          ESPN league <span className="font-mono">{espnLeagueId}</span>. Choose the seasons to bring in and match each
          ESPN owner to their Sleeper account.
        </p>

        {existing && !sameLeague && (
          <p className="mb-8 rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-4 text-sm text-yellow-200">
            This league is linked to ESPN league <span className="font-mono">{existing.espnLeagueId}</span> now.
            Saving replaces that link.
          </p>
        )}

        {(lookupError || (error && SAVE_ERRORS[error])) && (
          <p className="mb-8 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {lookupError ?? SAVE_ERRORS[error!]}
          </p>
        )}

        {seasons.length > 0 && (
          <form action={save} className="space-y-8">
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
              {sameLeague ? 'Update ESPN link' : 'Link ESPN league'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
