import { describe, expect, it } from 'vitest';
import {
  buildSeasonSimInput,
  expectedPayout,
  placesDecided,
  playBracket,
  seedTeams,
  simulateSeason,
  standardBracketOrder,
  weeksPerRoundFor,
  type SeasonSimInput,
} from './season-sim';
import type { League, Matchup, Roster } from './sleeper';

function m(rosterId: number, matchupId: number, points: number): Matchup {
  return { roster_id: rosterId, matchup_id: matchupId, points, players: [], starters: [], players_points: {} };
}

function roster(rosterId: number, division?: number): Roster {
  return {
    roster_id: rosterId,
    owner_id: `user-${rosterId}`,
    co_owners: null,
    settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0, division },
  };
}

function league(settings: League['settings']): League {
  return {
    league_id: 'L',
    name: 'Test',
    season: '2026',
    total_rosters: 4,
    status: 'in_season',
    commissioner_id: 'user-1',
    avatar: null,
    previous_league_id: null,
    settings,
  };
}

// The higher seed (lower team index in these tests) always wins.
const favorite = (a: number, b: number) => Math.min(a, b);

describe('standardBracketOrder', () => {
  it('lays out eight slots like Sleeper', () => {
    expect(standardBracketOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });
});

describe('playBracket', () => {
  it('gives the top two seeds byes in a six-team bracket and plays 3rd and 5th place games', () => {
    const games: Array<[number, number, number]> = [];
    const places = playBracket([10, 11, 12, 13, 14, 15], false, (a, b, round) => {
      games.push([Math.min(a, b), Math.max(a, b), round]);
      return favorite(a, b);
    });
    expect(games).toEqual(expect.arrayContaining([
      [13, 14, 1], // 4 v 5
      [12, 15, 1], // 3 v 6
      [10, 13, 2], // 1 v winner of 4/5
      [11, 12, 2], // 2 v winner of 3/6
      [14, 15, 2], // 5th place game
      [10, 11, 3], // final
      [12, 13, 3], // 3rd place game
    ]));
    expect(places).toEqual([10, 11, 12, 13, 14, 15]);
  });

  it('re-seeds so the top seed faces the lowest survivor', () => {
    const games: Array<[number, number, number]> = [];
    // 6 upsets 3 in round one; with re-seeding the 1 seed should draw the 6 seed.
    playBracket([0, 1, 2, 3, 4, 5], true, (a, b, round) => {
      games.push([Math.min(a, b), Math.max(a, b), round]);
      return round === 1 && Math.min(a, b) === 2 ? 5 : favorite(a, b);
    });
    expect(games).toContainEqual([0, 5, 2]);
    expect(games).toContainEqual([1, 3, 2]);
  });

  it('handles four-team brackets', () => {
    expect(playBracket([0, 1, 2, 3], false, favorite)).toEqual([0, 1, 2, 3]);
    expect(placesDecided({ playoffTeams: 4, reseed: false })).toBe(4);
    expect(placesDecided({ playoffTeams: 6, reseed: true })).toBe(6);
  });
});

describe('seedTeams', () => {
  it('puts division winners first, then sorts by wins and points', () => {
    // Team 1 has the second-best record but team 2 wins division 2.
    const seeds = seedTeams([10, 10, 9, 8], [1500, 1400, 1584, 1537], [1, 1, 2, 2]);
    expect(seeds).toEqual([0, 2, 1, 3]);
  });

  it('ignores divisions when the league has none', () => {
    expect(seedTeams([5, 7, 7], [100, 90, 95], [null, null, null])).toEqual([2, 1, 0]);
  });
});

describe('weeksPerRoundFor', () => {
  it('maps Sleeper playoff round types', () => {
    expect(weeksPerRoundFor(6, 0)).toEqual([1, 1, 1]);
    expect(weeksPerRoundFor(6, 1)).toEqual([1, 1, 2]);
    expect(weeksPerRoundFor(4, 2)).toEqual([2, 2]);
  });
});

describe('buildSeasonSimInput', () => {
  it('builds standings from completed weeks and keeps future pairings as the schedule', () => {
    const input = buildSeasonSimInput({
      league: league({ playoff_teams: 2, league_average_match: 1 }),
      rosters: [roster(1), roster(2), roster(3), roster(4)],
      users: [],
      regularSeasonMatchups: [
        [m(1, 1, 120), m(2, 1, 100), m(3, 2, 90), m(4, 2, 80)],
        [m(1, 1, 0), m(3, 1, 0), m(2, 2, 0), m(4, 2, 0)],
      ],
      completedWeeks: 1,
      winnersBracket: [],
    });
    const team1 = input.teams.find((team) => team.rosterId === 1)!;
    const team4 = input.teams.find((team) => team.rosterId === 4)!;
    expect(team1).toMatchObject({ wins: 2, losses: 0, pointsFor: 120, scores: [120] });
    expect(team4).toMatchObject({ wins: 0, losses: 2 });
    expect(input.remainingWeeks).toEqual([[[1, 3], [2, 4]]]);
    expect(input.medianMatch).toBe(true);
  });
});

describe('simulateSeason', () => {
  const base: SeasonSimInput = {
    teams: [1, 2, 3, 4].map((rosterId) => ({
      rosterId,
      teamName: `T${rosterId}`,
      ownerName: `O${rosterId}`,
      division: null,
      wins: 0,
      losses: 0,
      ties: 0,
      pointsFor: 0,
      scores: [],
    })),
    regularSeasonWeeks: 3,
    completedRegularWeeks: 0,
    remainingWeeks: [
      [[1, 2], [3, 4]],
      [[1, 3], [2, 4]],
      [[1, 4], [2, 3]],
    ],
    medianMatch: false,
    playoffTeams: 4,
    reseed: false,
    weeksPerRound: [1, 1],
    decidedPlayoffGames: [],
  };

  it('splits odds evenly between identical teams and pays out the whole pot', () => {
    const odds = simulateSeason(base, { simulations: 4000, stdDev: 20, shrinkWeeks: 3, seed: 7 });
    const payouts = { places: [600, 300, 100], topSeed: 0, mostPoints: 0 };
    const total = odds.reduce((sum, team) => sum + expectedPayout(team, payouts), 0);
    expect(total).toBeCloseTo(1000, 6);
    for (const team of odds) {
      expect(team.placeOdds[0]).toBeGreaterThan(0.2);
      expect(team.placeOdds[0]).toBeLessThan(0.3);
    }
  });

  it('respects playoff games that have already been decided', () => {
    const done: SeasonSimInput = {
      ...base,
      teams: base.teams.map((team, index) => ({ ...team, wins: 3 - index, losses: index, scores: [100, 100, 100] })),
      completedRegularWeeks: 3,
      remainingWeeks: [],
      decidedPlayoffGames: [
        { round: 1, winner: 4, loser: 1 },
        { round: 1, winner: 2, loser: 3 },
        { round: 2, winner: 4, loser: 2 },
        { round: 2, winner: 3, loser: 1 },
      ],
    };
    const odds = simulateSeason(done, { simulations: 50, stdDev: 20, shrinkWeeks: 3, seed: 1 });
    expect(odds.map((team) => team.placeOdds)).toEqual([
      [0, 0, 0, 1],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [1, 0, 0, 0],
    ]);
  });
});
