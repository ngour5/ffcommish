import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { isCommissioner } from '@/lib/auth';
import { getRankings, saveRankings } from '@/lib/local-storage';
import { getLeagueRosters, getLeagueUsers } from '@/lib/sleeper';
import { USE_MOCK_DATA, mockRosters, mockUsers } from '@/lib/mock-data';

// Rank cell may be numeric (1) or text like "1 (+2)" or "1 (-1)"
function parseRank(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const match = String(raw).match(/^(\d+)/);
  return match ? parseInt(match[1], 10) : null;
}

export async function POST(req: NextRequest) {
  if (!(await isCommissioner())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const leagueId = formData.get('leagueId') as string | null;

  if (!file || !leagueId) {
    return NextResponse.json({ error: 'file and leagueId are required' }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: false });

  const rosters = USE_MOCK_DATA ? mockRosters : await getLeagueRosters(leagueId);
  const users = USE_MOCK_DATA ? mockUsers : await getLeagueUsers(leagueId);

  const userById = new Map(users.map((u) => [u.user_id, u.display_name]));
  const nameToRosterId = new Map<string, number>();
  const sleeperNames: string[] = [];
  for (const r of rosters) {
    const name = userById.get(r.owner_id);
    if (name) {
      nameToRosterId.set(name.toLowerCase(), r.roster_id);
      sleeperNames.push(name);
    }
  }

  type ParsedTeam = { rosterId: number; rank: number; description: string };
  const weekMap = new Map<number, ParsedTeam[]>();
  const warnings: string[] = [];

  for (const sheetName of wb.SheetNames) {
    // Only process "Week N" tabs
    const weekMatch = sheetName.match(/^Week (\d+)$/i);
    if (!weekMatch) continue;
    const week = parseInt(weekMatch[1], 10);

    const ws = wb.Sheets[sheetName];
    // header:1 gives raw arrays; defval fills empty cells with null
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });

    // Row layout: 0=title, 1="Week N Power Rankings", 2=column headers, 3+=data
    const teams: ParsedTeam[] = [];
    for (let i = 3; i < rows.length; i++) {
      const row = rows[i];
      const rankRaw = row[0];  // Column A: Rank
      const ownerRaw = row[2]; // Column C: Owner
      const descRaw = row[5];  // Column F: Summary/Description

      if (rankRaw === null && ownerRaw === null) continue; // blank row

      const rank = parseRank(rankRaw);
      const owner = typeof ownerRaw === 'string' ? ownerRaw.trim() : null;

      if (!rank || !owner) {
        warnings.push(`Week ${week}, row ${i + 1}: skipped — missing rank or owner`);
        continue;
      }

      const rosterId = nameToRosterId.get(owner.toLowerCase());
      if (rosterId === undefined) {
        warnings.push(`Week ${week}, row ${i + 1}: owner "${owner}" not found in league — skipped`);
        continue;
      }

      const description = typeof descRaw === 'string' ? descRaw.trim() : '';
      teams.push({ rosterId, rank, description });
    }

    if (teams.length > 0) {
      weekMap.set(week, teams);
    }
  }

  if (weekMap.size === 0) {
    return NextResponse.json({ error: 'No valid week data found', warnings, sleeperNames }, { status: 400 });
  }

  const now = new Date().toISOString();
  const imported: number[] = [];

  for (const [week, teams] of weekMap) {
    const existing = getRankings(leagueId, week);
    saveRankings(leagueId, week, {
      week,
      teams: teams.sort((a, b) => a.rank - b.rank),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    imported.push(week);
  }

  imported.sort((a, b) => a - b);
  return NextResponse.json({ imported, warnings, sleeperNames });
}
