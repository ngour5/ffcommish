import { describe, expect, it } from 'vitest';
import {
  buildFrequentOwners,
  buildLeaguePlayerIndex,
  combineFrequentOwners,
  completedWeeksForSeason,
} from './players';
import type { LeagueUser, Matchup, Roster, SleeperPlayer } from './sleeper';

const rosters: Roster[] = [
  {
    roster_id: 1,
    owner_id: 'owner-1',
    co_owners: null,
    settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 },
  },
  {
    roster_id: 2,
    owner_id: 'owner-2',
    co_owners: null,
    settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 },
  },
];

const users: LeagueUser[] = [
  { user_id: 'owner-1', username: 'one', display_name: 'Owner One', avatar: null, is_owner: false },
  { user_id: 'owner-2', username: 'two', display_name: 'Owner Two', avatar: null, is_owner: false },
];

function matchup(
  rosterId: number,
  matchupId: number,
  points: number,
  playerPoints: number,
  starters: string[],
): Matchup {
  return {
    roster_id: rosterId,
    matchup_id: matchupId,
    points,
    players: ['player-1'],
    starters,
    players_points: { 'player-1': playerPoints },
  };
}

describe('buildLeaguePlayerIndex', () => {
  it('returns every player in the Sleeper directory with searchable metadata', () => {
    const players: Record<string, SleeperPlayer> = {
      'player-1': { player_id: 'player-1', full_name: 'Player One', position: 'RB', team: 'NYJ', injury_status: null },
      'player-2': { player_id: 'player-2', full_name: 'Player Two', position: 'WR', team: null, injury_status: null },
    };

    expect(buildLeaguePlayerIndex(players)).toEqual([
      { playerId: 'player-1', name: 'Player One', position: 'RB', team: 'NYJ' },
      { playerId: 'player-2', name: 'Player Two', position: 'WR', team: null },
    ]);
  });
});

describe('buildFrequentOwners', () => {
  it('splits starter and bench points and records each rostered matchup result', () => {
    const rows = buildFrequentOwners({
      playerId: 'player-1',
      rosters,
      users,
      weeklyMatchups: [
        [matchup(1, 1, 120, 18, ['player-1']), matchup(2, 1, 100, 24, [])],
        [matchup(1, 2, 90, 8, []), matchup(2, 2, 110, 12, ['player-1'])],
      ],
    });

    expect(rows).toEqual([
      {
        rosterId: 1,
        ownerName: 'Owner One',
        teamName: 'Owner One',
        pointsFor: 18,
        benchPoints: 8,
        startingWins: 1,
        startingLosses: 0,
        startingTies: 0,
        rosteredWins: 1,
        rosteredLosses: 1,
        rosteredTies: 0,
        weeksRostered: 2,
      },
      {
        rosterId: 2,
        ownerName: 'Owner Two',
        teamName: 'Owner Two',
        pointsFor: 12,
        benchPoints: 24,
        startingWins: 1,
        startingLosses: 0,
        startingTies: 0,
        rosteredWins: 1,
        rosteredLosses: 1,
        rosteredTies: 0,
        weeksRostered: 2,
      },
    ]);
  });

  it('keeps an owner row when a player week has no matchup opponent', () => {
    const rows = buildFrequentOwners({
      playerId: 'player-1',
      rosters,
      users,
      weeklyMatchups: [[matchup(1, 0, 0, 5, ['player-1'])]],
    });

    expect(rows[0]).toMatchObject({
      weeksRostered: 1,
      pointsFor: 5,
      startingWins: 0,
      startingLosses: 0,
      startingTies: 0,
      rosteredWins: 0,
      rosteredLosses: 0,
      rosteredTies: 0,
    });
  });
});

describe('combineFrequentOwners', () => {
  it('merges the same owner across seasons and re-sorts by total weeks', () => {
    expect(combineFrequentOwners([
      [{
        rosterId: 1,
        ownerName: 'Owner One',
        teamName: 'Old Team',
        pointsFor: 20,
        benchPoints: 4,
        startingWins: 1,
        startingLosses: 0,
        startingTies: 0,
        rosteredWins: 1,
        rosteredLosses: 0,
        rosteredTies: 0,
        weeksRostered: 1,
      }],
      [{
        rosterId: 7,
        ownerName: 'owner one',
        teamName: 'New Team',
        pointsFor: 30,
        benchPoints: 2,
        startingWins: 0,
        startingLosses: 1,
        startingTies: 0,
        rosteredWins: 0,
        rosteredLosses: 1,
        rosteredTies: 0,
        weeksRostered: 2,
      }],
    ])).toEqual([{
      rosterId: 1,
      ownerName: 'Owner One',
      teamName: 'Owner One',
      pointsFor: 50,
      benchPoints: 6,
      startingWins: 1,
      startingLosses: 1,
      startingTies: 0,
      rosteredWins: 1,
      rosteredLosses: 1,
      rosteredTies: 0,
      weeksRostered: 3,
    }]);
  });
});

describe('completedWeeksForSeason', () => {
  it('uses the full fantasy season for past leagues', () => {
    expect(completedWeeksForSeason({ leagueSeason: '2024', nflSeason: '2025', displayWeek: 3 })).toBe(18);
  });

  it('excludes the in-progress display week for the current season', () => {
    expect(completedWeeksForSeason({ leagueSeason: '2025', nflSeason: '2025', displayWeek: 8 })).toBe(7);
  });
});
