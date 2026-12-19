import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildSleeperPlayerIndex,
  shortRealName,
  resolveSleeperPlayerId,
  rosterPositionsFromSlots,
  suggestOwnerMap,
  toSleeperLeague,
  toSleeperMatchups,
  toSleeperRosters,
  toSleeperTransactions,
  toSleeperUsers,
  toSleeperWinnersBracket,
  type EspnLeagueData,
  type EspnScheduleGame,
} from './espn';
import { espnOwnerId, isEspnLeagueId, parseEspnLeagueId } from './espn-id';
import { espnPasteUrl, parseEspnPaste, trimEspnSeason } from './espn-snapshot';
import type { SleeperPlayer } from './sleeper';

const ALICE = '{AAAA-1111}';
const BOB = '{BBBB-2222}';
const CARA = '{CCCC-3333}';
const DAN = '{DDDD-4444}';

const LINK = {
  espnLeagueId: '12345',
  seasons: [2020, 2021, 2022],
  ownerMap: { [ALICE]: 'sleeper-alice', [BOB]: 'sleeper-bob' } as Record<string, string>,
};

function game(
  matchupPeriodId: number,
  home: number,
  away: number,
  homePoints: number,
  awayPoints: number,
  extra: Partial<EspnScheduleGame> = {},
): EspnScheduleGame {
  return {
    matchupPeriodId,
    home: { teamId: home, totalPoints: homePoints },
    away: { teamId: away, totalPoints: awayPoints },
    winner: homePoints > awayPoints ? 'HOME' : homePoints < awayPoints ? 'AWAY' : 'TIE',
    playoffTierType: 'NONE',
    ...extra,
  };
}

/** Four teams, two regular-season weeks, then a two-round playoff (semis, final + 3rd place). */
function season(): EspnLeagueData {
  return {
    settings: {
      name: 'Old ESPN League',
      scheduleSettings: {
        matchupPeriodCount: 2,
        playoffTeamCount: 4,
        matchupPeriods: { 1: [1], 2: [2], 3: [3], 4: [5, 4] },
        divisions: [{ id: 0, name: 'East' }, { id: 1, name: 'West' }],
      },
      rosterSettings: { lineupSlotCounts: { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1, 20: 6, 21: 1 } },
    },
    members: [
      { id: ALICE, displayName: 'alice_ff', isLeagueManager: true },
      { id: BOB, displayName: 'bobby' },
      { id: CARA, firstName: 'Cara', lastName: 'Lee' },
      { id: DAN, displayName: 'dan' },
    ],
    teams: [
      { id: 1, location: 'Team', nickname: 'Alpha', owners: [ALICE], primaryOwner: ALICE, divisionId: 0, record: { overall: { wins: 2, losses: 0, ties: 0, pointsFor: 220.55 } } },
      { id: 2, name: 'Bravo', owners: [BOB, DAN], primaryOwner: BOB, divisionId: 0, record: { overall: { wins: 1, losses: 1, ties: 0, pointsFor: 190 } } },
      { id: 3, name: 'Charlie', owners: [CARA], divisionId: 1, record: { overall: { wins: 1, losses: 1, ties: 0, pointsFor: 180 } } },
      { id: 4, name: 'Delta', owners: [], divisionId: 1, record: { overall: { wins: 0, losses: 2, ties: 0, pointsFor: 150 } } },
    ],
    schedule: [
      game(1, 1, 2, 110, 100),
      game(1, 3, 4, 90, 70),
      game(2, 1, 3, 110.55, 90),
      game(2, 2, 4, 90, 80),
      game(3, 1, 4, 120, 80, { playoffTierType: 'WINNERS_BRACKET' }),
      game(3, 2, 3, 100, 105, { playoffTierType: 'WINNERS_BRACKET' }),
      {
        ...game(4, 1, 3, 230, 210, { playoffTierType: 'WINNERS_BRACKET' }),
        home: { teamId: 1, totalPoints: 230, pointsByScoringPeriod: { 4: 120, 5: 110 } },
        away: { teamId: 3, totalPoints: 210, pointsByScoringPeriod: { 4: 100, 5: 110 } },
      },
      game(4, 4, 2, 150, 160, { playoffTierType: 'WINNERS_CONSOLATION_LADDER' }),
    ],
  };
}

describe('virtual league IDs', () => {
  it('round-trips ESPN league and season and rejects Sleeper IDs', () => {
    expect(parseEspnLeagueId('espn-12345-2021')).toEqual({ espnLeagueId: '12345', season: 2021 });
    expect(isEspnLeagueId('espn-12345-2021')).toBe(true);
    expect(isEspnLeagueId('1048596093587607552')).toBe(false);
    expect(espnOwnerId('{AB-cd}')).toBe('espn-ab-cd');
  });
});

describe('toSleeperLeague', () => {
  it('chains to the previous linked season and maps playoff and lineup settings', () => {
    const league = toSleeperLeague(season(), LINK, 2021);
    expect(league.league_id).toBe('espn-12345-2021');
    expect(league.previous_league_id).toBe('espn-12345-2020');
    expect(league.name).toBe('Old ESPN League');
    expect(league.settings).toMatchObject({ playoff_week_start: 3, playoff_teams: 4, divisions: 2 });
    expect(league.metadata).toEqual({ division_1: 'East', division_2: 'West' });
    expect(league.roster_positions).toEqual(['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN']);
  });

  it('ends the chain at the oldest linked season', () => {
    expect(toSleeperLeague(season(), LINK, 2020).previous_league_id).toBeNull();
  });
});

describe('toSleeperRosters / toSleeperUsers', () => {
  it('maps linked owners to their Sleeper IDs and keeps the rest as ESPN owners', () => {
    const rosters = toSleeperRosters(season(), LINK);
    expect(rosters[0]).toMatchObject({
      roster_id: 1,
      owner_id: 'sleeper-alice',
      co_owners: null,
      settings: { wins: 2, losses: 0, fpts: 220, fpts_decimal: 55, division: 1 },
    });
    expect(rosters[1]).toMatchObject({ owner_id: 'sleeper-bob', co_owners: [espnOwnerId(DAN)] });
    expect(rosters[2]).toMatchObject({ owner_id: espnOwnerId(CARA), settings: { division: 2 } });
    expect(rosters[3].owner_id).toBe('espn-team-4');

    const users = toSleeperUsers(season(), LINK);
    expect(users.find((u) => u.user_id === 'sleeper-alice')).toMatchObject({
      display_name: 'alice_ff',
      is_owner: true,
      metadata: { team_name: 'Team Alpha' },
    });
    expect(users.find((u) => u.user_id === espnOwnerId(CARA))?.display_name).toBe('Cara L.');
  });

  it('gives matched owners their Sleeper name and avatar, keeping the ESPN team name', () => {
    const profiles = new Map([
      ['sleeper-alice', { user_id: 'sleeper-alice', username: 'alice', display_name: 'AliceOnSleeper', avatar: 'a1' }],
    ]);
    const users = toSleeperUsers(season(), LINK, profiles);
    expect(users.find((u) => u.user_id === 'sleeper-alice')).toMatchObject({
      username: 'alice',
      display_name: 'AliceOnSleeper',
      avatar: 'a1',
      metadata: { team_name: 'Team Alpha' },
    });
    // Matched, but the profile didn't load: keeps the ESPN name.
    expect(users.find((u) => u.user_id === 'sleeper-bob')?.display_name).toBe('bobby');
    // Not matched: keeps the ESPN name.
    expect(users.find((u) => u.user_id === espnOwnerId(CARA))?.display_name).toBe('Cara L.');
  });
});

describe('toSleeperMatchups', () => {
  const index = buildSleeperPlayerIndex({});

  it('pairs a regular-season week by matchup', () => {
    const week1 = toSleeperMatchups(season(), 1, null, index);
    expect(week1.map((m) => [m.roster_id, m.matchup_id, m.points])).toEqual([
      [1, 1, 110], [2, 1, 100], [3, 2, 90], [4, 2, 70],
    ]);
  });

  it('splits a two-week playoff matchup into per-week games', () => {
    const week4 = toSleeperMatchups(season(), 4, null, index);
    const week5 = toSleeperMatchups(season(), 5, null, index);
    expect(week4.filter((m) => m.matchup_id === 1).map((m) => m.points)).toEqual([120, 100]);
    expect(week5.filter((m) => m.matchup_id === 1).map((m) => m.points)).toEqual([110, 110]);
    // No per-week split for the consolation game: its total lands on the last week.
    expect(week4.some((m) => m.roster_id === 4)).toBe(false);
    expect(week5.find((m) => m.roster_id === 4)?.points).toBe(150);
  });

  it('returns nothing past the end of the season', () => {
    expect(toSleeperMatchups(season(), 6, null, index)).toEqual([]);
  });

  it('fills lineups from box scores, starters in slot order, bench and IR excluded', () => {
    const players: Record<string, SleeperPlayer> = {
      4046: { player_id: '4046', full_name: 'Patrick Mahomes', position: 'QB', team: 'KC', injury_status: null },
      6794: { player_id: '6794', full_name: 'Justin Jefferson', position: 'WR', team: 'MIN', injury_status: null },
    };
    const box: EspnLeagueData = {
      schedule: [{
        matchupPeriodId: 1,
        home: {
          teamId: 1,
          rosterForCurrentScoringPeriod: {
            entries: [
              { playerId: 4262242, lineupSlotId: 4, playerPoolEntry: { appliedStatTotal: 22.4, player: { id: 4262242, fullName: 'Justin Jefferson', defaultPositionId: 3, proTeamId: 16 } } },
              { playerId: 3139477, lineupSlotId: 0, playerPoolEntry: { appliedStatTotal: 30.1, player: { id: 3139477, fullName: 'Patrick Mahomes II', defaultPositionId: 1, proTeamId: 12 } } },
              { playerId: -16012, lineupSlotId: 16, playerPoolEntry: { appliedStatTotal: 8, player: { id: -16012, fullName: 'Chiefs D/ST', defaultPositionId: 16, proTeamId: 12 } } },
              { playerId: 99, lineupSlotId: 20, playerPoolEntry: { appliedStatTotal: 3, player: { id: 99, fullName: 'Nobody Known', defaultPositionId: 2 } } },
            ],
          },
        },
        away: { teamId: 2 },
      }],
    };
    const [home] = toSleeperMatchups(season(), 1, box, buildSleeperPlayerIndex(players));
    expect(home.starters).toEqual(['4046', '6794', 'KC']);
    expect(home.players).toContain('espn-p99');
    expect(home.players_points).toMatchObject({ 4046: 30.1, 6794: 22.4, KC: 8, 'espn-p99': 3 });
  });
});

describe('toSleeperWinnersBracket', () => {
  it('marks the final p=1 and the semifinal losers’ game p=3', () => {
    const bracket = toSleeperWinnersBracket(season());
    expect(bracket.map(({ r, t1, t2, w, l, p }) => ({ r, t1, t2, w, l, p }))).toEqual([
      { r: 1, t1: 1, t2: 4, w: 1, l: 4, p: null },
      { r: 1, t1: 2, t2: 3, w: 3, l: 2, p: null },
      { r: 2, t1: 1, t2: 3, w: 1, l: 3, p: 1 },
      { r: 2, t1: 4, t2: 2, w: 2, l: 4, p: 3 },
    ]);
    expect(new Set(bracket.map((match) => match.m)).size).toBe(bracket.length);
  });
});

describe('resolveSleeperPlayerId', () => {
  const index = buildSleeperPlayerIndex({
    1: { player_id: '1', full_name: 'Mike Williams', position: 'WR', team: 'LAC', injury_status: null },
    2: { player_id: '2', full_name: 'Mike Williams', position: 'WR', team: 'NYJ', injury_status: null },
    3: { player_id: '3', full_name: "D'Andre Swift", position: 'RB', team: 'CHI', injury_status: null },
  });

  it('matches names loosely, breaks ties by team, and falls back to an ESPN ID', () => {
    expect(resolveSleeperPlayerId({ id: 10, fullName: 'DAndre Swift', defaultPositionId: 2 }, index)).toBe('3');
    expect(resolveSleeperPlayerId({ id: 11, fullName: 'Mike Williams', defaultPositionId: 3, proTeamId: 24 }, index)).toBe('1');
    expect(resolveSleeperPlayerId({ id: 12, fullName: 'Mike Williams', defaultPositionId: 3, proTeamId: 9 }, index)).toBe('espn-p12');
    expect(resolveSleeperPlayerId({ id: -16028 }, index)).toBe('WAS');
    expect(resolveSleeperPlayerId({ id: -14001, fullName: 'Falcons Coach', defaultPositionId: 14, proTeamId: 1 }, index)).toBe('espn-p-14001');
  });
});

describe('rosterPositionsFromSlots', () => {
  it('is undefined without lineup settings', () => {
    expect(rosterPositionsFromSlots(undefined)).toBeUndefined();
  });
});

describe('toSleeperTransactions', () => {
  it('maps executed adds, drops and trades by team', () => {
    const transactions = toSleeperTransactions({
      transactions: [
        { id: 'a', type: 'WAIVER', status: 'EXECUTED', bidAmount: 12, items: [
          { playerId: 1, type: 'ADD', fromTeamId: 0, toTeamId: 2 },
          { playerId: 2, type: 'DROP', fromTeamId: 2, toTeamId: -1 },
        ] },
        { id: 'b', type: 'TRADE_ACCEPT', status: 'EXECUTED', items: [
          { playerId: 3, type: 'TRADE', fromTeamId: 1, toTeamId: 3 },
          { playerId: 4, type: 'TRADE', fromTeamId: 3, toTeamId: 1 },
        ] },
        { id: 'c', type: 'ROSTER', status: 'EXECUTED', items: [{ playerId: 5, type: 'LINEUP', fromTeamId: 1, toTeamId: 1 }] },
      ],
    }, (id) => `p${id}`);
    expect(transactions).toEqual([
      expect.objectContaining({ transaction_id: 'espn-a', type: 'waiver', status: 'complete', adds: { p1: 2 }, drops: { p2: 2 }, settings: { waiver_bid: 12 } }),
      expect.objectContaining({ transaction_id: 'espn-b', type: 'trade', adds: { p3: 3, p4: 1 }, drops: { p3: 1, p4: 3 } }),
    ]);
    expect(transactions[1].roster_ids.sort()).toEqual([1, 3]);
  });
});

describe('one person with two ESPN accounts', () => {
  /** Bravo co-owned by Bob's two accounts; DAN is Bob's second account. */
  function twoAccounts(): EspnLeagueData {
    const data = season();
    data.members = [
      ...(data.members ?? []).filter((m) => m.id !== DAN),
      { id: DAN, displayName: 'ESPNFAN4908364805', firstName: 'Bob', lastName: 'Smith' },
    ];
    return data;
  }

  it('lists them once when both map to the same Sleeper account', () => {
    const link = { ...LINK, ownerMap: { ...LINK.ownerMap, [DAN]: 'sleeper-bob' } };
    expect(toSleeperRosters(twoAccounts(), link)[1]).toMatchObject({ owner_id: 'sleeper-bob', co_owners: null });
    expect(toSleeperUsers(twoAccounts(), link).filter((u) => u.user_id === 'sleeper-bob')).toHaveLength(1);
  });

  it('follows "same person as" to the other account\'s owner', () => {
    const toSleeper = { ...LINK, ownerMap: { ...LINK.ownerMap, [DAN]: `espn:${BOB}` } };
    expect(toSleeperRosters(twoAccounts(), toSleeper)[1]).toMatchObject({ owner_id: 'sleeper-bob', co_owners: null });

    // Neither on Sleeper: both go under one ESPN owner.
    const espnOnly = { ...LINK, ownerMap: { [DAN]: `espn:${CARA}` } };
    const rosters = toSleeperRosters(twoAccounts(), espnOnly);
    expect(rosters[1].co_owners).toEqual([espnOwnerId(CARA)]);
    expect(rosters[2].owner_id).toBe(espnOwnerId(CARA));
  });

  it('lands accounts marked as each other on one owner', () => {
    const link = { ...LINK, ownerMap: { [BOB]: `espn:${DAN}`, [DAN]: `espn:${BOB}` } };
    const [owner] = [BOB, DAN].sort();
    expect(toSleeperRosters(twoAccounts(), link)[1]).toMatchObject({ owner_id: espnOwnerId(owner), co_owners: null });
  });

  it('names a default ESPN username by first name and last initial', () => {
    const users = toSleeperUsers(twoAccounts(), { ...LINK, ownerMap: {} });
    expect(users.find((u) => u.user_id === espnOwnerId(DAN))?.display_name).toBe('Bob S.');
  });
});

describe('shortRealName', () => {
  it('shows a first name and last initial only', () => {
    expect(shortRealName({ firstName: ' Jack ', lastName: 'wolf' })).toBe('Jack W.');
    expect(shortRealName({ firstName: 'Jack' })).toBe('Jack');
    expect(shortRealName({ lastName: 'Wolf' })).toBe('W.');
    expect(shortRealName({})).toBeNull();
  });
});

describe('suggestOwnerMap', () => {
  it('matches ESPN members to Sleeper users by display name or username', () => {
    expect(suggestOwnerMap(
      [{ id: ALICE, name: 'Alice_FF' }, { id: BOB, name: 'Bob Smith' }, { id: CARA, name: 'Cara Lee' }],
      [
        { user_id: 's1', display_name: 'alice ff' },
        { user_id: 's2', display_name: 'Bobby', username: 'bobsmith' },
      ],
    )).toEqual({ [ALICE]: 's1', [BOB]: 's2' });
  });

  it('matches a default ESPN username by the owner\'s real name', () => {
    expect(suggestOwnerMap(
      [{ id: 'x', name: 'ESPNFAN1539192024', matchName: 'Jack Wolf' }],
      [{ user_id: 'u1', display_name: 'JackWolf' }],
    )).toEqual({ x: 'u1' });
  });

  it('treats ESPN accounts with the same full name as one person', () => {
    const naman = [
      { id: 'a', name: 'Namangour', matchName: 'Naman Gour' },
      { id: 'b', name: 'ESPNFAN4908364805', matchName: 'naman  gour' },
    ];
    // Not on Sleeper: the second is marked as the same person as the first.
    expect(suggestOwnerMap(naman, [])).toEqual({ b: 'espn:a' });
    // One matched on Sleeper: both get that account.
    expect(suggestOwnerMap(naman, [{ user_id: 'u1', display_name: 'Namangour' }])).toEqual({ a: 'u1', b: 'u1' });
  });
});

describe('pasted ESPN seasons', () => {
  /** A season as ESPN's page shows it: our fields plus the bulk we drop. */
  function rawSeason(seasonId: number) {
    const data = season();
    return {
      ...data,
      id: 12345,
      seasonId,
      gameId: 1,
      teams: data.teams!.map((team) => ({ ...team, roster: { entries: [{ playerId: 1 }] }, valuesByStat: { 1: 2 } })),
      schedule: data.schedule!.map((entry) => ({
        ...entry,
        home: { ...entry.home, cumulativeScore: { scoreByStat: {} }, rosterForMatchupPeriod: { entries: [] } },
      })),
      draftDetail: { drafted: true, picks: [{ playerId: 7, teamId: 1, overallPickNumber: 1, extra: 'x' }] },
    };
  }

  it('builds the season URL for both ESPN URL forms', () => {
    expect(espnPasteUrl('12345', 2021)).toBe(
      'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2021/segments/0/leagues/12345'
        + '?view=mTeam&view=mSettings&view=mMatchup&view=mMatchupScore&view=mDraftDetail',
    );
    expect(espnPasteUrl('12345', 2016)).toContain('/leagueHistory/12345?seasonId=2016&view=mTeam');
  });

  it('keeps only the fields the converters read, and they convert the same', () => {
    const trimmed = trimEspnSeason(rawSeason(2020))!;
    expect(trimmed.id).toBe(12345);
    expect(trimmed.seasonId).toBe(2020);
    expect(JSON.stringify(trimmed)).not.toMatch(/roster"|valuesByStat|cumulativeScore|rosterForMatchupPeriod|extra|gameId/);
    expect(trimmed.draftDetail?.picks).toEqual([
      { playerId: 7, teamId: 1, overallPickNumber: 1, memberId: undefined, roundId: undefined, roundPickNumber: undefined, keeper: undefined },
    ]);
    expect(toSleeperRosters(trimmed, LINK)).toEqual(toSleeperRosters(season(), LINK));
    expect(toSleeperMatchups(trimmed, 4, null, new Map())).toEqual(toSleeperMatchups(season(), 4, null, new Map()));
    expect(toSleeperWinnersBracket(trimmed)).toEqual(toSleeperWinnersBracket(season()));
  });

  it('reads one season, or the array /leagueHistory answers with', () => {
    expect(parseEspnPaste(JSON.stringify(rawSeason(2020))).map((entry) => entry.seasonId)).toEqual([2020]);
    expect(parseEspnPaste(JSON.stringify([rawSeason(2016), rawSeason(2017)])).map((entry) => entry.seasonId))
      .toEqual([2016, 2017]);
  });

  it('rejects text that is not an ESPN season', () => {
    expect(() => parseEspnPaste('<html>sign in</html>')).toThrow(/JSON/);
    expect(() => parseEspnPaste('{"messages":["not authorized"]}')).toThrow(/ESPN league season/);
    expect(() => parseEspnPaste('[]')).toThrow(/ESPN league season/);
  });
});

describe('getLeagueChain with a linked ESPN league', () => {
  // Fresh module graph per test so lib/espn.ts picks up the mocked link store.
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.doUnmock('./espn-links');
  });

  it('continues from the first Sleeper season into the linked ESPN seasons', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://test');
    const link = { sleeperLeagueId: 'S2023', espnLeagueId: '12345', seasons: [2021, 2022], ownerMap: {} };
    vi.doMock('./espn-links', () => ({
      getEspnLinkForLeagues: async (ids: string[]) => (ids.includes('S2023') ? link : null),
      getEspnLinkByEspnId: async () => link,
      getEspnSnapshots: async () => new Map(),
    }));
    const sleeperLeagues: Record<string, object> = {
      S2024: { league_id: 'S2024', season: '2024', previous_league_id: 'S2023', settings: {} },
      S2023: { league_id: 'S2023', season: '2023', previous_league_id: null, settings: {} },
    };
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const url = String(input);
      const sleeper = /api\.sleeper\.app\/v1\/league\/(\w+)$/.exec(url);
      if (sleeper) return Response.json(sleeperLeagues[sleeper[1]]);
      if (url.includes('/seasons/2022/') || url.includes('/seasons/2021/')) return Response.json(season());
      return new Response('not found', { status: 404 });
    });

    const { getLeagueChain } = await import('./sleeper');
    const chain = await getLeagueChain('S2024');
    expect(chain.map((entry) => [entry.season, entry.leagueId])).toEqual([
      ['2021', 'espn-12345-2021'],
      ['2022', 'espn-12345-2022'],
      ['2023', 'S2023'],
      ['2024', 'S2024'],
    ]);
    expect(chain[0].playoffWeekStart).toBe(3);
  });

  it('keeps the Sleeper seasons when ESPN fails', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://test');
    const link = { sleeperLeagueId: 'S2023', espnLeagueId: '999', seasons: [2022], ownerMap: {} };
    vi.doMock('./espn-links', () => ({
      getEspnLinkForLeagues: async () => link,
      getEspnLinkByEspnId: async () => link,
      getEspnSnapshots: async () => new Map(),
    }));
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith('/league/S2023')) {
        return Response.json({ league_id: 'S2023', season: '2023', previous_league_id: null, settings: {} });
      }
      return new Response('unauthorized', { status: 401 });
    });

    const { getLeagueChain } = await import('./sleeper');
    expect((await getLeagueChain('S2023')).map((entry) => entry.leagueId)).toEqual(['S2023']);
  });

  it('serves a private league from pasted seasons without asking ESPN', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://test');
    const link = { sleeperLeagueId: 'S2023', espnLeagueId: '12345', seasons: [2022], ownerMap: {} };
    const pasted = trimEspnSeason({ ...season(), id: 12345, seasonId: 2022 })!;
    vi.doMock('./espn-links', () => ({
      getEspnLinkForLeagues: async () => link,
      getEspnLinkByEspnId: async () => link,
      getEspnSnapshots: async () => new Map([[2022, pasted]]),
    }));
    const espnRequests: string[] = [];
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith('/league/S2023')) {
        return Response.json({ league_id: 'S2023', season: '2023', previous_league_id: null, settings: {} });
      }
      if (url.includes('api.sleeper.app/v1/players/nfl')) return Response.json({});
      espnRequests.push(url);
      return new Response('unauthorized', { status: 401 });
    });

    const { getLeagueChain, getLeagueMatchups, getLeagueTransactions } = await import('./sleeper');
    expect((await getLeagueChain('S2023')).map((entry) => entry.leagueId)).toEqual(['espn-12345-2022', 'S2023']);
    const week4 = await getLeagueMatchups('espn-12345-2022', 4);
    expect(week4.find((entry) => entry.roster_id === 1)?.points).toBe(120);
    expect(await getLeagueTransactions('espn-12345-2022', 4)).toEqual([]);
    expect(espnRequests).toEqual([]);
  });

  it('asks for a paste when ESPN refuses the league', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://test');
    vi.doMock('./espn-links', () => ({
      getEspnLinkForLeagues: async () => null,
      getEspnLinkByEspnId: async () => null,
      getEspnSnapshots: async () => new Map(),
    }));
    vi.stubGlobal('fetch', async () => new Response('unauthorized', { status: 401 }));

    const { discoverEspnSeasons } = await import('./espn');
    expect(await discoverEspnSeasons('12345', 2023)).toEqual({ seasons: [], needsPaste: [2022] });
  });

  it('lists pasted seasons and the older ones they name', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://test');
    const pasted = trimEspnSeason({ ...season(), id: 12345, seasonId: 2022, status: { previousSeasons: [2020, 2021] } })!;
    vi.doMock('./espn-links', () => ({
      getEspnLinkForLeagues: async () => null,
      getEspnLinkByEspnId: async () => null,
      getEspnSnapshots: async () => new Map([[2022, pasted]]),
    }));
    vi.stubGlobal('fetch', async () => new Response('unauthorized', { status: 401 }));

    const { discoverEspnSeasons } = await import('./espn');
    const result = await discoverEspnSeasons('12345', 2023);
    expect(result.seasons.map((entry) => [entry.season, entry.pasted, entry.teams])).toEqual([[2022, true, 4]]);
    expect(result.needsPaste).toEqual([2021, 2020]);
    const members = result.seasons[0].members;
    expect(members.find((member) => member.id === CARA)).toEqual({ id: CARA, name: 'Cara L.', realName: 'Cara L.', matchName: 'Cara Lee', teams: ['Charlie'] });
    expect(members.find((member) => member.id === ALICE)).toEqual({ id: ALICE, name: 'alice_ff', realName: null, matchName: null, teams: ['Team Alpha'] });
    expect(members.find((member) => member.id === DAN)?.teams).toEqual(['Bravo']);
  });

  it('looks up matched owners\' Sleeper profiles for an ESPN season', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://test');
    const link = { sleeperLeagueId: 'S2023', espnLeagueId: '12345', seasons: [2022], ownerMap: LINK.ownerMap };
    vi.doMock('./espn-links', () => ({
      getEspnLinkForLeagues: async () => link,
      getEspnLinkByEspnId: async () => link,
      getEspnSnapshots: async () => new Map([[2022, trimEspnSeason({ ...season(), id: 12345, seasonId: 2022 })!]]),
    }));
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith('/user/sleeper-alice')) {
        return Response.json({ user_id: 'sleeper-alice', username: 'alice', display_name: 'AliceOnSleeper', avatar: null });
      }
      return new Response('not found', { status: 404 });
    });

    const { getLeagueUsers } = await import('./sleeper');
    const users = await getLeagueUsers('espn-12345-2022');
    expect(users.find((u) => u.user_id === 'sleeper-alice')?.display_name).toBe('AliceOnSleeper');
    expect(users.find((u) => u.user_id === 'sleeper-bob')?.display_name).toBe('bobby');
  });
});
