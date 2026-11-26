/**
 * Week-by-week season math for the Season Graph page.
 *
 * Pure and dependency-free so the client component can import it: the server
 * sends the compact `SeasonGraphData` grid (see `lib/season-graph.ts`) and the
 * browser derives every series from it, which keeps the page payload small.
 *
 * Everything is indexed by team position in `SeasonGraphData.teams` and by
 * zero-based week index (index 0 = week 1). Cumulative series hold the value
 * *through* that week.
 */

export interface SeasonGraphTeam {
  rosterId: number;
  name: string;
  owners: string[];
  /** 1-based Sleeper division, or null when the league has no divisions. */
  division: number | null;
}

export interface SeasonGraphData {
  leagueName: string;
  season: string;
  /** Weeks in the regular season (playoff start week − 1). */
  regularWeeks: number;
  /** Weeks with final scores, 0..regularWeeks. */
  completedWeeks: number;
  playoffTeams: number;
  /** True when every team also plays the weekly league median. */
  medianGame: boolean;
  divisionNames: Record<number, string>;
  teams: SeasonGraphTeam[];
  /** [week][team] points, for completed weeks only. */
  scores: number[][];
  /** [week][team] → opponent team index (null on a bye), for every regular-season week. */
  opponents: (number | null)[][];
  /** Team index of the signed-in viewer, when they own a team in this league. */
  viewer: number | null;
}

export type GameResult = 'W' | 'L' | 'T';

export interface SeasonStats {
  teamCount: number;
  weeks: number;
  /** [team][week] head-to-head result, null on a bye. */
  results: (GameResult | null)[][];
  /** [team][week] cumulative record, including median games when the league plays them. */
  wins: number[][];
  losses: number[][];
  ties: number[][];
  /** [team][week] wins + ties / 2 — what standings sort on. */
  winValue: number[][];
  /** [team][week] head-to-head wins + ties / 2, excluding median games. */
  h2hWinValue: number[][];
  /** [team][week] cumulative points scored and allowed. */
  pointsFor: number[][];
  pointsAgainst: number[][];
  /** [team][week] cumulative all-play wins: every team you outscored that week (ties count half). */
  allPlayWins: number[][];
  /** [week] league-average cumulative points for. */
  averagePointsFor: number[];
  /** [week] median and mean single-week score. */
  weeklyMedian: number[];
  weeklyAverage: number[];
  /** [team][week] playoff seed, 1-based. */
  seed: number[][];
  /** [week] team indices in seed order. */
  seedOrder: number[][];
  /** [week] teams leading their division. */
  divisionLeaders: Set<number>[];
  /** [week] win value of the last playoff seed. */
  bubble: number[];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function compare(a: number, b: number): GameResult {
  return a > b ? 'W' : a < b ? 'L' : 'T';
}

/**
 * Seed order for one week, mirroring Sleeper: division leaders take the top
 * seeds, then everyone else; within each group sort by win value, then
 * points for.
 */
function seedWeek(
  teams: SeasonGraphTeam[],
  winValue: number[][],
  pointsFor: number[][],
  week: number,
): { order: number[]; leaders: Set<number> } {
  const byRecord = teams
    .map((_, t) => t)
    .sort((a, b) => winValue[b][week] - winValue[a][week] || pointsFor[b][week] - pointsFor[a][week]);

  const divisions = new Set(teams.map((t) => t.division).filter((d): d is number => d !== null));
  const leaders = new Set<number>();
  if (divisions.size > 1) {
    for (const division of divisions) {
      const leader = byRecord.find((t) => teams[t].division === division);
      if (leader !== undefined) leaders.add(leader);
    }
  }

  return {
    order: [...byRecord.filter((t) => leaders.has(t)), ...byRecord.filter((t) => !leaders.has(t))],
    leaders,
  };
}

export function deriveSeasonStats(data: SeasonGraphData): SeasonStats {
  const teamCount = data.teams.length;
  const weeks = data.completedWeeks;
  const grid = () => data.teams.map(() => new Array<number>(weeks).fill(0));

  const results: (GameResult | null)[][] = data.teams.map(() => new Array(weeks).fill(null));
  const wins = grid(), losses = grid(), ties = grid();
  const winValue = grid(), h2hWinValue = grid();
  const pointsFor = grid(), pointsAgainst = grid(), allPlayWins = grid();
  const weeklyMedian: number[] = [], weeklyAverage: number[] = [], averagePointsFor: number[] = [];

  for (let week = 0; week < weeks; week++) {
    const scores = data.scores[week];
    weeklyMedian[week] = median(scores);
    weeklyAverage[week] = scores.reduce((sum, s) => sum + s, 0) / Math.max(teamCount, 1);

    for (let t = 0; t < teamCount; t++) {
      const prev = (series: number[][]) => (week > 0 ? series[t][week - 1] : 0);
      const score = scores[t];
      const opponent = data.opponents[week]?.[t] ?? null;

      let w = 0, l = 0, tie = 0, h2h = 0;
      const tally = (result: GameResult) => {
        if (result === 'W') w++;
        else if (result === 'L') l++;
        else tie++;
      };

      if (opponent !== null) {
        const result = compare(score, scores[opponent]);
        results[t][week] = result;
        tally(result);
        h2h = result === 'W' ? 1 : result === 'T' ? 0.5 : 0;
      }
      if (data.medianGame) tally(compare(score, weeklyMedian[week]));

      let allPlay = 0;
      for (let other = 0; other < teamCount; other++) {
        if (other === t) continue;
        if (scores[other] < score) allPlay += 1;
        else if (scores[other] === score) allPlay += 0.5;
      }

      wins[t][week] = prev(wins) + w;
      losses[t][week] = prev(losses) + l;
      ties[t][week] = prev(ties) + tie;
      winValue[t][week] = wins[t][week] + ties[t][week] / 2;
      h2hWinValue[t][week] = prev(h2hWinValue) + h2h;
      pointsFor[t][week] = prev(pointsFor) + score;
      pointsAgainst[t][week] = prev(pointsAgainst) + (opponent !== null ? scores[opponent] : 0);
      allPlayWins[t][week] = prev(allPlayWins) + allPlay;
    }

    averagePointsFor[week] =
      pointsFor.reduce((sum, series) => sum + series[week], 0) / Math.max(teamCount, 1);
  }

  const seed = grid();
  const seedOrder: number[][] = [];
  const divisionLeaders: Set<number>[] = [];
  const bubble: number[] = [];
  const lastPlayoffSeed = Math.min(Math.max(data.playoffTeams, 1), teamCount) - 1;

  for (let week = 0; week < weeks; week++) {
    const { order, leaders } = seedWeek(data.teams, winValue, pointsFor, week);
    seedOrder[week] = order;
    divisionLeaders[week] = leaders;
    order.forEach((t, i) => (seed[t][week] = i + 1));
    bubble[week] = teamCount > 0 ? winValue[order[lastPlayoffSeed]][week] : 0;
  }

  return {
    teamCount,
    weeks,
    results,
    wins,
    losses,
    ties,
    winValue,
    h2hWinValue,
    pointsFor,
    pointsAgainst,
    allPlayWins,
    averagePointsFor,
    weeklyMedian,
    weeklyAverage,
    seed,
    seedOrder,
    divisionLeaders,
    bubble,
  };
}

/** "7-4" or "7-3-1" through the given week. */
export function recordThrough(stats: SeasonStats, team: number, week: number): string {
  const w = stats.wins[team][week], l = stats.losses[team][week], t = stats.ties[team][week];
  return `${w}-${l}${t ? `-${t}` : ''}`;
}

/** 1-based rank of `team` in a cumulative series at `week`, highest value first. */
export function rankThrough(series: number[][], team: number, week: number): number {
  const value = series[team][week];
  return 1 + series.filter((s, other) => other !== team && s[week] > value).length;
}

/** Trailing run of identical head-to-head results through `week`; byes are skipped, a tie ends it. */
export function streakThrough(
  stats: SeasonStats,
  team: number,
  week: number,
): { result: 'W' | 'L'; length: number } | null {
  const played = stats.results[team].slice(0, week + 1).filter((r): r is GameResult => r !== null);
  const latest = played.at(-1);
  if (!latest || latest === 'T') return null;
  let length = 0;
  for (let i = played.length - 1; i >= 0 && played[i] === latest; i--) length++;
  return { result: latest, length };
}
