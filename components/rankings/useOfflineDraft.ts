'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearLocalDraft,
  isOffline,
  readLocalDraft,
  SaveRejected,
  writeLocalDraft,
  type LocalDraft,
  type PendingSave,
} from '@/lib/offline-draft';
import type { RankingTeam } from '@/lib/rankings-store';

export type SaveStatus = 'idle' | 'draft-saved' | 'published' | 'queued';

export interface RestorePrompt<T> {
  draft: LocalDraft<T>;
  /** The server copy changed after this device last saved locally. */
  conflict: boolean;
}

interface Options<T> {
  leagueId: string;
  week: number;
  teams: T[];
  /** `updatedAt` of the rankings row this page was rendered from. */
  serverUpdatedAt: string | null;
  toPayload: (teams: T[]) => RankingTeam[];
  onRestore: (teams: T[]) => void;
  onPublished: () => void;
}

const AUTOSAVE_DELAY_MS = 400;
const RETRY_INTERVAL_MS = 15_000;

export function useOfflineDraft<T>({
  leagueId,
  week,
  teams,
  serverUpdatedAt,
  toPayload,
  onRestore,
  onPublished,
}: Options<T>) {
  const [online, setOnline] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingSave | null>(null);
  const [localSavedAt, setLocalSavedAt] = useState<number | null>(null);
  const [restorePrompt, setRestorePrompt] = useState<RestorePrompt<T> | null>(null);
  /** Set when unsent local work was loaded back in on mount. */
  const [restoredFrom, setRestoredFrom] = useState<number | null>(null);

  // Refs let the reconnect handler and the debounced autosave work off the
  // latest values without re-subscribing on every keystroke.
  const teamsRef = useRef(teams);
  const pendingRef = useRef<PendingSave | null>(null);
  const callbacksRef = useRef({ toPayload, onRestore, onPublished });
  useEffect(() => {
    teamsRef.current = teams;
    pendingRef.current = pending;
    callbacksRef.current = { toPayload, onRestore, onPublished };
  });

  const persist = useCallback(
    (nextPending: PendingSave | null) => {
      const savedAt = Date.now();
      writeLocalDraft<T>({
        leagueId,
        week,
        teams: teamsRef.current,
        savedAt,
        baseUpdatedAt: serverUpdatedAt,
        pending: nextPending,
      });
      setLocalSavedAt(savedAt);
    },
    [leagueId, week, serverUpdatedAt],
  );

  const postSave = useCallback(
    async (isDraft: boolean) => {
      const res = await fetch('/api/rankings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leagueId,
          week,
          isDraft,
          teams: callbacksRef.current.toPayload(teamsRef.current),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new SaveRejected((data as { error?: string }).error ?? 'Failed to save');
      }
    },
    [leagueId, week],
  );

  const syncToServer = useCallback(
    async (queued: PendingSave) => {
      setSaving(true);
      setError(null);
      try {
        if (isOffline()) throw new TypeError('offline');
        await postSave(queued.isDraft);
        clearLocalDraft(leagueId, week);
        setLocalSavedAt(null);
        setPending(null);
        pendingRef.current = null;
        setStatus(queued.isDraft ? 'draft-saved' : 'published');
        if (!queued.isDraft) callbacksRef.current.onPublished();
      } catch (err) {
        if (err instanceof SaveRejected) {
          // A real rejection (not signed in, not commissioner, bad payload).
          // Replaying it would just fail again, so drop the queue — but keep
          // the local copy of the work.
          persist(null);
          setPending(null);
          pendingRef.current = null;
          setError(err.message);
        } else {
          // Network is gone. Hold it and replay on reconnect.
          setPending(queued);
          pendingRef.current = queued;
          setStatus('queued');
        }
      } finally {
        setSaving(false);
      }
    },
    [leagueId, week, persist, postSave],
  );

  const save = useCallback(
    async (isDraft: boolean) => {
      const queued: PendingSave = { isDraft, queuedAt: Date.now() };
      // Write to the device first, so the work survives even if this tab dies
      // mid-request.
      persist(queued);
      await syncToServer(queued);
    },
    [persist, syncToServer],
  );

  // Pick up whatever this device was holding from an earlier session, and
  // replay a save that never made it out.
  const hydrated = useRef(false);
  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    // Reading localStorage and navigator.onLine is a read from outside React,
    // so it has to happen after mount. (The setState calls below sync React
    // with that external state — the carve-out the set-state-in-effect rule
    // describes — hence the targeted disables.)
    setOnline(!isOffline());

    const local = readLocalDraft<T>(leagueId, week);
    if (!local) return;

    const serverIsNewer =
      serverUpdatedAt !== null && new Date(serverUpdatedAt).getTime() > local.savedAt;
    if (serverIsNewer) {
      // Someone — or this user on another device — saved after this copy was
      // written. Never clobber that silently.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRestorePrompt({ draft: local, conflict: true });
      return;
    }

    callbacksRef.current.onRestore(local.teams);
    setLocalSavedAt(local.savedAt);
    setRestoredFrom(local.savedAt);
    if (local.pending) {
      // The user already asked for this save; carry it through.
      pendingRef.current = local.pending;
      setPending(local.pending);
      setStatus('queued');
      void syncToServer(local.pending);
    }
  }, [leagueId, week, serverUpdatedAt, syncToServer]);

  // Replay the queued save the moment the connection comes back.
  useEffect(() => {
    function handleOnline() {
      setOnline(true);
      const queued = pendingRef.current;
      if (queued) void syncToServer(queued);
    }
    function handleOffline() {
      setOnline(false);
    }
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncToServer]);

  // `navigator.onLine` lies often enough (captive wifi, flaky tethering) that a
  // queued save also gets a slow retry while it is still outstanding.
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      const queued = pendingRef.current;
      if (queued && !isOffline()) void syncToServer(queued);
    }, RETRY_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [pending, syncToServer]);

  // Mirror edits to the device as the user types.
  const skipAutosave = useRef(true);
  useEffect(() => {
    if (skipAutosave.current) {
      skipAutosave.current = false;
      return;
    }
    const timer = setTimeout(() => {
      persist(pendingRef.current);
      setStatus((prev) => (prev === 'queued' ? prev : 'idle'));
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [teams, persist]);

  const restore = useCallback(() => {
    if (!restorePrompt) return;
    const { draft } = restorePrompt;
    callbacksRef.current.onRestore(draft.teams);
    setLocalSavedAt(draft.savedAt);
    setRestoredFrom(draft.savedAt);
    setRestorePrompt(null);
    if (draft.pending) {
      pendingRef.current = draft.pending;
      setPending(draft.pending);
      setStatus('queued');
      void syncToServer(draft.pending);
    }
  }, [restorePrompt, syncToServer]);

  /** Throw away this device's copy and go back to what the server has. */
  const discardLocal = useCallback(() => {
    clearLocalDraft(leagueId, week);
    pendingRef.current = null;
    setPending(null);
    setLocalSavedAt(null);
    setRestorePrompt(null);
    setRestoredFrom(null);
    setStatus('idle');
    // The caller resets `teams` right after this; don't let that reset write a
    // fresh local copy of what the server already has.
    skipAutosave.current = true;
  }, [leagueId, week]);

  return {
    online,
    saving,
    status,
    error,
    pending,
    localSavedAt,
    restorePrompt,
    restoredFrom,
    dismissRestoreNotice: useCallback(() => setRestoredFrom(null), []),
    save,
    restore,
    discardLocal,
  };
}
