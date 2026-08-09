import type { LeagueUser, Matchup, Roster, SleeperPlayer } from './sleeper';

export interface LeaguePlayerSearchEntry {
  playerId: string;
  name: string;
  position: string | null;
  team: string | null;
}

export interface FrequentOwner {
  rosterId: number;
  ownerName: string;
  teamName: string;
  pointsFor: number;
  benchPoints: number;
  startingWins: number;
  startingLosses: number;
  startingTies: number;
  rosteredWins: number;
  rosteredLosses: number;
  rosteredTies: number;
  weeksRostered: number;
}

interface PlayerOwnerInput {
  playerId: string;
  rosters: Roster[];
  users: LeagueUser[];
  weeklyMatchups: Matchup[][];
}

interface MutableFrequentOwner extends FrequentOwner {
  ownerName: string;
}

function displayNamesForRoster(roster: Roster, usersById: Map<string, LeagueUser>): string[] {
  const ownerIds = [roster.owner_id, ...(roster.co_owners ?? [])];
  return ownerIds
    .map((ownerId) => usersById.get(ownerId)?.display_name ?? ownerId)
    .filter((name, index, names) => name.length > 0 && names.indexOf(name) === index);
}

function rosterOwner(roster: Roster, usersById: Map<string, LeagueUser>): string {
  return displayNamesForRoster(roster, usersById).join(' & ') || `Team ${roster.roster_id}`;
}

function rosterTeamName(roster: Roster, usersById: Map<string, LeagueUser>): string {
  const primaryOwner = usersById.get(roster.owner_id);
  return primaryOwner?.metadata?.team_name || rosterOwner(roster, usersById);
}

function playerWasRostered(matchup: Matchup, playerId: string): boolean {
  return matchup.players.includes(playerId) || Object.prototype.hasOwnProperty.call(matchup.players_points, playerId);
}

function compareOwnerRows(a: FrequentOwner, b: FrequentOwner): number {
  if (a.weeksRostered !== b.weeksRostered) return b.weeksRostered - a.weeksRostered;
  if (a.pointsFor !== b.pointsFor) return b.pointsFor - a.pointsFor;
  return a.ownerName.localeCompare(b.ownerName);
}

export function buildLeaguePlayerIndex(
  players: Record<string, SleeperPlayer>,
): LeaguePlayerSearchEntry[] {
  return Object.values(players)
    .filter((player) => player.player_id.length > 0)
    .map((player): LeaguePlayerSearchEntry => {
      return {
        playerId: player.player_id,
        name: player.full_name ?? player.player_id,
        position: player.position ?? null,
        team: player.team ?? null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function buildFrequentOwners({
  playerId,
  rosters,
  users,
  weeklyMatchups,
}: PlayerOwnerInput): FrequentOwner[] {
  const usersById = new Map(users.map((user) => [user.user_id, user]));
  const rostersById = new Map(rosters.map((roster) => [roster.roster_id, roster]));
  const owners = new Map<number, MutableFrequentOwner>();

  function ownerForRosterId(rosterId: number): MutableFrequentOwner {
    const existing = owners.get(rosterId);
    if (existing) return existing;

    const roster = rostersById.get(rosterId);
    const owner: MutableFrequentOwner = {
      rosterId,
      ownerName: roster ? rosterOwner(roster, usersById) : `Team ${rosterId}`,
      teamName: roster ? rosterTeamName(roster, usersById) : `Team ${rosterId}`,
      pointsFor: 0,
      benchPoints: 0,
      startingWins: 0,
      startingLosses: 0,
      startingTies: 0,
      rosteredWins: 0,
      rosteredLosses: 0,
      rosteredTies: 0,
      weeksRostered: 0,
    };
    owners.set(rosterId, owner);
    return owner;
  }

  for (const week of weeklyMatchups) {
    const matchupById = new Map<number, Matchup[]>();
    for (const matchup of week) {
      if (matchup.matchup_id === 0) continue;
      const group = matchupById.get(matchup.matchup_id) ?? [];
      group.push(matchup);
      matchupById.set(matchup.matchup_id, group);
    }

    for (const matchup of week) {
      if (!playerWasRostered(matchup, playerId)) continue;

      const owner = ownerForRosterId(matchup.roster_id);
      const points = matchup.players_points[playerId] ?? 0;
      owner.weeksRostered += 1;
      if (matchup.starters.includes(playerId)) owner.pointsFor += points;
      else owner.benchPoints += points;

      if (matchup.matchup_id === 0) continue;
      const opponent = (matchupById.get(matchup.matchup_id) ?? []).find(
        (candidate) => candidate.roster_id !== matchup.roster_id,
      );
      if (!opponent) continue;
      const isStarter = matchup.starters.includes(playerId);
      if (matchup.points > opponent.points) {
        owner.rosteredWins += 1;
        if (isStarter) owner.startingWins += 1;
      } else if (matchup.points < opponent.points) {
        owner.rosteredLosses += 1;
        if (isStarter) owner.startingLosses += 1;
      } else {
        owner.rosteredTies += 1;
        if (isStarter) owner.startingTies += 1;
      }
    }
  }

  return [...owners.values()].sort(compareOwnerRows);
}

export function combineFrequentOwners(ownerGroups: FrequentOwner[][]): FrequentOwner[] {
  const combined = new Map<string, FrequentOwner>();

  for (const owners of ownerGroups) {
    for (const owner of owners) {
      const key = owner.ownerName.toLowerCase();
      const existing = combined.get(key);
      if (!existing) {
        combined.set(key, { ...owner });
        continue;
      }

      existing.pointsFor += owner.pointsFor;
      existing.benchPoints += owner.benchPoints;
      existing.startingWins += owner.startingWins;
      existing.startingLosses += owner.startingLosses;
      existing.startingTies += owner.startingTies;
      existing.rosteredWins += owner.rosteredWins;
      existing.rosteredLosses += owner.rosteredLosses;
      existing.rosteredTies += owner.rosteredTies;
      existing.weeksRostered += owner.weeksRostered;
      if (existing.teamName !== owner.teamName) existing.teamName = existing.ownerName;
    }
  }

  return [...combined.values()].sort(compareOwnerRows);
}

export function completedWeeksForSeason({
  leagueSeason,
  nflSeason,
  displayWeek,
  maxWeeks = 18,
}: {
  leagueSeason: string;
  nflSeason: string;
  displayWeek: number;
  maxWeeks?: number;
}): number {
  if (leagueSeason < nflSeason) return maxWeeks;
  if (leagueSeason > nflSeason) return 0;
  return Math.min(Math.max(displayWeek - 1, 0), maxWeeks);
}
