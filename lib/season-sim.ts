import type { BracketGame, League, LeagueUser, Matchup, Roster } from './sleeper';

// Monte Carlo season simulator. Each team's weekly score is drawn from a normal distribution
// centred on its season average shrunk toward the league average; the remaining schedule is
// played out, seeds are set with Sleeper's rules, and the playoff bracket is walked to a
// final placement. Everything here is pure so the client can re-run it as inputs change.

export interface SimTeam {
  rosterId: number;
  teamName: string;
  ownerName: string;
  division: number | null;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  scores: number[];
}

export interface DecidedPlayoffGame {
  round: number;
  winner: number;
  loser: number;
}

export interface SeasonSimInput {
  teams: SimTeam[];
  regularSeasonWeeks: number;
  completedRegularWeeks: number;
  remainingWeeks: Array<Array<[number, number]>>;
  medianMatch: boolean;
  playoffTeams: number;
  reseed: boolean;
  weeksPerRound: number[];
  decidedPlayoffGames: DecidedPlayoffGame[];
}

export interface SimParams {
  simulations: number;
  stdDev: number;
  shrinkWeeks: number;
  seed: number;
}

export interface TeamOdds {
  rosterId: number;
  expectedScore: number;
  projectedWins: number;
  playoffOdds: number;
  byeOdds: number;
  topSeedOdds: number;
  mostPointsOdds: number;
  placeOdds: number[];
}

export interface PayoutStructure {
  places: number[];
  topSeed: number;
  mostPoints: number;
}

const FALLBACK_MEAN = 100;
const FALLBACK_STD_DEV = 25;

export function pairsForWeek(week: Matchup[]): Array<[number, number]> {
  const byMatchup = new Map<number, number[]>();
  for (const row of week) {
    if (!row.matchup_id) continue;
    const list = byMatchup.get(row.matchup_id) ?? [];
    list.push(row.roster_id);
    byMatchup.set(row.matchup_id, list);
  }
  return [...byMatchup.values()]
    .filter((ids) => ids.length === 2)
    .map(([a, b]) => [a, b]);
}

// Sleeper's median game: every team also plays the league median that week.
function medianOf(values: ArrayLike<number>): number {
  const sorted = Array.from(values).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function bracketSize(playoffTeams: number): number {
  let size = 1;
  while (size < playoffTeams) size *= 2;
  return size;
}

// Standard bracket order (1 v 8, 4 v 5, 3 v 6, 2 v 7 for eight slots), which is how Sleeper
// lays out its winners bracket: the top seeds take the byes and meet the lowest survivors.
export function standardBracketOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, next - seed]);
  }
  return order;
}

export function weeksPerRoundFor(playoffTeams: number, roundType: number | undefined): number[] {
  const rounds = Math.max(Math.log2(bracketSize(playoffTeams)), 1);
  return Array.from({ length: rounds }, (_, index) => {
    if (roundType === 2) return 2;
    if (roundType === 1 && index === rounds - 1) return 2;
    return 1;
  });
}

// Seeds are returned as team indices, best first. Division winners take the top seeds (as
// Sleeper does), then everyone else by win total (ties count half) with points for as the
// tiebreaker.
export function seedTeams(
  winScore: ArrayLike<number>,
  pointsFor: ArrayLike<number>,
  divisions: Array<number | null>,
): number[] {
  const compare = (a: number, b: number) => (winScore[b] - winScore[a]) || (pointsFor[b] - pointsFor[a]);
  const all = Array.from({ length: divisions.length }, (_, index) => index).sort(compare);

  const divisionWinners: number[] = [];
  const seenDivisions = new Set<number>();
  for (const index of all) {
    const division = divisions[index];
    if (division === null || seenDivisions.has(division)) continue;
    seenDivisions.add(division);
    divisionWinners.push(index);
  }
  if (divisionWinners.length < 2) return all;

  const winnerSet = new Set(divisionWinners);
  return [...divisionWinners, ...all.filter((index) => !winnerSet.has(index))];
}

// Walks a winners bracket and returns the finishing order it decides: champion, runner-up,
// the third-place game, and the fifth-place game when round one has exactly two losers
// (Sleeper's six-team format).
export function playBracket(
  seeds: number[],
  reseed: boolean,
  play: (a: number, b: number, round: number) => number,
): number[] {
  if (seeds.length === 0) return [];
  if (seeds.length === 1) return [seeds[0]];

  const size = bracketSize(seeds.length);
  let slots: Array<number | null> = standardBracketOrder(size).map((seed) => (seed <= seeds.length ? seed - 1 : null));
  let round = 1;
  let finalPlaces: number[] = [];
  let thirdPlaces: number[] = [];
  let fifthPlaces: number[] = [];

  while (slots.length > 1) {
    if (reseed && round > 1) {
      const alive = (slots.filter((slot) => slot !== null) as number[]).sort((a, b) => a - b);
      slots = [];
      for (let i = 0; i < alive.length / 2; i++) slots.push(alive[i], alive[alive.length - 1 - i]);
    }

    const next: Array<number | null> = [];
    const losers: number[] = [];
    for (let i = 0; i < slots.length; i += 2) {
      const a = slots[i];
      const b = slots[i + 1];
      if (a === null || b === null) {
        next.push(a ?? b);
        continue;
      }
      const winner = play(seeds[a], seeds[b], round) === seeds[a] ? a : b;
      next.push(winner);
      losers.push(winner === a ? b : a);
    }

    if (slots.length === 2) {
      finalPlaces = [next[0] as number, losers[0]];
    } else if (slots.length === 4) {
      thirdPlaces = losers.length === 2 ? playPlacementGame(losers, round + 1) : losers;
    } else if (round === 1 && losers.length === 2) {
      fifthPlaces = playPlacementGame(losers, round + 1);
    }

    slots = next;
    round++;
  }

  function playPlacementGame([a, b]: number[], gameRound: number): number[] {
    return play(seeds[a], seeds[b], gameRound) === seeds[a] ? [a, b] : [b, a];
  }

  return [...finalPlaces, ...thirdPlaces, ...fifthPlaces].map((index) => seeds[index]);
}

export function placesDecided(input: Pick<SeasonSimInput, 'playoffTeams' | 'reseed'>): number {
  const seeds = Array.from({ length: Math.max(input.playoffTeams, 1) }, (_, index) => index);
  return playBracket(seeds, input.reseed, (a) => a).length;
}

export function leagueAverage(teams: SimTeam[]): number {
  const scores = teams.flatMap((team) => team.scores);
  return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : FALLBACK_MEAN;
}

export function expectedScores(teams: SimTeam[], shrinkWeeks: number): number[] {
  const mean = leagueAverage(teams);
  return teams.map((team) => {
    const total = team.scores.reduce((sum, score) => sum + score, 0);
    return (total + shrinkWeeks * mean) / (team.scores.length + shrinkWeeks);
  });
}

// Pooled within-team standard deviation: how much a team's score swings week to week around
// its own average, which is the noise the simulation draws from.
export function pooledStdDev(teams: SimTeam[]): number {
  let squares = 0;
  let degrees = 0;
  for (const team of teams) {
    if (team.scores.length < 2) continue;
    const average = team.scores.reduce((sum, score) => sum + score, 0) / team.scores.length;
    for (const score of team.scores) squares += (score - average) ** 2;
    degrees += team.scores.length - 1;
  }
  return degrees > 0 ? Math.sqrt(squares / degrees) : FALLBACK_STD_DEV;
}

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createNormal(random: () => number): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const value = spare;
      spare = null;
      return value;
    }
    const u = 1 - random();
    const v = random();
    const radius = Math.sqrt(-2 * Math.log(u));
    spare = radius * Math.sin(2 * Math.PI * v);
    return radius * Math.cos(2 * Math.PI * v);
  };
}

export function simulateSeason(input: SeasonSimInput, params: SimParams): TeamOdds[] {
  const { teams } = input;
  const count = teams.length;
  if (count === 0) return [];
  const indexById = new Map(teams.map((team, index) => [team.rosterId, index]));
  const means = expectedScores(teams, params.shrinkWeeks);
  const divisions = teams.map((team) => team.division);
  const normal = createNormal(createRandom(params.seed));
  const draw = (index: number) => means[index] + params.stdDev * normal();

  const remainingWeeks = input.remainingWeeks.map((pairs) =>
    pairs.map(([a, b]) => [indexById.get(a), indexById.get(b)])
      .filter((pair): pair is [number, number] => pair[0] !== undefined && pair[1] !== undefined),
  );
  const decided = new Map<string, number>();
  for (const game of input.decidedPlayoffGames) {
    const winner = indexById.get(game.winner);
    const loser = indexById.get(game.loser);
    if (winner === undefined || loser === undefined) continue;
    decided.set(gameKey(game.round, winner, loser), winner);
  }

  const playoffTeams = Math.min(input.playoffTeams, count);
  const byes = bracketSize(playoffTeams) - playoffTeams;
  const places = placesDecided({ playoffTeams, reseed: input.reseed });
  const placeCounts = Array.from({ length: count }, () => new Array<number>(places).fill(0));
  const playoffCounts = new Array<number>(count).fill(0);
  const byeCounts = new Array<number>(count).fill(0);
  const topSeedCounts = new Array<number>(count).fill(0);
  const mostPointsCounts = new Array<number>(count).fill(0);
  const winTotals = new Array<number>(count).fill(0);

  const play = (a: number, b: number, round: number) => {
    const known = decided.get(gameKey(round, a, b));
    if (known !== undefined) return known;
    const weeks = input.weeksPerRound[Math.min(round, input.weeksPerRound.length) - 1] ?? 1;
    let scoreA = 0;
    let scoreB = 0;
    for (let week = 0; week < weeks; week++) {
      scoreA += draw(a);
      scoreB += draw(b);
    }
    return scoreA >= scoreB ? a : b;
  };

  const winScore = new Float64Array(count);
  const pointsFor = new Float64Array(count);
  const weekScores = new Float64Array(count);

  for (let run = 0; run < params.simulations; run++) {
    teams.forEach((team, index) => {
      winScore[index] = team.wins + team.ties / 2;
      pointsFor[index] = team.pointsFor;
    });

    for (const pairs of remainingWeeks) {
      for (let index = 0; index < count; index++) {
        weekScores[index] = draw(index);
        pointsFor[index] += weekScores[index];
      }
      for (const [a, b] of pairs) {
        if (weekScores[a] === weekScores[b]) {
          winScore[a] += 0.5;
          winScore[b] += 0.5;
        } else {
          winScore[weekScores[a] > weekScores[b] ? a : b] += 1;
        }
      }
      if (input.medianMatch) {
        const median = medianOf(weekScores);
        for (let index = 0; index < count; index++) {
          if (weekScores[index] > median) winScore[index] += 1;
        }
      }
    }

    const seeds = seedTeams(winScore, pointsFor, divisions);
    topSeedCounts[seeds[0]]++;
    seeds.slice(0, playoffTeams).forEach((index, seed) => {
      playoffCounts[index]++;
      if (seed < byes) byeCounts[index]++;
    });

    let leader = 0;
    for (let index = 0; index < count; index++) {
      winTotals[index] += winScore[index];
      if (pointsFor[index] > pointsFor[leader]) leader = index;
    }
    mostPointsCounts[leader]++;

    playBracket(seeds.slice(0, playoffTeams), input.reseed, play)
      .forEach((index, place) => placeCounts[index][place]++);
  }

  const runs = Math.max(params.simulations, 1);
  return teams.map((team, index) => ({
    rosterId: team.rosterId,
    expectedScore: means[index],
    projectedWins: winTotals[index] / runs,
    playoffOdds: playoffCounts[index] / runs,
    byeOdds: byeCounts[index] / runs,
    topSeedOdds: topSeedCounts[index] / runs,
    mostPointsOdds: mostPointsCounts[index] / runs,
    placeOdds: placeCounts[index].map((placeCount) => placeCount / runs),
  }));
}

function gameKey(round: number, a: number, b: number): string {
  return `${round}:${Math.min(a, b)}-${Math.max(a, b)}`;
}

export function expectedPayout(odds: TeamOdds, payouts: PayoutStructure): number {
  const placeValue = odds.placeOdds.reduce(
    (sum, probability, place) => sum + probability * (payouts.places[place] ?? 0),
    0,
  );
  return placeValue + odds.topSeedOdds * payouts.topSeed + odds.mostPointsOdds * payouts.mostPoints;
}

export function buildSeasonSimInput({
  league,
  rosters,
  users,
  regularSeasonMatchups,
  completedWeeks,
  winnersBracket,
}: {
  league: League;
  rosters: Roster[];
  users: LeagueUser[];
  regularSeasonMatchups: Matchup[][];
  completedWeeks: number;
  winnersBracket: BracketGame[];
}): SeasonSimInput {
  const settings = league.settings ?? {};
  const regularSeasonWeeks = regularSeasonMatchups.length;
  const completedRegularWeeks = Math.min(completedWeeks, regularSeasonWeeks);
  const medianMatch = settings.league_average_match === 1;
  const userById = new Map(users.map((user) => [user.user_id, user]));

  const teams: SimTeam[] = rosters.map((roster) => {
    const user = userById.get(roster.owner_id);
    return {
      rosterId: roster.roster_id,
      teamName: user?.metadata?.team_name || user?.display_name || `Team ${roster.roster_id}`,
      ownerName: user?.display_name ?? `Team ${roster.roster_id}`,
      division: settings.divisions && roster.settings.division ? roster.settings.division : null,
      wins: 0,
      losses: 0,
      ties: 0,
      pointsFor: 0,
      scores: [],
    };
  });
  const teamById = new Map(teams.map((team) => [team.rosterId, team]));

  const record = (team: SimTeam | undefined, result: number) => {
    if (!team) return;
    if (result > 0) team.wins++;
    else if (result < 0) team.losses++;
    else team.ties++;
  };

  for (const week of regularSeasonMatchups.slice(0, completedRegularWeeks)) {
    const pointsById = new Map(week.map((row) => [row.roster_id, row.points]));
    for (const row of week) {
      const team = teamById.get(row.roster_id);
      if (!team) continue;
      team.scores.push(row.points);
      team.pointsFor += row.points;
    }
    for (const [a, b] of pairsForWeek(week)) {
      const diff = (pointsById.get(a) ?? 0) - (pointsById.get(b) ?? 0);
      record(teamById.get(a), diff);
      record(teamById.get(b), -diff);
    }
    if (medianMatch && week.length > 0) {
      const median = medianOf(week.map((row) => row.points));
      for (const row of week) record(teamById.get(row.roster_id), row.points - median);
    }
  }

  const playoffTeams = Math.min(settings.playoff_teams ?? 6, teams.length);

  return {
    teams,
    regularSeasonWeeks,
    completedRegularWeeks,
    remainingWeeks: regularSeasonMatchups.slice(completedRegularWeeks).map(pairsForWeek),
    medianMatch,
    playoffTeams,
    reseed: settings.playoff_seed_type === 1,
    weeksPerRound: weeksPerRoundFor(playoffTeams, settings.playoff_round_type),
    decidedPlayoffGames: winnersBracket.flatMap((game) =>
      typeof game.w === 'number' && typeof game.l === 'number'
        ? [{ round: game.r, winner: game.w, loser: game.l }]
        : [],
    ),
  };
}
