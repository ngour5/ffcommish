import {
  getLeague,
  getLeagueChain,
  getLeagueMatchups,
  getLeagueRosters,
  getLeagueUsers,
  getNFLState,
  getPlayers,
  type LeagueUser,
  type Matchup,
  type Roster,
  type SleeperPlayer,
} from './sleeper';

export type GameType = 'regular' | 'playoffs' | 'consolation';

export interface StarterLine {
  playerId: string;
  name: string;
  position: string;
  points: number;
}

export interface RivalryMatchup {
  season: string;
  week: number;
  gameType: GameType;
  aPoints: number;
  bPoints: number;
  aStarters: StarterLine[];
  bStarters: StarterLine[];
}

export interface RecordSummary {
  wins: number;
  losses: number;
  ties: number;
  aTotalPoints: number;
  bTotalPoints: number;
  aAvgPoints: number;
  bAvgPoints: number;
  games: number;
}

export interface RivalrySummary {
  overall: RecordSummary;
  byType: Partial<Record<GameType, RecordSummary>>;
}

export function pairHeadToHead(
  weekMatchups: Matchup[],
  rosterA: number,
  rosterB: number,
): Array<{ a: Matchup; b: Matchup }> {
  const byId = new Map<number, Matchup[]>();
  for (const row of weekMatchups) {
    if (!row.matchup_id) continue;
    const list = byId.get(row.matchup_id) ?? [];
    list.push(row);
    byId.set(row.matchup_id, list);
  }

  const results: Array<{ a: Matchup; b: Matchup }> = [];
  for (const group of byId.values()) {
    const a = group.find((r) => r.roster_id === rosterA);
    const b = group.find((r) => r.roster_id === rosterB);
    if (!a || !b) continue;
    results.push({ a, b });
  }
  return results;
}

export function buildPlayoffSeeds(regularSeasonWeeks: Matchup[][], playoffTeams: number): Set<number> {
  const wins = new Map<number, number>();
  const points = new Map<number, number>();

  for (const week of regularSeasonWeeks) {
    const byId = new Map<number, Matchup[]>();
    for (const row of week) {
      if (!row.matchup_id) continue;
      const list = byId.get(row.matchup_id) ?? [];
      list.push(row);
      byId.set(row.matchup_id, list);
    }
    for (const group of byId.values()) {
      if (group.length !== 2) continue;
      const [x, y] = group;
      points.set(x.roster_id, (points.get(x.roster_id) ?? 0) + x.points);
      points.set(y.roster_id, (points.get(y.roster_id) ?? 0) + y.points);
      if (x.points > y.points) wins.set(x.roster_id, (wins.get(x.roster_id) ?? 0) + 1);
      else if (y.points > x.points) wins.set(y.roster_id, (wins.get(y.roster_id) ?? 0) + 1);
      else {
        wins.set(x.roster_id, wins.get(x.roster_id) ?? 0);
        wins.set(y.roster_id, wins.get(y.roster_id) ?? 0);
      }
    }
  }

  const rosterIds = [...new Set([...wins.keys(), ...points.keys()])];
  rosterIds.sort((a, b) => {
    const winDiff = (wins.get(b) ?? 0) - (wins.get(a) ?? 0);
    if (winDiff !== 0) return winDiff;
    return (points.get(b) ?? 0) - (points.get(a) ?? 0);
  });

  return new Set(rosterIds.slice(0, playoffTeams));
}

export function classifyGameType(
  week: number,
  playoffWeekStart: number | undefined,
  seeds: Set<number>,
  rosterA: number,
  rosterB: number,
): GameType {
  if (playoffWeekStart === undefined || week < playoffWeekStart) return 'regular';
  if (seeds.has(rosterA) && seeds.has(rosterB)) return 'playoffs';
  return 'consolation';
}

function emptySummary(): RecordSummary {
  return {
    wins: 0,
    losses: 0,
    ties: 0,
    aTotalPoints: 0,
    bTotalPoints: 0,
    aAvgPoints: 0,
    bAvgPoints: 0,
    games: 0,
  };
}

function addGame(summary: RecordSummary, aPoints: number, bPoints: number): void {
  summary.games += 1;
  summary.aTotalPoints += aPoints;
  summary.bTotalPoints += bPoints;
  if (aPoints > bPoints) summary.wins += 1;
  else if (aPoints < bPoints) summary.losses += 1;
  else summary.ties += 1;
}

function finalize(summary: RecordSummary): RecordSummary {
  if (summary.games === 0) return summary;
  return {
    ...summary,
    aAvgPoints: summary.aTotalPoints / summary.games,
    bAvgPoints: summary.bTotalPoints / summary.games,
  };
}

export function summarizeMatchups(matchups: RivalryMatchup[]): RivalrySummary {
  const overall = emptySummary();
  const buckets: Record<GameType, RecordSummary> = {
    regular: emptySummary(),
    playoffs: emptySummary(),
    consolation: emptySummary(),
  };

  for (const game of matchups) {
    addGame(overall, game.aPoints, game.bPoints);
    addGame(buckets[game.gameType], game.aPoints, game.bPoints);
  }

  const byType: Partial<Record<GameType, RecordSummary>> = {};
  for (const type of ['regular', 'playoffs', 'consolation'] as GameType[]) {
    if (buckets[type].games === 0) continue;
    byType[type] = finalize(buckets[type]);
  }

  return { overall: finalize(overall), byType };
}

export function isIncompleteMatchup(
  aPoints: number,
  bPoints: number,
  week: number,
  season: string,
  nflSeason: string,
  displayWeek: number,
): boolean {
  if (season < nflSeason) return false;
  if (season > nflSeason) return true;
  if (week >= displayWeek) return aPoints === 0 && bPoints === 0;
  return false;
}

export interface RivalryMember {
  userId: string;
  displayName: string;
}

export interface RivalryResult {
  a: RivalryMember;
  b: RivalryMember;
  matchups: RivalryMatchup[];
  summary: RivalrySummary;
}

function rosterForUser(rosters: Roster[], userId: string): number | null {
  const match = rosters.find(
    (r) => r.owner_id === userId || (r.co_owners ?? []).includes(userId),
  );
  if (!match) return null;
  return match.roster_id;
}

function startersFor(
  matchup: Matchup,
  players: Record<string, SleeperPlayer>,
): StarterLine[] {
  const pp = matchup.players_points ?? {};
  return matchup.starters.map((playerId) => {
    const p = players[playerId];
    return {
      playerId,
      name: p?.full_name ?? playerId,
      position: p?.position ?? '?',
      points: pp[playerId] ?? 0,
    };
  });
}

export async function listRivalryMembers(rootLeagueId: string): Promise<RivalryMember[]> {
  const chain = await getLeagueChain(rootLeagueId, { revalidate: 300 });
  const byId = new Map<string, string>();

  for (const { leagueId } of [...chain].reverse()) {
    try {
      const [users, rosters] = await Promise.all([
        getLeagueUsers(leagueId, { revalidate: 300 }),
        getLeagueRosters(leagueId, { revalidate: 300 }),
      ]);
      const userMap = new Map(users.map((u) => [u.user_id, u]));
      for (const r of rosters) {
        const ids = [r.owner_id, ...(r.co_owners ?? [])];
        for (const id of ids) {
          if (byId.has(id)) continue;
          const u: LeagueUser | undefined = userMap.get(id);
          byId.set(id, u?.display_name ?? id);
        }
      }
    } catch {
      continue;
    }
  }

  return [...byId.entries()]
    .map(([userId, displayName]) => ({ userId, displayName }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

const MAX_WEEK = 18;

export async function computeRivalry(
  rootLeagueId: string,
  userA: string,
  userB: string,
): Promise<RivalryResult | null> {
  if (!userA || !userB || userA === userB) return null;

  const [chain, players, nflState] = await Promise.all([
    getLeagueChain(rootLeagueId, { revalidate: 300 }),
    getPlayers(),
    getNFLState(),
  ]);

  let aName: string | null = null;
  let bName: string | null = null;

  const allMatchups: RivalryMatchup[] = [];

  for (const { season, leagueId } of [...chain].reverse()) {
    try {
      const [league, rosters, users] = await Promise.all([
        getLeague(leagueId, { revalidate: 300 }),
        getLeagueRosters(leagueId, { revalidate: 300 }),
        getLeagueUsers(leagueId, { revalidate: 300 }),
      ]);
      const userMap = new Map(users.map((u) => [u.user_id, u.display_name]));
      if (!aName) aName = userMap.get(userA) ?? null;
      if (!bName) bName = userMap.get(userB) ?? null;

      const rosterA = rosterForUser(rosters, userA);
      const rosterB = rosterForUser(rosters, userB);
      if (rosterA === null || rosterB === null) continue;

      const playoffStart = league.settings?.playoff_week_start;
      const playoffTeams = league.settings?.playoff_teams ?? 0;

      const weekFetches = Array.from({ length: MAX_WEEK }, (_, i) =>
        getLeagueMatchups(leagueId, i + 1, { revalidate: 300 })
          .then((rows) => rows)
          .catch(() => [] as Matchup[]),
      );
      const weeks = await Promise.all(weekFetches);

      const regularWeeks =
        playoffStart !== undefined ? weeks.slice(0, Math.max(playoffStart - 1, 0)) : weeks;
      const seeds =
        playoffStart !== undefined && playoffTeams > 0
          ? buildPlayoffSeeds(regularWeeks, playoffTeams)
          : new Set<number>();

      for (let i = 0; i < weeks.length; i++) {
        const week = i + 1;
        const rows = weeks[i];
        if (rows.length === 0) continue;
        const pairs = pairHeadToHead(rows, rosterA, rosterB);
        for (const { a, b } of pairs) {
          if (
            isIncompleteMatchup(
              a.points,
              b.points,
              week,
              season,
              nflState.season,
              nflState.display_week,
            )
          ) {
            continue;
          }
          allMatchups.push({
            season,
            week,
            gameType: classifyGameType(week, playoffStart, seeds, rosterA, rosterB),
            aPoints: a.points,
            bPoints: b.points,
            aStarters: startersFor(a, players),
            bStarters: startersFor(b, players),
          });
        }
      }
    } catch {
      continue;
    }
  }

  allMatchups.sort((x, y) => {
    if (x.season !== y.season) return y.season.localeCompare(x.season);
    return y.week - x.week;
  });

  return {
    a: { userId: userA, displayName: aName ?? userA },
    b: { userId: userB, displayName: bName ?? userB },
    matchups: allMatchups,
    summary: summarizeMatchups(allMatchups),
  };
}
