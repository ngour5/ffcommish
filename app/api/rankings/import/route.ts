import { NextRequest, NextResponse } from 'next/server';
import { isCommissioner } from '@/lib/auth';
import { getRankings, saveRankings } from '@/lib/local-storage';
import { getLeagueRosters, getLeagueUsers } from '@/lib/sleeper';
import { USE_MOCK_DATA, mockRosters, mockUsers } from '@/lib/mock-data';

function parseCSV(text: string): string[][] {
  const result: string[][] = [];
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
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
    if (row.length > 0 && !(row.length === 1 && row[0] === '')) {
      result.push(row);
    }
  }

  return result;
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

  const text = await file.text();
  const rows = parseCSV(text);
  if (rows.length < 2) {
    return NextResponse.json({ error: 'CSV must have a header row and at least one data row' }, { status: 400 });
  }

  const [header, ...dataRows] = rows;
  const colIdx = (name: string) => header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const weekIdx = colIdx('week');
  const rankIdx = colIdx('rank');
  const ownerIdx = colIdx('owner');
  const descIdx = colIdx('description');

  if (weekIdx === -1 || rankIdx === -1 || ownerIdx === -1) {
    return NextResponse.json(
      { error: 'Header must contain Week, Rank, and Owner columns' },
      { status: 400 },
    );
  }

  const rosters = USE_MOCK_DATA ? mockRosters : await getLeagueRosters(leagueId);
  const users = USE_MOCK_DATA ? mockUsers : await getLeagueUsers(leagueId);

  const userById = new Map(users.map((u) => [u.user_id, u.display_name]));
  const nameToRosterId = new Map<string, number>();
  for (const r of rosters) {
    const name = userById.get(r.owner_id);
    if (name) nameToRosterId.set(name.toLowerCase(), r.roster_id);
  }

  type ParsedTeam = { rosterId: number; rank: number; description: string };
  const weekMap = new Map<number, ParsedTeam[]>();
  const warnings: string[] = [];

  for (let rowNum = 0; rowNum < dataRows.length; rowNum++) {
    const row = dataRows[rowNum];
    const lineNum = rowNum + 2;

    const week = parseInt(row[weekIdx] ?? '', 10);
    const rank = parseInt(row[rankIdx] ?? '', 10);
    const ownerRaw = row[ownerIdx] ?? '';
    const description = descIdx !== -1 ? (row[descIdx] ?? '') : '';

    if (isNaN(week) || isNaN(rank) || !ownerRaw) {
      warnings.push(`Row ${lineNum}: skipped — missing week, rank, or owner`);
      continue;
    }

    const rosterId = nameToRosterId.get(ownerRaw.toLowerCase());
    if (rosterId === undefined) {
      warnings.push(`Row ${lineNum}: owner "${ownerRaw}" not found in league — skipped`);
      continue;
    }

    if (!weekMap.has(week)) weekMap.set(week, []);
    weekMap.get(week)!.push({ rosterId, rank, description });
  }

  if (weekMap.size === 0) {
    return NextResponse.json({ error: 'No valid rows found', warnings }, { status: 400 });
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

  return NextResponse.json({ imported, warnings });
}
