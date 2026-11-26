import { describe, expect, it } from 'vitest';
import { buildSeasonGraph } from './season-graph';
import {
  deriveSeasonStats,
  rankThrough,
  recordThrough,
  streakThrough,
  type SeasonGraphData,
} from './season-graph-stats';
import type { League, LeagueUser, Matchup, Roster } from './sleeper';

function data(overrides: Partial<SeasonGraphData> & Pick<SeasonGraphData, 'scores' | 'opponents'>): SeasonGraphData {
  const teamCount = overrides.scores[0]?.length ?? 4;
  return {
    leagueName: 'Test League',
    season: '2026',
    regularWeeks: overrides.opponents.length,
    completedWeeks: overrides.scores.length,
    playoffTeams: 2,
    medianGame: false,
    divisionNames: {},
    teams: Array.from({ length: teamCount }, (_, i) => ({
      rosterId: i + 1,
      name: `Team ${i + 1}`,
      owners: [`owner${i + 1}`],
      division: null,
    })),
    viewer: null,
    ...overrides,
  };
}

// Four teams: 0 v 1 and 2 v 3, then 0 v 2 and 1 v 3, then 0 v 3 and 1 v 2.
const OPPONENTS = [
  [1, 0, 3, 2],
  [2, 3, 0, 1],
  [3, 2, 1, 0],
];

describe('deriveSeasonStats', () => {
  const stats = deriveSeasonStats(data({
    scores: [
      [100, 90, 80, 120],
      [110, 70, 95, 60],
      [100, 100, 85, 130],
    ],
    opponents: OPPONENTS,
  }));

  it('builds cumulative records and points', () => {
    expect(stats.results[0]).toEqual(['W', 'W', 'L']);
    expect(recordThrough(stats, 0, 2)).toBe('2-1');
    expect(stats.pointsFor[0]).toEqual([100, 210, 310]);
    expect(stats.pointsAgainst[0]).toEqual([90, 185, 315]);
  });

  it('records a tie as half a win', () => {
    expect(stats.results[1][2]).toBe('W');
    const tied = deriveSeasonStats(data({ scores: [[100, 100, 80, 90]], opponents: [[1, 0, 3, 2]] }));
    expect(tied.results[0][0]).toBe('T');
    expect(recordThrough(tied, 0, 0)).toBe('0-0-1');
    expect(tied.winValue[0][0]).toBe(0.5);
  });

  it('counts all-play wins against every other team', () => {
    // Week 1: team 3 (120) beats all three others; team 2 (80) beats nobody.
    expect(stats.allPlayWins[3][0]).toBe(3);
    expect(stats.allPlayWins[2][0]).toBe(0);
  });

  it('tracks weekly median and the league-average points for', () => {
    expect(stats.weeklyMedian[0]).toBe(95);
    expect(stats.averagePointsFor[0]).toBe(97.5);
  });

  it('seeds by win value, then points for', () => {
    // Through week 2: team 0 is 2-0, teams 3 (180 pts) and 1 (160 pts) are 1-1, team 2 is 0-2.
    expect(stats.seedOrder[1]).toEqual([0, 3, 1, 2]);
    expect(stats.seed[3][1]).toBe(2);
    expect(stats.seed[1][1]).toBe(3);
    expect(stats.bubble[1]).toBe(1);
  });

  it('puts division leaders in the top seeds even with a worse record', () => {
    const divisional = deriveSeasonStats(data({
      scores: [[100, 90, 80, 120]],
      opponents: OPPONENTS.slice(0, 1),
      teams: [
        { rosterId: 1, name: 'A', owners: [], division: 1 },
        { rosterId: 2, name: 'B', owners: [], division: 2 },
        { rosterId: 3, name: 'C', owners: [], division: 2 },
        { rosterId: 4, name: 'D', owners: [], division: 1 },
      ],
    }));
    // Week 1: D (1-0, 120) and A (1-0, 100) share division 1; B (0-1, 90) leads division 2.
    expect([...divisional.divisionLeaders[0]].sort()).toEqual([1, 3]);
    // So 0-1 B takes the 2 seed ahead of 1-0 A.
    expect(divisional.seedOrder[0]).toEqual([3, 1, 0, 2]);
    expect(divisional.bubble[0]).toBe(0);
  });

  it('skips byes: no result, no points against', () => {
    const bye = deriveSeasonStats(data({
      scores: [[100, 90, 80]],
      opponents: [[1, 0, null]],
    }));
    expect(bye.results[2][0]).toBeNull();
    expect(recordThrough(bye, 2, 0)).toBe('0-0');
    expect(bye.pointsAgainst[2][0]).toBe(0);
    expect(bye.pointsFor[2][0]).toBe(80);
  });

  it('adds a median game to the record but not to head-to-head', () => {
    const withMedian = deriveSeasonStats(data({
      scores: [[100, 90, 80, 120]],
      opponents: [[1, 0, 3, 2]],
      medianGame: true,
    }));
    // Median is 95: team 0 beats team 1 and the median.
    expect(recordThrough(withMedian, 0, 0)).toBe('2-0');
    // Team 1 loses both.
    expect(recordThrough(withMedian, 1, 0)).toBe('0-2');
    expect(withMedian.h2hWinValue[0][0]).toBe(1);
  });

  it('ranks a cumulative series and finds streaks', () => {
    // Through week 3: teams 0 and 3 have 310, teams 1 and 2 have 260. Ties share a rank.
    expect(rankThrough(stats.pointsFor, 3, 2)).toBe(1);
    expect(rankThrough(stats.pointsFor, 1, 2)).toBe(3);
    expect(streakThrough(stats, 0, 1)).toEqual({ result: 'W', length: 2 });
    expect(streakThrough(stats, 0, 2)).toEqual({ result: 'L', length: 1 });
  });

  it('handles a season with no completed weeks', () => {
    const empty = deriveSeasonStats(data({ scores: [], opponents: OPPONENTS, completedWeeks: 0 }));
    expect(empty.weeks).toBe(0);
    expect(empty.seedOrder).toEqual([]);
  });
});

describe('buildSeasonGraph', () => {
  const league = {
    league_id: 'L',
    name: 'Test League',
    season: '2026',
    total_rosters: 4,
    status: 'in_season',
    commissioner_id: 'u1',
    avatar: null,
    previous_league_id: null,
    settings: { playoff_week_start: 4, playoff_teams: 2, divisions: 2 },
    metadata: { division_1: 'North', division_2: 'South' },
  } as League;

  const rosters = [4, 2, 3, 1].map((id) => ({
    roster_id: id,
    owner_id: `u${id}`,
    co_owners: id === 2 ? ['viewer'] : null,
    settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0, division: id <= 2 ? 1 : 2 },
  })) as Roster[];

  const users = [1, 2, 3, 4].map((id) => ({
    user_id: `u${id}`,
    username: `owner${id}`,
    display_name: `owner${id}`,
    avatar: null,
    is_owner: id === 1,
    metadata: { team_name: `Team ${id}` },
  })) as LeagueUser[];

  const m = (rosterId: number, matchupId: number, points: number) =>
    ({ roster_id: rosterId, matchup_id: matchupId, points, players: [], starters: [], players_points: {} }) as Matchup;

  const weeklyMatchups = [
    [m(1, 1, 100), m(2, 1, 90), m(3, 2, 80), m(4, 2, 120)],
    [m(1, 1, 110), m(3, 1, 95), m(2, 2, 70), m(4, 2, 60)],
    // Week 3 is scheduled but unplayed.
    [m(1, 1, 0), m(4, 1, 0), m(2, 2, 0), m(3, 2, 0)],
  ];

  const graph = buildSeasonGraph({
    league,
    rosters,
    users,
    weeklyMatchups,
    completedWeeks: 2,
    viewerSleeperId: 'viewer',
  });

  it('orders teams by roster ID and keeps names, owners and divisions', () => {
    expect(graph.teams.map((t) => t.rosterId)).toEqual([1, 2, 3, 4]);
    expect(graph.teams[0]).toEqual({ rosterId: 1, name: 'Team 1', owners: ['owner1'], division: 1 });
    expect(graph.divisionNames).toEqual({ 1: 'North', 2: 'South' });
  });

  it('keeps scores for completed weeks and opponents for every week', () => {
    expect(graph.regularWeeks).toBe(3);
    expect(graph.scores).toEqual([
      [100, 90, 80, 120],
      [110, 70, 95, 60],
    ]);
    expect(graph.opponents).toEqual([
      [1, 0, 3, 2],
      [2, 3, 0, 1],
      [3, 2, 1, 0],
    ]);
  });

  it('finds the viewer through co-ownership', () => {
    expect(graph.viewer).toBe(1);
  });

  it('caps completed weeks at the regular season', () => {
    const capped = buildSeasonGraph({ league, rosters, users, weeklyMatchups, completedWeeks: 17 });
    expect(capped.completedWeeks).toBe(3);
    expect(capped.viewer).toBeNull();
  });

  it('drops divisions when the league has only one', () => {
    const flat = buildSeasonGraph({
      league: { ...league, settings: { ...league.settings, divisions: 0 } },
      rosters,
      users,
      weeklyMatchups,
      completedWeeks: 2,
    });
    expect(flat.teams.every((t) => t.division === null)).toBe(true);
    expect(flat.divisionNames).toEqual({});
  });
});
