import assert from 'node:assert/strict';
import test from 'node:test';
import type { SeasonData } from '../lib/season-data';
import { calculatePlayerRecords, filterPlayerRecords, getPlayerObservations, type PlayerRawStatObservation } from '../lib/player-records';
import type { SleeperPlayer } from '../lib/sleeper';

function playerMatchup(rosterId: number, matchupId: number, players: string[], starters: string[], playersPoints: Record<string, number>) {
  return { roster_id: rosterId, matchup_id: matchupId, points: Object.values(playersPoints).reduce((sum, value) => sum + value, 0), players, starters, players_points: playersPoints };
}

function playerSeason({ weeks, playoffWeekStart = weeks.length + 1, rosterPositions = [], winnersBracket, losersBracket = [] }: {
  weeks: SeasonData['weeklyMatchups'];
  playoffWeekStart?: number;
  rosterPositions?: string[];
  winnersBracket?: SeasonData['winnersBracket'];
  losersBracket?: SeasonData['losersBracket'];
}): SeasonData {
  const managers = ['a', 'b', 'c', 'd', 'e', 'f'];
  return {
    entry: { season: '2023', leagueId: 'player-league', playoffWeekStart, rosterPositions },
    completedSeason: true,
    rosters: managers.map((manager, index) => ({
      roster_id: index + 1,
      owner_id: `manager-${manager}`,
      co_owners: [],
      settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 },
    })),
    users: managers.map((manager) => ({
      user_id: `manager-${manager}`,
      username: manager,
      display_name: `Manager ${manager.toUpperCase()}`,
      avatar: null,
      is_owner: false,
    })),
    weeklyMatchups: weeks,
    winnersBracket: winnersBracket ?? [{ r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 }],
    losersBracket,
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
  const records = calculatePlayerRecords({ seasons: [season], players });

  assert.equal(records.length, 78);
  assert.deepEqual([...new Set(records.map((candidate) => candidate.group))].sort(), [
    'Lineup Management',
    'Player Performances',
    'Player Raw Stats',
    'Position Crowns',
    'Team Raw Stats',
  ]);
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
  const rawStatRecords = records.filter((candidate) => candidate.group.includes('Raw Stats'));
  assert.equal(rawStatRecords.length, 66);
  assert.ok(rawStatRecords.every((candidate) => candidate.rows.length === 0));
});

test('filters player records by regular, playoff, championship, and consolation stages', () => {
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
    playerMatchup(5, 3, ['rb3'], ['rb3'], { rb3: 250 }),
    playerMatchup(6, 3, ['qb'], ['qb'], { qb: 225 }),
  ];
  const season = playerSeason({
    weeks: [regularWeek, playoffWeek],
    playoffWeekStart: 2,
    winnersBracket: [
      { r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
      { r: 2, m: 2, t1: 3, t2: 4, w: 3, l: 4, p: 0 },
    ],
    losersBracket: [{ r: 1, m: 1, t1: 5, t2: 6, w: 5, l: 6, p: 1 }],
  });
  const rawStats: PlayerRawStatObservation[] = [
    { playerId: 'wr', season: '2023', week: 2, values: { receptions: 10, receiving_yards: 200 } },
    { playerId: 'rb3', season: '2023', week: 2, values: { rushing_yards: 100 } },
  ];
  const allRecords = calculatePlayerRecords({ seasons: [season], players, rawStats });
  const playoffRecords = calculatePlayerRecords({ seasons: [season], players, rawStats, stage: 'playoffs' });
  const championshipRecords = calculatePlayerRecords({ seasons: [season], players, rawStats, stage: 'championship' });
  const consolationRecords = calculatePlayerRecords({ seasons: [season], players, rawStats, stage: 'consolation' });

  assert.equal(record(allRecords, 'Best Player Game').rows[0].subject.label, 'Runner Three');
  assert.equal(record(allRecords, 'Best Player Game').rows[0].value, 250);
  assert.equal(record(allRecords, 'Best Player Season').rows.find((row) => row.subject.label === 'Receiver')?.value, 300);
  assert.equal(record(allRecords, 'Most Career Player Points').rows.find((row) => row.subject.label === 'Runner Three')?.value, 250);

  const bestGame = record(playoffRecords, 'Best Player Game').rows[0];
  assert.equal(bestGame.subject.label, 'Receiver');
  assert.equal(bestGame.value, 200);
  assert.equal(record(playoffRecords, 'Best Player Season').rows[0].subject.label, 'Receiver');
  assert.equal(record(playoffRecords, 'Best Player Season').rows[0].value, 200);
  assert.equal(record(playoffRecords, 'Most Career Player Points').rows[0].value, 200);
  assert.equal(record(playoffRecords, 'League Workhorses').rows.find((row) => row.subject.label === 'Receiver')?.value, 1);
  assert.equal(record(playoffRecords, 'Franchise Players').rows.find((row) => row.subject.label === 'Receiver')?.value, 200);
  assert.equal(record(playoffRecords, 'Career Receiving Yards').rows[0].value, 200);
  assert.equal(record(playoffRecords, 'Player Career Receiving Yards').rows[0].value, 200);
  assert.equal(record(championshipRecords, 'Best Player Game').rows[0].subject.label, 'Runner One');
  assert.equal(record(championshipRecords, 'Best Player Game').rows[0].value, 25);
  assert.equal(record(consolationRecords, 'Best Player Game').rows[0].subject.label, 'Runner Three');
  assert.equal(record(consolationRecords, 'Best Player Game').rows[0].value, 250);
  assert.equal(record(consolationRecords, 'Most Rushing Yards in a Week').rows[0].value, 100);
  const defaultObservations = getPlayerObservations({ seasons: [season], players });
  assert.equal(defaultObservations.some((item) => item.playerId === 'rb3' && item.week === 2), false);
  const observations = getPlayerObservations({ seasons: [season], players, includeConsolation: true });
  assert.equal(observations.some((item) => item.playerId === 'wr' && item.week === 2), true);
  assert.equal(observations.some((item) => item.playerId === 'rb1' && item.week === 2), true);
  assert.equal(observations.some((item) => item.playerId === 'rb3' && item.week === 2), true);

  const filtered = filterPlayerRecords({ records: playoffRecords, managerId: 'manager-a', position: 'RB' });
  assert.ok(record(filtered, 'Best Player Game').rows.every((row) => row.subject.kind === 'player' && row.subject.position === 'RB'));
  assert.ok(record(filtered, 'Best Player Game').rows.every((row) => row.managerIds.includes('manager-a')));
  assert.equal(record(filtered, 'Player Game Passing Yards').rows.length, 0);
});

test('calculates raw team and player records from weekly stat observations', () => {
  const firstWeek = [
    playerMatchup(1, 1, ['qb', 'rb1', 'rb3', 'wr', 'k', 'def'], ['qb', 'rb1', 'wr', 'k', 'def'], {
      qb: 20, rb1: 10, rb3: 0, wr: 12, k: 3, def: 4,
    }),
    playerMatchup(2, 1, [], [], {}),
    playerMatchup(3, 2, [], [], {}),
    playerMatchup(4, 2, [], [], {}),
  ];
  const secondWeek = [
    playerMatchup(1, 1, ['qb'], ['qb'], { qb: 30 }),
    playerMatchup(2, 1, [], [], {}),
    playerMatchup(3, 2, [], [], {}),
    playerMatchup(4, 2, [], [], {}),
  ];
  const season = playerSeason({
    weeks: [firstWeek, secondWeek],
    playoffWeekStart: 2,
    winnersBracket: [{ r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2, p: 0 }],
  });
  const rawStats: PlayerRawStatObservation[] = [
    { playerId: 'qb', season: '2023', week: 1, values: { passing_yards: 250, passing_tds: 2, passing_interceptions: 1 } },
    { playerId: 'qb', season: '2023', week: 2, values: { passing_yards: 300, passing_tds: 3 } },
    { playerId: 'rb1', season: '2023', week: 1, values: { rushing_yards: 75, rushing_tds: 1, receptions: 2, receiving_yards: 25, fumbles: 1 } },
    { playerId: 'rb3', season: '2023', week: 1, values: { rushing_yards: 95 } },
    { playerId: 'wr', season: '2023', week: 1, values: { receptions: 3, receiving_yards: 65, receiving_tds: 1 } },
    { playerId: 'k', season: '2023', week: 1, values: { fg_made: 3 } },
    { playerId: 'def', season: '2023', week: 1, values: { defensive_tds: 1 } },
  ];

  const records = calculatePlayerRecords({ seasons: [season], players, rawStats });

  assert.equal(record(records, 'Career Passing Yards').rows[0].value, 550);
  assert.equal(record(records, 'Career Passing TDs').rows[0].value, 5);
  assert.equal(record(records, 'Career Interceptions Thrown').rows[0].value, 1);
  assert.equal(record(records, 'Most Passing Yards in a Season').rows[0].value, 550);
  assert.equal(record(records, 'Most Passing Yards in a Week').rows[0].value, 300);
  assert.equal(record(records, 'Most Passing Yards in a Week').rows[0].context, '2023 · Week 2 · Playoffs');
  assert.equal(record(records, 'Player Career Passing Yards').rows[0].value, 550);
  assert.equal(record(records, 'Player Season Passing Yards').rows[0].value, 550);
  assert.equal(record(records, 'Player Game Passing Yards').rows[0].value, 300);
  assert.equal(record(records, 'Career Rushing Yards').rows[0].value, 75);
  assert.equal(record(records, 'Most Rushing TDs in a Week').rows[0].value, 1);
  assert.equal(record(records, 'Most Receptions in a Week').rows[0].value, 5);
  assert.equal(record(records, 'Most Receiving Yards in a Season').rows[0].value, 90);
  assert.equal(record(records, 'Most Receiving TDs in a Week').rows[0].value, 1);
  assert.equal(record(records, 'Player Game Defensive TDs').rows[0].value, 1);
  assert.equal(record(records, 'Most Field Goals Made in a Week').rows[0].value, 3);
  assert.equal(record(records, 'Player Career Fumbles').rows[0].value, 1);
  assert.equal(record(records, 'Player Career Rushing Yards').rows[0].subject.label, 'Runner Three');
  assert.equal(record(records, 'Player Career Rushing Yards').rows[0].value, 95);

  const rbRecords = filterPlayerRecords({ records, managerId: 'manager-a', position: 'RB' });
  const rbRushing = record(rbRecords, 'Career Rushing Yards').rows[0];
  assert.equal(rbRushing?.value, 75);
  assert.ok(rbRushing?.subject.kind === 'team');
  assert.equal(rbRushing.subject.position, 'RB');
  assert.equal(record(rbRecords, 'Career Passing Yards').rows.length, 0);

  const qbRecords = filterPlayerRecords({ records, managerId: 'manager-a', position: 'QB' });
  const qbPassing = record(qbRecords, 'Career Passing Yards').rows[0];
  assert.equal(qbPassing?.value, 550);
  assert.ok(qbPassing?.subject.kind === 'team');
  assert.equal(qbPassing.subject.position, 'QB');

  const playoffRecords = calculatePlayerRecords({ seasons: [season], players, rawStats, stage: 'playoffs' });
  assert.equal(record(playoffRecords, 'Career Passing Yards').rows[0].value, 300);
  assert.equal(record(playoffRecords, 'Player Game Passing Yards').rows[0].context, '2023 · Week 2 · Playoffs');
});

test('does not publish a partial team raw-stat total when a starter has no weekly stats observation', () => {
  const season = playerSeason({ weeks: [[
    playerMatchup(1, 1, ['qb', 'rb1'], ['qb', 'rb1'], { qb: 20, rb1: 10 }),
    playerMatchup(2, 1, [], [], {}),
    playerMatchup(3, 2, [], [], {}),
    playerMatchup(4, 2, [], [], {}),
  ]] });
  const records = calculatePlayerRecords({
    seasons: [season],
    players,
    rawStats: [{ playerId: 'qb', season: '2023', week: 1, values: { passing_yards: 250 } }],
  });

  assert.equal(record(records, 'Career Passing Yards').rows.length, 0);
  assert.equal(record(records, 'Player Career Passing Yards').rows[0].value, 250);
});

test('treats an empty starter slot as zero for team stats and lineup records', () => {
  const season = playerSeason({
    weeks: [[
      playerMatchup(1, 1, ['qb'], ['qb', '0'], { qb: 20 }),
      playerMatchup(2, 1, [], [], {}),
      playerMatchup(3, 2, [], [], {}),
      playerMatchup(4, 2, [], [], {}),
    ]],
    rosterPositions: ['QB'],
  });
  const records = calculatePlayerRecords({
    seasons: [season],
    players,
    rawStats: [{ playerId: 'qb', season: '2023', week: 1, values: { passing_yards: 250 } }],
  });

  assert.equal(record(records, 'Career Passing Yards').rows[0].value, 250);
  assert.equal(record(records, 'Lineup Efficiency').rows[0].value, 1);
  assert.equal(record(records, 'Perfect-Lineup Rate').rows[0].value, 1);
});
