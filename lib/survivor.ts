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
  const rawWeek = nflState.week;
  const isPastSeason = leagueSeason !== undefined && leagueSeason < nflState.season;
  // Pre-season: current season but week 0 — season hasn't started yet
  const isPreseason = !isPastSeason && rawWeek === 0;
  const currentWeek = isPastSeason
    ? SURVIVOR_FINAL_WEEK + 1
    : Math.min(rawWeek === 0 ? 1 : rawWeek, SURVIVOR_FINAL_WEEK);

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

  if (isPreseason) {
    return {
      remaining: [...remaining].map((id) => ({ rosterId: id, teamName: teamName.get(id) ?? `Team ${id}`, ownerName: ownerName.get(id) ?? `Team ${id}` })),
      eliminated: [],
      lowestThisWeek: null,
      secondLowestThisWeek: null,
      winner: null,
      currentWeek: 1,
      isComplete: false,
    };
  }

  const completedWeeks = Math.min(currentWeek - 1, totalTeams - 1);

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

  let currentMatchups: Matchup[];
  if (useMock) {
    currentMatchups = mockMatchups[currentWeek] ?? [];
  } else {
    currentMatchups = await getLeagueMatchups(leagueId, currentWeek);
  }

  const remainingScores = currentMatchups
    .filter((m) => remaining.has(m.roster_id))
    .sort((a, b) => a.points - b.points);

  const lowestThisWeek: DangerTeam | null = remainingScores[0]
    ? {
        rosterId: remainingScores[0].roster_id,
        teamName: teamName.get(remainingScores[0].roster_id) ?? `Team ${remainingScores[0].roster_id}`,
        ownerName: ownerName.get(remainingScores[0].roster_id) ?? `Team ${remainingScores[0].roster_id}`,
        score: remainingScores[0].points,
      }
    : null;

  const secondLowestThisWeek: DangerTeam | null = remainingScores[1]
    ? {
        rosterId: remainingScores[1].roster_id,
        teamName: teamName.get(remainingScores[1].roster_id) ?? `Team ${remainingScores[1].roster_id}`,
        ownerName: ownerName.get(remainingScores[1].roster_id) ?? `Team ${remainingScores[1].roster_id}`,
        score: remainingScores[1].points,
      }
    : null;

  const remainingList = [...remaining].map((id) => ({ rosterId: id, teamName: teamName.get(id) ?? `Team ${id}`, ownerName: ownerName.get(id) ?? `Team ${id}` }));

  return {
    remaining: remainingList,
    eliminated,
    lowestThisWeek,
    secondLowestThisWeek,
    winner: null,
    currentWeek,
    isComplete: false,
  };
}
