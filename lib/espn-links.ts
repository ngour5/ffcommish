/**
 * Prisma-backed links from a Sleeper league to its older ESPN seasons.
 *
 * Read on hot paths (every league-chain walk and every ESPN virtual-league
 * request), so lookups are memoized briefly and cleared on write. Without a
 * database (tests, a bare local checkout) there are simply no links.
 */
import type { Prisma } from '@prisma/client';
import type { EspnLeagueData } from './espn';

export interface EspnLink {
  /** The first Sleeper season's league ID: ESPN seasons attach before it. */
  sleeperLeagueId: string;
  espnLeagueId: string;
  /** ESPN seasons to include, all earlier than the first Sleeper season. */
  seasons: number[];
  /** ESPN member ID (SWID GUID) → Sleeper user ID. */
  ownerMap: Record<string, string>;
}

const TTL_MS = 30 * 1000;
const memo = new Map<string, { expiresAt: number; promise: Promise<unknown> }>();

function hasDatabase(): boolean {
  return !!process.env.DATABASE_URL;
}

async function db() {
  return (await import('./db')).prisma;
}

function toLink(row: { sleeperLeagueId: string; espnLeagueId: string; seasons: number[]; ownerMap: Prisma.JsonValue }): EspnLink {
  const ownerMap: Record<string, string> = {};
  if (row.ownerMap && typeof row.ownerMap === 'object' && !Array.isArray(row.ownerMap)) {
    for (const [memberId, userId] of Object.entries(row.ownerMap)) {
      if (typeof userId === 'string' && userId) ownerMap[memberId] = userId;
    }
  }
  return {
    sleeperLeagueId: row.sleeperLeagueId,
    espnLeagueId: row.espnLeagueId,
    seasons: [...row.seasons].sort((a, b) => a - b),
    ownerMap,
  };
}

function memoized<T>(key: string, load: () => Promise<T>, fallback: T): Promise<T> {
  const hit = memo.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.promise as Promise<T>;
  const promise = load().catch(() => fallback);
  memo.set(key, { expiresAt: Date.now() + TTL_MS, promise });
  return promise;
}

/** The ESPN link attached to any of these Sleeper league IDs (a league's chain). */
export function getEspnLinkForLeagues(sleeperLeagueIds: string[]): Promise<EspnLink | null> {
  if (!hasDatabase() || sleeperLeagueIds.length === 0) return Promise.resolve(null);
  const ids = [...new Set(sleeperLeagueIds)].sort();
  return memoized(`sleeper:${ids.join(',')}`, async () => {
    const row = await (await db()).espnLeagueLink.findFirst({ where: { sleeperLeagueId: { in: ids } } });
    return row ? toLink(row) : null;
  }, null);
}

export function getEspnLinkByEspnId(espnLeagueId: string): Promise<EspnLink | null> {
  if (!hasDatabase()) return Promise.resolve(null);
  return memoized(`espn:${espnLeagueId}`, async () => {
    const row = await (await db()).espnLeagueLink.findUnique({ where: { espnLeagueId } });
    return row ? toLink(row) : null;
  }, null);
}

export async function saveEspnLink(link: EspnLink, authorId: string): Promise<void> {
  const prisma = await db();
  const data = {
    espnLeagueId: link.espnLeagueId,
    seasons: link.seasons,
    ownerMap: link.ownerMap,
    authorId,
  };
  await prisma.espnLeagueLink.upsert({
    where: { sleeperLeagueId: link.sleeperLeagueId },
    create: { sleeperLeagueId: link.sleeperLeagueId, ...data },
    update: data,
  });
  memo.clear();
}

/** Removes the link and the seasons pasted for its ESPN league. */
export async function deleteEspnLink(sleeperLeagueId: string): Promise<void> {
  const prisma = await db();
  const link = await prisma.espnLeagueLink.findUnique({ where: { sleeperLeagueId } });
  if (link) {
    await prisma.$transaction([
      prisma.espnSeasonSnapshot.deleteMany({ where: { espnLeagueId: link.espnLeagueId } }),
      prisma.espnLeagueLink.delete({ where: { sleeperLeagueId } }),
    ]);
  }
  memo.clear();
}

// ---------------------------------------------------------------------------
// Pasted seasons (private ESPN leagues)

/** Seasons pasted for an ESPN league, by season. */
export function getEspnSnapshots(espnLeagueId: string): Promise<Map<number, EspnLeagueData>> {
  const empty = new Map<number, EspnLeagueData>();
  if (!hasDatabase()) return Promise.resolve(empty);
  return memoized(`snapshots:${espnLeagueId}`, async () => {
    const rows = await (await db()).espnSeasonSnapshot.findMany({ where: { espnLeagueId } });
    return new Map(rows.map((row) => [row.season, row.data as EspnLeagueData]));
  }, empty);
}

export async function saveEspnSnapshots(
  espnLeagueId: string,
  seasons: EspnLeagueData[],
  authorId: string,
): Promise<void> {
  const prisma = await db();
  await prisma.$transaction(seasons.map((data) => {
    const season = data.seasonId!;
    const json = data as Prisma.InputJsonValue;
    return prisma.espnSeasonSnapshot.upsert({
      where: { espnLeagueId_season: { espnLeagueId, season } },
      create: { espnLeagueId, season, data: json, authorId },
      update: { data: json, authorId },
    });
  }));
  memo.clear();
}

