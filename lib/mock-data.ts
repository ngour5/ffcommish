import type { League, Roster, LeagueUser, Matchup, NFLState } from './sleeper';

export const USE_MOCK_DATA = process.env.NEXT_PUBLIC_USE_MOCK_DATA === 'true';

export const mockLeague: League = {
  league_id: 'mock_league_1',
  name: '99k Fantasy Football',
  season: '2024',
  total_rosters: 12,
  status: 'in_season',
  commissioner_id: 'user_1',
  avatar: null,
};

export const mockUsers: LeagueUser[] = [
  { user_id: 'user_1', username: 'commish_king', display_name: 'CommishKing', avatar: null, is_owner: true },
  { user_id: 'user_2', username: 'gridiron_guru', display_name: 'GridironGuru', avatar: null, is_owner: false },
  { user_id: 'user_3', username: 'touchdown_tony', display_name: 'TouchdownTony', avatar: null, is_owner: false },
  { user_id: 'user_4', username: 'blitz_queen', display_name: 'BlitzQueen', avatar: null, is_owner: false },
  { user_id: 'user_5', username: 'fantasy_oracle', display_name: 'FantasyOracle', avatar: null, is_owner: false },
  { user_id: 'user_6', username: 'end_zone_evan', display_name: 'EndZoneEvan', avatar: null, is_owner: false },
  { user_id: 'user_7', username: 'redzone_rach', display_name: 'RedZoneRach', avatar: null, is_owner: false },
  { user_id: 'user_8', username: 'sack_master', display_name: 'SackMaster', avatar: null, is_owner: false },
  { user_id: 'user_9', username: 'pigskin_pete', display_name: 'PigskinPete', avatar: null, is_owner: false },
  { user_id: 'user_10', username: 'hail_mary_hank', display_name: 'HailMaryHank', avatar: null, is_owner: false },
  { user_id: 'user_11', username: 'spiral_sara', display_name: 'SpiralSara', avatar: null, is_owner: false },
  { user_id: 'user_12', username: 'first_down_fred', display_name: 'FirstDownFred', avatar: null, is_owner: false },
];

export const mockRosters: Roster[] = [
  { roster_id: 1, owner_id: 'user_1', settings: { wins: 4, losses: 0, ties: 0, fpts: 612, fpts_decimal: 40 } },
  { roster_id: 2, owner_id: 'user_2', settings: { wins: 3, losses: 1, ties: 0, fpts: 578, fpts_decimal: 20 } },
  { roster_id: 3, owner_id: 'user_3', settings: { wins: 3, losses: 1, ties: 0, fpts: 561, fpts_decimal: 80 } },
  { roster_id: 4, owner_id: 'user_4', settings: { wins: 3, losses: 1, ties: 0, fpts: 544, fpts_decimal: 60 } },
  { roster_id: 5, owner_id: 'user_5', settings: { wins: 2, losses: 2, ties: 0, fpts: 533, fpts_decimal: 10 } },
  { roster_id: 6, owner_id: 'user_6', settings: { wins: 2, losses: 2, ties: 0, fpts: 510, fpts_decimal: 90 } },
  { roster_id: 7, owner_id: 'user_7', settings: { wins: 2, losses: 2, ties: 0, fpts: 498, fpts_decimal: 30 } },
  { roster_id: 8, owner_id: 'user_8', settings: { wins: 1, losses: 3, ties: 0, fpts: 477, fpts_decimal: 70 } },
  { roster_id: 9, owner_id: 'user_9', settings: { wins: 1, losses: 3, ties: 0, fpts: 455, fpts_decimal: 50 } },
  { roster_id: 10, owner_id: 'user_10', settings: { wins: 1, losses: 3, ties: 0, fpts: 432, fpts_decimal: 20 } },
  { roster_id: 11, owner_id: 'user_11', settings: { wins: 0, losses: 4, ties: 0, fpts: 411, fpts_decimal: 60 } },
  { roster_id: 12, owner_id: 'user_12', settings: { wins: 0, losses: 4, ties: 0, fpts: 388, fpts_decimal: 90 } },
];

function generateMatchups(week: number): Matchup[] {
  const base = week * 10;
  return [
    { roster_id: 1, matchup_id: 1, points: 120 + base * 0.3, players: [], starters: [] },
    { roster_id: 2, matchup_id: 1, points: 98 + base * 0.2, players: [], starters: [] },
    { roster_id: 3, matchup_id: 2, points: 115 + base * 0.25, players: [], starters: [] },
    { roster_id: 4, matchup_id: 2, points: 104 + base * 0.15, players: [], starters: [] },
    { roster_id: 5, matchup_id: 3, points: 110 + base * 0.1, players: [], starters: [] },
    { roster_id: 6, matchup_id: 3, points: 88 + base * 0.2, players: [], starters: [] },
    { roster_id: 7, matchup_id: 4, points: 102 + base * 0.05, players: [], starters: [] },
    { roster_id: 8, matchup_id: 4, points: 91 + base * 0.1, players: [], starters: [] },
    { roster_id: 9, matchup_id: 5, points: 95 + base * 0.15, players: [], starters: [] },
    { roster_id: 10, matchup_id: 5, points: 79 + base * 0.05, players: [], starters: [] },
    { roster_id: 11, matchup_id: 6, points: 85 + base * 0.1, players: [], starters: [] },
    { roster_id: 12, matchup_id: 6, points: 72 + base * 0.08, players: [], starters: [] },
  ];
}

export const mockMatchups: Record<number, Matchup[]> = {
  1: generateMatchups(1),
  2: generateMatchups(2),
  3: generateMatchups(3),
  4: generateMatchups(4),
};

export const mockNFLState: NFLState = {
  season: '2024',
  week: 5,
  season_type: 'regular',
  display_week: 5,
};
