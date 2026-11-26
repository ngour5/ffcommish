'use client';

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { SeasonGraphData, SeasonStats } from '@/lib/season-graph-stats';
import {
  linePath,
  metricDomain,
  niceTicks,
  teamColor,
  truncate,
  type Metric,
  type MetricDef,
} from './chart-utils';

interface Props {
  data: SeasonGraphData;
  stats: SeasonStats;
  metric: Metric;
  def: MetricDef;
  /** Weeks shown, 1..completedWeeks. */
  upto: number;
  hoverWeek: number | null;
  hoverTeam: number | null;
  pins: number[];
  width: number;
  compact: boolean;
  onHoverWeek: (week: number | null) => void;
  onHoverTeam: (team: number | null) => void;
  onPick: (team: number, multi: boolean) => void;
}

const LABEL_GAP = 13;

/**
 * Every team's line on one chart. Lines and end labels are keyed by team so
 * React keeps the same SVG elements across renders; CSS transitions on `d`
 * and `transform` (globals.css) then morph them between metrics and weeks.
 */
export default function RaceChart({
  data, stats, metric, def, upto, hoverWeek, hoverTeam, pins, width, compact,
  onHoverWeek, onHoverTeam, onPick,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState(false);
  const weeks = stats.weeks;
  const teamCount = stats.teamCount;
  const pinned = new Set(pins);

  const showLabels = !compact || pins.length > 0 || hoverTeam !== null;
  const H = compact ? 250 : 340;
  const L = compact ? 30 : 40;
  const R = compact ? (showLabels ? 92 : 14) : 188;
  const T = 14;
  const B = 26;
  const W = Math.max(260, width);

  const [lo, hi] = metricDomain(metric, def, stats);
  const isRank = metric === 'seed';
  const x = (i: number) => L + (i / Math.max(weeks - 1, 1)) * (W - L - R);
  const y = isRank
    ? (v: number) => T + ((v - 1) / Math.max(teamCount - 1, 1)) * (H - T - B)
    : (v: number) => H - B - ((v - lo) / (hi - lo || 1)) * (H - T - B);

  const playoffLine = data.playoffTeams + 0.5;
  const ticks = isRank
    ? [...new Set([1, Math.ceil(data.playoffTeams / 2), data.playoffTeams, Math.round((data.playoffTeams + teamCount) / 2), teamCount])]
    : niceTicks(lo, hi, compact ? 4 : 5, metric === 'wins');
  const tickLabel = (v: number) =>
    isRank ? `#${v}` : metric === 'vs' ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v))}` : String(Math.round(v));

  const lit = (t: number) => hoverTeam === t || (hoverTeam === null && (pinned.size === 0 || pinned.has(t)));
  const emphasized = (t: number) => hoverTeam === t || (hoverTeam === null && pinned.has(t));

  const series = Array.from({ length: teamCount }, (_, t) => {
    const values = Array.from({ length: upto }, (_, i) => def.value(t, i));
    const last = values[values.length - 1];
    const on = lit(t);
    return {
      t,
      d: linePath(values, x, y),
      on,
      em: emphasized(t),
      ex: x(upto - 1),
      ey: y(last),
      last,
      showLabel: !compact || (on && (pinned.size > 0 || hoverTeam !== null)),
    };
  });

  // Stack end labels so they don't overlap, then pull the stack back inside the chart.
  const labelled = series.filter((s) => s.showLabel).sort((a, b) => a.ey - b.ey);
  const labelY = new Map<number, number>();
  let prev = -Infinity;
  for (const s of labelled) {
    prev = Math.max(s.ey, prev + LABEL_GAP);
    labelY.set(s.t, prev);
  }
  const overflow = labelled.length ? (labelY.get(labelled.at(-1)!.t) ?? 0) - (H - B + 4) : 0;
  if (overflow > 0) {
    prev = -Infinity;
    for (const s of labelled) {
      prev = Math.max((labelY.get(s.t) ?? s.ey) - overflow, prev + LABEL_GAP);
      labelY.set(s.t, prev);
    }
  }

  function weekAt(clientX: number): number {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return upto - 1;
    const px = ((clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - L) / (W - L - R)) * Math.max(weeks - 1, 1));
    return Math.max(0, Math.min(upto - 1, i));
  }

  function onPointerMove(e: PointerEvent<SVGSVGElement>) {
    if (e.pointerType !== 'mouse' && !dragging) return;
    const w = weekAt(e.clientX);
    if (w !== hoverWeek) onHoverWeek(w);
  }

  function onPointerDown(e: PointerEvent<SVGSVGElement>) {
    if (e.pointerType === 'mouse') return;
    setDragging(true);
    onHoverWeek(weekAt(e.clientX));
  }

  function onPointerLeave(e: PointerEvent<SVGSVGElement>) {
    if (e.pointerType !== 'mouse') return;
    onHoverWeek(null);
    onHoverTeam(null);
  }

  function onKeyDown(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const step = e.key === 'ArrowLeft' ? -1 : 1;
      onHoverWeek(hoverWeek === null ? upto - 1 : Math.max(0, Math.min(upto - 1, hoverWeek + step)));
    } else if (e.key === 'Escape') {
      onHoverWeek(null);
    }
  }

  const everyOther = compact && weeks > 8;
  const median = stats.weeklyMedian.slice(0, upto);
  const bubble = stats.bubble.slice(0, upto);

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      height={H}
      tabIndex={0}
      role="img"
      aria-label="Season chart. Use the left and right arrow keys to inspect a week."
      className="block w-full touch-pan-y cursor-crosshair select-none rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500"
      onPointerMove={onPointerMove}
      onPointerDown={onPointerDown}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      onPointerLeave={onPointerLeave}
      onKeyDown={onKeyDown}
    >
      {/* Axes and reference lines */}
      <g fontSize={11}>
        {isRank && (
          <>
            <rect x={L} y={T - 8} width={W - L - R} height={y(playoffLine) - T + 8} fill="rgba(34,197,94,.06)" />
            <line x1={L} x2={W - R} y1={y(playoffLine)} y2={y(playoffLine)} stroke="#16a34a" strokeDasharray="3 4" />
            <text x={L + 6} y={y(playoffLine) + 14} fill="#4ade80">Playoff line</text>
          </>
        )}
        {ticks.map((v) => (
          <g key={v}>
            {!isRank && <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#1a2332" />}
            <text x={L - 7} y={y(v) + 4} textAnchor="end" fill="#6b7280" className="tabular-nums" fontSize={10.5}>
              {tickLabel(v)}
            </text>
          </g>
        ))}
        {Array.from({ length: weeks }, (_, i) =>
          !everyOther || i % 2 === 0 || i === weeks - 1 ? (
            <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fill={i < upto ? '#6b7280' : '#2b3442'} className="tabular-nums" fontSize={10.5}>
              {compact ? '' : 'W'}{i + 1}
            </text>
          ) : null,
        )}
        {metric === 'vs' && (
          <>
            <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#4b5563" strokeDasharray="4 4" />
            <text x={L + 6} y={y(0) - 6} fill="#9ca3af">League average</text>
          </>
        )}
        {upto < weeks && (
          <rect x={x(upto - 1) + 6} y={T - 8} width={W - R - x(upto - 1) - 6} height={H - B - T + 8} fill="rgba(3,7,18,.35)" />
        )}
      </g>

      {/* Muted base lines for every team, then colored lines for lit teams */}
      <g>
        {series.map((s) => (
          <path key={s.t} className="season-line" d={s.d} style={{ d: `path("${s.d}")` }} fill="none" stroke="#273244" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
        ))}
      </g>
      {/* Reference lines sit above the muted lines: the bubble often runs exactly along a team's line. */}
      <g fontSize={11} pointerEvents="none">
        {metric === 'wins' && (
          <>
            <path d={linePath(bubble, x, y)} fill="none" stroke="#4ade80" strokeWidth={1.5} strokeDasharray="3 4" />
            <text x={x(upto - 1) - 6} y={y(bubble[bubble.length - 1]) - 7} textAnchor="end" fill="#4ade80">
              {compact ? 'Bubble' : 'Playoff bubble'}
            </text>
          </>
        )}
        {metric === 'week' && (
          <>
            <path d={linePath(median, x, y)} fill="none" stroke="#facc15" strokeWidth={1.5} strokeDasharray="4 4" />
            <text x={L + 6} y={y(median[0]) - 6} fill="#facc15">Median</text>
          </>
        )}
      </g>
      <g>
        {series.map((s) => (
          <path
            key={s.t}
            className="season-line"
            d={s.d}
            style={{ d: `path("${s.d}")`, opacity: s.on ? 1 : 0 }}
            fill="none"
            stroke={teamColor(s.t)}
            strokeWidth={hoverTeam === s.t ? 3.5 : s.em ? 3 : 2.25}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </g>

      {/* Crosshair at the inspected week */}
      {hoverWeek !== null && hoverWeek < upto && (
        <g pointerEvents="none">
          <line x1={x(hoverWeek)} x2={x(hoverWeek)} y1={T - 8} y2={H - B} stroke="#6b7280" strokeDasharray="2 3" />
          {series.filter((s) => s.on).map((s) => (
            <circle key={s.t} cx={x(hoverWeek)} cy={y(def.value(s.t, hoverWeek))} r={4} fill={teamColor(s.t)} stroke="#111827" strokeWidth={2} />
          ))}
        </g>
      )}

      {/* End dots and labels */}
      <g fontSize={11}>
        {series.map((s) => {
          const ly = labelY.get(s.t);
          const name = truncate(data.teams[s.t].name, compact ? 12 : isRank ? 24 : 19);
          return (
            <g key={s.t} className="season-end" style={{ transform: `translate(${s.ex}px, ${s.ey}px)` }}>
              <circle r={s.em ? 5 : s.on ? 4 : 3} fill={s.on ? teamColor(s.t) : '#3b4656'} stroke="#111827" strokeWidth={2} />
              {ly !== undefined && (
                <text
                  x={10}
                  y={(ly - s.ey + 4).toFixed(1)}
                  fill={!s.on ? '#4b5563' : s.t === data.viewer ? '#4ade80' : '#e5e7eb'}
                  fontWeight={s.em ? 600 : 400}
                  className="cursor-pointer"
                  onClick={(e) => onPick(s.t, e.shiftKey)}
                >
                  {isRank ? '' : `${def.format(s.last)}  `}
                  {name}
                </text>
              )}
            </g>
          );
        })}
      </g>

      {/* Wide invisible strokes so lines are easy to hover and click with a mouse */}
      {!compact && (
        <g>
          {series.map((s) => (
            <path
              key={s.t}
              d={s.d}
              fill="none"
              stroke="transparent"
              strokeWidth={14}
              pointerEvents="stroke"
              className="cursor-pointer"
              onPointerEnter={() => onHoverTeam(s.t)}
              onPointerLeave={() => hoverTeam === s.t && onHoverTeam(null)}
              onClick={(e) => onPick(s.t, e.shiftKey)}
            />
          ))}
        </g>
      )}
    </svg>
  );
}
