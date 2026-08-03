import fs from 'fs';
import path from 'path';

export interface WeekMeta {
  week: number;
  isDraft: boolean;
}

export interface RankingData {
  week: number;
  teams: Array<{ rosterId: number; rank: number; description: string; teamName?: string; ownerName?: string; record?: string; score?: number }>;
  createdAt: string;
  updatedAt: string;
  isDraft?: boolean;
}

const DATA_DIR = path.join(process.cwd(), 'data');

function getFilePath(leagueId: string, week: number): string {
  return path.join(DATA_DIR, leagueId, `week-${week}.json`);
}

export function getRankings(leagueId: string, week: number): RankingData | null {
  const filePath = getFilePath(leagueId, week);
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as RankingData;
  } catch {
    return null;
  }
}

export function saveRankings(leagueId: string, week: number, rankings: RankingData): void {
  const filePath = getFilePath(leagueId, week);
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(rankings, null, 2), 'utf-8');
}

export function deleteRankings(leagueId: string, week: number): void {
  const filePath = getFilePath(leagueId, week);
  fs.rmSync(filePath);
}

export function getAllRankedWeeks(leagueId: string): WeekMeta[] {
  const leagueDir = path.join(DATA_DIR, leagueId);
  try {
    const files = fs.readdirSync(leagueDir);
    return files
      .filter((f) => f.startsWith('week-') && f.endsWith('.json'))
      .map((f) => {
        const week = parseInt(f.replace('week-', '').replace('.json', ''), 10);
        if (isNaN(week)) return null;
        const data = getRankings(leagueId, week);
        return { week, isDraft: data?.isDraft ?? false };
      })
      .filter((m): m is WeekMeta => m !== null)
      .sort((a, b) => a.week - b.week);
  } catch {
    return [];
  }
}
