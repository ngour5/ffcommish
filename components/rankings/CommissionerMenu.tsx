'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

interface Props {
  leagueId: string;
  week: number;
  weekIsVisible: boolean;
  isCurrentSeason: boolean;
  nextWeek: number;
  prevWeek: number | null;
  rootLeagueId?: string;
}

function withRoot(path: string, rootLeagueId?: string) {
  return rootLeagueId ? `${path}${path.includes('?') ? '&' : '?'}rootLeagueId=${rootLeagueId}` : path;
}

export default function CommissionerMenu({
  leagueId,
  week,
  weekIsVisible,
  isCurrentSeason,
  nextWeek,
  prevWeek,
  rootLeagueId,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const base = `/league/${leagueId}/rankings`;
  const editHref = `${base}?week=${week}&mode=edit`;
  const newWeekHref = `${base}?week=${nextWeek}&mode=edit`;
  const importHref = withRoot(`${base}/import`, rootLeagueId);
  const deleteRedirectHref = withRoot(prevWeek !== null ? `${base}?week=${prevWeek}` : base, rootLeagueId);

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  useEffect(() => {
    if (!errorMsg) return;
    const id = setTimeout(() => setErrorMsg(null), 3000);
    return () => clearTimeout(id);
  }, [errorMsg]);

  async function handleDelete() {
    setOpen(false);
    if (!confirm(`Delete Week ${week}? This cannot be undone.`)) return;

    setDeleting(true);
    const res = await fetch('/api/rankings', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leagueId, week }),
    });

    if (res.ok) {
      router.push(deleteRedirectHref);
      router.refresh();
    } else {
      setErrorMsg('Failed to delete week.');
    }
    setDeleting(false);
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={deleting}
        className="w-8 h-8 flex items-center justify-center rounded-lg bg-gray-800 border border-gray-700 hover:border-green-500 text-gray-400 hover:text-green-400 transition-colors disabled:opacity-50"
        aria-label="Commissioner actions"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
          <circle cx="8" cy="3" r="1.5" />
          <circle cx="8" cy="8" r="1.5" />
          <circle cx="8" cy="13" r="1.5" />
        </svg>
      </button>

      {errorMsg && (
        <div className="absolute right-0 mt-1 w-52 bg-red-900/80 border border-red-700 text-red-300 text-xs px-3 py-2 rounded-lg z-50">
          {errorMsg}
        </div>
      )}

      {open && (
        <div className="absolute right-0 mt-1 w-44 bg-gray-900 border border-gray-700 rounded-lg shadow-lg overflow-hidden z-50">
          {weekIsVisible && (
            <>
              <Link
                href={editHref}
                onClick={() => setOpen(false)}
                className="block px-4 py-2.5 text-sm text-gray-300 hover:bg-gray-800 hover:text-green-400 transition-colors"
              >
                Edit Week
              </Link>
              <button
                onClick={handleDelete}
                className="w-full text-left px-4 py-2.5 text-sm text-gray-300 hover:bg-gray-800 hover:text-red-400 transition-colors"
              >
                Delete Week
              </button>
              <div className="border-t border-gray-700" />
            </>
          )}
          {isCurrentSeason && (
            <Link
              href={newWeekHref}
              onClick={() => setOpen(false)}
              className="block px-4 py-2.5 text-sm text-gray-300 hover:bg-gray-800 hover:text-green-400 transition-colors"
            >
              + New Week
            </Link>
          )}
          <Link
            href={importHref}
            onClick={() => setOpen(false)}
            className="block px-4 py-2.5 text-sm text-gray-300 hover:bg-gray-800 hover:text-green-400 transition-colors"
          >
            Import from Sheet
          </Link>
        </div>
      )}
    </div>
  );
}
