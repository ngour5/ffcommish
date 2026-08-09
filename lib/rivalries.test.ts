import { describe, expect, it } from 'vitest';
import {
  buildPlayoffSeeds,
  classifyGameType,
  isIncompleteMatchup,
  pairHeadToHead,
  summarizeMatchups,
  type RivalryMatchup,
} from './rivalries';
import type { Matchup } from './sleeper';

function m(rosterId: number, matchupId: number, points: number, starters: string[] = []): Matchup {
  return {
    roster_id: rosterId,
    matchup_id: matchupId,
    points,
    players: starters,
    starters,
    players_points: Object.fromEntries(starters.map((id, i) => [id, 10 + i])),
  };
}

describe('pairHeadToHead', () => {
  it('pairs two rosters that share a matchup_id', () => {
    const week = [m(1, 5, 100, ['a']), m(2, 5, 90, ['b']), m(3, 6, 80), m(4, 6, 70)];
    const pairs = pairHeadToHead(week, 1, 2);
    expect(pairs).toEqual([{ a: week[0], b: week[1] }]);
  });

  it('skips nullish and zero matchup_id', () => {
    const week = [m(1, 0, 100), m(2, 0, 90)];
    expect(pairHeadToHead(week, 1, 2)).toEqual([]);
  });

  it('returns empty when either roster is missing', () => {
    const week = [m(1, 5, 100), m(3, 5, 90)];
    expect(pairHeadToHead(week, 1, 2)).toEqual([]);
  });
});

describe('buildPlayoffSeeds', () => {
  it('takes top N by wins then points from regular-season weeks', () => {
    const weeks: Matchup[][] = [
      [m(1, 1, 120), m(2, 1, 100), m(3, 2, 110), m(4, 2, 90)],
      [m(1, 1, 115), m(3, 1, 100), m(2, 2, 105), m(4, 2, 95)],
    ];
    const seeds = buildPlayoffSeeds(weeks, 2);
    expect(seeds).toEqual(new Set([1, 3]));
  });
});

describe('classifyGameType', () => {
  it('marks weeks before playoff start as regular', () => {
    expect(classifyGameType(10, 15, new Set([1, 2]), 1, 2)).toBe('regular');
  });

  it('marks postseason between two seeds as playoffs', () => {
    expect(classifyGameType(15, 15, new Set([1, 2]), 1, 2)).toBe('playoffs');
  });

  it('marks postseason involving a non-seed as consolation', () => {
    expect(classifyGameType(15, 15, new Set([1, 2]), 1, 4)).toBe('consolation');
  });

  it('treats missing playoff start as regular', () => {
    expect(classifyGameType(15, undefined, new Set([1, 2]), 1, 2)).toBe('regular');
  });
});

describe('isIncompleteMatchup', () => {
  it('never marks past seasons incomplete', () => {
    expect(isIncompleteMatchup(0, 0, 10, '2023', '2024', 5)).toBe(false);
  });

  it('marks future seasons incomplete', () => {
    expect(isIncompleteMatchup(0, 0, 1, '2025', '2024', 5)).toBe(true);
  });

  it('marks current/future weeks with both scores at 0 incomplete', () => {
    expect(isIncompleteMatchup(0, 0, 5, '2024', '2024', 5)).toBe(true);
    expect(isIncompleteMatchup(0, 0, 4, '2024', '2024', 5)).toBe(false);
    expect(isIncompleteMatchup(12, 0, 5, '2024', '2024', 5)).toBe(false);
  });
});

describe('summarizeMatchups', () => {
  it('computes overall W-L-T, totals, averages, and per-type buckets', () => {
    const matchups: RivalryMatchup[] = [
      {
        season: '2024',
        week: 3,
        gameType: 'regular',
        aPoints: 110,
        bPoints: 100,
        aStarters: [],
        bStarters: [],
      },
      {
        season: '2024',
        week: 15,
        gameType: 'playoffs',
        aPoints: 90,
        bPoints: 95,
        aStarters: [],
        bStarters: [],
      },
      {
        season: '2023',
        week: 16,
        gameType: 'consolation',
        aPoints: 100,
        bPoints: 100,
        aStarters: [],
        bStarters: [],
      },
    ];
    const summary = summarizeMatchups(matchups);
    expect(summary.overall).toEqual({
      wins: 1,
      losses: 1,
      ties: 1,
      aTotalPoints: 300,
      bTotalPoints: 295,
      aAvgPoints: 100,
      bAvgPoints: 295 / 3,
      games: 3,
    });
    expect(summary.byType.regular?.wins).toBe(1);
    expect(summary.byType.playoffs?.losses).toBe(1);
    expect(summary.byType.consolation?.ties).toBe(1);
  });
});
