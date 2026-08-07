interface Point {
  week: number;
  rank: number;
}

interface Props {
  points: Point[];
  teamCount: number;
}

export default function RankingChart({ points, teamCount }: Props) {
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
  // Rank 1 at the top, teamCount at the bottom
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

  return (
    <div className="w-full overflow-x-auto">
      <svg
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
        {points.map((p) => (
          <circle
            key={`pt-${p.week}`}
            cx={xFor(p.week)}
            cy={yFor(p.rank)}
            r={4}
            fill="#4ade80"
          />
        ))}
      </svg>
    </div>
  );
}
