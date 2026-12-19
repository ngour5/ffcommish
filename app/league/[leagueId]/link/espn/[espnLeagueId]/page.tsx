import Link from 'next/link';
import { redirect } from 'next/navigation';
import { pasteEspnSeasonsAction, saveEspnLinkAction } from '@/app/actions/espn-link';
import EspnPasteForm from '@/components/league/EspnPasteForm';
import { isLeagueCommissioner } from '@/lib/auth';
import { discoverEspnSeasons, suggestOwnerMap, type EspnSeasonSummary } from '@/lib/espn';
import { espnPasteUrl } from '@/lib/espn-snapshot';
import { SAME_AS_PREFIX, isEspnLeagueId } from '@/lib/espn-id';
import { getEspnLinkByEspnId, getEspnLinkForLeagues } from '@/lib/espn-links';
import { getLeagueChain, getLeagueUsers, type LeagueUser } from '@/lib/sleeper';

interface Props {
  params: Promise<{ leagueId: string; espnLeagueId: string }>;
  searchParams: Promise<{ error?: string; pasted?: string }>;
}

const SAVE_ERRORS: Record<string, string> = {
  'no-seasons': 'Pick at least one ESPN season to include.',
  'linked-elsewhere': 'That ESPN league is already linked to another Sleeper league.',
  'paste-empty': 'Paste the text the ESPN link shows first.',
  'paste-too-big': 'That paste is too big. Paste one season at a time.',
  'paste-invalid': 'That isn\'t ESPN league data. Make sure you were signed in to ESPN when you opened the link, and copy everything it shows.',
  'paste-wrong-league': 'That paste is from a different ESPN league.',
  'paste-too-new': 'That season is from your Sleeper years. Only seasons before your first Sleeper season can be added.',
};

/**
 * Step 2 of linking an ESPN league: which of its seasons come before this
 * Sleeper league, and which Sleeper user each ESPN owner is, so their ESPN and
 * Sleeper seasons add up to one career everywhere.
 */
export default async function EspnLinkPage({ params, searchParams }: Props) {
  const [{ leagueId, espnLeagueId }, { error, pasted }] = await Promise.all([params, searchParams]);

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
  let needsPaste: number[] = [];
  let lookupError: string | null = null;
  if (linkedElsewhere) {
    lookupError = SAVE_ERRORS['linked-elsewhere'];
  } else {
    try {
      ({ seasons, needsPaste } = await discoverEspnSeasons(espnLeagueId, firstSleeperSeason));
      if (seasons.length === 0 && needsPaste.length === 0) {
        lookupError = `No ESPN seasons found before ${firstSleeperSeason}.`;
      }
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

  // Each ESPN owner across seasons, with their team name each year: default
  // usernames like ESPNFAN1234567890 are only recognisable by team or real name.
  const espnMembers = new Map<
    string,
    {
      id: string;
      name: string;
      realName: string | null;
      matchName: string | null;
      seasons: { season: number; teams: string[] }[];
    }
  >();
  for (const season of [...seasons].sort((a, b) => a.season - b.season)) {
    for (const member of season.members) {
      const known = espnMembers.get(member.id)
        ?? { id: member.id, name: member.name, realName: null, matchName: null, seasons: [] };
      known.realName ??= member.realName;
      known.matchName ??= member.matchName;
      known.seasons.push({ season: season.season, teams: member.teams });
      espnMembers.set(member.id, known);
    }
  }
  const ownerLabel = (member: { name: string; realName: string | null }) => member.realName ?? member.name;
  const sortedMembers = [...espnMembers.values()].sort((a, b) => ownerLabel(a).localeCompare(ownerLabel(b)));
  const sameLeague = existing?.espnLeagueId === espnLeagueId;
  const suggested = suggestOwnerMap([...espnMembers.values()], sleeperOptions);
  const ownerDefault = (memberId: string) =>
    (sameLeague ? existing?.ownerMap[memberId] : undefined) ?? suggested[memberId] ?? '';
  const seasonChecked = (season: number) => (sameLeague ? existing!.seasons.includes(season) : true);

  const save = saveEspnLinkAction.bind(null, leagueId, espnLeagueId);
  const paste = pasteEspnSeasonsAction.bind(null, leagueId, espnLeagueId);
  const nothingLoaded = seasons.length === 0;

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

        {pasted && !error && (
          <p className="mb-8 rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-sm text-green-300">
            Added {pasted}. {needsPaste.length > 0 ? 'Paste the remaining seasons below, or save' : 'Now pick the seasons and owners below, and save'} the link.
          </p>
        )}

        {needsPaste.length > 0 && (
          <section className="mb-10 bg-gray-800 border border-gray-700 rounded-2xl p-6">
            <h2 className="text-lg font-semibold text-gray-200 mb-1">
              {nothingLoaded ? 'This league looks private' : 'Seasons ESPN wouldn\'t share'}
            </h2>
            <p className="text-sm text-gray-400 mb-4">
              ESPN only shows {nothingLoaded ? 'this league' : 'these seasons'} to signed-in league members. You can copy
              the data from your own browser instead. This site never sees your ESPN login.
            </p>
            <ol className="list-decimal list-inside space-y-2 text-sm text-gray-300 mb-4">
              <li>
                Sign in at{' '}
                <a href="https://www.espn.com/fantasy/football/" target="_blank" rel="noreferrer" className="text-green-400 hover:underline">
                  espn.com
                </a>{' '}
                with an account that was in the league.
              </li>
              <li>
                Open the link for a season. Your browser shows a page of text:
                <ul className="mt-2 ml-5 space-y-1">
                  {needsPaste.map((season) => (
                    <li key={season}>
                      <a href={espnPasteUrl(espnLeagueId, season)} target="_blank" rel="noreferrer" className="font-mono text-green-400 hover:underline">
                        {season} season
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
              <li>Select all of it, copy it, paste it below and click Add season. Repeat for each season.</li>
            </ol>
            {nothingLoaded && (
              <p className="text-xs text-gray-500 mb-4">
                Once the latest season is in, the rest of the league&apos;s ESPN seasons show up here. If the league&apos;s
                last ESPN season was earlier than {needsPaste[0]}, change the year in the link.
              </p>
            )}
            <EspnPasteForm action={paste} espnLeagueId={espnLeagueId} />
            <p className="text-xs text-gray-500 mt-3">
              Pasted seasons have each week&apos;s scores, standings, playoffs and the draft. ESPN only gives out weekly
              lineups and transactions one week at a time, so those aren&apos;t included.
            </p>
          </section>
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
                    {season.pasted && <span className="text-xs text-gray-400 border border-gray-600 rounded px-1">pasted</span>}
                  </label>
                ))}
              </div>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-gray-200 mb-1">Owners</h2>
              <p className="text-sm text-gray-500 mb-3">
                Match each ESPN owner to their Sleeper account so their records carry across. Matches by name are
                filled in; anyone who never joined the Sleeper league keeps their ESPN name. If someone used two ESPN
                accounts, pick the same Sleeper account for both, or (if they never joined Sleeper) mark one as the
                same person as the other.
              </p>
              <div className="space-y-2">
                {sortedMembers.map((member) => (
                    <div key={member.id} className="flex items-center justify-between gap-4 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-white text-sm">
                          {ownerLabel(member)}
                          {member.realName && member.realName !== member.name && (
                            <span className="ml-2 text-xs text-gray-500">{member.name}</span>
                          )}
                        </div>
                        <ul className="text-xs text-gray-400 mt-0.5">
                          {member.seasons.map(({ season, teams }) => (
                            <li key={season}>
                              <span className="text-gray-500">{season}</span> {teams.join(' / ')}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <select
                        name={`owner:${member.id}`}
                        defaultValue={ownerDefault(member.id)}
                        className="bg-gray-900 border border-gray-700 rounded-md px-2 py-1 text-sm text-white"
                      >
                        <option value="">Not on Sleeper</option>
                        <optgroup label="Sleeper account">
                          {sleeperOptions.map((user) => (
                            <option key={user.user_id} value={user.user_id}>{user.display_name}</option>
                          ))}
                        </optgroup>
                        {sortedMembers.length > 1 && (
                          <optgroup label="Same person as (another ESPN account)">
                            {sortedMembers
                              .filter((other) => other.id !== member.id)
                              .map((other) => (
                                <option key={other.id} value={`${SAME_AS_PREFIX}${other.id}`}>
                                  {ownerLabel(other)} ({other.seasons.map(({ season }) => season).sort().join(', ')})
                                </option>
                              ))}
                          </optgroup>
                        )}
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
