import assert from 'node:assert/strict';
import test from 'node:test';
import type { SeasonData } from '../lib/season-data';
import { calculatePlayerRecords, filterPlayerRecords } from '../lib/player-records';
import type { SleeperPlayer } from '../lib/sleeper';

function playerMatchup(rosterId: number, matchupId: number, players: string[], starters: string[], playersPoints: Record<string, number>) {
  return { roster_id: rosterId, matchup_id: matchupId, points: Object.values(playersPoints).reduce((sum, value) => sum + value, 0), players, starters, players_points: playersPoints };
}

function playerSeason({ weeks, playoffWeekStart = weeks.length + 1, rosterPositions = [] }: {
  weeks: SeasonData['weeklyMatchups'];
  playoffWeekStart?: number;
  rosterPositions?: string[];
}): SeasonData {
  return {
    entry: { season: '2023', leagueId: 'player-league', playoffWeekStart, rosterPositions },
    completedSeason: true,
    rosters: [
      { roster_id: 1, owner_id: 'manager-a', co_owners: [], settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } },
      { roster_id: 2, owner_id: 'manager-b', co_owners: [], settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } },
      { roster_id: 3, owner_id: 'manager-c', co_owners: [], settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } },
      { roster_id: 4, owner_id: 'manager-d', co_owners: [], settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } },
    ],
    users: [
      { user_id: 'manager-a', username: 'a', display_name: 'Manager A', avatar: null, is_owner: false },
      { user_id: 'manager-b', username: 'b', display_name: 'Manager B', avatar: null, is_owner: false },
      { user_id: 'manager-c', username: 'c', display_name: 'Manager C', avatar: null, is_owner: false },
      { user_id: 'manager-d', username: 'd', display_name: 'Manager D', avatar: null, is_owner: false },
    ],
    weeklyMatchups: weeks,
    winnersBracket: [{ r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 }],
  };
}

const players: Record<string, SleeperPlayer> = {
  qb: { player_id: 'qb', full_name: 'Quarterback', position: 'QB', team: 'BUF', injury_status: null },
  rb1: { player_id: 'rb1', full_name: 'Runner One', position: 'RB', team: 'BUF', injury_status: null },
  rb2: { player_id: 'rb2', full_name: 'Runner Two', position: 'RB', team: 'BUF', injury_status: null },
  rb3: { player_id: 'rb3', full_name: 'Runner Three', position: 'RB', team: 'BUF', injury_status: null },
  wr: { player_id: 'wr', full_name: 'Receiver', position: 'WR', team: 'BUF', injury_status: null },
  te: { player_id: 'te', full_name: 'Tight End', position: 'TE', team: 'BUF', injury_status: null },
  k: { player_id: 'k', full_name: 'Kicker', position: 'K', team: 'BUF', injury_status: null },
  def: { player_id: 'def', full_name: 'Defense', position: 'DEF', team: 'BUF', injury_status: null },
};

function record(records: ReturnType<typeof calculatePlayerRecords>, title: string) {
  const result = records.find((candidate) => candidate.title === title);
  assert.ok(result, `missing record: ${title}`);
  return result;
}

test('calculates fantasy player, position, and legal lineup records from roster points', () => {
  const week = [
    playerMatchup(1, 1, ['qb', 'rb1', 'rb2', 'rb3', 'wr', 'te', 'k', 'def'], ['qb', 'rb1', 'rb2', 'wr', 'te', 'k', 'def'], {
      qb: 10, rb1: 20, rb2: 30, rb3: 50, wr: 10, te: 5, k: 3, def: 2,
    }),
    playerMatchup(2, 1, [], [], {}),
    playerMatchup(3, 2, [], [], {}),
    playerMatchup(4, 2, [], [], {}),
  ];
  const season = playerSeason({ weeks: [week], rosterPositions: ['QB', 'RB', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'BN'] });
  const records = calculatePlayerRecords([season], players);

  assert.equal(records.length, 78);
  assert.equal(record(records, 'Best Player Game').rows[0].subject.label, 'Runner Three');
  assert.equal(record(records, 'Best Player Season').rows[0].value, 50);
  assert.equal(record(records, 'Most Career Player Points').rows[0].subject.label, 'Runner Three');
  assert.equal(record(records, 'League Workhorses').rows[0].subject.label, 'Defense');
  assert.equal(record(records, 'Franchise Players').rows[0].subject.label, 'Runner Two');
  const lineupGap = record(records, 'Most Points Left on the Bench').rows.find((row) => row.managerIds.includes('manager-a'));
  assert.equal(lineupGap?.value, 30);
  assert.match(lineupGap?.context ?? '', /80\.0 started of 110\.0 optimal/);
  assert.equal(record(records, 'Highest Optimal Lineup').rows[0].value, 110);
  assert.equal(record(records, 'Perfect-Lineup Rate').rows.find((row) => row.managerIds.includes('manager-a'))?.value, 0);
  assert.equal(record(records, 'Player Career Passing Yards').rows.length, 0);
  assert.equal(record(records, 'Most Passing Yards in a Week').rows.length, 0);
});

test('filters player records by manager and position and excludes consolation-playoff matchups', () => {
  const regularWeek = [
    playerMatchup(1, 1, ['rb1'], ['rb1'], { rb1: 10 }),
    playerMatchup(2, 1, ['rb2'], ['rb2'], { rb2: 20 }),
    playerMatchup(3, 2, ['wr'], ['wr'], { wr: 100 }),
    playerMatchup(4, 2, ['te'], ['te'], { te: 90 }),
  ];
  const playoffWeek = [
    playerMatchup(1, 1, ['rb1'], ['rb1'], { rb1: 25 }),
    playerMatchup(2, 1, ['rb2'], ['rb2'], { rb2: 15 }),
    playerMatchup(3, 2, ['wr'], ['wr'], { wr: 200 }),
    playerMatchup(4, 2, ['te'], ['te'], { te: 150 }),
  ];
  const season = playerSeason({ weeks: [regularWeek, playoffWeek], playoffWeekStart: 2 });
  const playoffRecords = calculatePlayerRecords([season], players, 'playoffs');
  const bestGame = record(playoffRecords, 'Best Player Game').rows[0];
  assert.equal(bestGame.subject.label, 'Runner One');
  assert.equal(bestGame.value, 25);

  const filtered = filterPlayerRecords({ records: playoffRecords, managerId: 'manager-a', position: 'RB' });
  assert.ok(record(filtered, 'Best Player Game').rows.every((row) => row.subject.kind === 'player' && row.subject.position === 'RB'));
  assert.ok(record(filtered, 'Best Player Game').rows.every((row) => row.managerIds.includes('manager-a')));
  assert.equal(record(filtered, 'Player Game Passing Yards').rows.length, 0);
});
