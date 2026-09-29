import assert from 'node:assert/strict';
import test from 'node:test';
import { parseNflversePlayerRow, parseNflverseTeamRow } from '../lib/nflverse-player-stats';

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
