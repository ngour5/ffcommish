import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateFrontOfficeRecords,
  type FrontOfficeTransactionEvent,
} from '../lib/front-office-records';
import type { SeasonData } from '../lib/season-data';
import type { SleeperDraft, SleeperDraftPick, SleeperPlayer, SleeperTransaction } from '../lib/sleeper';
import { getDraft, getLeagueTransactions } from '../lib/sleeper';

function matchup(rosterId: number, points: Record<string, number>) {
  const players = Object.keys(points);
  return {
    roster_id: rosterId,
    matchup_id: rosterId <= 2 ? 1 : 2,
    points: Object.values(points).reduce((sum, value) => sum + value, 0),
    players,
    starters: players,
    players_points: points,
  };
}

function week(pointsByRoster: Record<number, Record<string, number>>) {
  return [1, 2, 3, 4].map((rosterId) => matchup(rosterId, pointsByRoster[rosterId] ?? {}));
}

function season(seasonYear: string, weeks: SeasonData['weeklyMatchups'], completedSeason = true): SeasonData {
  const leagueId = `league-${seasonYear}`;
  const managerIds = ['manager-a', 'manager-b', 'manager-c', 'manager-d'];
  return {
    entry: { season: seasonYear, leagueId, playoffWeekStart: 15 },
    completedSeason,
    rosters: managerIds.map((owner_id, index) => ({
      roster_id: index + 1,
      owner_id,
      co_owners: [],
      settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 },
    })),
    users: managerIds.map((user_id, index) => ({
      user_id,
      username: `manager-${index + 1}`,
      display_name: `Manager ${String.fromCharCode(65 + index)}`,
      avatar: null,
      is_owner: false,
    })),
    weeklyMatchups: weeks,
    winnersBracket: [],
    losersBracket: [],
  };
}

function transaction({
  id,
  type,
  status = 'complete',
  rosterIds,
  adds,
  drops,
  bid,
  draftPicks = [],
}: {
  id: string;
  type: SleeperTransaction['type'];
  status?: string;
  rosterIds: number[];
  adds?: Record<string, number>;
  drops?: Record<string, number>;
  bid?: number;
  draftPicks?: SleeperTransaction['draft_picks'];
}): SleeperTransaction {
  return {
    transaction_id: id,
    type,
    status,
    roster_ids: rosterIds,
    adds,
    drops,
    draft_picks: draftPicks,
    settings: bid === undefined ? undefined : { waiver_bid: bid },
  };
}

function draftPick({
  playerId,
  rosterId,
  round,
  slot,
  pickNo,
  keeper = null,
}: {
  playerId: string;
  rosterId: number;
  round: number;
  slot: number;
  pickNo: number;
  keeper?: boolean | null;
}): SleeperDraftPick {
  return {
    player_id: playerId,
    picked_by: `manager-${String.fromCharCode(96 + rosterId)}`,
    roster_id: rosterId,
    round,
    draft_slot: slot,
    pick_no: pickNo,
    is_keeper: keeper,
  };
}

function findRecord(records: ReturnType<typeof calculateFrontOfficeRecords>, title: string) {
  const result = records.find((record) => record.title === title);
  assert.ok(result, `missing record: ${title}`);
  return result;
}

const players: Record<string, SleeperPlayer> = {
  'trade-in': { player_id: 'trade-in', full_name: 'Incoming Player', position: 'QB', team: 'BUF', injury_status: null },
  'trade-out': { player_id: 'trade-out', full_name: 'Outgoing Player', position: 'RB', team: 'BUF', injury_status: null },
  'trade-in-two': { player_id: 'trade-in-two', full_name: 'Second Incoming Player', position: 'WR', team: 'BUF', injury_status: null },
  'trade-out-two': { player_id: 'trade-out-two', full_name: 'Second Outgoing Player', position: 'TE', team: 'BUF', injury_status: null },
  'waiver-good': { player_id: 'waiver-good', full_name: 'Good Pickup', position: 'WR', team: 'BUF', injury_status: null },
  'waiver-bad': { player_id: 'waiver-bad', full_name: 'Bad Pickup', position: 'TE', team: 'BUF', injury_status: null },
  'waiver-zero': { player_id: 'waiver-zero', full_name: 'Zero Bid Pickup', position: 'RB', team: 'BUF', injury_status: null },
  'draft-qb-22': { player_id: 'draft-qb-22', full_name: 'Draft QB 2022', position: 'QB', team: 'BUF', injury_status: null },
  'draft-qb-23': { player_id: 'draft-qb-23', full_name: 'Draft QB 2023', position: 'QB', team: 'BUF', injury_status: null },
  'draft-keeper': { player_id: 'draft-keeper', full_name: 'Keeper Pick', position: 'TE', team: 'BUF', injury_status: null },
  'draft-slot-five': { player_id: 'draft-slot-five', full_name: 'Round Five Pick', position: 'TE', team: 'BUF', injury_status: null },
  'draft-unpaired': { player_id: 'draft-unpaired', full_name: 'Unpaired Draft Pick', position: 'QB', team: 'BUF', injury_status: null },
  'draft-unobserved': { player_id: 'draft-unobserved', full_name: 'Unobserved Draft Pick', position: 'QB', team: 'BUF', injury_status: null },
  'draft-zero': { player_id: 'draft-zero', full_name: 'Zero-Point Draft Pick', position: 'TE', team: 'BUF', injury_status: null },
};

test('calculates all 20 front-office records from completed transactions and drafts', () => {
  const season2022 = season('2022', [week({ 1: { 'draft-qb-22': 30, 'draft-slot-five': 5 } })]);
  const season2023 = season('2023', [
    week({ 1: { 'trade-in': 99, 'trade-in-two': 99, 'waiver-good': 90 }, 2: { 'trade-out': 80, 'trade-out-two': 80 }, 3: {}, 4: {} }),
    week({ 1: { 'trade-in': 20, 'trade-in-two': 7, 'waiver-good': 12 }, 2: { 'trade-out': 40, 'trade-out-two': 5, 'draft-qb-23': 10 }, 3: { 'waiver-bad': 0, 'draft-keeper': 15 }, 4: { 'waiver-zero': 3 } }),
    week({ 1: { 'trade-in': 30, 'trade-in-two': 3, 'waiver-good': 70 }, 2: { 'trade-out': 50, 'trade-out-two': 1 }, 3: {}, 4: { 'waiver-zero': 2 } }),
    week({ 1: {}, 2: { 'waiver-good': 70 }, 3: {}, 4: {} }),
  ]);
  const transactions: FrontOfficeTransactionEvent[] = [
    {
      season: season2023,
      week: 1,
      transaction: transaction({
        id: 'trade-1',
        type: 'trade',
        rosterIds: [1, 2],
        adds: { 'trade-in': 1, 'trade-out': 2, 'trade-in-two': 1, 'trade-out-two': 2 },
        drops: { 'trade-out': 1, 'trade-in': 2, 'trade-out-two': 1, 'trade-in-two': 2 },
      }),
    },
    { season: season2023, week: 1, transaction: transaction({ id: 'waiver-good-1', type: 'waiver', rosterIds: [1], adds: { 'waiver-good': 1 }, bid: 5 }) },
    { season: season2023, week: 1, transaction: transaction({ id: 'waiver-bad-1', type: 'waiver', rosterIds: [3], adds: { 'waiver-bad': 3 }, bid: 10 }) },
    { season: season2023, week: 1, transaction: transaction({ id: 'waiver-zero-1', type: 'waiver', rosterIds: [4], adds: { 'waiver-zero': 4 }, bid: 0 }) },
    { season: season2023, week: 1, transaction: transaction({ id: 'pending-1', type: 'waiver', status: 'pending', rosterIds: [2], adds: { 'waiver-bad': 2 }, bid: 99 }) },
    { season: season2023, week: 3, transaction: transaction({ id: 'drop-good-1', type: 'free_agent', rosterIds: [1], drops: { 'waiver-good': 1 } }) },
  ];
  const drafts = [
    {
      season: season2022,
      draft: { draft_id: 'draft-2022', season: '2022', status: 'complete', slot_to_roster_id: { '1': 1, '3': 3 } } satisfies SleeperDraft,
      picks: [
        draftPick({ playerId: 'draft-qb-22', rosterId: 1, round: 1, slot: 1, pickNo: 1 }),
        draftPick({ playerId: 'draft-slot-five', rosterId: 1, round: 5, slot: 3, pickNo: 19 }),
      ],
    },
    {
      season: season2023,
      draft: { draft_id: 'draft-2023', season: '2023', status: 'complete', slot_to_roster_id: { '1': 1, '3': 3 } } satisfies SleeperDraft,
      picks: [
        draftPick({ playerId: 'draft-qb-23', rosterId: 2, round: 1, slot: 1, pickNo: 1 }),
        draftPick({ playerId: 'draft-keeper', rosterId: 3, round: 5, slot: 3, pickNo: 19, keeper: true }),
      ],
    },
    {
      season: season2023,
      draft: { draft_id: 'draft-paused', season: '2023', status: 'paused', slot_to_roster_id: null } satisfies SleeperDraft,
      picks: [draftPick({ playerId: 'draft-qb-23', rosterId: 1, round: 1, slot: 1, pickNo: 1 })],
    },
  ];
  const records = calculateFrontOfficeRecords({
    seasons: [season2022, season2023],
    transactions,
    drafts,
    players,
  });

  assert.equal(records.length, 20);
  assert.equal(findRecord(records, 'Most Trades').rows[0].value, 1);
  assert.equal(findRecord(records, 'Most Roster Moves').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Most Roster Moves').rows[0].value, 3);
  assert.equal(findRecord(records, 'Most Frequent Trade Partners').rows[0].managerIds.includes('manager-a'), true);
  assert.equal(findRecord(records, 'Career Trade Value').rows.find((row) => row.managerIds.includes('manager-a'))?.value, -36);
  assert.equal(findRecord(records, 'Biggest Trade Heist').rows[0].managerIds[0], 'manager-b');
  assert.equal(findRecord(records, 'Biggest Trade Heist').rows[0].value, 36);
  assert.equal(findRecord(records, 'Costliest Trade Side').rows[0].managerIds[0], 'manager-a');
  assert.equal(findRecord(records, 'Costliest Trade Side').format, 'signed-points');
  assert.equal(findRecord(records, 'Costliest Trade Side').direction, 'low');
  assert.equal(findRecord(records, 'Costliest Trade Side').rows[0].value, -36);
  assert.equal(findRecord(records, 'Career Waiver Value').rows.find((row) => row.managerIds.includes('manager-a'))?.value, 12);
  assert.equal(findRecord(records, 'Greatest Pickup').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Greatest Pickup').rows[0].subjectLabel, 'Good Pickup');
  assert.equal(findRecord(records, 'Greatest Pickup').rows[0].value, 12);
  assert.equal(findRecord(records, 'The Ones That Got Away').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'The Ones That Got Away').rows[0].subjectLabel, 'Good Pickup');
  assert.equal(findRecord(records, 'The Ones That Got Away').rows[0].value, -70);
  assert.equal(findRecord(records, 'Highest FAAB Bid').rows[0].value, 10);
  assert.equal(findRecord(records, 'Highest FAAB Bid').rows[0].subjectLabel, 'Bad Pickup');
  assert.equal(findRecord(records, 'Best FAAB Acquisition').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Best FAAB Acquisition').rows[0].subjectLabel, 'Good Pickup');
  assert.equal(findRecord(records, 'Best FAAB Acquisition').rows[0].value, 12);
  assert.equal(findRecord(records, 'Worst FAAB Acquisition').rows[0].managerName, 'Manager C');
  assert.equal(findRecord(records, 'Worst FAAB Acquisition').rows[0].subjectLabel, 'Bad Pickup');
  assert.equal(findRecord(records, 'Worst FAAB Acquisition').rows[0].value, 0);
  assert.equal(findRecord(records, 'FAAB Return on Investment').rows.find((row) => row.managerIds.includes('manager-a')), undefined);
  assert.equal(findRecord(records, 'FAAB Return on Investment').rows.some((row) => row.managerIds.includes('manager-d')), false);
  assert.equal(findRecord(records, 'Greatest Draft Pick').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Greatest Draft Pick').rows[0].subjectLabel, 'Draft QB 2022');
  assert.equal(findRecord(records, 'Greatest Draft Pick').rows[0].value, 20);
  assert.equal(findRecord(records, 'Biggest Draft Bust').rows[0].managerName, 'Manager B');
  assert.equal(findRecord(records, 'Biggest Draft Bust').rows[0].subjectLabel, 'Draft QB 2023');
  assert.equal(findRecord(records, 'Biggest Draft Bust').rows[0].value, -20);
  assert.equal(findRecord(records, 'Greatest Keeper').rows[0].subjectLabel, 'Keeper Pick');
  assert.equal(findRecord(records, 'Greatest Keeper').rows[0].value, 10);
  assert.equal(findRecord(records, 'Best Career Drafter').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Best Career Drafter').rows[0].value, 20);
  assert.equal(findRecord(records, 'Best Draft Season').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Worst Draft Season').rows[0].managerName, 'Manager B');
  assert.equal(findRecord(records, 'Best Drafter by Position').rows[0].managerName, 'Manager A · QB');
});

test('scores pickup records against dropped players while Career Waiver Value uses claim points', () => {
  const currentSeason = season('2024', [
    week({ 1: { 'waiver-good': 0, 'waiver-bad': 0 }, 2: {}, 3: {}, 4: {} }),
    week({ 1: { 'waiver-good': 5 }, 2: { 'waiver-bad': 24 }, 3: {}, 4: {} }),
    week({ 1: { 'waiver-good': 5 }, 2: { 'waiver-bad': 24 }, 3: {}, 4: {} }),
  ]);
  const records = calculateFrontOfficeRecords({
    seasons: [currentSeason],
    transactions: [{
      season: currentSeason,
      week: 1,
      transaction: transaction({
        id: 'net-waiver-claim',
        type: 'waiver',
        rosterIds: [1],
        adds: { 'waiver-good': 1 },
        drops: { 'waiver-bad': 1 },
        bid: 2,
      }),
    }],
    drafts: [],
    players,
  });

  assert.equal(findRecord(records, 'Career Waiver Value').rows[0]?.value, 10);
  assert.equal(findRecord(records, 'Greatest Pickup').rows[0]?.value, -38);
  assert.equal(findRecord(records, 'The Ones That Got Away').rows[0]?.value, -38);
  assert.equal(findRecord(records, 'Best FAAB Acquisition').rows[0]?.value, -38);
  assert.equal(findRecord(records, 'Worst FAAB Acquisition').rows[0]?.value, -38);
  assert.equal(findRecord(records, 'FAAB Return on Investment').rows.length, 0);
});

test('does not credit a dropped players new roster as the old managers replacement', () => {
  const currentSeason = season('2024', [
    week({ 1: { 'waiver-bad': 0 }, 2: {}, 3: {}, 4: {} }),
    week({ 1: {}, 2: { 'waiver-bad': 24 }, 3: {}, 4: {} }),
    week({ 1: {}, 2: { 'waiver-bad': 24 }, 3: {}, 4: {} }),
  ]);
  const records = calculateFrontOfficeRecords({
    seasons: [currentSeason],
    transactions: [{
      season: currentSeason,
      week: 1,
      transaction: transaction({
        id: 'moved-waiver-claim',
        type: 'free_agent',
        rosterIds: [1, 2],
        adds: { 'waiver-bad': 2 },
        drops: { 'waiver-bad': 1 },
      }),
    }],
    drafts: [],
    players,
  });

  assert.equal(findRecord(records, 'Career Waiver Value').rows[0]?.value, 48);
  assert.equal(findRecord(records, 'Greatest Pickup').rows[0]?.value, 48);
  assert.equal(findRecord(records, 'The Ones That Got Away').rows[0]?.value, -48);
});

test('excludes acquisitions and drops from incomplete matchup groups', () => {
  const currentSeason = season('2024', [
    week({ 1: {}, 2: {}, 3: {}, 4: {} }),
    week({ 1: { 'waiver-good': 12 }, 2: {}, 3: {}, 4: {} }).map((row) => ({ ...row, matchup_id: 0 })),
    week({ 1: {}, 2: {}, 3: {}, 4: {} }),
    week({ 1: {}, 2: { 'waiver-good': 20 }, 3: {}, 4: {} }).map((row) => ({ ...row, matchup_id: 0 })),
  ]);
  const records = calculateFrontOfficeRecords({
    seasons: [currentSeason],
    transactions: [
      {
        season: currentSeason,
        week: 1,
        transaction: transaction({ id: 'waiver-unpaired', type: 'waiver', rosterIds: [1], adds: { 'waiver-good': 1 }, bid: 5 }),
      },
      {
        season: currentSeason,
        week: 3,
        transaction: transaction({ id: 'drop-unpaired', type: 'free_agent', rosterIds: [1, 2], adds: { 'waiver-good': 2 }, drops: { 'waiver-good': 1 } }),
      },
    ],
    drafts: [],
    players,
  });

  assert.equal(findRecord(records, 'Career Waiver Value').rows.find((row) => row.managerName === 'Manager A')?.value, 0);
  assert.equal(findRecord(records, 'Greatest Pickup').rows[0]?.value, 0);
  assert.equal(findRecord(records, 'Best FAAB Acquisition').rows[0]?.value, 0);
  assert.equal(findRecord(records, 'FAAB Return on Investment').rows.length, 0);
  assert.equal(findRecord(records, 'The Ones That Got Away').rows[0]?.value, 0);
});

test('excludes playoff consolation games from transaction values', () => {
  const playoffSeason = season('2024', [
    week({ 1: {}, 2: {}, 3: {}, 4: {} }),
    week({ 1: { 'waiver-good': 12 }, 2: {}, 3: { 'waiver-good': 100 }, 4: {} }),
  ]);
  playoffSeason.entry.playoffWeekStart = 2;
  playoffSeason.winnersBracket = [{ r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2 }];
  playoffSeason.losersBracket = [{ r: 1, m: 1, t1: 3, t2: 4, w: 3, l: 4 }];

  const records = calculateFrontOfficeRecords({
    seasons: [playoffSeason],
    transactions: [
      {
        season: playoffSeason,
        week: 1,
        transaction: transaction({ id: 'winner-bracket-claim', type: 'free_agent', rosterIds: [1], adds: { 'waiver-good': 1 } }),
      },
      {
        season: playoffSeason,
        week: 1,
        transaction: transaction({ id: 'consolation-claim', type: 'free_agent', rosterIds: [3], adds: { 'waiver-good': 3 } }),
      },
    ],
    drafts: [],
    players,
  });

  const bestPickup = findRecord(records, 'Greatest Pickup').rows[0];
  assert.equal(bestPickup.managerName, 'Manager A');
  assert.equal(bestPickup.value, 12);
  assert.equal(findRecord(records, 'Career Waiver Value').rows.find((row) => row.managerName === 'Manager C')?.value, 0);
});

test('excludes draft picks with unknown points and keeps observed zero-point picks', () => {
  const season2022 = season('2022', [week({ 1: { 'draft-qb-22': 40, 'draft-slot-five': 5 } })]);
  const season2023 = season('2023', [
    week({ 1: {}, 2: {}, 3: {}, 4: {} }),
    week({ 1: { 'draft-unpaired': 18 }, 2: {}, 3: {}, 4: { 'draft-zero': 0 } }).map((row) => ({ ...row, matchup_id: 0 })),
  ]);
  const season2024 = season('2024', [week({ 1: {}, 2: {}, 3: {}, 4: {} })]);
  const records = calculateFrontOfficeRecords({
    seasons: [season2022, season2023, season2024],
    transactions: [],
    drafts: [
      {
        season: season2022,
        draft: { draft_id: 'draft-2022', season: '2022', status: 'complete', slot_to_roster_id: { '1': 1 } },
        picks: [
          draftPick({ playerId: 'draft-qb-22', rosterId: 1, round: 1, slot: 1, pickNo: 1 }),
          draftPick({ playerId: 'draft-slot-five', rosterId: 1, round: 5, slot: 3, pickNo: 43 }),
        ],
      },
      {
        season: season2023,
        draft: { draft_id: 'draft-2023', season: '2023', status: 'complete', slot_to_roster_id: { '1': 2 } },
        picks: [
          draftPick({ playerId: 'draft-unpaired', rosterId: 2, round: 1, slot: 1, pickNo: 1 }),
          draftPick({ playerId: 'draft-zero', rosterId: 4, round: 5, slot: 3, pickNo: 43 }),
        ],
      },
      {
        season: season2024,
        draft: { draft_id: 'draft-2024', season: '2024', status: 'complete', slot_to_roster_id: { '1': 3 } },
        picks: [draftPick({ playerId: 'draft-unobserved', rosterId: 3, round: 1, slot: 1, pickNo: 1 })],
      },
    ],
    players,
  });

  assert.equal(findRecord(records, 'Greatest Draft Pick').rows[0]?.subjectLabel, 'Draft QB 2022');
  assert.equal(findRecord(records, 'Greatest Draft Pick').rows[0]?.value, 22);
  assert.equal(findRecord(records, 'Biggest Draft Bust').rows[0]?.subjectLabel, 'Unpaired Draft Pick');
  assert.equal(findRecord(records, 'Biggest Draft Bust').rows[0]?.value, -22);
  assert.equal(findRecord(records, 'Greatest Draft Pick').rows.find((row) => row.subjectLabel === 'Zero-Point Draft Pick')?.value, -5);
  assert.equal(findRecord(records, 'Greatest Draft Pick').rows.some((row) => row.subjectLabel === 'Unobserved Draft Pick'), false);
});

test('does not report FAAB return when a paid claim has missing started-player points', () => {
  const currentSeason = season('2024', [
    week({ 1: {}, 2: {}, 3: {}, 4: {} }),
    [
      {
        ...matchup(1, {}),
        players: ['waiver-bad'],
        starters: ['waiver-bad'],
      },
      matchup(2, {}),
      matchup(3, {}),
      matchup(4, {}),
    ],
    week({ 1: { 'waiver-good': 10 }, 2: {}, 3: {}, 4: {} }),
  ]);
  const records = calculateFrontOfficeRecords({
    seasons: [currentSeason],
    transactions: [
      {
        season: currentSeason,
        week: 2,
        transaction: transaction({ id: 'known-faab-return', type: 'waiver', rosterIds: [1], adds: { 'waiver-good': 1 }, bid: 1 }),
      },
      {
        season: currentSeason,
        week: 1,
        transaction: transaction({ id: 'missing-faab-return', type: 'waiver', rosterIds: [1], adds: { 'waiver-bad': 1 }, bid: 99 }),
      },
    ],
    drafts: [],
    players,
  });

  assert.equal(findRecord(records, 'Highest FAAB Bid').rows[0]?.value, 99);
  assert.equal(findRecord(records, 'FAAB Return on Investment').rows.find((row) => row.managerName === 'Manager A'), undefined);
});

test('filters low-volume FAAB ROI and counts an unobserved current claim as zero', () => {
  const currentSeason = season('2024', [
    week({ 1: {}, 2: {}, 3: {}, 4: {} }),
    week({
      1: {
        'faab-1': 4,
        'faab-2': 4,
        'faab-3': 4,
        'faab-4': 4,
        'faab-outlier': 100,
      },
      2: {},
      3: {},
      4: {},
    }),
  ]);
  const claimIds = ['faab-1', 'faab-2', 'faab-3', 'faab-4'];
  const records = calculateFrontOfficeRecords({
    seasons: [currentSeason],
    transactions: [
      ...claimIds.map((playerId, index) => ({
        season: currentSeason,
        week: 1,
        transaction: transaction({ id: `scored-faab-claim-${index}`, type: 'waiver', rosterIds: [1], adds: { [playerId]: 1 }, bid: 1 }),
      })),
      {
        season: currentSeason,
        week: 2,
        transaction: transaction({ id: 'unrealized-faab-claim', type: 'waiver', rosterIds: [1], adds: { 'waiver-bad': 1 }, bid: 11 }),
      },
      {
        season: currentSeason,
        week: 1,
        transaction: transaction({ id: 'small-sample-outlier', type: 'waiver', rosterIds: [2], adds: { 'faab-outlier': 2 }, bid: 1 }),
      },
    ],
    drafts: [],
    players,
  });

  const roiRows = findRecord(records, 'FAAB Return on Investment').rows;
  assert.equal(roiRows.length, 1);
  assert.equal(roiRows[0].managerName, 'Manager A');
  assert.equal(roiRows[0].value, 16 / 15);
  assert.equal(roiRows[0].context, '$15 spent · 5 paid pickups · 16.0 net started points');
});

test('keeps unsupported and unfinished source rows empty and ignores same-week points', () => {
  const currentSeason = season('2023', [
    week({ 1: { 'waiver-good': 100 }, 2: {}, 3: {}, 4: {} }),
    week({ 1: {}, 2: {}, 3: {}, 4: {} }),
  ], false);
  const records = calculateFrontOfficeRecords({
    seasons: [currentSeason],
    transactions: [{
      season: currentSeason,
      week: 1,
      transaction: transaction({ id: 'same-week', type: 'waiver', rosterIds: [1], adds: { 'waiver-good': 1 }, bid: 0 }),
    }],
    drafts: [{
      season: currentSeason,
      draft: { draft_id: 'incomplete-draft', season: '2023', status: 'complete', slot_to_roster_id: null },
      picks: [draftPick({ playerId: 'waiver-good', rosterId: 1, round: 1, slot: 1, pickNo: 1, keeper: true })],
    }],
    players,
  });
  assert.equal(records.length, 20);
  assert.equal(findRecord(records, 'Greatest Pickup').rows[0].value, 0);
  assert.equal(findRecord(records, 'Highest FAAB Bid').rows.length, 0);
  assert.equal(findRecord(records, 'Greatest Keeper').rows.length, 0);
  assert.equal(findRecord(records, 'Greatest Draft Pick').rows.length, 0);
  assert.equal(findRecord(records, 'Biggest Draft Bust').rows.length, 0);
});

test('counts pick-only trades as activity but leaves player-value records empty', () => {
  const draftSeason = season('2023', [week({ 1: {}, 2: {}, 3: {}, 4: {} })]);
  const records = calculateFrontOfficeRecords({
    seasons: [draftSeason],
    transactions: [{
      season: draftSeason,
      week: 1,
      transaction: transaction({ id: 'pick-only-trade', type: 'trade', rosterIds: [1, 2] }),
    }],
    drafts: [],
    players,
  });
  assert.equal(findRecord(records, 'Most Trades').rows.length, 2);
  assert.equal(findRecord(records, 'Career Trade Value').rows.length, 0);
  assert.equal(findRecord(records, 'Biggest Trade Heist').rows.length, 0);
  assert.equal(findRecord(records, 'Costliest Trade Side').rows.length, 0);
});

test('scores traded picks after their original draft slot has a completed result', () => {
  const tradeSeason = season('2022', [week({})]);
  const draftSeason = season('2023', [week({ 2: { 'draft-qb-23': 10 } })]);
  const records = calculateFrontOfficeRecords({
    seasons: [tradeSeason, draftSeason],
    transactions: [{
      season: tradeSeason,
      week: 1,
      transaction: transaction({
        id: 'future-pick-trade',
        type: 'trade',
        rosterIds: [1, 2],
        draftPicks: [{
          season: '2023',
          round: 1,
          roster_id: 1,
          previous_owner_id: 1,
          owner_id: 2,
        }],
      }),
    }],
    drafts: [{
      season: draftSeason,
      draft: {
        draft_id: 'draft-2023',
        season: '2023',
        status: 'complete',
        slot_to_roster_id: { '1': 1 },
      },
      picks: [draftPick({ playerId: 'draft-qb-23', rosterId: 2, round: 1, slot: 1, pickNo: 1 })],
    }],
    players,
  });

  assert.equal(findRecord(records, 'Career Trade Value').rows.find((row) => row.managerIds.includes('manager-a'))?.value, -10);
  assert.equal(findRecord(records, 'Career Trade Value').rows.find((row) => row.managerIds.includes('manager-b'))?.value, 10);
  assert.equal(findRecord(records, 'Biggest Trade Heist').rows[0].value, 10);
  assert.equal(findRecord(records, 'Biggest Trade Heist').rows[0].managerName, 'Manager B');
  assert.equal(findRecord(records, 'Biggest Trade Heist').rows[0].context.includes('2023 Round 1 pick'), true);
  assert.equal(findRecord(records, 'Costliest Trade Side').rows[0].managerName, 'Manager A');
  assert.equal(findRecord(records, 'Costliest Trade Side').rows[0].value, -10);
});

test('parses Sleeper traded-pick owners and original draft-slot maps', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input) => {
    const url = String(input);
    const payload = url.endsWith('/transactions/1')
      ? [{
        transaction_id: 'pick-trade',
        type: 'trade',
        status: 'complete',
        roster_ids: [1, 2],
        draft_picks: [{
          season: '2023',
          round: 1,
          roster_id: 1,
          previous_owner_id: 1,
          owner_id: 2,
        }],
      }]
      : {
        draft_id: 'draft-2023',
        season: '2023',
        status: 'complete',
        slot_to_roster_id: { '1': 1, '2': 2 },
      };
    return new Response(JSON.stringify(payload), { status: 200 });
  }) as typeof fetch;

  try {
    const [transactions, draft] = await Promise.all([
      getLeagueTransactions('league-2022', 1),
      getDraft('draft-2023'),
    ]);
    assert.deepEqual(transactions[0].draft_picks, [{
      season: '2023',
      round: 1,
      roster_id: 1,
      previous_owner_id: 1,
      owner_id: 2,
    }]);
    assert.deepEqual(draft.slot_to_roster_id, { '1': 1, '2': 2 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('returns all front-office records with empty rows when source history is absent', () => {
  const records = calculateFrontOfficeRecords({ seasons: [], transactions: [], drafts: [], players: {} });
  assert.equal(records.length, 20);
  assert.ok(records.every((record) => record.rows.length === 0));
  assert.deepEqual(records.map(({ id, group, title }) => ({ id, group, title })), [
    { id: 'F01', group: 'Activity', title: 'Most Trades' },
    { id: 'F02', group: 'Activity', title: 'Most Roster Moves' },
    { id: 'F03', group: 'Trades', title: 'Most Frequent Trade Partners' },
    { id: 'F04', group: 'Waivers & FAAB', title: 'Career Waiver Value' },
    { id: 'F05', group: 'Trades', title: 'Career Trade Value' },
    { id: 'F06', group: 'Waivers & FAAB', title: 'Greatest Pickup' },
    { id: 'F07', group: 'Waivers & FAAB', title: 'The Ones That Got Away' },
    { id: 'F08', group: 'Waivers & FAAB', title: 'Highest FAAB Bid' },
    { id: 'F09', group: 'Waivers & FAAB', title: 'Best FAAB Acquisition' },
    { id: 'F10', group: 'Waivers & FAAB', title: 'Worst FAAB Acquisition' },
    { id: 'F11', group: 'Trades', title: 'Biggest Trade Heist' },
    { id: 'F12', group: 'Trades', title: 'Costliest Trade Side' },
    { id: 'F13', group: 'Draft', title: 'Greatest Draft Pick' },
    { id: 'F14', group: 'Draft', title: 'Biggest Draft Bust' },
    { id: 'F15', group: 'Draft', title: 'Greatest Keeper' },
    { id: 'F16', group: 'Draft', title: 'Best Career Drafter' },
    { id: 'F17', group: 'Draft', title: 'Best Draft Season' },
    { id: 'F18', group: 'Draft', title: 'Worst Draft Season' },
    { id: 'F19', group: 'Draft', title: 'Best Drafter by Position' },
    { id: 'F20', group: 'Waivers & FAAB', title: 'FAAB Return on Investment' },
  ]);
});
