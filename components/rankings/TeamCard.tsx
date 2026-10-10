import Link from 'next/link';
import type { TeamRankingEntry } from '@/lib/rankings';
import type { Streak } from '@/lib/streaks';

interface Props {
  entry: TeamRankingEntry;
  leagueId: string;
  rootLeagueId?: string;
}

function DeltaBadge({ rank, previousRank }: { rank: number; previousRank: number | null }) {
  if (previousRank === null) return null;
  const delta = previousRank - rank;
  if (delta > 0) return <span className="delta-in text-xs font-semibold text-green-400">&#9650; {delta}</span>;
  if (delta < 0) return <span className="delta-in text-xs font-semibold text-red-400">&#9660; {Math.abs(delta)}</span>;
  return <span className="delta-in text-xs font-medium text-gray-500">&#8212;</span>;
}

function StreakBadge({ streak }: { streak: Streak | null }) {
  if (streak === null) return null;
  const tone = streak.result === 'W' ? 'text-green-400' : 'text-red-400';
  // ml-1 (4px) on top of the title row's gap-3 (12px) sits the streak 16px right of the record.
  return (
    <span className={`ml-1 text-xs font-semibold ${tone}`} title={`${streak.length}-game ${streak.result === 'W' ? 'win' : 'loss'} streak`}>
      {streak.result}
      {streak.length}
    </span>
  );
}

export default function TeamCard({ entry, leagueId, rootLeagueId }: Props) {
  const owners = entry.owners.length > 0 ? entry.owners : [entry.ownerName];
  const isMultiOwner = owners.length > 1;

  function hrefFor(owner: string) {
    const params = new URLSearchParams();
    if (isMultiOwner) params.set('name', owner);
    if (rootLeagueId) params.set('rootLeagueId', rootLeagueId);
    const qs = params.toString();
    return `/league/${leagueId}/owner/${entry.rosterId}${qs ? `?${qs}` : ''}`;
  }

  return (
    <div className="bg-gray-800 border border-gray-700 rounded-xl px-5 py-4 flex gap-5 items-start">
      <div className="text-2xl font-bold text-green-400 w-10 shrink-0 pt-0.5">
        #{entry.rank}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="font-bold text-white">{entry.teamName}</span>
          <span className="text-sm text-gray-400">{entry.record}</span>
          <StreakBadge streak={entry.streak} />
        </div>
        <div className="flex items-center gap-3 mt-0.5 flex-wrap">
          <span className="text-sm text-gray-300">
            {owners.map((owner, i) => (
              <span key={owner}>
                {i > 0 && <span className="text-gray-500"> &amp; </span>}
                <Link
                  href={hrefFor(owner)}
                  className="underline underline-offset-2 decoration-gray-500 hover:text-green-400 hover:decoration-green-400 transition-colors"
                >
                  {owner}
                </Link>
              </span>
            ))}
          </span>
          <span className="text-sm text-gray-400">{entry.score.toFixed(1)} pts</span>
          <DeltaBadge rank={entry.rank} previousRank={entry.previousRank} />
        </div>
        {entry.description && (
          <p className="mt-2 text-sm italic text-gray-300">{entry.description}</p>
        )}
      </div>
    </div>
  );
}
