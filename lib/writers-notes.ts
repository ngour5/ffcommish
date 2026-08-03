import { getLeagueRosters, getLeagueUsers, getLeagueMatchups, getPlayers } from './sleeper';
import { mockRosters, mockUsers, mockMatchups, mockPlayers } from './mock-data';

export interface PlayerNote {
  playerId: string;
  name: string;
  position: string;
  points: number;
}

export interface InjuryNote {
  playerId: string;
  name: string;
  position: string;
  status: string;
}

export interface TeamNotes {
  rosterId: number;
  ownerName: string;
  topStarters: PlayerNote[];
  bottomStarters: PlayerNote[];
  topBench: PlayerNote | null;
  injuries: InjuryNote[];
}

export async function buildWritersNotes(
  leagueId: string,
  week: number,
  useMock: boolean,
): Promise<TeamNotes[]> {
  let rosters: Awaited<ReturnType<typeof getLeagueRosters>>;
  let users: Awaited<ReturnType<typeof getLeagueUsers>>;
  let matchups: Awaited<ReturnType<typeof getLeagueMatchups>>;
  let players: Awaited<ReturnType<typeof getPlayers>>;

  if (useMock) {
    rosters = mockRosters;
    users = mockUsers;
    matchups = mockMatchups[week] ?? [];
    players = mockPlayers;
  } else {
    [rosters, users, matchups, players] = await Promise.all([
      getLeagueRosters(leagueId),
      getLeagueUsers(leagueId),
      getLeagueMatchups(leagueId, week),
      getPlayers(),
    ]);
  }

  const userMap = new Map<string, string>();
  for (const u of users) {
    userMap.set(u.user_id, u.display_name);
  }

  const ownerMap = new Map<number, string>();
  for (const r of rosters) {
    ownerMap.set(r.roster_id, userMap.get(r.owner_id) ?? `Roster ${r.roster_id}`);
  }

  const results: TeamNotes[] = [];

  for (const matchup of matchups) {
    const starterSet = new Set(matchup.starters);
    const bench = matchup.players.filter((id) => !starterSet.has(id));
    const pp = matchup.players_points ?? {};

    const toNote = (id: string): PlayerNote => {
      const p = players[id];
      return {
        playerId: id,
        name: p?.full_name ?? id,
        position: p?.position ?? '?',
        points: pp[id] ?? 0,
      };
    };

    const starterNotes = matchup.starters.map(toNote);

    const filteredStarters = starterNotes.filter(
      (n) => (n.position !== 'K' && n.position !== 'DEF') || n.points <= 0,
    );

    const sortedDesc = [...filteredStarters].sort((a, b) => b.points - a.points);
    const topStarters = sortedDesc.slice(0, 4);
    const bottomStarters = sortedDesc.slice(-2);

    const benchNotes = bench.map(toNote).sort((a, b) => b.points - a.points);
    const topBench = benchNotes[0] ?? null;

    const injuries: InjuryNote[] = matchup.players
      .map((id) => {
        const p = players[id];
        if (!p || p.injury_status === null) return null;
        return {
          playerId: id,
          name: p.full_name ?? id,
          position: p.position ?? '?',
          status: p.injury_status,
        };
      })
      .filter((n): n is InjuryNote => n !== null);

    results.push({
      rosterId: matchup.roster_id,
      ownerName: ownerMap.get(matchup.roster_id) ?? `Roster ${matchup.roster_id}`,
      topStarters,
      bottomStarters,
      topBench,
      injuries,
    });
  }

  return results.sort((a, b) => a.rosterId - b.rosterId);
}
