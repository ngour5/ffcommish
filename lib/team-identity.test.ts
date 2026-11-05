import { describe, expect, it } from 'vitest';
import { teamIdentities } from './team-identity';
import type { LeagueUser, Roster } from './sleeper';

function user(id: string, displayName: string, teamName?: string): LeagueUser {
  return {
    user_id: id,
    username: displayName.toLowerCase(),
    display_name: displayName,
    avatar: null,
    is_owner: false,
    ...(teamName !== undefined && { metadata: { team_name: teamName } }),
  };
}

function roster(rosterId: number, ownerId: string, coOwners: string[] | null = null): Roster {
  return {
    roster_id: rosterId,
    owner_id: ownerId,
    co_owners: coOwners,
    settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 },
  } as Roster;
}

describe('teamIdentities', () => {
  it('uses the owner\'s current team name', () => {
    const map = teamIdentities([roster(1, 'u1')], [user('u1', 'alice', 'Fresh Name')]);
    expect(map.get(1)).toEqual({ teamName: 'Fresh Name', owners: ['alice'] });
  });

  it('falls back to the display name when no team name is set', () => {
    const map = teamIdentities([roster(1, 'u1')], [user('u1', 'alice')]);
    expect(map.get(1)?.teamName).toBe('alice');
  });

  it('ignores a blank team name', () => {
    const map = teamIdentities([roster(1, 'u1')], [user('u1', 'alice', '   ')]);
    expect(map.get(1)?.teamName).toBe('alice');
  });

  it('lists co-owners after the primary owner', () => {
    const map = teamIdentities(
      [roster(1, 'u1', ['u2'])],
      [user('u2', 'bob'), user('u1', 'alice', 'Shared')],
    );
    expect(map.get(1)).toEqual({ teamName: 'Shared', owners: ['alice', 'bob'] });
  });

  it('skips owner IDs with no matching league user', () => {
    const map = teamIdentities([roster(1, 'u1', ['ghost'])], [user('u1', 'alice')]);
    expect(map.get(1)?.owners).toEqual(['alice']);
  });

  it('falls back to the roster number for an orphaned roster', () => {
    const map = teamIdentities([roster(7, 'gone')], []);
    expect(map.get(7)).toEqual({ teamName: 'Roster 7', owners: ['Roster 7'] });
  });

  it('has no entry for a roster ID Sleeper does not know', () => {
    // Imported spreadsheet rankings use synthetic IDs; callers fall back to the
    // stored name for these.
    const map = teamIdentities([roster(1, 'u1')], [user('u1', 'alice')]);
    expect(map.get(10_042)).toBeUndefined();
  });
});
