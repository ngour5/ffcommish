import type { League, Roster, LeagueUser, Matchup, NFLState, SleeperPlayer } from './sleeper';

export const USE_MOCK_DATA = process.env.NEXT_PUBLIC_USE_MOCK_DATA === 'true';

export const mockLeague: League = {
  league_id: 'mock_league_1',
  name: '99k Fantasy Football',
  season: '2024',
  total_rosters: 12,
  status: 'in_season',
  commissioner_id: 'user_1',
  avatar: null,
  previous_league_id: null,
};

export const mockUsers: LeagueUser[] = [
  { user_id: 'user_1', username: 'commish_king', display_name: 'CommishKing', avatar: null, is_owner: true, metadata: { team_name: 'The Grid Iron Throne' } },
  { user_id: 'user_2', username: 'gridiron_guru', display_name: 'GridironGuru', avatar: null, is_owner: false, metadata: { team_name: 'Guru Gang' } },
  { user_id: 'user_3', username: 'touchdown_tony', display_name: 'TouchdownTony', avatar: null, is_owner: false, metadata: { team_name: 'Tony\'s Titans' } },
  { user_id: 'user_4', username: 'blitz_queen', display_name: 'BlitzQueen', avatar: null, is_owner: false, metadata: { team_name: 'Blitz Royale' } },
  { user_id: 'user_5', username: 'fantasy_oracle', display_name: 'FantasyOracle', avatar: null, is_owner: false, metadata: { team_name: 'Oracle FC' } },
  { user_id: 'user_6', username: 'end_zone_evan', display_name: 'EndZoneEvan', avatar: null, is_owner: false, metadata: { team_name: 'End Zone Elite' } },
  { user_id: 'user_7', username: 'redzone_rach', display_name: 'RedZoneRach', avatar: null, is_owner: false, metadata: { team_name: 'Red Zone Raiders' } },
  { user_id: 'user_8', username: 'sack_master', display_name: 'SackMaster', avatar: null, is_owner: false, metadata: { team_name: 'Sack City' } },
  { user_id: 'user_9', username: 'pigskin_pete', display_name: 'PigskinPete', avatar: null, is_owner: false, metadata: { team_name: 'Pete\'s Pigskins' } },
  { user_id: 'user_10', username: 'hail_mary_hank', display_name: 'HailMaryHank', avatar: null, is_owner: false, metadata: { team_name: 'Hail Mary Heroes' } },
  { user_id: 'user_11', username: 'spiral_sara', display_name: 'SpiralSara', avatar: null, is_owner: false, metadata: { team_name: 'Sara\'s Spirals' } },
  { user_id: 'user_12', username: 'first_down_fred', display_name: 'FirstDownFred', avatar: null, is_owner: false, metadata: { team_name: 'First & Fred' } },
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

export const mockPlayers: Record<string, SleeperPlayer> = {
  p001: { player_id: 'p001', full_name: 'Josh Allen', position: 'QB', team: 'BUF', injury_status: null },
  p002: { player_id: 'p002', full_name: 'Lamar Jackson', position: 'QB', team: 'BAL', injury_status: null },
  p003: { player_id: 'p003', full_name: 'Jalen Hurts', position: 'QB', team: 'PHI', injury_status: 'Questionable' },
  p004: { player_id: 'p004', full_name: 'Patrick Mahomes', position: 'QB', team: 'KC', injury_status: null },
  p005: { player_id: 'p005', full_name: 'Christian McCaffrey', position: 'RB', team: 'SF', injury_status: 'Out' },
  p006: { player_id: 'p006', full_name: 'Breece Hall', position: 'RB', team: 'NYJ', injury_status: null },
  p007: { player_id: 'p007', full_name: 'Derrick Henry', position: 'RB', team: 'BAL', injury_status: null },
  p008: { player_id: 'p008', full_name: 'Saquon Barkley', position: 'RB', team: 'PHI', injury_status: null },
  p009: { player_id: 'p009', full_name: "Ja'Marr Chase", position: 'WR', team: 'CIN', injury_status: null },
  p010: { player_id: 'p010', full_name: 'Tyreek Hill', position: 'WR', team: 'MIA', injury_status: 'Questionable' },
  p011: { player_id: 'p011', full_name: 'CeeDee Lamb', position: 'WR', team: 'DAL', injury_status: null },
  p012: { player_id: 'p012', full_name: 'Stefon Diggs', position: 'WR', team: 'HOU', injury_status: null },
  p013: { player_id: 'p013', full_name: 'Sam LaPorta', position: 'TE', team: 'DET', injury_status: null },
  p014: { player_id: 'p014', full_name: 'Travis Kelce', position: 'TE', team: 'KC', injury_status: null },
  p015: { player_id: 'p015', full_name: 'Mark Andrews', position: 'TE', team: 'BAL', injury_status: 'Doubtful' },
  p016: { player_id: 'p016', full_name: 'Tyler Bass', position: 'K', team: 'BUF', injury_status: null },
  p017: { player_id: 'p017', full_name: 'Evan McPherson', position: 'K', team: 'CIN', injury_status: null },
  p018: { player_id: 'p018', full_name: 'Eagles DEF', position: 'DEF', team: 'PHI', injury_status: null },
  p019: { player_id: 'p019', full_name: 'Bills DEF', position: 'DEF', team: 'BUF', injury_status: null },
  p020: { player_id: 'p020', full_name: 'Austin Ekeler', position: 'RB', team: 'WSH', injury_status: null },
  p021: { player_id: 'p021', full_name: 'Cooper Kupp', position: 'WR', team: 'LAR', injury_status: 'Questionable' },
  p022: { player_id: 'p022', full_name: 'Puka Nacua', position: 'WR', team: 'LAR', injury_status: null },
  p023: { player_id: 'p023', full_name: 'Tony Pollard', position: 'RB', team: 'TEN', injury_status: null },
  p024: { player_id: 'p024', full_name: 'David Njoku', position: 'TE', team: 'CLE', injury_status: null },
  p025: { player_id: 'p025', full_name: 'Jordan Love', position: 'QB', team: 'GB', injury_status: null },
  p026: { player_id: 'p026', full_name: 'Amon-Ra St. Brown', position: 'WR', team: 'DET', injury_status: null },
  p027: { player_id: 'p027', full_name: 'Ravens DEF', position: 'DEF', team: 'BAL', injury_status: null },
  p028: { player_id: 'p028', full_name: 'Harrison Butker', position: 'K', team: 'KC', injury_status: null },
  p029: { player_id: 'p029', full_name: 'Jahmyr Gibbs', position: 'RB', team: 'DET', injury_status: null },
  p030: { player_id: 'p030', full_name: 'Davante Adams', position: 'WR', team: 'LV', injury_status: null },
};

const STARTERS_A = ['p001', 'p005', 'p007', 'p009', 'p011', 'p020', 'p014', 'p016', 'p018'];
const BENCH_A    = ['p021', 'p023', 'p025', 'p030', 'p010', 'p015'];

const STARTERS_B = ['p002', 'p006', 'p008', 'p010', 'p012', 'p022', 'p013', 'p017', 'p019'];
const BENCH_B    = ['p020', 'p024', 'p026', 'p003', 'p029', 'p023'];

const STARTERS_C = ['p003', 'p007', 'p006', 'p011', 'p009', 'p029', 'p015', 'p028', 'p027'];
const BENCH_C    = ['p004', 'p022', 'p030', 'p025', 'p005', 'p021'];

const STARTERS_D = ['p004', 'p008', 'p029', 'p026', 'p030', 'p023', 'p024', 'p016', 'p018'];
const BENCH_D    = ['p001', 'p011', 'p007', 'p013', 'p002', 'p010'];

function makePoints(starters: string[], bench: string[], week: number): Record<string, number> {
  const seed = week * 7;
  const pts: Record<string, number> = {};
  const starterRanges: Record<string, [number, number]> = {
    QB: [15, 35], RB: [5, 25], WR: [5, 20], TE: [3, 15], K: [5, 12], DEF: [3, 15],
  };
  starters.forEach((id, i) => {
    const player = mockPlayers[id];
    const pos = player?.position ?? 'WR';
    const [lo, hi] = starterRanges[pos] ?? [5, 20];
    pts[id] = Math.round(((lo + ((hi - lo) * ((id.charCodeAt(1) + seed + i * 3) % 100)) / 100) + Number.EPSILON) * 10) / 10;
  });
  bench.forEach((id, i) => {
    pts[id] = Math.round(((1 + ((id.charCodeAt(1) + seed + i * 5) % 140) / 10) + Number.EPSILON) * 10) / 10;
  });
  return pts;
}

function generateMatchups(week: number): Matchup[] {
  const base = week * 10;
  const rosterConfigs = [
    { roster_id: 1, matchup_id: 1, starters: STARTERS_A, bench: BENCH_A },
    { roster_id: 2, matchup_id: 1, starters: STARTERS_B, bench: BENCH_B },
    { roster_id: 3, matchup_id: 2, starters: STARTERS_C, bench: BENCH_C },
    { roster_id: 4, matchup_id: 2, starters: STARTERS_D, bench: BENCH_D },
    { roster_id: 5, matchup_id: 3, starters: STARTERS_A, bench: BENCH_C },
    { roster_id: 6, matchup_id: 3, starters: STARTERS_B, bench: BENCH_D },
    { roster_id: 7, matchup_id: 4, starters: STARTERS_C, bench: BENCH_A },
    { roster_id: 8, matchup_id: 4, starters: STARTERS_D, bench: BENCH_B },
    { roster_id: 9, matchup_id: 5, starters: STARTERS_A, bench: BENCH_D },
    { roster_id: 10, matchup_id: 5, starters: STARTERS_B, bench: BENCH_A },
    { roster_id: 11, matchup_id: 6, starters: STARTERS_C, bench: BENCH_B },
    { roster_id: 12, matchup_id: 6, starters: STARTERS_D, bench: BENCH_C },
  ];

  const pointOffsets = [120, 98, 115, 104, 110, 88, 102, 91, 95, 79, 85, 72];
  const pointMults   = [0.3, 0.2, 0.25, 0.15, 0.1, 0.2, 0.05, 0.1, 0.15, 0.05, 0.1, 0.08];

  return rosterConfigs.map((cfg, i) => {
    const players_points = makePoints(cfg.starters, cfg.bench, week);
    return {
      roster_id: cfg.roster_id,
      matchup_id: cfg.matchup_id,
      points: pointOffsets[i] + base * pointMults[i],
      starters: cfg.starters,
      players: [...cfg.starters, ...cfg.bench],
      players_points,
    };
  });
}

export { generateMatchups };

export const mockMatchups: Record<number, Matchup[]> = {
  1: generateMatchups(1),
  2: generateMatchups(2),
  3: generateMatchups(3),
  4: generateMatchups(4),
  5: generateMatchups(5),
};

export const mockNFLState: NFLState = {
  season: '2024',
  week: 5,
  season_type: 'regular',
  display_week: 5,
};
