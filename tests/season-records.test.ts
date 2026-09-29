import assert from 'node:assert/strict';
import test from 'node:test';
import type { SeasonData } from '../lib/season-data';
import { calculateSeasonRecords } from '../lib/season-records';

function makeMatchup(rosterId: number, matchupId: number, points: number) {
  return { roster_id: rosterId, matchup_id: matchupId, points, players: [], starters: [], players_points: {} };
}

function makeSeason(weeklyMatchups: SeasonData['weeklyMatchups']): SeasonData {
  return {
    entry: { season: '2023', leagueId: 'league-2023', playoffWeekStart: 15 },
    completedSeason: true,
    rosters: [
      { roster_id: 1, owner_id: 'manager-a', co_owners: [], settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } },
      { roster_id: 2, owner_id: 'manager-b', co_owners: [], settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } },
      { roster_id: 3, owner_id: 'manager-c', co_owners: ['manager-c-co'], settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } },
      { roster_id: 4, owner_id: 'manager-d', co_owners: [], settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } },
    ],
    users: [
      { user_id: 'manager-a', username: 'a', display_name: 'Manager A', avatar: null, is_owner: false },
      { user_id: 'manager-b', username: 'b', display_name: 'Manager B', avatar: null, is_owner: false },
      { user_id: 'manager-c', username: 'c', display_name: 'Manager C', avatar: null, is_owner: false },
      { user_id: 'manager-c-co', username: 'co', display_name: 'Co-owner C', avatar: null, is_owner: false },
      { user_id: 'manager-d', username: 'd', display_name: 'Manager D', avatar: null, is_owner: false },
    ],
    weeklyMatchups,
    winnersBracket: [],
    losersBracket: [],
  };
}

function findRecord(records: ReturnType<typeof calculateSeasonRecords>, title: string) {
  const record = records.find((candidate) => candidate.title === title);
  assert.ok(record, `missing record: ${title}`);
  return record;
}

test('calculates the 17 season records from completed regular-season scores', () => {
  const records = calculateSeasonRecords([makeSeason([
    [makeMatchup(1, 1, 100), makeMatchup(2, 1, 90), makeMatchup(3, 2, 100), makeMatchup(4, 2, 80)],
    [],
    [makeMatchup(1, 1, 150), makeMatchup(2, 1, 170), makeMatchup(3, 2, 120), makeMatchup(4, 2, 120)],
    [makeMatchup(1, 1, 200), makeMatchup(2, 1, 100), makeMatchup(3, 2, 100), makeMatchup(4, 2, 80)],
  ])]);

  assert.equal(records.length, 17);
  assert.equal(findRecord(records, 'Most Points in a Season').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Most Points in a Season').rows[0].value, 450);
  assert.deepEqual(
    findRecord(records, 'Most Wins in a Season').rows.slice(0, 2).map(({ managerName, value }) => [managerName, value]),
    [['Manager A', 2], ['Manager C & Co-owner C', 2]],
  );
  assert.equal(findRecord(records, 'Best Season Win Percentage').rows[0].managerName, 'Manager C & Co-owner C');
  assert.equal(findRecord(records, 'Best Season Win Percentage').rows[0].value, 5 / 6);
  assert.equal(findRecord(records, 'Best Point Differential').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Best Point Differential').rows[0].value, 30);
  assert.equal(findRecord(records, 'Most Consistent Season').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Most Consistent Season').rows[0].value, 1);
  assert.equal(findRecord(records, 'Most Consistent Season').format, 'percentage');
  assert.equal(findRecord(records, 'Most Blowout Losses').rows[0].managerName, 'Manager B');
  assert.equal(findRecord(records, 'Most Blowout Losses').rows[0].value, 1);
  assert.equal(findRecord(records, 'Toughest Schedule').rows[0].managerName, 'Manager B');
  assert.ok(Math.abs(findRecord(records, 'Toughest Schedule').rows[0].value - (150 / 117.5 * 100)) < 1e-9);
  assert.equal(findRecord(records, 'Easiest Schedule').rows[0].managerName, 'Manager C & Co-owner C');
  assert.ok(Math.abs(findRecord(records, 'Easiest Schedule').rows[0].value - (280 / 3 / 117.5 * 100)) < 1e-9);
  assert.equal(findRecord(records, 'Luckiest Season').rows[0].managerName, 'Manager C & Co-owner C');
  assert.equal(findRecord(records, 'Luckiest Season').rows[0].value, 1);
  assert.equal(findRecord(records, 'Unluckiest Season').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Unluckiest Season').rows[0].value, -1);
  assert.ok(findRecord(records, 'Most Wins in a Season').rows[0].managerIds.includes('manager-a'));
  assert.ok(findRecord(records, 'Most Wins in a Season').rows[1].managerIds.includes('manager-c-co'));
});

test('keeps empty and unplayed weeks from creating records', () => {
  const records = calculateSeasonRecords([makeSeason([
    [],
    [makeMatchup(1, 1, 90)],
  ])]);

  assert.equal(records.length, 17);
  assert.equal(findRecord(records, 'Most Wins in a Season').rows[0].value, 0);
  assert.equal(findRecord(records, 'Most Wins in a Season').rows[0].context, '2023 · 0-0-0');
  assert.equal(findRecord(records, 'Most All-Play Wins in a Season').rows.length, 0);
  assert.equal(findRecord(records, 'Most Blowout Losses').rows[0].value, 0);
});

test('returns all 17 records with empty rows when no weeks are available', () => {
  const records = calculateSeasonRecords([makeSeason([])]);

  assert.equal(records.length, 17);
  assert.ok(records.every((record) => record.rows.length === 0));
});

test('excludes the in-progress season and groups all-play losses under lowlights', () => {
  const complete = makeSeason([
    [makeMatchup(1, 1, 100), makeMatchup(2, 1, 90), makeMatchup(3, 2, 100), makeMatchup(4, 2, 80)],
    [],
    [makeMatchup(1, 1, 150), makeMatchup(2, 1, 170), makeMatchup(3, 2, 120), makeMatchup(4, 2, 120)],
    [makeMatchup(1, 1, 200), makeMatchup(2, 1, 100), makeMatchup(3, 2, 100), makeMatchup(4, 2, 80)],
  ]);
  const inProgress: SeasonData = {
    ...complete,
    entry: { ...complete.entry, season: '2024', leagueId: 'league-2024' },
    completedSeason: false,
    weeklyMatchups: [[
      makeMatchup(1, 1, 1), makeMatchup(2, 1, 999),
      makeMatchup(3, 2, 2), makeMatchup(4, 2, 998),
    ]],
  };
  const records = calculateSeasonRecords([complete, inProgress]);

  assert.ok(records.every((record) => record.rows.every((row) => !row.context.startsWith('2024'))));
  assert.deepEqual(
    records.reduce<Record<string, number>>((counts, record) => {
      counts[record.group] = (counts[record.group] ?? 0) + 1;
      return counts;
    }, {}),
    { 'Best Seasons': 9, Lowlights: 4, 'Luck & Schedule': 4 },
  );
  assert.equal(findRecord(records, 'Most All-Play Losses in a Season').group, 'Lowlights');
  assert.equal(findRecord(records, 'Most Points in a Season').rows[0].value, 450);
});
