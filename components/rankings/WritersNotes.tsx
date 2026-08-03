'use client';

import { useState } from 'react';
import type { TeamNotes } from '@/lib/writers-notes';

export default function WritersNotes({ notes }: { notes: TeamNotes[] }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="w-full">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 cursor-pointer flex items-center justify-between"
      >
        <span className="text-sm font-semibold text-white">Writer&apos;s Notes</span>
        <span className="text-gray-400 text-xs">{open ? '▲ collapse' : '▼ expand'}</span>
      </button>

      {open && (
        <div className="bg-gray-900 border border-gray-700 border-t-0 rounded-b-xl px-4 py-3 max-h-[60vh] overflow-y-auto">
          {notes.map((team, idx) => (
            <div key={team.rosterId} className={idx > 0 ? 'border-t border-gray-800 pt-3 mt-3' : ''}>
              <p className="font-semibold text-white text-sm mb-1">{team.ownerName}</p>

              {team.topStarters.length > 0 && (
                <div className="flex gap-1 text-sm mb-0.5">
                  <span className="text-xs text-gray-500 uppercase tracking-wide shrink-0 w-28">Top Starters:</span>
                  <span className="text-gray-300">
                    {team.topStarters.map((p, i) => (
                      <span key={p.playerId}>
                        {i > 0 && <span className="text-gray-600"> | </span>}
                        {p.name} <span className="text-gray-500">({p.position})</span>{' '}
                        <span className="text-green-400">{p.points.toFixed(1)}</span>
                      </span>
                    ))}
                  </span>
                </div>
              )}

              {team.bottomStarters.length > 0 && (
                <div className="flex gap-1 text-sm mb-0.5">
                  <span className="text-xs text-gray-500 uppercase tracking-wide shrink-0 w-28">Bottom Starters:</span>
                  <span className="text-gray-300">
                    {team.bottomStarters.map((p, i) => (
                      <span key={p.playerId}>
                        {i > 0 && <span className="text-gray-600"> | </span>}
                        {p.name} <span className="text-gray-500">({p.position})</span>{' '}
                        <span className="text-green-400">{p.points.toFixed(1)}</span>
                      </span>
                    ))}
                  </span>
                </div>
              )}

              {team.topBench && (
                <div className="flex gap-1 text-sm mb-0.5">
                  <span className="text-xs text-gray-500 uppercase tracking-wide shrink-0 w-28">Top Bench:</span>
                  <span className="text-gray-300">
                    {team.topBench.name} <span className="text-gray-500">({team.topBench.position})</span>{' '}
                    <span className="text-green-400">{team.topBench.points.toFixed(1)}</span>
                  </span>
                </div>
              )}

              {team.injuries.length > 0 && (
                <div className="flex gap-1 text-sm">
                  <span className="text-xs text-gray-500 uppercase tracking-wide shrink-0 w-28">Injuries:</span>
                  <span>
                    {team.injuries.map((inj, i) => (
                      <span key={inj.playerId} className="text-amber-400">
                        {i > 0 && <span className="text-gray-600"> | </span>}
                        {inj.name} <span className="text-gray-500">({inj.position})</span> — {inj.status}
                      </span>
                    ))}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
