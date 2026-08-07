'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

interface Props {
  leagueId: string;
  backHref: string;
}

type ImportResult = { imported: number[]; removed: number[]; warnings: string[] };

export default function SheetImporter({ leagueId, backHref }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);
    setResult(null);

    try {
      const body = new FormData();
      body.append('file', file);
      body.append('leagueId', leagueId);

      const res = await fetch('/api/rankings/import', { method: 'POST', body });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? 'Import failed');
        return;
      }

      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <div className="mb-2">
        <a href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
          &larr; Back to Rankings
        </a>
      </div>

      <h1 className="text-3xl font-bold text-green-400 tracking-tight mb-1">Import from Sheet</h1>
      <p className="text-gray-500 text-sm mb-8">
        Upload a Power Rankings <span className="text-gray-300 font-mono">.xlsx</span> or{' '}
        <span className="text-gray-300 font-mono">.csv</span> file. Owner names are used as-is from the file.
      </p>

      {/* Format reference */}
      <div className="bg-gray-800 border border-gray-700 rounded-xl p-5 mb-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-3">Expected format</p>

        <p className="text-xs text-gray-500 mb-3 font-semibold uppercase tracking-widest">Excel (.xlsx)</p>
        <p className="text-sm text-gray-400 mb-2">
          Each <span className="font-mono text-gray-300">Week N</span> tab is imported; other tabs are ignored.
          Rows 1–3 are the title and header rows. Data starts at row 4:
        </p>
        <div className="overflow-x-auto mb-4">
          <table className="text-xs w-full font-mono">
            <thead>
              <tr className="text-gray-500">
                <th className="text-left pr-4 pb-1">Col A — Rank</th>
                <th className="text-left pr-4 pb-1">Col B — Team</th>
                <th className="text-left pr-4 pb-1">Col C — Owner</th>
                <th className="text-left pr-4 pb-1">Col D — Record</th>
                <th className="text-left pr-4 pb-1">Col E — Score</th>
                <th className="text-left pb-1">Col F — Summary</th>
              </tr>
            </thead>
            <tbody className="text-gray-300">
              <tr>
                <td className="pr-4 py-0.5">1</td>
                <td className="pr-4 py-0.5">Six ways to Sunday</td>
                <td className="pr-4 py-0.5">Krishna Pola</td>
                <td className="pr-4 py-0.5">3-0</td>
                <td className="pr-4 py-0.5">159.78</td>
                <td className="py-0.5 text-gray-500 italic">Starting off hot…</td>
              </tr>
              <tr>
                <td className="pr-4 py-0.5">2 (+1)</td>
                <td className="pr-4 py-0.5">MC⚡DC&apos;s Lug Nut</td>
                <td className="pr-4 py-0.5">Jack Wolfard</td>
                <td className="pr-4 py-0.5">2-1</td>
                <td className="pr-4 py-0.5">132.44</td>
                <td className="py-0.5 text-gray-500 italic">Climbing up…</td>
              </tr>
            </tbody>
          </table>
        </div>

        <p className="text-xs text-gray-500 mb-2 font-semibold uppercase tracking-widest">CSV (.csv)</p>
        <p className="text-sm text-gray-400 mb-2">
          Single header row, one row per team per week:
        </p>
        <pre className="text-xs font-mono text-gray-300 bg-gray-900 rounded-lg px-3 py-2 overflow-x-auto">
{`Week,Rank,Owner,Description
2,1,Krishna Pola,Starting off hot…
2,2,Jack Wolfard,Climbing up…
3,1,Jack Wolfard,Back on top…`}
        </pre>
      </div>

      {/* Upload */}
      <div className="flex flex-col gap-3">
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          className="block w-full text-sm text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-gray-700 file:text-gray-200 hover:file:bg-gray-600 file:cursor-pointer cursor-pointer"
        />
        <button
          onClick={handleUpload}
          disabled={uploading}
          className="self-start px-5 py-2.5 bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white font-semibold rounded-lg text-sm transition-colors"
        >
          {uploading ? 'Importing…' : 'Import Rankings'}
        </button>
      </div>

      {error && (
        <div className="mt-5 bg-red-900/40 border border-red-700 text-red-300 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-5 space-y-3">
          <div className="bg-green-900/30 border border-green-700 text-green-300 px-4 py-3 rounded-lg text-sm">
            Imported weeks: {result.imported.join(', ')}
            {result.removed.length > 0 && (
              <div className="mt-1 text-gray-400">
                Removed weeks not in sheet: {result.removed.join(', ')}
              </div>
            )}
          </div>

          {result.warnings.length > 0 && (
            <div className="bg-yellow-900/30 border border-yellow-700 rounded-lg px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-yellow-500 mb-2">Warnings</p>
              <ul className="text-sm text-yellow-300 space-y-1">
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <button
            onClick={() => {
              const sep = backHref.includes('?') ? '&' : '?';
              router.push(`${backHref}${sep}week=${result.imported[0]}`);
            }}
            className="text-sm text-green-400 hover:text-green-300 underline underline-offset-2 transition-colors"
          >
            View imported rankings &rarr;
          </button>
        </div>
      )}
    </div>
  );
}
