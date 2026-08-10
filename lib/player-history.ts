import {
  getDraftPicks,
  getLeagueDrafts,
  getLeagueRosters,
  getLeagueTransactions,
  getLeagueUsers,
  getPlayers,
  type LeagueYearEntry,
  type SleeperPlayer,
} from './sleeper';

export interface PlayerHistoryEvent {
  season: string;
  kind: 'draft' | 'keeper' | 'pickup';
  week?: number; // set for pickups only
}

export interface PlayerHistoryEntry {
  playerId: string;
  name: string;
  position: string | null;
  team: string | null;
  draftCount: number;
  keeperCount: number;
  pickupCount: number;
  total: number;
  seasons: string[]; // sorted, unique
  events: PlayerHistoryEvent[];
}

// A player was "drafted or picked up" by the given owner (identified by
// Sleeper user_id) across every season in `chain`. Traded-in players are
// counted as pickups too — the roster only gains them via a transaction.
export async function buildPlayerHistory(
  chain: LeagueYearEntry[],
  ownerUserId: string | null,
  ownerNameFallback: string | null,
): Promise<PlayerHistoryEntry[]> {
  // Split "Alice & Bob" (co-owner joined names from sheet imports) into
  // individual candidates so we can match either half against a season's
  // Sleeper users list.
  const nameCandidates = (ownerNameFallback ?? '')
    .split('&')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  // Per season, resolve BOTH the Sleeper user_id and roster_id this owner
  // maps to. Owner may be identified up-front (linked Sleeper account) OR
  // only by display name (synthetic roster IDs from sheet imports) — for
  // the name path we search each season's users list.
  const perSeason = await Promise.all(
    chain.map(async ({ leagueId }) => {
      const [users, rosters] = await Promise.all([
        getLeagueUsers(leagueId, { revalidate: 600 }).catch(() => []),
        getLeagueRosters(leagueId, { revalidate: 600 }).catch(() => []),
      ]);
      let userId = ownerUserId;
      if (!userId && nameCandidates.length > 0) {
        const matchUser = users.find((u) => {
          const dn = u.display_name?.toLowerCase();
          const tn = u.metadata?.team_name?.toLowerCase();
          return nameCandidates.some((n) => n === dn || n === tn);
        });
        userId = matchUser?.user_id ?? null;
      }
      const roster = userId
        ? rosters.find((r) => r.owner_id === userId || (r.co_owners ?? []).includes(userId))
        : undefined;
      return { userId, rosterId: roster?.roster_id ?? null };
    }),
  );

  type Counter = {
    draft: number;
    keeper: number;
    pickup: number;
    seasons: Set<string>;
    events: PlayerHistoryEvent[];
  };
  const counts = new Map<string, Counter>();
  // Draft picks embed player metadata inline — capture it so we can avoid
  // the ~15MB /players/nfl fetch when the top 10 are all draft picks.
  const metaFromDraft = new Map<string, { name?: string; position?: string; team?: string }>();
  const bump = (
    playerId: string,
    season: string,
    kind: 'draft' | 'keeper' | 'pickup',
    week?: number,
  ) => {
    let c = counts.get(playerId);
    if (!c) {
      c = { draft: 0, keeper: 0, pickup: 0, seasons: new Set(), events: [] };
      counts.set(playerId, c);
    }
    c[kind] += 1;
    c.seasons.add(season);
    c.events.push({ season, kind, week });
  };

  await Promise.all(
    chain.map(async ({ season, leagueId }, i) => {
      const { userId: seasonUserId, rosterId } = perSeason[i];

      // Drafts. Prefer picked_by (Sleeper user id) so co-owner-controlled
      // rosters still attribute correctly. Fall back to roster_id when
      // picked_by is empty (older leagues sometimes leave it blank).
      try {
        const drafts = await getLeagueDrafts(leagueId, { revalidate: 3600 });
        const allPicks = await Promise.all(
          drafts.map((d) => getDraftPicks(d.draft_id, { revalidate: 3600 }).catch(() => [])),
        );
        for (const picks of allPicks) {
          for (const p of picks) {
            const matches =
              (seasonUserId && p.picked_by === seasonUserId) ||
              (rosterId !== null && p.roster_id === rosterId);
            if (matches && p.player_id) {
              const isKeeper = (p as unknown as { is_keeper?: boolean | null }).is_keeper === true;
              bump(p.player_id, season, isKeeper ? 'keeper' : 'draft');
              const meta = (p as unknown as { metadata?: Record<string, string> }).metadata;
              if (meta && !metaFromDraft.has(p.player_id)) {
                const name = [meta.first_name, meta.last_name].filter(Boolean).join(' ') || undefined;
                metaFromDraft.set(p.player_id, { name, position: meta.position, team: meta.team });
              }
            }
          }
        }
      } catch {
        // no drafts endpoint or empty — skip
      }

      // In-season transactions (weeks 1–18). Adds is `{ player_id: roster_id }`.
      if (rosterId !== null) {
        const weeks = Array.from({ length: 18 }, (_, k) => k + 1);
        const perWeek = await Promise.all(
          weeks.map((w) => getLeagueTransactions(leagueId, w, { revalidate: 3600 }).catch(() => [])),
        );
        perWeek.forEach((txs, wIdx) => {
          const week = wIdx + 1;
          for (const tx of txs) {
            if (tx.status !== 'complete') continue;
            if (!tx.adds) continue;
            for (const [playerId, targetRosterId] of Object.entries(tx.adds)) {
              if (targetRosterId === rosterId) bump(playerId, season, 'pickup', week);
            }
          }
        });
      }
    }),
  );

  if (counts.size === 0) return [];

  // Position lookup: for pickup-only players we have no metadata locally,
  // so we need /players/nfl to know K vs everything else. Skip the fetch
  // only when every counted player already has a position from draft metadata.
  const needsBulk = [...counts.keys()].some((id) => !metaFromDraft.get(id)?.position);
  const players = needsBulk
    ? await getPlayers().catch(() => ({} as Record<string, SleeperPlayer>))
    : ({} as Record<string, SleeperPlayer>);

  const positionOf = (playerId: string): string | null => {
    const draft = metaFromDraft.get(playerId);
    if (draft?.position) return draft.position;
    const p = players[playerId];
    if (p?.position) return p.position;
    // Sleeper uses team abbreviations as playerIds for defenses (e.g. "LAC").
    if (/^[A-Z]{2,3}$/.test(playerId)) return 'DEF';
    return null;
  };

  const ranked = [...counts.entries()]
    .map(([playerId, c]) => ({
      playerId,
      c,
      total: c.draft + c.keeper + c.pickup,
      position: positionOf(playerId),
    }))
    .filter((e) => e.position !== 'DEF' && e.position !== 'K')
    .sort((a, b) => b.total - a.total || a.playerId.localeCompare(b.playerId))
    .slice(0, 10);

  return ranked
    .map(({ playerId, c, total, position }) => {
      const draft = metaFromDraft.get(playerId);
      const p = players[playerId];
      const name = draft?.name ?? p?.full_name ?? playerId;
      return {
        playerId,
        name,
        position,
        team: (draft?.team || p?.team) ?? null,
        draftCount: c.draft,
        keeperCount: c.keeper,
        pickupCount: c.pickup,
        total,
        seasons: [...c.seasons].sort(),
        events: [...c.events].sort(
          (a, b) => a.season.localeCompare(b.season) || (a.week ?? 0) - (b.week ?? 0),
        ),
      } satisfies PlayerHistoryEntry;
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
