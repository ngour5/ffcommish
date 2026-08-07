import { prisma } from './db';

export interface WeekMeta {
  week: number;
  isDraft: boolean;
}

export interface RankingTeam {
  rosterId: number;
  rank: number;
  description: string;
  teamName?: string;
  owners?: string[];
  record?: string;
  score?: number;
}

export interface RankingData {
  week: number;
  teams: RankingTeam[];
  createdAt: string;
  updatedAt: string;
  isDraft?: boolean;
}

interface StoredPayload {
  teams: RankingTeam[];
  isDraft: boolean;
}

// Older records stored a single `ownerName` string. Normalize to `owners`.
function normalizeTeam(t: RankingTeam & { ownerName?: string }): RankingTeam {
  if (t.owners && t.owners.length > 0) return t;
  if (t.ownerName) {
    const owners = t.ownerName.split('&').map((s) => s.trim()).filter(Boolean);
    return { ...t, owners: owners.length > 0 ? owners : [t.ownerName] };
  }
  return t;
}

export async function getRankings(leagueId: string, week: number): Promise<RankingData | null> {
  const row = await prisma.leagueRanking.findUnique({
    where: { leagueId_week: { leagueId, week } },
  });
  if (!row) return null;
  const payload = row.data as unknown as StoredPayload;
  return {
    week: row.week,
    teams: (payload.teams ?? []).map(normalizeTeam),
    isDraft: payload.isDraft ?? false,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function saveRankings(
  leagueId: string,
  week: number,
  rankings: Pick<RankingData, 'teams'> & { isDraft?: boolean },
  authorId: string,
): Promise<void> {
  const payload: StoredPayload = {
    teams: rankings.teams,
    isDraft: rankings.isDraft ?? false,
  };
  await prisma.leagueRanking.upsert({
    where: { leagueId_week: { leagueId, week } },
    create: {
      leagueId,
      week,
      data: payload as unknown as object,
      authorId,
    },
    update: {
      data: payload as unknown as object,
      authorId,
    },
  });
}

export async function deleteRankings(leagueId: string, week: number): Promise<void> {
  await prisma.leagueRanking.delete({
    where: { leagueId_week: { leagueId, week } },
  });
}

export async function getAllRankedWeeks(leagueId: string): Promise<WeekMeta[]> {
  const rows = await prisma.leagueRanking.findMany({
    where: { leagueId },
    select: { week: true, data: true },
    orderBy: { week: 'asc' },
  });
  return rows.map((r) => {
    const payload = r.data as unknown as StoredPayload;
    return { week: r.week, isDraft: payload.isDraft ?? false };
  });
}
