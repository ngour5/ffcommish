import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCareerValue } from '../lib/career-records';
import type { SeasonData } from '../lib/season-data';
import { calculateMatchupRecords, filterMatchupRecords } from '../lib/matchup-records';

function makeMatchup(rosterId: number, matchupId: number, points: number) {
  return { roster_id: rosterId, matchup_id: matchupId, points, players: [], starters: [], players_points: {} };
}

function makeSeason(): SeasonData {
  return {
    entry: { season: '2023', leagueId: 'league-2023', playoffWeekStart: 3 },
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
    weeklyMatchups: [
      [makeMatchup(1, 1, 100), makeMatchup(2, 1, 90), makeMatchup(3, 2, 80), makeMatchup(4, 2, 70)],
      [makeMatchup(1, 1, 150), makeMatchup(2, 1, 140), makeMatchup(3, 2, 100), makeMatchup(4, 2, 100)],
      [makeMatchup(1, 1, 200), makeMatchup(2, 1, 80), makeMatchup(3, 2, 60.12), makeMatchup(4, 2, 60.10)],
    ],
    winnersBracket: [{ r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 }],
    losersBracket: [],
  };
}

function findRecord(records: ReturnType<typeof calculateMatchupRecords>, title: string) {
  const record = records.find((candidate) => candidate.title === title);
  assert.ok(record, `missing record: ${title}`);
  return record;
}

test('calculates all nine matchup records including postseason consolation games', () => {
  const records = calculateMatchupRecords([makeSeason()]);

  assert.equal(records.length, 9);
  assert.equal(findRecord(records, 'Highest Team Score').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Highest Team Score').rows[0].value, 200);
  assert.equal(findRecord(records, 'Lowest Team Score').rows[0].managerName, 'Manager D');
  assert.equal(findRecord(records, 'Lowest Team Score').rows[0].value, 60.10);
  assert.equal(findRecord(records, 'Highest Combined Score').rows[0].value, 290);
  assert.equal(findRecord(records, 'Lowest Combined Score').rows[0].value, 120.22);
  assert.equal(findRecord(records, 'Biggest Blowout').rows[0].value, 120);
  assert.ok(Math.abs(findRecord(records, 'Narrowest Win').rows[0].value - 0.02) < 1e-9);
  assert.equal(findRecord(records, 'Narrowest Win').rows[0].stage, 'playoffs');
  assert.equal(findRecord(records, 'Narrowest Win').format, 'precise-points');
  assert.equal(formatCareerValue(findRecord(records, 'Narrowest Win').rows[0].value, 'precise-points'), '+0.02');
  assert.equal(findRecord(records, 'Highest Score in a Loss').rows[0].managerName, 'Manager B');
  assert.equal(findRecord(records, 'Highest Score in a Loss').rows[0].value, 140);
  assert.equal(findRecord(records, 'Lowest Score in a Win').rows[0].managerName, 'Manager C & Co-owner C');
  assert.equal(findRecord(records, 'Lowest Score in a Win').rows[0].value, 60.12);
  assert.equal(findRecord(records, 'Largest Share of the Game').rows[0].value, 200 / 280);
});

test('filters by manager and postseason stage while keeping game context', () => {
  const records = calculateMatchupRecords([makeSeason()]);
  const filtered = filterMatchupRecords({ records, managerId: 'manager-d', stage: 'playoffs' });

  assert.equal(findRecord(filtered, 'Highest Team Score').rows.length, 1);
  assert.equal(findRecord(filtered, 'Highest Combined Score').rows.length, 1);

  const championshipRecords = filterMatchupRecords({ records, managerId: 'manager-a', stage: 'championship' });
  const highestScore = findRecord(championshipRecords, 'Highest Team Score').rows[0];
  assert.equal(highestScore.value, 200);
  assert.match(highestScore.context, /2023 · Week 3 · Championship · 200\.0 vs Manager B \(80\.0\)/);

  const managerDRegular = filterMatchupRecords({ records, managerId: 'manager-d', stage: 'regular' });
  assert.ok(findRecord(managerDRegular, 'Highest Combined Score').rows.some((row) => row.managerIds.includes('manager-d')));
});

test('separates championship, other playoff, and consolation games by bracket participants', () => {
  const season = makeSeason();
  season.rosters.push(
    { roster_id: 5, owner_id: 'manager-e', co_owners: [], settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } },
    { roster_id: 6, owner_id: 'manager-f', co_owners: [], settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } },
  );
  season.users.push(
    { user_id: 'manager-e', username: 'e', display_name: 'Manager E', avatar: null, is_owner: false },
    { user_id: 'manager-f', username: 'f', display_name: 'Manager F', avatar: null, is_owner: false },
  );
  season.weeklyMatchups[2] = [
    makeMatchup(1, 1, 200), makeMatchup(2, 1, 80),
    makeMatchup(3, 2, 100), makeMatchup(4, 2, 90),
    makeMatchup(5, 3, 60), makeMatchup(6, 3, 50),
  ];
  season.winnersBracket = [
    { r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
    { r: 1, m: 2, t1: 3, t2: 4, w: 3, l: 4, p: 3 },
  ];
  season.losersBracket = [{ r: 1, m: 1, t1: 5, t2: 6, w: 5, l: 6, p: 5 }];

  const records = calculateMatchupRecords([season]);
  const championship = filterMatchupRecords({ records, managerId: 'everyone', stage: 'championship' });
  const playoffs = filterMatchupRecords({ records, managerId: 'everyone', stage: 'playoffs' });
  const consolation = filterMatchupRecords({ records, managerId: 'everyone', stage: 'consolation' });

  const championshipLeader = findRecord(championship, 'Highest Team Score').rows[0];
  assert.equal(championshipLeader.value, 200);
  assert.equal(championshipLeader.stage, 'championship');
  assert.match(championshipLeader.context, /Week 3 · Championship/);
  assert.equal(findRecord(playoffs, 'Highest Team Score').rows[0].value, 100);
  assert.equal(findRecord(playoffs, 'Highest Team Score').rows[0].stage, 'playoffs');
  assert.equal(findRecord(consolation, 'Highest Team Score').rows[0].value, 60);
  assert.equal(findRecord(consolation, 'Highest Team Score').rows[0].stage, 'consolation');
});
