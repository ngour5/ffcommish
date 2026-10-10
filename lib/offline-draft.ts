// Local-first persistence for the rankings editor. Everything the commissioner
// types is mirrored into localStorage so a dropped connection (or a closed tab)
// never loses work; a save that could not reach the server stays queued in
// `pending` and is replayed once the browser is back online.

const PREFIX = 'ffcommish:rankings-draft';
const VERSION = 1;

export interface PendingSave {
  isDraft: boolean;
  queuedAt: number;
}

export interface LocalDraft<T = unknown> {
  version: number;
  leagueId: string;
  week: number;
  teams: T[];
  savedAt: number;
  /** Server `updatedAt` this editing session started from, if any. */
  baseUpdatedAt: string | null;
  /** A save the user asked for that has not reached the server yet. */
  pending: PendingSave | null;
}

function storageKey(leagueId: string, week: number): string {
  return `${PREFIX}:${leagueId}:${week}`;
}

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    // Safari in private mode, or storage blocked by the user.
    return null;
  }
}

export function readLocalDraft<T>(leagueId: string, week: number): LocalDraft<T> | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(storageKey(leagueId, week));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalDraft<T>;
    if (parsed.version !== VERSION || !Array.isArray(parsed.teams)) return null;
    if (typeof parsed.savedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeLocalDraft<T>(draft: Omit<LocalDraft<T>, 'version'>): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(
      storageKey(draft.leagueId, draft.week),
      JSON.stringify({ ...draft, version: VERSION }),
    );
  } catch {
    // Quota exceeded — the in-memory editor state is still intact.
  }
}

export function clearLocalDraft(leagueId: string, week: number): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(storageKey(leagueId, week));
  } catch {
    // Nothing useful to do if removal fails.
  }
}

/** The server answered, but rejected the save — replaying it will not help. */
export class SaveRejected extends Error {}

export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}
