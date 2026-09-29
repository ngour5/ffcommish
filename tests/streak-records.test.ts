import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCareerValue } from '../lib/career-records';
import type { SeasonData } from '../lib/season-data';
import { calculateStreakRecords } from '../lib/streak-records';

function matchup(rosterId: number, matchupId: number, points: number) {
  return { roster_id: rosterId, matchup_id: matchupId, points, players: [], starters: [], players_points: {} };
}

function makeWeek(scores: [number, number, number, number]) {
  return [
    matchup(1, 1, scores[0]), matchup(2, 1, scores[1]),
    matchup(3, 2, scores[2]), matchup(4, 2, scores[3]),
  ];
}

function makeSeason({
  season = '2023',
  weeks,
  completedSeason = true,
  winnersBracket = [],
}: {
  season?: string;
  weeks: SeasonData['weeklyMatchups'];
  completedSeason?: boolean;
  winnersBracket?: SeasonData['winnersBracket'];
}): SeasonData {
  return {
    entry: { season, leagueId: `league-${season}`, playoffWeekStart: weeks.length + 1 },
    completedSeason,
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
      { user_id: 'manager-c-co', username: 'c-co', display_name: 'Co-owner C', avatar: null, is_owner: false },
      { user_id: 'manager-d', username: 'd', display_name: 'Manager D', avatar: null, is_owner: false },
    ],
    weeklyMatchups: weeks,
    winnersBracket,
    losersBracket: [],
  };
}

function record(records: ReturnType<typeof calculateStreakRecords>, title: string) {
  const result = records.find((candidate) => candidate.title === title);
  assert.ok(result, `missing record: ${title}`);
  return result;
}

test('returns all 16 streak and milestone records and breaks weekly runs at missing weeks', () => {
  const season = makeSeason({ weeks: [
    makeWeek([100, 90, 80, 70]),
    makeWeek([110, 80, 95, 90]),
    [],
    makeWeek([70, 120, 90, 80]),
  ] });
  const records = calculateStreakRecords([season]);

  assert.equal(records.length, 16);
  const winStreak = record(records, 'Longest Win Streak').rows[0];
  assert.equal(winStreak.managerName, 'Manager A');
  assert.equal(winStreak.value, 2);
  assert.equal(winStreak.context, '2023 · Weeks 1–2');
  assert.equal(record(records, 'Longest Losing Skid').rows[0].managerName, 'Manager B');
  assert.equal(record(records, 'Longest Losing Skid').rows[0].value, 2);
  assert.equal(record(records, 'High-Score Streak').rows[0].value, 2);
  assert.equal(record(records, 'Top-Three Streak').rows[0].value, 2);
  assert.equal(record(records, 'Top-Half Streak').rows[0].value, 2);
  assert.equal(record(records, 'High-Score Drought').rows[0].value, 2);
  assert.ok(record(records, 'Top-Half Drought').rows.some((row) => row.managerIds.includes('manager-b') && row.value === 1));
  assert.ok(record(records, 'Top-Three Streak').rows.some((row) => row.managerIds.includes('manager-c-co') && row.managerName === 'Manager C & Co-owner C'));
});

test('does not count an unavailable bracket as a playoff or championship drought', () => {
  const completeFinal: SeasonData['winnersBracket'] = [
    { r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
  ];
  const seasons = [
    makeSeason({ season: '2022', weeks: [makeWeek([100, 90, 80, 70]), makeWeek([110, 90, 80, 70])], winnersBracket: completeFinal }),
    makeSeason({ season: '2023', weeks: [makeWeek([100, 90, 80, 70]), makeWeek([110, 90, 80, 70])], winnersBracket: [] }),
  ];
  const records = calculateStreakRecords(seasons);

  assert.equal(record(records, 'Playoff Appearance Streak').rows.find((row) => row.managerIds.includes('manager-a'))?.value, 1);
  assert.equal(record(records, 'Championship Streak').rows.find((row) => row.managerIds.includes('manager-a'))?.value, 1);
  assert.equal(record(records, 'Playoff Drought').rows.find((row) => row.managerIds.includes('manager-c'))?.value, 1);
  assert.equal(record(records, 'Championship Drought').rows.find((row) => row.managerIds.includes('manager-c'))?.value, 1);
});

test('counts the active season in playoff and championship droughts', () => {
  const champion: SeasonData['winnersBracket'] = [
    { r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
  ];
  const missedPlayoffs: SeasonData['winnersBracket'] = [
    { r: 1, m: 1, t1: 3, t2: 4, w: 3, l: 4, p: 1 },
  ];
  const seasons = [
    makeSeason({ season: '2023', weeks: [makeWeek([100, 90, 80, 70])], winnersBracket: champion }),
    makeSeason({ season: '2024', weeks: [makeWeek([100, 90, 80, 70])], winnersBracket: missedPlayoffs }),
    makeSeason({ season: '2025', weeks: [makeWeek([100, 90, 80, 70])], completedSeason: false }),
  ];
  const records = calculateStreakRecords(seasons);

  assert.equal(record(records, 'Playoff Drought').rows.find((row) => row.managerIds.includes('manager-a'))?.value, 2);
  assert.equal(record(records, 'Championship Drought').rows.find((row) => row.managerIds.includes('manager-a'))?.value, 2);
});

test('weekly streaks cross adjacent seasons and milestones show career totals', () => {
  const twoWins = [makeWeek([100, 90, 80, 70]), makeWeek([110, 90, 80, 70])];
  const seasons = [
    makeSeason({ season: '2022', weeks: twoWins }),
    makeSeason({ season: '2023', weeks: twoWins }),
  ];
  const records = calculateStreakRecords(seasons);
  const winStreak = record(records, 'Longest Win Streak').rows.find((row) => row.managerIds.includes('manager-a'));
  assert.equal(winStreak?.value, 4);
  assert.equal(record(records, 'Winning-Season Streak').rows.find((row) => row.managerIds.includes('manager-a'))?.value, 2);

  const milestoneSeason = makeSeason({ weeks: Array.from({ length: 12 }, () => makeWeek([250, 90, 80, 70])) });
  const milestones = calculateStreakRecords([milestoneSeason]);
  const wins = record(milestones, 'Win Milestones').rows.find((row) => row.managerIds.includes('manager-a'));
  const points = record(milestones, 'Points Milestones').rows.find((row) => row.managerIds.includes('manager-a'));
  const highScores = record(milestones, 'High-Score Milestones').rows.find((row) => row.managerIds.includes('manager-a'));
  assert.deepEqual([wins?.value, wins?.context], [12, '2023']);
  assert.deepEqual([points?.value, points?.context], [3000, '2023']);
  assert.deepEqual([highScores?.value, highScores?.context], [12, '2023']);
  assert.equal(formatCareerValue(6316.7, 'rounded-points'), '6,317');
});

test('ties break win and loss runs, and incomplete bracket finals stay unknown', () => {
  const tiedWeek = [matchup(1, 1, 100), matchup(2, 1, 100), matchup(3, 2, 80), matchup(4, 2, 70)];
  const incompleteFinal: SeasonData['winnersBracket'] = [
    { r: 1, m: 1, t1: 1, t2: 2, p: 1 },
  ];
  const records = calculateStreakRecords([makeSeason({
    weeks: [makeWeek([110, 90, 80, 70]), tiedWeek, makeWeek([110, 90, 80, 70])],
    winnersBracket: incompleteFinal,
  })]);
  assert.equal(record(records, 'Longest Win Streak').rows.find((row) => row.managerIds.includes('manager-a'))?.value, 1);
  assert.equal(record(records, 'Playoff Appearance Streak').rows.length, 0);
  assert.equal(record(records, 'Championship Drought').rows.length, 0);
});
