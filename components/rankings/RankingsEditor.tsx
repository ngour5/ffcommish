'use client';

import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { TeamNotes, PlayerNote, InjuryNote } from '@/lib/writers-notes';

interface TeamItem {
  rosterId: number;
  teamName: string;
  owners: string[];
  record: string;
  score: number;
  rank: number;
  description: string;
  previousRank: number | null;
}

interface Props {
  leagueId: string;
  week: number;
  initialTeams: TeamItem[];
  notesByRosterId: Record<number, TeamNotes>;
  viewHref: string;
  isAlreadyPublished?: boolean;
}

function DeltaBadge({ rank, previousRank }: { rank: number; previousRank: number | null }) {
  if (previousRank === null) return null;
  const delta = previousRank - rank;
  if (delta > 0) return <span className="text-xs font-semibold text-green-400">&#9650; {delta}</span>;
  if (delta < 0) return <span className="text-xs font-semibold text-red-400">&#9660; {Math.abs(delta)}</span>;
  return <span className="text-xs font-medium text-gray-500">&#8212;</span>;
}

function PlayerPill({ p }: { p: PlayerNote }) {
  return (
    <span>
      {p.name} <span className="text-gray-500">({p.position})</span>{' '}
      <span className="text-green-400">{p.points.toFixed(1)}</span>
    </span>
  );
}

function InjuryPill({ inj }: { inj: InjuryNote }) {
  return (
    <span>
      {inj.name} <span className="text-gray-500">({inj.position})</span>{' '}
      <span className="text-amber-400">{inj.status}</span>
    </span>
  );
}

function NotesRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2 text-xs flex-wrap">
      <span className="text-gray-500 uppercase tracking-wide shrink-0">{label}:</span>
      <span className="text-gray-300">{children}</span>
    </div>
  );
}

function TeamNotesPanel({ notes }: { notes: TeamNotes }) {
  const hasAnything = notes.opponent !== null || notes.nextMatchup !== null || notes.topStarters.length > 0 || notes.bottomStarters.length > 0 || notes.topBench || notes.injuries.length > 0;
  if (!hasAnything) return <p className="text-xs text-gray-500 italic">No notes for this team.</p>;
  const next = notes.nextMatchup;
  const unprojected = next ? next.unprojectedStarters + next.unprojectedOpponentStarters : 0;
  return (
    <div className="flex flex-col gap-1">
      {notes.opponent && (
        <NotesRow label="Opponent">
          {notes.opponent.ownerName}{' '}
          <span className="text-gray-500">({notes.opponent.record})</span>{' '}
          <span className="text-green-400">
            {notes.score.toFixed(1)}&ndash;{notes.opponent.score.toFixed(1)}
          </span>{' '}
          <span className="text-gray-500">
            {notes.score > notes.opponent.score ? 'W' : notes.score < notes.opponent.score ? 'L' : 'T'}
          </span>
        </NotesRow>
      )}
      {next && (
        <NotesRow label={`Week ${next.week}`}>
          {next.opponent ? (
            <>
              vs {next.opponent.ownerName}{' '}
              <span className="text-gray-500">({next.opponent.record})</span>{' '}
              <span className="text-gray-400">
                {next.projectionSource === 'lineup' ? 'proj' : 'avg'}{' '}
                {next.projectedScore.toFixed(1)}&ndash;{next.projectedOpponentScore.toFixed(1)}
              </span>
              {unprojected > 0 && (
                <span className="text-amber-400" title="Starters with no projection (bye or unprojected) count as 0">
                  {' '}
                  &#9888; {unprojected} unprojected
                </span>
              )}
            </>
          ) : (
            <span className="text-gray-500">No opponent scheduled</span>
          )}
        </NotesRow>
      )}
      {notes.topStarters.length > 0 && (
        <div className="flex gap-2 text-xs flex-wrap">
          <span className="text-gray-500 uppercase tracking-wide shrink-0">Top:</span>
          <span className="text-gray-300 flex flex-wrap gap-x-3">
            {notes.topStarters.map((p, i) => (
              <span key={p.playerId}>
                {i > 0 && <span className="text-gray-600 mr-3">·</span>}
                <PlayerPill p={p} />
              </span>
            ))}
          </span>
        </div>
      )}
      {notes.bottomStarters.length > 0 && (
        <div className="flex gap-2 text-xs flex-wrap">
          <span className="text-gray-500 uppercase tracking-wide shrink-0">Bottom:</span>
          <span className="text-gray-300 flex flex-wrap gap-x-3">
            {notes.bottomStarters.map((p, i) => (
              <span key={p.playerId}>
                {i > 0 && <span className="text-gray-600 mr-3">·</span>}
                <PlayerPill p={p} />
              </span>
            ))}
          </span>
        </div>
      )}
      {notes.topBench && (
        <div className="flex gap-2 text-xs">
          <span className="text-gray-500 uppercase tracking-wide shrink-0">Best bench:</span>
          <span className="text-gray-300"><PlayerPill p={notes.topBench} /></span>
        </div>
      )}
      {notes.injuries.length > 0 && (
        <div className="flex gap-2 text-xs flex-wrap">
          <span className="text-gray-500 uppercase tracking-wide shrink-0">Injuries:</span>
          <span className="flex flex-wrap gap-x-3">
            {notes.injuries.map((inj, i) => (
              <span key={inj.playerId}>
                {i > 0 && <span className="text-gray-600 mr-3">·</span>}
                <InjuryPill inj={inj} />
              </span>
            ))}
          </span>
        </div>
      )}
    </div>
  );
}

export default function RankingsEditor({ leagueId, week, initialTeams, notesByRosterId, viewHref, isAlreadyPublished }: Props) {
  const router = useRouter();
  const [teams, setTeams] = useState<TeamItem[]>(initialTeams);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<'idle' | 'draft-saved' | 'published'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState<Record<number, boolean>>({});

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
          teams: teams.map((t, i) => ({
            rosterId: t.rosterId,
            rank: i + 1,
            description: t.description,
            teamName: t.teamName,
            owners: t.owners,
            record: t.record,
            score: t.score,
          })),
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
        {teams.map((team, index) => {
          const notes = notesByRosterId[team.rosterId];
          const isNotesOpen = !!notesOpen[team.rosterId];
          return (
            <div key={team.rosterId} className="bg-gray-800 border border-gray-700 rounded-xl px-5 py-4 flex gap-4 items-start">
              <div className="flex flex-col gap-1 pt-1 shrink-0">
                <button
                  onClick={() => moveUp(index)}
                  disabled={index === 0}
                  className="bg-gray-700 hover:bg-gray-600 disabled:opacity-30 text-white rounded px-2 py-1 text-sm leading-none"
                  aria-label="Move up"
                >
                  &#9650;
                </button>
                <button
                  onClick={() => moveDown(index)}
                  disabled={index === teams.length - 1}
                  className="bg-gray-700 hover:bg-gray-600 disabled:opacity-30 text-white rounded px-2 py-1 text-sm leading-none"
                  aria-label="Move down"
                >
                  &#9660;
                </button>
              </div>
              <div className="text-2xl font-bold text-green-400 w-10 shrink-0 pt-0.5">
                #{index + 1}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="font-bold text-white">{team.teamName}</span>
                  <span className="text-sm text-gray-400">{team.record}</span>
                </div>
                <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                  {team.owners.length > 0 && team.owners.join(' & ') !== team.teamName && (
                    <span className="text-sm text-gray-400">{team.owners.join(' & ')}</span>
                  )}
                  <span className="text-sm text-gray-400">{team.score.toFixed(1)} pts</span>
                  <DeltaBadge rank={index + 1} previousRank={team.previousRank} />
                </div>
                <div className="mt-2">
                  <textarea
                    rows={2}
                    value={team.description}
                    onChange={(e) => updateDescription(index, e.target.value)}
                    placeholder="Write something about this team..."
                    className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 placeholder-gray-600 w-full resize-none focus:outline-none focus:border-green-500"
                  />
                </div>
                {notes && (
                  <div className="mt-2 border-t border-gray-700 pt-2">
                    <button
                      onClick={() => setNotesOpen((prev) => ({ ...prev, [team.rosterId]: !isNotesOpen }))}
                      className="text-xs text-gray-500 hover:text-green-400 transition-colors flex items-center gap-1"
                    >
                      <span>{isNotesOpen ? '▼' : '▶'}</span>
                      <span className="uppercase tracking-wide">Writer&apos;s notes</span>
                    </button>
                    {isNotesOpen && (
                      <div className="mt-2">
                        <TeamNotesPanel notes={notes} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
