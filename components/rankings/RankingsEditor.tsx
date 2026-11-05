'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { TeamNotes, PlayerNote, InjuryNote, ByeNote } from '@/lib/writers-notes';
import type { RankingTeam } from '@/lib/rankings-store';
import type { Streak } from '@/lib/streaks';
import StreakBadge from './StreakBadge';
import { useOfflineDraft } from './useOfflineDraft';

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
  /**
   * Streaks stay out of `initialTeams` on purpose: they're derived from results,
   * not edited, so a draft restored from this device never carries a stale one.
   */
  streaksByRosterId: Record<number, Streak>;
  viewHref: string;
  isAlreadyPublished?: boolean;
  serverUpdatedAt: string | null;
}

function toPayload(teams: TeamItem[]): RankingTeam[] {
  return teams.map((t, i) => ({
    rosterId: t.rosterId,
    rank: i + 1,
    description: t.description,
    teamName: t.teamName,
    owners: t.owners,
    record: t.record,
    score: t.score,
  }));
}

function formatSavedAt(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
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

function ByePill({ bye }: { bye: ByeNote }) {
  return (
    <span className={bye.starter ? 'text-amber-400' : undefined}>
      {bye.name} <span className="text-gray-500">({bye.position} &middot; {bye.team})</span>
      {bye.starter && <span className="text-gray-500"> started</span>}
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

/** Dot-separated run of pills that wraps within the notes panel. */
function PillList<T>({ items, keyOf, render }: { items: T[]; keyOf: (item: T) => string; render: (item: T) => ReactNode }) {
  return (
    // inline-flex so the list wraps internally while still sitting inside the
    // row's inline text wrapper.
    <span className="inline-flex flex-wrap gap-x-3">
      {items.map((item, i) => (
        <span key={keyOf(item)}>
          {i > 0 && <span className="text-gray-600 mr-3">&middot;</span>}
          {render(item)}
        </span>
      ))}
    </span>
  );
}

function TeamNotesPanel({ notes, week }: { notes: TeamNotes; week: number }) {
  const hasAnything = notes.opponent !== null || notes.nextMatchup !== null || notes.topStarters.length > 0 || notes.bottomStarters.length > 0 || notes.topBench || notes.injuries.length > 0 || notes.byesThisWeek.length > 0 || notes.byesNextWeek.length > 0;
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
        <NotesRow label="Top">
          <PillList items={notes.topStarters} keyOf={(p) => p.playerId} render={(p) => <PlayerPill p={p} />} />
        </NotesRow>
      )}
      {notes.bottomStarters.length > 0 && (
        <NotesRow label="Bottom">
          <PillList items={notes.bottomStarters} keyOf={(p) => p.playerId} render={(p) => <PlayerPill p={p} />} />
        </NotesRow>
      )}
      {notes.topBench && (
        <NotesRow label="Best bench">
          <PlayerPill p={notes.topBench} />
        </NotesRow>
      )}
      {notes.injuries.length > 0 && (
        <NotesRow label="Injuries">
          <PillList items={notes.injuries} keyOf={(inj) => inj.playerId} render={(inj) => <InjuryPill inj={inj} />} />
        </NotesRow>
      )}
      {notes.byesThisWeek.length > 0 && (
        <NotesRow label={`On bye wk ${week}`}>
          <PillList items={notes.byesThisWeek} keyOf={(b) => b.playerId} render={(b) => <ByePill bye={b} />} />
        </NotesRow>
      )}
      {notes.byesNextWeek.length > 0 && (
        <NotesRow label={`On bye wk ${week + 1}`}>
          <PillList items={notes.byesNextWeek} keyOf={(b) => b.playerId} render={(b) => <ByePill bye={b} />} />
        </NotesRow>
      )}
    </div>
  );
}

export default function RankingsEditor({ leagueId, week, initialTeams, notesByRosterId, streaksByRosterId, viewHref, isAlreadyPublished, serverUpdatedAt }: Props) {
  const router = useRouter();
  const [teams, setTeams] = useState<TeamItem[]>(initialTeams);
  const [notesOpen, setNotesOpen] = useState<Record<number, boolean>>({});

  const onPublished = useCallback(() => {
    setTimeout(() => router.push(viewHref), 800);
  }, [router, viewHref]);

  const onRestore = useCallback((restored: TeamItem[]) => {
    setTeams(restored.map((t, i) => ({ ...t, rank: i + 1 })));
  }, []);

  const {
    online,
    saving,
    status,
    error,
    pending,
    localSavedAt,
    restorePrompt,
    restoredFrom,
    dismissRestoreNotice,
    save,
    restore,
    discardLocal,
  } = useOfflineDraft<TeamItem>({
    leagueId,
    week,
    teams,
    serverUpdatedAt,
    toPayload,
    onRestore,
    onPublished,
  });

  // Throw away this device's copy and fall back to what the server rendered.
  const useServerVersion = useCallback(() => {
    discardLocal();
    setTeams(initialTeams.map((t) => ({ ...t })));
  }, [discardLocal, initialTeams]);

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

  return (
    <div>
      <div className="flex items-start justify-between mb-1">
        <div>
          <h1 className="text-3xl font-bold text-green-400 tracking-tight">Week {week} Rankings</h1>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-sm text-gray-500">Draft</p>
            {!online && (
              <span className="text-xs font-medium text-amber-400 bg-amber-400/10 border border-amber-400/30 rounded-full px-2 py-0.5">
                Offline
              </span>
            )}
            {online && localSavedAt !== null && !pending && (
              <span className="text-xs text-gray-600">Saved on this device {formatSavedAt(localSavedAt)}</span>
            )}
          </div>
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

      {pending && (
        <p className="mt-2 text-sm text-amber-400">
          {pending.isDraft ? 'Draft' : 'Publish'} saved on this device — it will go through automatically
          once you&apos;re back online. Safe to close this tab.
        </p>
      )}

      {restorePrompt?.conflict && (
        <div className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-4 py-3 flex items-start justify-between gap-4">
          <p className="text-sm text-amber-200">
            This device has unsent changes from {formatSavedAt(restorePrompt.draft.savedAt)}, but a newer
            version was saved elsewhere since. Restoring replaces it.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={restore}
              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-gray-900 font-medium rounded-md text-xs transition-colors"
            >
              Restore mine
            </button>
            <button
              onClick={useServerVersion}
              className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-200 font-medium rounded-md text-xs transition-colors"
            >
              Keep saved version
            </button>
          </div>
        </div>
      )}

      {restoredFrom !== null && (
        <div className="mt-3 rounded-lg border border-gray-700 bg-gray-800 px-4 py-2.5 flex items-center justify-between gap-4">
          <p className="text-sm text-gray-300">
            Restored unsent changes from this device ({formatSavedAt(restoredFrom)}).
          </p>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={useServerVersion}
              className="text-xs text-gray-500 hover:text-green-400 transition-colors"
            >
              Use saved version
            </button>
            <button
              onClick={dismissRestoreNotice}
              className="text-xs text-gray-600 hover:text-gray-300 transition-colors"
              aria-label="Dismiss"
            >
              &#10005;
            </button>
          </div>
        </div>
      )}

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
                  <StreakBadge streak={streaksByRosterId[team.rosterId] ?? null} />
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
                        {/* Notes describe the week that was just played. */}
                        <TeamNotesPanel notes={notes} week={week - 1} />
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
