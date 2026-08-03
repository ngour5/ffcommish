'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

interface TeamItem {
  rosterId: number;
  ownerName: string;
  rank: number;
  description: string;
  previousRank: number | null;
}

interface Props {
  leagueId: string;
  week: number;
  initialTeams: TeamItem[];
  viewHref: string;
  isAlreadyPublished?: boolean;
}

function DeltaBadge({ rank, previousRank }: { rank: number; previousRank: number | null }) {
  if (previousRank === null) return null;
  const delta = previousRank - rank;
  if (delta > 0) return <span className="text-xs font-medium text-green-400">&#9650; {delta}</span>;
  if (delta < 0) return <span className="text-xs font-medium text-red-400">&#9660; {Math.abs(delta)}</span>;
  return <span className="text-xs font-medium text-gray-500">&#8212;</span>;
}

export default function RankingsEditor({ leagueId, week, initialTeams, viewHref, isAlreadyPublished }: Props) {
  const router = useRouter();
  const [teams, setTeams] = useState<TeamItem[]>(initialTeams);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<'idle' | 'draft-saved' | 'published'>('idle');
  const [error, setError] = useState<string | null>(null);

  function moveUp(index: number) {
    if (index === 0) return;
    setTeams((prev) => {
      const next = [...prev];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next.map((t, i) => ({ ...t, rank: i + 1 }));
    });
  }

  function moveDown(index: number) {
    if (index === teams.length - 1) return;
    setTeams((prev) => {
      const next = [...prev];
      [next[index], next[index + 1]] = [next[index + 1], next[index]];
      return next.map((t, i) => ({ ...t, rank: i + 1 }));
    });
  }

  function updateDescription(index: number, value: string) {
    setTeams((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], description: value };
      return next;
    });
  }

  async function save(isDraft: boolean) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/rankings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leagueId,
          week,
          isDraft,
          teams: teams.map((t, i) => ({ rosterId: t.rosterId, rank: i + 1, description: t.description })),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? 'Failed to save');
      }
      if (isDraft) {
        setStatus('draft-saved');
      } else {
        setStatus('published');
        setTimeout(() => router.push(viewHref), 800);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between mb-1">
        <div>
          <h1 className="text-3xl font-bold text-green-400 tracking-tight">Week {week} Rankings</h1>
          <p className="text-sm text-gray-500 mt-1">Draft</p>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <button
            onClick={() => save(true)}
            disabled={saving}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-gray-200 font-medium rounded-lg text-sm transition-colors"
          >
            {status === 'draft-saved' ? 'Draft saved!' : saving ? 'Saving…' : 'Save draft'}
          </button>
          <button
            onClick={() => save(false)}
            disabled={saving || status === 'published'}
            className="px-4 py-2 bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white font-medium rounded-lg text-sm transition-colors"
          >
            {status === 'published' ? 'Published!' : saving ? 'Saving…' : isAlreadyPublished ? 'Save and publish' : 'Publish'}
          </button>
        </div>
      </div>

      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}

      <div className="flex flex-col gap-3 mt-6">
        {teams.map((team, index) => (
          <div key={team.rosterId} className="bg-gray-800 border border-gray-700 rounded-xl px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex flex-col gap-1">
                <button
                  onClick={() => moveUp(index)}
                  disabled={index === 0}
                  className="bg-gray-700 hover:bg-gray-600 disabled:opacity-30 text-white rounded px-2 py-1 text-sm leading-none"
                >
                  &#9650;
                </button>
                <button
                  onClick={() => moveDown(index)}
                  disabled={index === teams.length - 1}
                  className="bg-gray-700 hover:bg-gray-600 disabled:opacity-30 text-white rounded px-2 py-1 text-sm leading-none"
                >
                  &#9660;
                </button>
              </div>
              <div className="text-green-400 font-bold w-8 text-center">#{index + 1}</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="font-bold text-white">{team.ownerName}</span>
                  <DeltaBadge rank={index + 1} previousRank={team.previousRank} />
                </div>
              </div>
            </div>
            <div className="mt-2 ml-[52px]">
              <textarea
                rows={2}
                value={team.description}
                onChange={(e) => updateDescription(index, e.target.value)}
                placeholder="Write something about this team..."
                className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 placeholder-gray-600 w-full resize-none focus:outline-none focus:border-green-500"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
