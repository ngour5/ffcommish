import Link from 'next/link';
import { getAllRankedWeeks, getRankings } from '@/lib/rankings-store';
import { buildRankingEntries } from '@/lib/rankings';
import { buildStreaks } from '@/lib/streaks';
import { buildWritersNotes } from '@/lib/writers-notes';
import { isLeagueCommissioner } from '@/lib/auth';
import { getLeague, getLeagueRosters, getLeagueUsers, getLeagueMatchups } from '@/lib/sleeper';
import WeekTabs from '@/components/rankings/WeekTabs';
import TeamCard from '@/components/rankings/TeamCard';
import RankingsEditor from '@/components/rankings/RankingsEditor';
import CommissionerMenu from '@/components/rankings/CommissionerMenu';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ week?: string; rootLeagueId?: string; mode?: string }>;
}

export default async function RankingsPage({ params, searchParams }: Props) {
  const [{ leagueId }, { week: weekParam, rootLeagueId, mode }] = await Promise.all([params, searchParams]);

  const isCurrentSeason = !rootLeagueId;
  const [commish, league] = await Promise.all([
    isLeagueCommissioner(leagueId),
    getLeague(leagueId, { revalidate: 300 }),
  ]);
  const editMode = commish && isCurrentSeason && mode === 'edit';

  const allRankedWeeks = await getAllRankedWeeks(leagueId);
  // Viewers only see published weeks; commissioners see all (including drafts)
  const rankedWeeks = commish ? allRankedWeeks : allRankedWeeks.filter((w) => !w.isDraft);

  const latestWeek = rankedWeeks.length > 0 ? rankedWeeks[rankedWeeks.length - 1].week : null;
  const parsedWeek = weekParam ? parseInt(weekParam, 10) : NaN;
  // If a viewer navigates to a draft week via URL, fall back to latest visible week
  const requestedWeek = !isNaN(parsedWeek) ? parsedWeek : (latestWeek ?? 2);
  const requestedIsDraft = !commish && allRankedWeeks.find((w) => w.week === requestedWeek)?.isDraft;
  const selectedWeek = requestedIsDraft ? (latestWeek ?? requestedWeek) : requestedWeek;

  const nextWeek = (allRankedWeeks.length > 0 ? allRankedWeeks[allRankedWeeks.length - 1].week : 1) + 1;

  const backHref = rootLeagueId
    ? `/league/${leagueId}?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}`;

  const viewHref = rootLeagueId
    ? `/league/${leagueId}/rankings?week=${selectedWeek}&rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}/rankings?week=${selectedWeek}`;

  // ── Edit mode ────────────────────────────────────────────────────────────
  if (editMode) {
    const [rosters, users, prevMatchups] = await Promise.all([
      getLeagueRosters(leagueId),
      getLeagueUsers(leagueId),
      getLeagueMatchups(leagueId, selectedWeek - 1).catch(() => []),
    ]);

    const userMap = new Map(users.map((u) => [u.user_id, u]));
    const ownersMap = new Map(rosters.map((r) => {
      const ids = [r.owner_id, ...(r.co_owners ?? [])];
      const names = ids
        .map((id) => userMap.get(id)?.display_name)
        .filter((n): n is string => !!n);
      return [r.roster_id, names.length > 0 ? names : [`Roster ${r.roster_id}`]];
    }));
    const teamNameMap = new Map(rosters.map((r) => {
      const u = userMap.get(r.owner_id);
      return [r.roster_id, u?.metadata?.team_name || u?.display_name || `Roster ${r.roster_id}`];
    }));
    const recordMap = new Map(rosters.map((r) => [r.roster_id, `${r.settings.wins}-${r.settings.losses}`]));
    const scoreMap = new Map(prevMatchups.map((m) => [m.roster_id, m.points]));

    const [previousData, draftData] = await Promise.all([
      getRankings(leagueId, selectedWeek - 1),
      getRankings(leagueId, selectedWeek),
    ]);

    const prevRankMap = new Map<number, number>();
    if (previousData) {
      for (const t of previousData.teams) prevRankMap.set(t.rosterId, t.rank);
    }

    type TeamItem = {
      rosterId: number;
      teamName: string;
      owners: string[];
      record: string;
      score: number;
      rank: number;
      description: string;
      previousRank: number | null;
    };
    function buildTeam(
      rosterId: number,
      rank: number,
      description: string,
      previousRank: number | null,
      storedTeamName?: string,
      storedOwners?: string[],
    ): TeamItem {
      const sleeperOwners = ownersMap.get(rosterId);
      const owners = storedOwners && storedOwners.length > 0
        ? storedOwners
        : sleeperOwners && sleeperOwners.length > 0
          ? sleeperOwners
          : [`Roster ${rosterId}`];
      return {
        rosterId,
        teamName: storedTeamName ?? teamNameMap.get(rosterId) ?? owners.join(' & '),
        owners,
        record: recordMap.get(rosterId) ?? '—',
        score: scoreMap.get(rosterId) ?? 0,
        rank,
        description,
        previousRank,
      };
    }

    let initialTeams: TeamItem[];
    if (draftData) {
      initialTeams = [...draftData.teams]
        .sort((a, b) => a.rank - b.rank)
        .map((t) => buildTeam(t.rosterId, t.rank, t.description, prevRankMap.get(t.rosterId) ?? null, t.teamName, t.owners));
    } else if (previousData) {
      initialTeams = [...previousData.teams]
        .sort((a, b) => a.rank - b.rank)
        .map((t, i) => buildTeam(t.rosterId, i + 1, '', t.rank, t.teamName, t.owners));
    } else {
      initialTeams = rosters.map((r, i) => buildTeam(r.roster_id, i + 1, '', null));
    }

    // Both describe the week just played, which is what this week's ranking is
    // based on — same convention as the published cards.
    const [writersNotes, streaks] = await Promise.all([
      buildWritersNotes(leagueId, selectedWeek - 1),
      buildStreaks(leagueId, selectedWeek - 1),
    ]);
    const notesByRosterId = Object.fromEntries(writersNotes.map((n) => [n.rosterId, n]));
    const streaksByRosterId = Object.fromEntries(streaks);

    const isAlreadyPublished = draftData !== null && draftData.isDraft === false;

    const weeksForTabs = rankedWeeks.some((m) => m.week === selectedWeek)
      ? rankedWeeks
      : [...rankedWeeks, { week: selectedWeek, isDraft: true }].sort((a, b) => a.week - b.week);

    return (
      <main className="flex-1 flex flex-col items-center px-4 py-16">
        <div className="w-full max-w-2xl">
          <div className="mb-2">
            <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
              &larr; Back to League
            </Link>
          </div>
          <WeekTabs
            weeks={weeksForTabs}
            selectedWeek={selectedWeek}
            leagueId={leagueId}
            rootLeagueId={rootLeagueId}
          />
          <RankingsEditor
            leagueId={leagueId}
            week={selectedWeek}
            initialTeams={initialTeams}
            notesByRosterId={notesByRosterId}
            streaksByRosterId={streaksByRosterId}
            viewHref={viewHref}
            isAlreadyPublished={isAlreadyPublished}
            serverUpdatedAt={draftData?.updatedAt ?? null}
          />
        </div>
      </main>
    );
  }

  // ── View mode ─────────────────────────────────────────────────────────────
  const weekIsVisible = rankedWeeks.some((w) => w.week === selectedWeek);
  const prevWeek = rankedWeeks.filter((w) => w.week < selectedWeek).at(-1)?.week ?? null;

  const entries = weekIsVisible
    ? await buildRankingEntries(leagueId, selectedWeek)
    : [];

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back to League
          </Link>
        </div>
        <div className="flex items-center justify-between mb-5">
          <h1 className="text-3xl font-bold text-green-400 tracking-tight">{league.season} Power Rankings</h1>
          {commish && (
            <CommissionerMenu
              leagueId={leagueId}
              week={selectedWeek}
              weekIsVisible={weekIsVisible}
              isCurrentSeason={isCurrentSeason}
              nextWeek={nextWeek}
              prevWeek={prevWeek}
              rootLeagueId={rootLeagueId}
            />
          )}
        </div>
        {rankedWeeks.length > 0 && (
          <div className="sticky top-0 z-20 bg-gray-950 -mx-4 px-4 pt-2">
            <WeekTabs
              weeks={rankedWeeks}
              selectedWeek={selectedWeek}
              leagueId={leagueId}
              rootLeagueId={rootLeagueId}
            />
          </div>
        )}
        {entries.length === 0 ? (
          <div className="mt-12 flex flex-col items-center text-center gap-3">
            <span className="text-5xl">📋</span>
            <p className="text-gray-400 font-medium">No rankings yet for this week</p>
            <p className="text-sm text-gray-600">Check back once the commissioner publishes Week {selectedWeek}.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {entries.map((entry) => (
              <TeamCard key={entry.rosterId} entry={entry} leagueId={leagueId} rootLeagueId={rootLeagueId} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
