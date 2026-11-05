import { getLeagueRosters, getLeagueUsers, type LeagueUser, type Roster } from './sleeper';

export interface TeamIdentity {
  /** The team's name as Sleeper has it right now. */
  teamName: string;
  /** Owner display names, primary owner first. */
  owners: string[];
}

/**
 * Who each roster is, live from Sleeper — not from a saved ranking.
 *
 * Team names and owners change mid-season, and a ranking row stores whatever
 * they were when it was written. Rendering that snapshot leaves a renamed team
 * showing its old name forever (and re-saves it the next week, since each new
 * week is seeded from the previous one). So identity is always resolved from
 * Sleeper at render time, with the stored copy kept only as a fallback for
 * rosters Sleeper can't account for — imported spreadsheet rankings use
 * synthetic roster IDs with no Sleeper roster behind them.
 *
 * Record and score are deliberately NOT here: those are results for a given
 * week, so the stored snapshot is the correct source for them.
 */
export function teamIdentities(rosters: Roster[], users: LeagueUser[]): Map<number, TeamIdentity> {
  const usersById = new Map(users.map((u) => [u.user_id, u]));
  const identities = new Map<number, TeamIdentity>();

  for (const roster of rosters) {
    const owners = [roster.owner_id, ...(roster.co_owners ?? [])]
      .map((id) => usersById.get(id)?.display_name)
      .filter((name): name is string => !!name);

    const primary = usersById.get(roster.owner_id);
    const fallbackName = owners.length > 0 ? owners.join(' & ') : `Roster ${roster.roster_id}`;

    identities.set(roster.roster_id, {
      teamName: primary?.metadata?.team_name?.trim() || primary?.display_name || fallbackName,
      owners: owners.length > 0 ? owners : [`Roster ${roster.roster_id}`],
    });
  }

  return identities;
}

/** `teamIdentities` for one league, fetching the rosters and users itself. */
export async function getTeamIdentities(leagueId: string): Promise<Map<number, TeamIdentity>> {
  const [rosters, users] = await Promise.all([getLeagueRosters(leagueId), getLeagueUsers(leagueId)]);
  return teamIdentities(rosters, users);
}
