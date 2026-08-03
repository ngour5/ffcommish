import { getLeagueRosters, getLeagueUsers, getLeagueMatchups, getNFLState } from './sleeper';
import { mockRosters, mockUsers, mockMatchups, mockNFLState } from './mock-data';
import { SURVIVOR_FINAL_WEEK } from './config';
import type { Matchup } from './sleeper';

export interface EliminatedTeam {
  rosterId: number;
  teamName: string;
  ownerName: string;
  week: number;
  score: number;
}

export interface DangerTeam {
  rosterId: number;
  teamName: string;
  ownerName: string;
  score: number;
}

export interface SurvivorState {
  remaining: Array<{ rosterId: number; teamName: string; ownerName: string }>;
  eliminated: EliminatedTeam[];
  lowestThisWeek: DangerTeam | null;
  secondLowestThisWeek: DangerTeam | null;
  winner: { rosterId: number; teamName: string; ownerName: string } | null;
  currentWeek: number;
  isComplete: boolean;
}

export async function computeSurvivorState(
  leagueId: string,
  totalTeams: number,
  useMock: boolean,
  leagueSeason?: string,
): Promise<SurvivorState> {
  const nflState = useMock ? mockNFLState : await getNFLState();
  // display_week only advances once the prior week's scoring is finalized (Tuesday morning),
  // so weeks 1..display_week-1 are the ones with locked-in scores. display_week itself is
  // in-progress or upcoming — we intentionally do not surface partial scores from it.
  const displayWeek = nflState.display_week;
  const isPastSeason = leagueSeason !== undefined && leagueSeason < nflState.season;
  const completedWeeks = isPastSeason
    ? Math.min(SURVIVOR_FINAL_WEEK, totalTeams - 1)
    : Math.min(Math.max(displayWeek - 1, 0), SURVIVOR_FINAL_WEEK, totalTeams - 1);
  const currentWeek = isPastSeason
    ? SURVIVOR_FINAL_WEEK + 1
    : Math.min(Math.max(displayWeek, 1), SURVIVOR_FINAL_WEEK + 1);

  const [rosters, users] = await Promise.all([
    useMock ? Promise.resolve(mockRosters) : getLeagueRosters(leagueId),
    useMock ? Promise.resolve(mockUsers) : getLeagueUsers(leagueId),
  ]);

  const userById = new Map(users.map((u) => [u.user_id, u]));
  const ownerName = new Map(
    rosters.map((r) => [r.roster_id, userById.get(r.owner_id)?.display_name ?? `Team ${r.roster_id}`]),
  );
  const teamName = new Map(
    rosters.map((r) => {
      const u = userById.get(r.owner_id);
      return [r.roster_id, u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`];
    }),
  );

  const remaining = new Set(rosters.map((r) => r.roster_id));
  const eliminated: EliminatedTeam[] = [];

  let allHistoricalMatchups: Matchup[][] = [];
  if (completedWeeks > 0) {
    if (useMock) {
      allHistoricalMatchups = Array.from({ length: completedWeeks }, (_, i) => mockMatchups[i + 1] ?? []);
    } else {
      allHistoricalMatchups = await Promise.all(
        Array.from({ length: completedWeeks }, (_, i) => getLeagueMatchups(leagueId, i + 1)),
      );
    }
  }

  for (let i = 0; i < completedWeeks; i++) {
    const week = i + 1;
    const matchups = allHistoricalMatchups[i];

    let lowestScore = Infinity;
    let lowestRosterId = -1;

    for (const m of matchups) {
      if (!remaining.has(m.roster_id)) continue;
      if (m.points < lowestScore) {
        lowestScore = m.points;
        lowestRosterId = m.roster_id;
      }
    }

    if (lowestRosterId !== -1) {
      remaining.delete(lowestRosterId);
      eliminated.push({
        rosterId: lowestRosterId,
        teamName: teamName.get(lowestRosterId) ?? `Team ${lowestRosterId}`,
        ownerName: ownerName.get(lowestRosterId) ?? `Team ${lowestRosterId}`,
        week,
        score: lowestScore,
      });
    }
  }

  if (remaining.size === 1 || currentWeek > totalTeams) {
    const [winnerId] = remaining;
    return {
      remaining: [...remaining].map((id) => ({ rosterId: id, teamName: teamName.get(id) ?? `Team ${id}`, ownerName: ownerName.get(id) ?? `Team ${id}` })),
      eliminated,
      lowestThisWeek: null,
      secondLowestThisWeek: null,
      winner: { rosterId: winnerId, teamName: teamName.get(winnerId) ?? `Team ${winnerId}`, ownerName: ownerName.get(winnerId) ?? `Team ${winnerId}` },
      currentWeek,
      isComplete: true,
    };
  }

  const remainingList = [...remaining].map((id) => ({ rosterId: id, teamName: teamName.get(id) ?? `Team ${id}`, ownerName: ownerName.get(id) ?? `Team ${id}` }));

  return {
    remaining: remainingList,
    eliminated,
    lowestThisWeek: null,
    secondLowestThisWeek: null,
    winner: null,
    currentWeek,
    isComplete: false,
  };
}
