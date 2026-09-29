import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import {
  canonicalNflverseTeamCode,
  getNflversePlayerStats,
  parseNflversePlayerRow,
  parseNflverseTeamRow,
} from '../lib/nflverse-player-stats';
import type { SleeperPlayer } from '../lib/sleeper';

test('maps weekly player fields through the season GSIS-to-Sleeper crosswalk', () => {
  const playerIdByGsis = new Map([['00-0033873', '4046']]);
  const observation = parseNflversePlayerRow({
    player_id: '00-0033873',
    season: '2024',
    week: '7',
    season_type: 'REG',
    passing_yards: '291',
    passing_tds: '3',
    passing_interceptions: '1',
    rushing_yards: '18',
    rushing_tds: '0',
    receptions: '0',
    receiving_yards: '0',
    receiving_tds: '0',
    fg_made: '0',
    fumbles_total: '2',
    def_tds: '1',
  }, '2024', playerIdByGsis);

  assert.deepEqual(observation, {
    playerId: '4046',
    season: '2024',
    week: 7,
    values: {
      passing_yards: 291,
      passing_tds: 3,
      passing_interceptions: 1,
      rushing_yards: 18,
      rushing_tds: 0,
      receptions: 0,
      receiving_yards: 0,
      receiving_tds: 0,
      fg_made: 0,
      fumbles: 2,
    },
  });
});

test('excludes unsupported players and NFL postseason rows from player records', () => {
  const row = {
    player_id: '00-0033873',
    season: '2024',
    week: '19',
    season_type: 'POST',
    passing_yards: '400',
    passing_tds: '4',
    passing_interceptions: '0',
    rushing_yards: '0',
    rushing_tds: '0',
    receptions: '0',
    receiving_yards: '0',
    receiving_tds: '0',
    fg_made: '0',
    fumbles_total: '0',
  };
  assert.equal(parseNflversePlayerRow(row, '2024', new Map([['00-0033873', '4046']])), null);
  assert.equal(parseNflversePlayerRow({ ...row, season_type: 'REG', week: '18' }, '2024', new Map()), null);
  assert.throws(() => parseNflversePlayerRow({ ...row, season_type: 'REG', week: '19' }, '2024', new Map([['00-0033873', '4046']])), /Invalid nflverse week/);
});

test('maps only team defensive touchdowns to the league D/ST player', () => {
  const observations = parseNflverseTeamRow({
    season: '2024',
    week: '9',
    season_type: 'REG',
    team: 'dal',
    def_tds: '2',
    passing_yards: '500',
  }, '2024', new Map([['DAL', ['DEF-DAL']]]));

  assert.deepEqual(observations, [{
    playerId: 'DEF-DAL',
    season: '2024',
    week: 9,
    values: { defensive_tds: 2 },
  }]);
  assert.deepEqual(parseNflverseTeamRow({
    season: '2024',
    week: '19',
    season_type: 'POST',
    team: 'DAL',
    def_tds: '2',
  }, '2024', new Map([['DAL', ['DEF-DAL']]])), []);
});

test('maps historical NFL team codes to current D/ST franchise codes', () => {
  const observations = parseNflverseTeamRow({
    season: '2018',
    week: '4',
    season_type: 'REG',
    team: 'LA',
    def_tds: '1',
  }, '2018', new Map([['LAR', ['DEF-LAR']]]));

  assert.deepEqual(observations, [{
    playerId: 'DEF-LAR',
    season: '2018',
    week: 4,
    values: { defensive_tds: 1 },
  }]);
  assert.deepEqual(
    ['LA', 'STL', 'SD', 'JAC', 'OAK', 'WAS'].map(canonicalNflverseTeamCode),
    ['LAR', 'LAR', 'LAC', 'JAX', 'LV', 'WSH'],
  );
});

test('uses a unique cross-season roster mapping when a historical roster is missing it', async () => {
  const originalFetch = globalThis.fetch;
  const players: Record<string, SleeperPlayer> = {
    '8259': { player_id: '8259', full_name: 'Cameron Dicker', position: 'K', team: 'LAC', injury_status: null },
    p2: { player_id: 'p2', full_name: 'Player Two', position: 'K', team: 'LAC', injury_status: null },
  };
  const playerHeader = 'player_id,season,week,season_type,passing_yards,passing_tds,passing_interceptions,rushing_yards,rushing_tds,receptions,receiving_yards,receiving_tds,fg_made,fumbles_total';
  const playerStatsBySeason: Record<string, string> = {
    '2022': [
      playerHeader,
      '00-0037224,2022,5,REG,0,0,0,0,0,0,0,0,2,0',
      '00-0000003,2022,5,REG,0,0,0,0,0,0,0,0,1,0',
    ].join('\n'),
    '2023': [
      playerHeader,
      '00-0037224,2023,5,REG,0,0,0,0,0,0,0,0,3,0',
      '00-0000003,2023,5,REG,0,0,0,0,0,0,0,0,4,0',
    ].join('\n'),
  };
  const teamStatsBySeason: Record<string, string> = {
    '2022': 'season,week,team,season_type,def_tds\n2022,1,LA,REG,0',
    '2023': 'season,week,team,season_type,def_tds\n2023,1,LA,REG,0',
  };
  const rosterBySeason: Record<string, string> = {
    '2022': 'season,gsis_id,sleeper_id\n2022,00-0000003,p2',
    '2023': 'season,gsis_id,sleeper_id\n2023,00-0037224,8259\n2023,00-0000003,8259',
  };
  globalThis.fetch = async (input) => {
    const url = String(input);
    const season = url.match(/_(2022|2023)\.csv(?:\.gz)?$/)?.[1];
    if (!season) throw new Error(`Unexpected nflverse URL: ${url}`);
    if (url.includes('stats_player')) return new Response(gzipSync(playerStatsBySeason[season]));
    if (url.includes('stats_team')) return new Response(gzipSync(teamStatsBySeason[season]));
    return new Response(rosterBySeason[season]);
  };

  try {
    const observations = await getNflversePlayerStats({
      seasons: ['2022', '2023'],
      players,
      playerIds: ['8259', 'p2'],
    });

    assert.ok(observations.some((item) => item.playerId === '8259'
      && item.season === '2022'
      && item.week === 5
      && item.values.fg_made === 2));
    assert.ok(observations.some((item) => item.playerId === 'p2'
      && item.season === '2022'
      && item.week === 5
      && item.values.fg_made === 1));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('aborts nflverse requests after the shared provider deadline', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => new Promise<Response>((_resolve, reject) => {
    const signal = init?.signal;
    if (!(signal instanceof AbortSignal)) {
      reject(new Error('Expected nflverse fetch to use an abort signal'));
      return;
    }
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });

  try {
    await assert.rejects(
      getNflversePlayerStats({ seasons: ['2024'], players: {}, playerIds: ['p1'] }),
      { name: 'TimeoutError' },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('caches parsed weekly NFL data for repeated league record requests', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const requestSignals = new Set<AbortSignal>();
  const players: Record<string, SleeperPlayer> = {
    p1: { player_id: 'p1', full_name: 'Player One', position: 'QB', team: 'BUF', injury_status: null, gsis_id: '00-0000001' },
    defLAR: { player_id: 'defLAR', full_name: 'Los Angeles Rams', position: 'DEF', team: 'LAR', injury_status: null },
  };
  const playerStats = [
    'player_id,season,week,season_type,passing_yards,passing_tds,passing_interceptions,rushing_yards,rushing_tds,receptions,receiving_yards,receiving_tds,fg_made,fumbles_total',
    '00-0000001,2024,1,REG,250,2,1,0,0,0,0,0,0,0',
  ].join('\n');
  const teamStats = [
    'season,week,team,season_type,def_tds',
    '2024,1,LA,REG,1',
  ].join('\n');
  const rosters = [
    'season,gsis_id,sleeper_id',
    '2024,00-0000001,p1',
  ].join('\n');
  globalThis.fetch = async (input, init) => {
    calls += 1;
    if (init?.signal instanceof AbortSignal) requestSignals.add(init.signal);
    const url = String(input);
    if (url.includes('stats_player')) return new Response(gzipSync(playerStats));
    if (url.includes('stats_team')) return new Response(gzipSync(teamStats));
    return new Response(rosters);
  };

  try {
    const input = { seasons: ['2024'], players, playerIds: ['p1', 'defLAR'] };
    const firstRequest = getNflversePlayerStats(input);
    const secondRequest = getNflversePlayerStats(input);
    assert.strictEqual(firstRequest, secondRequest);

    const [first, second] = await Promise.all([firstRequest, secondRequest]);
    assert.equal(calls, 3);
    assert.equal(requestSignals.size, 1);
    assert.deepEqual(first, second);
    assert.ok(first.some((item) => item.playerId === 'defLAR' && item.values.defensive_tds === 1));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
