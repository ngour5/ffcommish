import { matchupPairs } from './matchups';
import type { SeasonGraphData } from './season-graph-stats';
import type { League, LeagueUser, Matchup, Roster } from './sleeper';
import { teamIdentities } from './team-identity';

/** Sleeper's default when a league doesn't say when its playoffs start. */
const DEFAULT_PLAYOFF_WEEK_START = 15;
const DEFAULT_PLAYOFF_TEAMS = 6;

export function regularSeasonWeeks(league: League): number {
  return Math.max((league.settings?.playoff_week_start || DEFAULT_PLAYOFF_WEEK_START) - 1, 1);
}

/**
 * Flatten a season's Sleeper data into the compact grid the Season Graph
 * client renders from. Teams are ordered by roster ID; every other array is
 * indexed by that position.
 *
 * `weeklyMatchups` should hold every regular-season week (index 0 = week 1),
 * including weeks not played yet, so upcoming opponents can be shown. Only
 * the first `completedWeeks` contribute scores.
 */
export function buildSeasonGraph({
  league,
  rosters,
  users,
  weeklyMatchups,
  completedWeeks,
  viewerSleeperId,
}: {
  league: League;
  rosters: Roster[];
  users: LeagueUser[];
  weeklyMatchups: Matchup[][];
  completedWeeks: number;
  viewerSleeperId?: string | null;
}): SeasonGraphData {
  const regularWeeks = regularSeasonWeeks(league);
  const weeks = Math.min(Math.max(completedWeeks, 0), regularWeeks);
  const sorted = [...rosters].sort((a, b) => a.roster_id - b.roster_id);
  const indexOf = new Map(sorted.map((r, i) => [r.roster_id, i]));
  const identities = teamIdentities(sorted, users);
  const hasDivisions = (league.settings?.divisions ?? 0) > 1;

  const teams = sorted.map((roster) => {
    const identity = identities.get(roster.roster_id);
    return {
      rosterId: roster.roster_id,
      name: identity?.teamName ?? `Roster ${roster.roster_id}`,
      owners: identity?.owners ?? [],
      division: hasDivisions ? roster.settings.division ?? null : null,
    };
  });

  const divisionNames: Record<number, string> = {};
  if (hasDivisions) {
    for (const team of teams) {
      const name = team.division !== null ? league.metadata?.[`division_${team.division}`] : undefined;
      if (team.division !== null && name) divisionNames[team.division] = name;
    }
  }

  const scores: number[][] = [];
  const opponents: (number | null)[][] = [];
  for (let week = 0; week < regularWeeks; week++) {
    const matchups = weeklyMatchups[week] ?? [];
    const opp = new Array<number | null>(sorted.length).fill(null);
    for (const [a, b] of matchupPairs(matchups, { requireScores: false })) {
      const ia = indexOf.get(a.roster_id), ib = indexOf.get(b.roster_id);
      if (ia === undefined || ib === undefined) continue;
      opp[ia] = ib;
      opp[ib] = ia;
    }
    opponents.push(opp);

    if (week < weeks) {
      const row = new Array<number>(sorted.length).fill(0);
      for (const m of matchups) {
        const i = indexOf.get(m.roster_id);
        if (i !== undefined && Number.isFinite(m.points)) row[i] = m.points;
      }
      scores.push(row);
    }
  }

  const viewerIndex = viewerSleeperId
    ? sorted.findIndex((r) => r.owner_id === viewerSleeperId || (r.co_owners ?? []).includes(viewerSleeperId))
    : -1;

  return {
    leagueName: league.name,
    season: league.season,
    regularWeeks,
    completedWeeks: weeks,
    playoffTeams: Math.min(league.settings?.playoff_teams || DEFAULT_PLAYOFF_TEAMS, sorted.length),
    medianGame: league.settings?.league_average_match === 1,
    divisionNames,
    teams,
    scores,
    opponents,
    viewer: viewerIndex >= 0 ? viewerIndex : null,
  };
}
