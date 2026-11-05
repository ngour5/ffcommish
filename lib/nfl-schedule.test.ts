import { describe, expect, it } from 'vitest';
import { byeTeams, type SeasonSchedule } from './nfl-schedule';

function schedule(weeks: Record<number, string[][]>): SeasonSchedule {
  const teams = new Set<string>();
  const playingByWeek = new Map<number, Set<string>>();
  for (const [week, games] of Object.entries(weeks)) {
    const playing = new Set<string>();
    for (const [home, away] of games) {
      teams.add(home);
      teams.add(away);
      playing.add(home);
      playing.add(away);
    }
    playingByWeek.set(Number(week), playing);
  }
  return { teams, playingByWeek };
}

describe('byeTeams', () => {
  const league = schedule({
    1: [['KC', 'DEN'], ['SF', 'SEA']],
    2: [['KC', 'SF']],
  });

  it('returns no byes when every team plays', () => {
    expect([...byeTeams(league, 1)]).toEqual([]);
  });

  it('returns the teams with no game that week', () => {
    expect([...byeTeams(league, 2)].sort()).toEqual(['DEN', 'SEA']);
  });

  it('returns no byes for a week absent from the schedule', () => {
    // An unplayed week looks identical to a week everyone is idle; claiming 32
    // byes would be worse than claiming none.
    expect([...byeTeams(league, 9)]).toEqual([]);
  });

  it('returns no byes for an empty schedule', () => {
    expect([...byeTeams({ teams: new Set(), playingByWeek: new Map() }, 1)]).toEqual([]);
  });
});
