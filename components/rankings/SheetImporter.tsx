'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

interface Props {
  leagueId: string;
  ownerNames: string[];
  backHref: string;
}

type ImportResult = { imported: number[]; warnings: string[]; sleeperNames: string[] };

export default function SheetImporter({ leagueId, ownerNames, backHref }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<{ message: string; sleeperNames?: string[] } | null>(null);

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
        setError({ message: data.error ?? 'Import failed', sleeperNames: data.sleeperNames });
        return;
      }

      setResult(data);
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Unknown error' });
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
        Upload a Power Rankings <span className="text-gray-300 font-mono">.xlsx</span> or <span className="text-gray-300 font-mono">.csv</span> file.
        For Excel files, each <span className="text-gray-300 font-mono">Week N</span> tab is imported and other tabs are ignored.
      </p>

      {/* Format reference */}
      <div className="bg-gray-800 border border-gray-700 rounded-xl p-5 mb-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-3">Expected sheet format</p>
        <div className="text-sm text-gray-400 mb-3">
          Rows 1–3 are the title and header rows. Data starts at row 4:
        </div>
        <div className="overflow-x-auto">
          <table className="text-sm w-full">
            <thead>
              <tr className="text-gray-500 text-xs">
                <th className="text-left pr-4 pb-2 font-medium">Col A — Rank</th>
                <th className="text-left pr-4 pb-2 font-medium">Col B — Team</th>
                <th className="text-left pr-4 pb-2 font-medium">Col C — Owner</th>
                <th className="text-left pr-4 pb-2 font-medium">Col D — Record</th>
                <th className="text-left pr-4 pb-2 font-medium">Col E — Score</th>
                <th className="text-left pb-2 font-medium">Col F — Summary</th>
              </tr>
            </thead>
            <tbody className="text-gray-300 font-mono text-xs">
              <tr>
                <td className="pr-4 py-1">1</td>
                <td className="pr-4 py-1">Six ways to Sunday</td>
                <td className="pr-4 py-1">{ownerNames[0] ?? 'Krishna Pola'}</td>
                <td className="pr-4 py-1">3-0</td>
                <td className="pr-4 py-1">159.78</td>
                <td className="py-1 text-gray-500 italic">Starting off hot…</td>
              </tr>
              <tr>
                <td className="pr-4 py-1">2 (+1)</td>
                <td className="pr-4 py-1">MC⚡DC&apos;s Lug Nut</td>
                <td className="pr-4 py-1">{ownerNames[1] ?? 'Jack Wolfard'}</td>
                <td className="pr-4 py-1">2-1</td>
                <td className="pr-4 py-1">132.44</td>
                <td className="py-1 text-gray-500 italic">Climbing up…</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-gray-500 mt-3">
          Rank movement like &ldquo;2 (+1)&rdquo; is handled automatically. Owner names in column C must match Sleeper display names (case-insensitive).
        </p>
      </div>

      {/* Sleeper names reference */}
      {ownerNames.length > 0 && (
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-2">Sleeper display names in this league</p>
          <p className="text-sm text-gray-400 leading-relaxed">{ownerNames.join(', ')}</p>
        </div>
      )}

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
        <div className="mt-5 space-y-3">
          <div className="bg-red-900/40 border border-red-700 text-red-300 px-4 py-3 rounded-lg text-sm">
            {error.message}
          </div>
          {error.sleeperNames && error.sleeperNames.length > 0 && (
            <div className="bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm">
              <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-1">Sleeper names to match against</p>
              <p className="text-gray-400">{error.sleeperNames.join(', ')}</p>
            </div>
          )}
        </div>
      )}

      {result && (
        <div className="mt-5 space-y-3">
          <div className="bg-green-900/30 border border-green-700 text-green-300 px-4 py-3 rounded-lg text-sm">
            Imported weeks: {result.imported.join(', ')}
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
