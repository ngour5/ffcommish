'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ChartPoint {
  week: number;
  rank: number;
  teamName: string;
  record: string;
  score: number;
}

interface Props {
  points: ChartPoint[];
  teamCount: number;
}

export default function RankingChart({ points, teamCount }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (points.length === 0) {
    return (
      <p className="text-sm text-gray-500 py-6 text-center">
        No published rankings yet for this season.
      </p>
    );
  }

  const width = 600;
  const height = 260;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 28;

  const minWeek = Math.min(...points.map((p) => p.week));
  const maxWeek = Math.max(...points.map((p) => p.week));
  const weekSpan = Math.max(1, maxWeek - minWeek);

  const xFor = (w: number) =>
    padLeft + ((w - minWeek) / weekSpan) * (width - padLeft - padRight);
  const yFor = (r: number) =>
    padTop + ((r - 1) / Math.max(1, teamCount - 1)) * (height - padTop - padBottom);

  const path = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(p.week)} ${yFor(p.rank)}`)
    .join(' ');

  const yTicks: number[] = [];
  for (let r = 1; r <= teamCount; r++) {
    if (r === 1 || r === teamCount || r % Math.max(1, Math.ceil(teamCount / 4)) === 0) {
      yTicks.push(r);
    }
  }

  function handleHoverEnter(i: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const pt = svg.createSVGPoint();
    pt.x = xFor(points[i].week);
    pt.y = yFor(points[i].rank);
    const screen = pt.matrixTransform(ctm);
    setHoverIdx(i);
    setTooltipPos({ x: screen.x, y: screen.y });
  }

  function handleHoverLeave(i: number) {
    setHoverIdx((cur) => (cur === i ? null : cur));
    setTooltipPos((cur) => (hoverIdx === i ? null : cur));
  }

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="w-full relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto text-gray-500"
        role="img"
        aria-label="Power ranking over the season"
      >
        {yTicks.map((r) => (
          <g key={r}>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={yFor(r)}
              y2={yFor(r)}
              stroke="currentColor"
              strokeOpacity={0.15}
            />
            <text
              x={padLeft - 6}
              y={yFor(r) + 4}
              textAnchor="end"
              fontSize={11}
              fill="currentColor"
            >
              #{r}
            </text>
          </g>
        ))}
        {points.map((p) => (
          <text
            key={`wk-${p.week}`}
            x={xFor(p.week)}
            y={height - 8}
            textAnchor="middle"
            fontSize={11}
            fill="currentColor"
          >
            W{p.week}
          </text>
        ))}
        <path d={path} fill="none" stroke="#4ade80" strokeWidth={2} />
        {points.map((p, i) => (
          <g key={`pt-${p.week}`}>
            <circle
              cx={xFor(p.week)}
              cy={yFor(p.rank)}
              r={hoverIdx === i ? 6 : 4}
              fill="#4ade80"
            />
            <circle
              cx={xFor(p.week)}
              cy={yFor(p.rank)}
              r={14}
              fill="transparent"
              onMouseEnter={() => handleHoverEnter(i)}
              onMouseLeave={() => handleHoverLeave(i)}
              style={{ cursor: 'pointer' }}
            />
          </g>
        ))}
      </svg>
      {mounted && hovered && tooltipPos &&
        createPortal(
          <div
            className="fixed pointer-events-none z-50 bg-gray-900 border border-gray-700 rounded-md px-3 py-2 shadow-lg text-xs whitespace-nowrap"
            style={{
              left: Math.max(8, Math.min(window.innerWidth - 8, tooltipPos.x)),
              top: tooltipPos.y - 12,
              transform: 'translate(-50%, -100%)',
            }}
          >
            <div className="font-semibold text-white">{hovered.teamName}</div>
            <div className="text-gray-400">
              Week {hovered.week} &middot; #{hovered.rank}
            </div>
            <div className="text-gray-400">
              {hovered.record} &middot; {hovered.score.toFixed(1)} pts
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
