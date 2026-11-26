'use client';

import {
  rankThrough,
  recordThrough,
  streakThrough,
  type SeasonGraphData,
  type SeasonStats,
} from '@/lib/season-graph-stats';
import { initials, niceTicks, ordinal, teamColor, truncate } from './chart-utils';

interface Props {
  data: SeasonGraphData;
  stats: SeasonStats;
  team: number;
  /** Weeks shown, 1..completedWeeks. */
  upto: number;
  hoverWeek: number | null;
  width: number;
  compact: boolean;
  onHoverWeek: (week: number | null) => void;
}

/** One team up close: its numbers through the current week, and every game as a bar. */
export default function TeamSpotlight({ data, stats, team, upto, hoverWeek, width, compact, onHoverWeek }: Props) {
  const k = upto - 1;
  const info = data.teams[team];
  const n = stats.teamCount;
  const streak = streakThrough(stats, team, k);

  const allPlayWins = stats.allPlayWins[team][k];
  const allPlayLosses = upto * (n - 1) - allPlayWins;
  const luck = stats.h2hWinValue[team][k] - allPlayWins / Math.max(n - 1, 1);
  const played = data.scores.slice(0, upto).map((row) => row[team]);
  const best = Math.max(...played);
  const bestWeek = played.indexOf(best) + 1;
  const isLeader = stats.divisionLeaders[k].has(team);
  const divisionName = info.division !== null ? data.divisionNames[info.division] : undefined;

  const statList: [string, string, string?][] = [
    ['Record', recordThrough(stats, team, k)],
    ['Seed', `#${stats.seed[team][k]}${isLeader ? ' ★' : ''}`],
    ['Points for', stats.pointsFor[team][k].toFixed(1), ordinal(rankThrough(stats.pointsFor, team, k))],
    ['Points against', stats.pointsAgainst[team][k].toFixed(1), ordinal(rankThrough(stats.pointsAgainst, team, k))],
    ['All-play', `${Math.round(allPlayWins)}-${Math.round(allPlayLosses)}`],
    ['Luck', `${luck >= 0 ? '+' : '−'}${Math.abs(luck).toFixed(1)}`, 'wins'],
    ['Best week', best.toFixed(1), `W${bestWeek}`],
  ];

  const nextWeek = stats.weeks;
  const nextOpponent =
    upto === stats.weeks && nextWeek < data.regularWeeks ? data.opponents[nextWeek]?.[team] ?? null : null;

  return (
    <section className="border-t border-gray-800 mt-5 pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-green-400 mb-1">Team spotlight</p>
          <h2 className={`flex items-center gap-2.5 font-bold text-white tracking-tight text-balance ${compact ? 'text-lg' : 'text-xl'}`}>
            <span className="w-3 h-3 rounded-[3px] shrink-0" style={{ background: teamColor(team) }} />
            {info.name}
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            {info.owners.join(' & ')}
            {team === data.viewer && ' (you)'}
            {divisionName && ` · ${divisionName}`}
          </p>
        </div>
        {streak && (
          <span
            className={`text-xs rounded-full px-2.5 py-0.5 border whitespace-nowrap ${
              streak.result === 'W' ? 'text-green-400 border-green-400/35' : 'text-red-400 border-red-400/35'
            }`}
          >
            {streak.result === 'W' ? 'Won' : 'Lost'} {streak.length > 1 ? `${streak.length} straight` : 'last game'}
          </span>
        )}
      </div>

      <dl className={`mt-3.5 mb-1 text-xs text-gray-500 ${compact ? 'grid grid-cols-3 gap-x-2 gap-y-2.5' : 'flex flex-wrap gap-x-6 gap-y-1.5'}`}>
        {statList.map(([label, value, sub]) => (
          <div key={label} className="flex flex-col">
            <dt>{label}</dt>
            <dd className={`font-medium text-white tabular-nums leading-tight ${compact ? 'text-[15px]' : 'text-[17px]'}`}>
              {value}
              {sub && <small className="ml-1 text-[11px] font-normal text-gray-500">{sub}</small>}
            </dd>
          </div>
        ))}
      </dl>

      {nextOpponent !== null && (
        <p className="text-xs text-gray-400 mt-2">
          Up next: week {nextWeek + 1} vs{' '}
          <b className="font-medium text-white">{data.teams[nextOpponent].name}</b>{' '}
          ({recordThrough(stats, nextOpponent, k)}, seed #{stats.seed[nextOpponent][k]})
        </p>
      )}

      <WeekBars
        data={data}
        stats={stats}
        team={team}
        upto={upto}
        hoverWeek={hoverWeek}
        width={width}
        compact={compact}
        onHoverWeek={onHoverWeek}
      />

      <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[11px] text-gray-500 mt-1">
        <span><i className="inline-block w-2 h-2 rounded-sm mr-1.5 bg-green-600" />Win</span>
        <span><i className="inline-block w-2 h-2 rounded-sm mr-1.5 bg-red-700" />Loss</span>
        <span><i className="inline-block w-2 h-0.5 mr-1.5 align-middle bg-gray-200" />Opponent</span>
        <span className="text-yellow-400">┄ League median</span>
        {stats.weeks < data.regularWeeks && (
          <span><i className="inline-block w-2 h-2 rounded-sm mr-1.5 border border-dashed border-gray-500" />Upcoming</span>
        )}
      </div>
    </section>
  );
}

function WeekBars({ data, stats, team, upto, hoverWeek, width, compact, onHoverWeek }: Props) {
  const W = Math.max(260, width);
  const H = compact ? 200 : 230;
  const L = compact ? 28 : 36;
  const R = 6;
  const T = 26;
  const B = compact ? 38 : 40;
  const fontSize = compact ? 10 : 11;
  const total = data.regularWeeks;

  const max = Math.ceil(Math.max(...data.scores.flat(), 1) / 25) * 25;
  const y = (v: number) => H - B - (v / max) * (H - T - B);
  const slot = (W - L - R) / total;
  const barWidth = Math.min(28, slot * 0.58);
  const center = (i: number) => L + i * slot + slot / 2;
  const upcomingHeight =
    stats.weeklyAverage.reduce((a, b) => a + b, 0) / Math.max(stats.weeklyAverage.length, 1);
  const medianPath = stats.weeklyMedian
    .slice(0, upto)
    .map((v, i) => `${i ? 'L' : 'M'}${center(i).toFixed(1)} ${y(v).toFixed(1)}`)
    .join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} height={H} className="block w-full mt-1.5" role="img" aria-label={`${data.teams[team].name}, week by week`}>
      <g fontSize={10.5}>
        {niceTicks(0, max, compact ? 3 : 4).map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#1a2332" />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fill="#6b7280" className="tabular-nums">{v}</text>
          </g>
        ))}
      </g>

      {Array.from({ length: total }, (_, i) => {
        const cx = center(i);
        const x = cx - barWidth / 2;
        const played = i < stats.weeks;
        const shown = i < upto;
        const opponent = data.opponents[i]?.[team] ?? null;
        const opponentName = opponent !== null ? data.teams[opponent].name : 'Bye';
        const hovered = hoverWeek === i && shown;

        let bar = null;
        if (played) {
          const score = data.scores[i][team];
          const result = stats.results[team][i];
          const fill = !shown ? '#1a2332' : result === 'W' ? '#16a34a' : result === 'L' ? '#b91c1c' : result === 'T' ? '#a16207' : '#374151';
          const opponentScore = opponent !== null ? data.scores[i][opponent] : null;
          const labelX = Math.min(Math.max(cx, L + 40), W - 44);
          const top = Math.min(y(score), opponentScore !== null ? y(opponentScore) : Infinity);
          bar = (
            <>
              <rect x={x} y={y(score)} width={barWidth} height={H - B - y(score)} rx={3} fill={fill} />
              {shown && opponentScore !== null && (
                <line x1={x - 3} x2={x + barWidth + 3} y1={y(opponentScore)} y2={y(opponentScore)} stroke="#e5e7eb" strokeWidth={2} strokeLinecap="round" />
              )}
              {shown && (
                <text x={cx} y={H - B + (compact ? 26 : 30)} textAnchor="middle" fill="#d1d5db" className="tabular-nums" fontSize={fontSize}>
                  {recordThrough(stats, team, i)}
                </text>
              )}
              {hovered && (
                <>
                  <text x={labelX} y={Math.max(top - 18, 10)} textAnchor="middle" fill="#fff" className="tabular-nums" fontSize={11}>
                    {score.toFixed(1)}{opponentScore !== null && `–${opponentScore.toFixed(1)}`}
                  </text>
                  <text x={labelX} y={Math.max(top - 5, 22)} textAnchor="middle" fill="#9ca3af" fontSize={11}>
                    {opponent !== null ? `vs ${truncate(opponentName, compact ? 14 : 20)}` : 'Bye'}
                  </text>
                </>
              )}
            </>
          );
        } else {
          bar = (
            <>
              <rect x={x} y={y(upcomingHeight)} width={barWidth} height={H - B - y(upcomingHeight)} rx={3} fill="none" stroke="#4b5563" strokeDasharray="3 3">
                <title>{`Week ${i + 1} vs ${opponentName}`}</title>
              </rect>
              <text x={cx} y={H - B + (compact ? 26 : 30)} textAnchor="middle" fill="#6b7280" fontSize={fontSize}>
                {opponent !== null ? initials(opponentName) : 'Bye'}
              </text>
            </>
          );
        }

        return (
          <g key={i}>
            {hovered && <rect x={L + i * slot + 1} y={4} width={slot - 2} height={H - 10} rx={7} fill="#1a2332" />}
            {bar}
            <text x={cx} y={H - B + (compact ? 13 : 15)} textAnchor="middle" fill={shown || !played ? '#6b7280' : '#2b3442'} className="tabular-nums" fontSize={compact ? 10 : 10.5}>
              {compact ? '' : 'W'}{i + 1}
            </text>
            {shown && (
              <rect
                x={L + i * slot}
                y={0}
                width={slot}
                height={H}
                fill="transparent"
                className="cursor-pointer"
                onPointerEnter={(e) => e.pointerType === 'mouse' && onHoverWeek(i)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && hoverWeek === i && onHoverWeek(null)}
                onClick={() => onHoverWeek(hoverWeek === i && compact ? null : i)}
              />
            )}
          </g>
        );
      })}

      <path d={medianPath} fill="none" stroke="#facc15" strokeWidth={1.5} strokeDasharray="4 4" pointerEvents="none" />
    </svg>
  );
}
