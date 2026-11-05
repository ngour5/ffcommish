import { getLeague, getLeagueRosters, getLeagueUsers, getLeagueMatchups, getPlayers, type Matchup } from './sleeper';
import { matchupPairs, getMatchupsThroughWeek } from './matchups';
import { getWeeklyProjections } from './sleeper-projections';
import { byeTeams, getSeasonSchedule } from './nfl-schedule';

export interface PlayerNote {
  playerId: string;
  name: string;
  position: string;
  points: number;
}

export interface ByeNote {
  playerId: string;
  name: string;
  position: string;
  /** NFL team abbreviation that was idle. */
  team: string;
  /** Whether the player was in the lineup for the week the bye falls in. */
  starter: boolean;
}

export interface InjuryNote {
  playerId: string;
  name: string;
  position: string;
  status: string;
}

export interface OpponentNote {
  rosterId: number;
  ownerName: string;
  record: string;
  score: number;
}

export interface NextMatchupNote {
  week: number;
  opponent: Omit<OpponentNote, 'score'> | null;
  projectedScore: number;
  projectedOpponentScore: number;
  /**
   * 'lineup' sums per-player projections for the currently-set starters;
   * 'average' is the points-per-game fallback used when projections are
   * unavailable. Label these differently — they mean different things.
   */
  projectionSource: 'lineup' | 'average';
  /** Starters with no projection (bye or unprojected); they contribute 0. */
  unprojectedStarters: number;
  unprojectedOpponentStarters: number;
}

export interface TeamNotes {
  rosterId: number;
  ownerName: string;
  record: string;
  score: number;
  opponent: OpponentNote | null;
  nextMatchup: NextMatchupNote | null;
  topStarters: PlayerNote[];
  bottomStarters: PlayerNote[];
  topBench: PlayerNote | null;
  injuries: InjuryNote[];
  /** Rostered players whose NFL team was idle in the week being written up. */
  byesThisWeek: ByeNote[];
  /** Rostered players whose NFL team is idle the following week. */
  byesNextWeek: ByeNote[];
}

interface RosterTally {
  wins: number;
  losses: number;
  ties: number;
  points: number;
  games: number;
}

/** Record and scoring average for every roster through the given weeks. */
function tallyThroughWeek(weeklyMatchups: Matchup[][]): Map<number, RosterTally> {
  const tallies = new Map<number, RosterTally>();
  const tallyFor = (rosterId: number): RosterTally => {
    let tally = tallies.get(rosterId);
    if (!tally) {
      tally = { wins: 0, losses: 0, ties: 0, points: 0, games: 0 };
      tallies.set(rosterId, tally);
    }
    return tally;
  };

  for (const matchups of weeklyMatchups) {
    for (const [a, b] of matchupPairs(matchups)) {
      const tallyA = tallyFor(a.roster_id);
      const tallyB = tallyFor(b.roster_id);
      const pointsA = a.points ?? 0;
      const pointsB = b.points ?? 0;

      tallyA.points += pointsA;
      tallyB.points += pointsB;
      tallyA.games += 1;
      tallyB.games += 1;

      if (pointsA > pointsB) {
        tallyA.wins += 1;
        tallyB.losses += 1;
      } else if (pointsB > pointsA) {
        tallyB.wins += 1;
        tallyA.losses += 1;
      } else {
        tallyA.ties += 1;
        tallyB.ties += 1;
      }
    }
  }

  return tallies;
}

function formatRecord(tally: RosterTally | undefined): string {
  if (!tally) return '—';
  return tally.ties > 0
    ? `${tally.wins}-${tally.losses}-${tally.ties}`
    : `${tally.wins}-${tally.losses}`;
}

/** Fallback projection: the roster's season scoring average to date. */
function averageScore(tally: RosterTally | undefined): number {
  if (!tally || tally.games === 0) return 0;
  return tally.points / tally.games;
}

export async function buildWritersNotes(
  leagueId: string,
  week: number,
): Promise<TeamNotes[]> {
  const [league, rosters, users, weeklyMatchups, nextMatchups, players] = await Promise.all([
    getLeague(leagueId, { revalidate: 300 }),
    getLeagueRosters(leagueId),
    getLeagueUsers(leagueId),
    getMatchupsThroughWeek(leagueId, week),
    getLeagueMatchups(leagueId, week + 1).catch((): Matchup[] => []),
    getPlayers(),
  ]);

  const [projections, schedule] = await Promise.all([
    getWeeklyProjections(league.season, week + 1, league.scoring_settings),
    getSeasonSchedule(league.season),
  ]);

  const byesThisWeekTeams = byeTeams(schedule, week);
  const byesNextWeekTeams = byeTeams(schedule, week + 1);

  const matchups = weeklyMatchups[week - 1] ?? [];

  const userMap = new Map<string, string>();
  for (const u of users) {
    userMap.set(u.user_id, u.display_name);
  }

  const ownerMap = new Map<number, string>();
  for (const r of rosters) {
    ownerMap.set(r.roster_id, userMap.get(r.owner_id) ?? `Roster ${r.roster_id}`);
  }
  const ownerName = (rosterId: number) => ownerMap.get(rosterId) ?? `Roster ${rosterId}`;

  const tallies = tallyThroughWeek(weeklyMatchups);

  const opponentThisWeek = new Map<number, Matchup>();
  for (const [a, b] of matchupPairs(matchups)) {
    opponentThisWeek.set(a.roster_id, b);
    opponentThisWeek.set(b.roster_id, a);
  }

  const opponentNextWeek = new Map<number, number>();
  for (const [a, b] of matchupPairs(nextMatchups, { requireScores: false })) {
    opponentNextWeek.set(a.roster_id, b.roster_id);
    opponentNextWeek.set(b.roster_id, a.roster_id);
  }

  // Sleeper echoes the roster's current lineup for every future week, so these
  // are "the starters as they stand now" — they shift until kickoff.
  const nextStarters = new Map<number, string[]>();
  for (const m of nextMatchups) {
    nextStarters.set(m.roster_id, m.starters ?? []);
  }

  const useLineupProjection = projections.size > 0 && nextStarters.size > 0;

  /** Sum per-player projections for a roster's upcoming starters. */
  function lineupProjection(rosterId: number): { points: number; unprojected: number } {
    const starters = nextStarters.get(rosterId) ?? [];
    let points = 0;
    let unprojected = 0;
    for (const playerId of starters) {
      const projection = projections.get(playerId);
      if (projection) points += projection.points;
      else unprojected += 1;
    }
    return { points, unprojected };
  }

  function projectionFor(rosterId: number): { points: number; unprojected: number } {
    if (useLineupProjection) return lineupProjection(rosterId);
    return { points: averageScore(tallies.get(rosterId)), unprojected: 0 };
  }

  const results: TeamNotes[] = [];

  for (const matchup of matchups) {
    const starterSet = new Set(matchup.starters);
    const bench = matchup.players.filter((id) => !starterSet.has(id));
    const pp = matchup.players_points ?? {};

    const toNote = (id: string): PlayerNote => {
      const p = players[id];
      return {
        playerId: id,
        name: p?.full_name ?? id,
        position: p?.position ?? '?',
        points: pp[id] ?? 0,
      };
    };

    const starterNotes = matchup.starters.map(toNote);

    const filteredStarters = starterNotes.filter(
      (n) => (n.position !== 'K' && n.position !== 'DEF') || n.points <= 0,
    );

    const sortedDesc = [...filteredStarters].sort((a, b) => b.points - a.points);
    const topStarters = sortedDesc.slice(0, 4);
    const bottomStarters = sortedDesc.slice(-2);

    const benchNotes = bench.map(toNote).sort((a, b) => b.points - a.points);
    const topBench = benchNotes[0] ?? null;

    const injuries: InjuryNote[] = matchup.players
      .map((id) => {
        const p = players[id];
        if (!p || p.injury_status === null) return null;
        return {
          playerId: id,
          name: p.full_name ?? id,
          position: p.position ?? '?',
          status: p.injury_status,
        };
      })
      .filter((n): n is InjuryNote => n !== null);

    // A starter on bye is the headline (an unfilled slot scoring zero), so
    // starters lead each list; within a group, Sleeper's roster order stands.
    const byeNotes = (idleTeams: Set<string>, starterIds: Set<string>): ByeNote[] => {
      if (idleTeams.size === 0) return [];
      const notes = matchup.players
        .map((id) => {
          const p = players[id];
          const team = p?.team;
          if (!team || !idleTeams.has(team)) return null;
          return {
            playerId: id,
            name: p.full_name ?? id,
            position: p.position ?? '?',
            team,
            starter: starterIds.has(id),
          };
        })
        .filter((n): n is ByeNote => n !== null);
      return [...notes.filter((n) => n.starter), ...notes.filter((n) => !n.starter)];
    };

    const byesThisWeek = byeNotes(byesThisWeekTeams, starterSet);
    const byesNextWeek = byeNotes(
      byesNextWeekTeams,
      new Set(nextStarters.get(matchup.roster_id) ?? []),
    );

    const opponentMatchup = opponentThisWeek.get(matchup.roster_id);
    const opponent: OpponentNote | null = opponentMatchup
      ? {
          rosterId: opponentMatchup.roster_id,
          ownerName: ownerName(opponentMatchup.roster_id),
          record: formatRecord(tallies.get(opponentMatchup.roster_id)),
          score: opponentMatchup.points ?? 0,
        }
      : null;

    const nextOpponentId = opponentNextWeek.get(matchup.roster_id);
    const own = projectionFor(matchup.roster_id);
    const theirs =
      nextOpponentId === undefined ? { points: 0, unprojected: 0 } : projectionFor(nextOpponentId);
    const nextMatchup: NextMatchupNote | null =
      nextMatchups.length > 0
        ? {
            week: week + 1,
            opponent:
              nextOpponentId === undefined
                ? null
                : {
                    rosterId: nextOpponentId,
                    ownerName: ownerName(nextOpponentId),
                    record: formatRecord(tallies.get(nextOpponentId)),
                  },
            projectedScore: own.points,
            projectedOpponentScore: theirs.points,
            projectionSource: useLineupProjection ? 'lineup' : 'average',
            unprojectedStarters: own.unprojected,
            unprojectedOpponentStarters: theirs.unprojected,
          }
        : null;

    results.push({
      rosterId: matchup.roster_id,
      ownerName: ownerName(matchup.roster_id),
      record: formatRecord(tallies.get(matchup.roster_id)),
      score: matchup.points ?? 0,
      opponent,
      nextMatchup,
      topStarters,
      bottomStarters,
      topBench,
      injuries,
      byesThisWeek,
      byesNextWeek,
    });
  }

  return results.sort((a, b) => a.rosterId - b.rosterId);
}
