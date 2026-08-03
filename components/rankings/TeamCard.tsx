import type { TeamRankingEntry } from '@/lib/rankings';
import type { PlayerNote, InjuryNote } from '@/lib/writers-notes';

interface Props {
  entry: TeamRankingEntry;
}

function DeltaBadge({ rank, previousRank }: { rank: number; previousRank: number | null }) {
  if (previousRank === null) return null;
  const delta = previousRank - rank;
  const style = { animation: 'delta-in 0.35s ease-out both' };
  if (delta > 0) return <span style={style} className="text-xs font-semibold text-green-400">&#9650; {delta}</span>;
  if (delta < 0) return <span style={style} className="text-xs font-semibold text-red-400">&#9660; {Math.abs(delta)}</span>;
  return <span style={style} className="text-xs font-medium text-gray-500">&#8212;</span>;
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

export default function TeamCard({ entry }: Props) {
  const notes = entry.teamNotes;

  return (
    <div className="bg-gray-800 border border-gray-700 rounded-xl px-5 py-4 flex gap-5 items-start">
      <div className="text-2xl font-bold text-green-400 w-10 shrink-0 pt-0.5">
        #{entry.rank}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="font-bold text-white">{entry.teamName}</span>
          <span className="text-sm text-gray-400">{entry.record}</span>
        </div>
        <div className="flex items-center gap-3 mt-0.5 flex-wrap">
          {entry.ownerName !== entry.teamName && (
            <span className="text-sm text-gray-400">{entry.ownerName}</span>
          )}
          <span className="text-sm text-gray-400">{entry.score.toFixed(1)} pts</span>
          <DeltaBadge rank={entry.rank} previousRank={entry.previousRank} />
        </div>
        {entry.description && (
          <p className="mt-2 text-sm italic text-gray-300">{entry.description}</p>
        )}
        {notes && (notes.topStarters.length > 0 || notes.injuries.length > 0 || notes.topBench) && (
          <div className="mt-3 pt-3 border-t border-gray-700 flex flex-col gap-1">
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
        )}
      </div>
    </div>
  );
}
