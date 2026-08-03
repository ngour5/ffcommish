'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

interface Props {
  leagueId: string;
  ownerNames: string[];
  backHref: string;
}

export default function SheetImporter({ leagueId, ownerNames, backHref }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<{ imported: number[]; warnings: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function downloadTemplate() {
    const rows = [
      ['Week', 'Rank', 'Owner', 'Description'],
      ...ownerNames.map((name, i) => ['1', String(i + 1), name, '']),
    ];
    const csv = rows.map((r) => r.map((cell) => (cell.includes(',') ? `"${cell}"` : cell)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rankings-template.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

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
        throw new Error(data.error ?? 'Import failed');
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
        Export your Google Sheet as CSV and upload it here to populate weekly rankings.
      </p>

      {/* Format reference */}
      <div className="bg-gray-800 border border-gray-700 rounded-xl p-5 mb-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-3">Expected CSV format</p>
        <div className="overflow-x-auto">
          <table className="text-sm w-full">
            <thead>
              <tr className="text-gray-400">
                <th className="text-left pr-6 pb-2 font-medium">Week</th>
                <th className="text-left pr-6 pb-2 font-medium">Rank</th>
                <th className="text-left pr-6 pb-2 font-medium">Owner</th>
                <th className="text-left pb-2 font-medium">Description</th>
              </tr>
            </thead>
            <tbody className="text-gray-300 font-mono">
              <tr>
                <td className="pr-6 py-1">2</td>
                <td className="pr-6 py-1">1</td>
                <td className="pr-6 py-1">{ownerNames[0] ?? 'Alice'}</td>
                <td className="py-1">Best team in the league</td>
              </tr>
              <tr>
                <td className="pr-6 py-1">2</td>
                <td className="pr-6 py-1">2</td>
                <td className="pr-6 py-1">{ownerNames[1] ?? 'Bob'}</td>
                <td className="py-1">Solid week</td>
              </tr>
              <tr className="text-gray-600">
                <td className="pr-6 py-1">3</td>
                <td className="pr-6 py-1">1</td>
                <td className="pr-6 py-1">{ownerNames[1] ?? 'Bob'}</td>
                <td className="py-1">Back on top</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-gray-500 mt-3">
          Owner names must match Sleeper display names exactly (case-insensitive). Multiple weeks can be included in one file.
        </p>
      </div>

      {/* Template download */}
      {ownerNames.length > 0 && (
        <button
          onClick={downloadTemplate}
          className="mb-6 text-sm text-green-400 hover:text-green-300 underline underline-offset-2 transition-colors"
        >
          Download pre-filled template CSV
        </button>
      )}

      {/* Upload */}
      <div className="flex flex-col gap-3">
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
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
