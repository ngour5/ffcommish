import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateCareerRecords, filterCareerRecords } from '../lib/career-records';
import type { SeasonData } from '../lib/season-data';

function season(year: string): SeasonData {
  return {
    entry: { season: year, leagueId: year, playoffTeams: 6 },
    completedSeason: true,
    rosters: Array.from({ length: 12 }, (_, index) => ({
      roster_id: index + 1,
      owner_id: `owner-${index + 1}`,
      co_owners: index === 4 ? ['co-owner'] : null,
      settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 },
    })),
    users: [],
    weeklyMatchups: [],
    winnersBracket: [],
  };
}

test('average finish ranks owners by post-playoff places across their recorded seasons', () => {
  const first = season('2024');
  first.winnersBracket = [{ r: 2, m: 1, p: 5, t1: 5, t2: 6, w: 5, l: 6 }];
  first.losersBracket = [{ r: 2, m: 1, p: 3, t1: 9, t2: 10, w: 9, l: 10 }];

  const second = season('2025');
  second.winnersBracket = [{ r: 3, m: 1, p: 1, t1: 5, t2: 6, w: 5, l: 6 }];
  second.rosters[9].finalFinish = 7;

  const current = season('2026');
  current.completedSeason = false;
  current.winnersBracket = [{ r: 2, m: 1, p: 5, t1: 5, t2: 6, w: 6, l: 5 }];
  current.losersBracket = [{ r: 2, m: 1, p: 3, t1: 9, t2: 10, w: null, l: null }];

  const { records } = calculateCareerRecords([first, second, current]);
  const record = records.find(({ title }) => title === 'Average finish');
  assert.equal(record?.category, 'Winning');
  assert.deepEqual(record?.rows.map(({ managerId, value, context }) => [managerId, value, context]), [
    ['co-owner', 3, '2 seasons'],
    ['owner-5', 3, '2 seasons'],
    ['owner-6', 4, '2 seasons'],
    ['owner-10', 8.5, '2 seasons'],
    ['owner-9', 9, '1 season'],
  ]);
  assert.equal(filterCareerRecords({ records, managerId: 'owner-10', stage: 'playoffs' })
    .find(({ title }) => title === 'Average finish')?.rows[0].value, 8.5);
});
