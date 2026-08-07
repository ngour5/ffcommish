import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { isLeagueCommissioner } from '@/lib/auth';
import { auth } from '@/lib/auth-config';
import { deleteRankings, getAllRankedWeeks, getRankings, saveRankings } from '@/lib/rankings-store';

// Rank cell may be numeric (1) or text like "1 (+2)" or "1 (-1)"
function parseRank(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const match = String(raw).match(/^(\d+)/);
  return match ? parseInt(match[1], 10) : null;
}

// Stable synthetic roster ID derived from owner name so cross-week deltas work.
// Offset past realistic Sleeper roster IDs (1–32).
function nameToSyntheticId(name: string): number {
  let h = 5381;
  for (const c of name.toLowerCase()) h = ((h << 5) + h) ^ c.charCodeAt(0);
  return (Math.abs(h) % 1_000_000) + 10_000;
}

type ParsedTeam = {
  rosterId: number;
  rank: number;
  description: string;
  teamName?: string;
  owners: string[];
  record?: string;
  score?: number;
};

// Owner cells like "Alice & Bob" represent a co-owned team.
function splitOwners(raw: string): string[] {
  return raw.split('&').map((s) => s.trim()).filter(Boolean);
}

function extractTeams(
  rows: unknown[][],
  weekLabel: string,
  warnings: string[],
  dataStartRow: number,
  colRank: number,
  colOwner: number,
  colDesc: number,
  colRecord = -1,
  colScore = -1,
  colTeam = -1,
): ParsedTeam[] {
  const teams: ParsedTeam[] = [];

  for (let i = dataStartRow; i < rows.length; i++) {
    const row = rows[i];
    const rankRaw = row[colRank] ?? null;
    const ownerRaw = row[colOwner] ?? null;
    const descRaw = colDesc >= 0 ? (row[colDesc] ?? null) : null;
    const recordRaw = colRecord >= 0 ? (row[colRecord] ?? null) : null;
    const scoreRaw = colScore >= 0 ? (row[colScore] ?? null) : null;
    const teamRaw = colTeam >= 0 ? (row[colTeam] ?? null) : null;

    if (rankRaw === null && ownerRaw === null) continue;

    const rank = parseRank(rankRaw);
    const ownerRawStr = typeof ownerRaw === 'string' ? ownerRaw.trim() : '';
    const owners = ownerRawStr ? splitOwners(ownerRawStr) : [];

    if (!rank || owners.length === 0) {
      warnings.push(`${weekLabel}, row ${i + 1}: skipped — missing rank or owner`);
      continue;
    }

    const record = typeof recordRaw === 'string' && recordRaw.trim() ? recordRaw.trim() : undefined;
    const score = typeof scoreRaw === 'number' && isFinite(scoreRaw) ? scoreRaw : undefined;
    const teamName = typeof teamRaw === 'string' && teamRaw.trim() ? teamRaw.trim() : undefined;

    teams.push({
      rosterId: nameToSyntheticId(
        [...owners].map((o) => o.toLowerCase()).sort().join('&'),
      ),
      rank,
      description: typeof descRaw === 'string' ? descRaw.trim() : '',
      ...(teamName !== undefined && { teamName }),
      owners,
      ...(record !== undefined && { record }),
      ...(score !== undefined && { score }),
    });
  }

  return teams;
}

function parseXlsx(buffer: Buffer, warnings: string[]): Map<number, ParsedTeam[]> {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const weekMap = new Map<number, ParsedTeam[]>();

  for (const sheetName of wb.SheetNames) {
    const weekMatch = sheetName.match(/^Week (\d+)$/i);
    if (!weekMatch) continue;
    const week = parseInt(weekMatch[1], 10);

    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });

    // Row layout: 0=title, 1="Week N Power Rankings", 2=headers, 3+=data
    // Columns: A(0)=Rank, B(1)=Team, C(2)=Owner, D(3)=Record, E(4)=Score, F(5)=Summary
    const teams = extractTeams(rows, `Week ${week}`, warnings, 3, 0, 2, 5, 3, 4, 1);
    if (teams.length > 0) weekMap.set(week, teams);
  }

  return weekMap;
}

function parseCSV(text: string, warnings: string[]): Map<number, ParsedTeam[]> {
  const weekMap = new Map<number, ParsedTeam[]>();
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const allRows: string[][] = [];
  let i = 0;

  while (i < normalized.length) {
    const row: string[] = [];
    while (i < normalized.length && normalized[i] !== '\n') {
      let cell = '';
      if (normalized[i] === '"') {
        i++;
        while (i < normalized.length) {
          if (normalized[i] === '"') {
            if (normalized[i + 1] === '"') { cell += '"'; i += 2; }
            else { i++; break; }
          } else {
            cell += normalized[i++];
          }
        }
      } else {
        while (i < normalized.length && normalized[i] !== ',' && normalized[i] !== '\n') {
          cell += normalized[i++];
        }
      }
      row.push(cell.trim());
      if (i < normalized.length && normalized[i] === ',') i++;
    }
    if (i < normalized.length && normalized[i] === '\n') i++;
    if (row.length > 0 && !(row.length === 1 && row[0] === '')) allRows.push(row);
  }

  if (allRows.length < 2) return weekMap;

  const header = allRows[0];
  const colIdx = (name: string) => header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const weekIdx = colIdx('week');
  const rankIdx = colIdx('rank');
  const ownerIdx = colIdx('owner');
  const descIdx = colIdx('description');
  const recordIdx = colIdx('record');
  const scoreIdx = colIdx('score');
  const teamIdx = ['team name', 'teamname', 'team'].reduce((found, name) => found !== -1 ? found : colIdx(name), -1);

  if (weekIdx === -1 || rankIdx === -1 || ownerIdx === -1) return weekMap;

  const byWeek = new Map<number, unknown[][]>();
  for (let r = 1; r < allRows.length; r++) {
    const row = allRows[r];
    const week = parseInt(row[weekIdx] ?? '', 10);
    if (isNaN(week)) { warnings.push(`Row ${r + 1}: skipped — invalid week`); continue; }
    if (!byWeek.has(week)) byWeek.set(week, []);
    const positional: unknown[] = [];
    positional[rankIdx] = row[rankIdx];
    positional[ownerIdx] = row[ownerIdx];
    if (descIdx !== -1) positional[descIdx] = row[descIdx];
    if (recordIdx !== -1) positional[recordIdx] = row[recordIdx];
    if (scoreIdx !== -1) positional[scoreIdx] = Number(row[scoreIdx]);
    if (teamIdx !== -1) positional[teamIdx] = row[teamIdx];
    byWeek.get(week)!.push(positional);
  }

  for (const [week, rows] of byWeek) {
    const teams = extractTeams(rows, `Week ${week}`, warnings, 0, rankIdx, ownerIdx, descIdx, recordIdx, scoreIdx, teamIdx);
    if (teams.length > 0) weekMap.set(week, teams);
  }

  return weekMap;
}

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const leagueId = formData.get('leagueId') as string | null;

  if (!file || !leagueId) {
    return NextResponse.json({ error: 'file and leagueId are required' }, { status: 400 });
  }

  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sign-in required' }, { status: 401 });
  }
  if (!(await isLeagueCommissioner(leagueId))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const authorId = session.user.id;

  const warnings: string[] = [];
  const isCSV = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv';

  const weekMap = isCSV
    ? parseCSV(await file.text(), warnings)
    : parseXlsx(Buffer.from(await file.arrayBuffer()), warnings);

  if (weekMap.size === 0) {
    return NextResponse.json({ error: 'No valid week data found', warnings }, { status: 400 });
  }

  // Importing is a full replace: any previously-stored week not present in
  // the new sheet is removed so the DB matches the sheet exactly.
  const existingWeeks = await getAllRankedWeeks(leagueId);
  const removed: number[] = [];
  for (const { week } of existingWeeks) {
    if (!weekMap.has(week)) {
      await deleteRankings(leagueId, week);
      removed.push(week);
    }
  }

  const imported: number[] = [];
  for (const [week, teams] of weekMap) {
    const existing = await getRankings(leagueId, week);
    await saveRankings(
      leagueId,
      week,
      {
        teams: teams.sort((a, b) => a.rank - b.rank),
        isDraft: existing?.isDraft ?? false,
      },
      authorId,
    );
    imported.push(week);
  }

  imported.sort((a, b) => a - b);
  removed.sort((a, b) => a - b);
  return NextResponse.json({ imported, removed, warnings });
}
