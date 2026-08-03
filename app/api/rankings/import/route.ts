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

type ParsedTeam = { rosterId: number; rank: number; description: string };

function extractFromRows(
  rows: unknown[][],
  weekLabel: string,
  nameToRosterId: Map<string, number>,
  warnings: string[],
  // xlsx sheets have 3 header rows; CSV has 1
  dataStartRow: number,
  colRank: number,
  colOwner: number,
  colDesc: number,
): ParsedTeam[] {
  const teams: ParsedTeam[] = [];

  for (let i = dataStartRow; i < rows.length; i++) {
    const row = rows[i];
    const rankRaw = row[colRank] ?? null;
    const ownerRaw = row[colOwner] ?? null;
    const descRaw = row[colDesc] ?? null;

    if (rankRaw === null && ownerRaw === null) continue;

    const rank = parseRank(rankRaw);
    const owner = typeof ownerRaw === 'string' ? ownerRaw.trim() : null;

    if (!rank || !owner) {
      warnings.push(`${weekLabel}, row ${i + 1}: skipped — missing rank or owner`);
      continue;
    }

    const rosterId = nameToRosterId.get(owner.toLowerCase());
    if (rosterId === undefined) {
      warnings.push(`${weekLabel}, row ${i + 1}: owner "${owner}" not found in league — skipped`);
      continue;
    }

    teams.push({ rosterId, rank, description: typeof descRaw === 'string' ? descRaw.trim() : '' });
  }

  return teams;
}

function parseXlsx(buffer: Buffer, nameToRosterId: Map<string, number>, warnings: string[]): Map<number, ParsedTeam[]> {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const weekMap = new Map<number, ParsedTeam[]>();

  for (const sheetName of wb.SheetNames) {
    const weekMatch = sheetName.match(/^Week (\d+)$/i);
    if (!weekMatch) continue;
    const week = parseInt(weekMatch[1], 10);

    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });

    // Layout: row 0=title, 1="Week N Power Rankings", 2=headers, 3+=data
    // Columns: A(0)=Rank, B(1)=Team, C(2)=Owner, D(3)=Record, E(4)=Score, F(5)=Summary
    const teams = extractFromRows(rows, `Week ${week}`, nameToRosterId, warnings, 3, 0, 2, 5);
    if (teams.length > 0) weekMap.set(week, teams);
  }

  return weekMap;
}

function parseCSV(text: string, nameToRosterId: Map<string, number>, warnings: string[]): Map<number, ParsedTeam[]> {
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

  if (weekIdx === -1 || rankIdx === -1 || ownerIdx === -1) return weekMap;

  // Group data rows by week, then run through extractor
  const byWeek = new Map<number, { row: unknown[]; lineNum: number }[]>();
  for (let r = 1; r < allRows.length; r++) {
    const row = allRows[r];
    const week = parseInt(row[weekIdx] ?? '', 10);
    if (isNaN(week)) { warnings.push(`Row ${r + 1}: skipped — invalid week`); continue; }
    if (!byWeek.has(week)) byWeek.set(week, []);
    // Map to positional array expected by extractFromRows
    const positional: unknown[] = [];
    positional[rankIdx] = row[rankIdx];
    positional[ownerIdx] = row[ownerIdx];
    if (descIdx !== -1) positional[descIdx] = row[descIdx];
    byWeek.get(week)!.push({ row: positional, lineNum: r + 1 });
  }

  for (const [week, entries] of byWeek) {
    const rows = entries.map((e) => e.row);
    const teams = extractFromRows(rows, `Week ${week}`, nameToRosterId, warnings, 0, rankIdx, ownerIdx, descIdx !== -1 ? descIdx : -1);
    if (teams.length > 0) weekMap.set(week, teams);
  }

  return weekMap;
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

  const warnings: string[] = [];
  const isCSV = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv';

  let weekMap: Map<number, ParsedTeam[]>;
  if (isCSV) {
    weekMap = parseCSV(await file.text(), nameToRosterId, warnings);
  } else {
    weekMap = parseXlsx(Buffer.from(await file.arrayBuffer()), nameToRosterId, warnings);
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
