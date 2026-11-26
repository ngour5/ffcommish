'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { deriveSeasonStats, recordThrough, type SeasonGraphData } from '@/lib/season-graph-stats';
import { metricDefs, teamColor, truncate, type Metric, type Mode, type PointsView } from './chart-utils';
import RaceChart from './RaceChart';
import TeamSpotlight from './TeamSpotlight';

/** Below this width the graph switches to its phone layout. */
const COMPACT_WIDTH = 600;
/**
 * Width used before the first measurement. The server can't know the screen
 * size, so the graph stays invisible until it has measured itself — otherwise
 * phones would flash the desktop layout until hydration.
 */
const DEFAULT_WIDTH = 720;
const PLAY_STEP_MS = 700;

const MODES: { id: Mode; label: string }[] = [
  { id: 'seed', label: 'Standings' },
  { id: 'wins', label: 'Wins' },
  { id: 'points', label: 'Points' },
];

const POINTS_VIEWS: { id: PointsView; label: string }[] = [
  { id: 'vs', label: 'Vs avg' },
  { id: 'total', label: 'Total' },
  { id: 'week', label: 'Weekly' },
  { id: 'against', label: 'Against' },
];

export default function SeasonGraph({ data }: { data: SeasonGraphData }) {
  const stats = useMemo(() => deriveSeasonStats(data), [data]);
  const defs = useMemo(() => metricDefs(data, stats), [data, stats]);
  const weeks = stats.weeks;
  const leader = stats.seedOrder[weeks - 1][0];
  const home = data.viewer ?? leader;

  const [mode, setMode] = useState<Mode>('seed');
  const [pointsView, setPointsView] = useState<PointsView>('vs');
  const [upto, setUpto] = useState(weeks);
  const [hoverWeek, setHoverWeek] = useState<number | null>(null);
  const [hoverTeam, setHoverTeam] = useState<number | null>(null);
  const [pins, setPins] = useState<number[]>([home]);
  const [focus, setFocus] = useState(home);
  const [compare, setCompare] = useState(false);
  const [playing, setPlaying] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<number | null>(null);
  const width = measured ?? DEFAULT_WIDTH;
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new ResizeObserver(([entry]) => setMeasured(Math.round(entry.contentRect.width)));
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  const compact = width < COMPACT_WIDTH;

  // Play advances one week per step and stops on the last completed week.
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => {
      const next = Math.min(upto + 1, weeks);
      setUpto(next);
      if (next >= weeks) setPlaying(false);
    }, PLAY_STEP_MS);
    return () => clearTimeout(id);
  }, [playing, upto, weeks]);

  const metric: Metric = mode === 'points' ? pointsView : mode;
  const k = upto - 1;

  function pick(team: number, multi: boolean) {
    if (multi || compare) {
      if (pins.includes(team)) {
        const rest = pins.filter((p) => p !== team);
        setPins(rest);
        if (focus === team && rest.length) setFocus(rest[rest.length - 1]);
      } else {
        setPins([...pins, team]);
        setFocus(team);
      }
    } else {
      setPins([team]);
      setFocus(team);
    }
  }

  function scrub(week: number) {
    setPlaying(false);
    setUpto(week);
    if (hoverWeek !== null && hoverWeek >= week) setHoverWeek(week - 1);
  }

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (upto >= weeks) setUpto(1);
    setHoverWeek(null);
    setPlaying(true);
  }

  const lit = (t: number) => hoverTeam === t || (hoverTeam === null && (pins.length === 0 || pins.includes(t)));
  const hint =
    pins.length > 1
      ? `Comparing ${pins.length} teams`
      : compact
        ? compare ? 'Tap teams to add them' : ''
        : 'Shift-click to compare teams';

  const tabBase = 'text-[13px] font-medium rounded-[10px] border transition-colors';
  const isPlaying = playing && upto < weeks;

  return (
    <div ref={rootRef} className={`min-w-0 ${measured === null ? 'invisible' : ''}`}>
      <div className={`flex gap-2.5 mb-2.5 ${compact ? 'flex-col items-stretch' : 'flex-wrap items-center justify-between'}`}>
        <div role="tablist" aria-label="Metric" className={compact ? 'grid grid-cols-3 gap-1.5' : 'inline-flex gap-1.5'}>
          {MODES.map((m) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`${tabBase} ${compact ? 'py-2' : 'px-3.5 py-1.5'} ${
                mode === m.id
                  ? 'border-green-600 bg-green-500/10 text-green-400'
                  : 'border-gray-700 bg-gray-900 text-gray-400 hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        {mode === 'points' && (
          <div aria-label="Points view" className={`gap-0.5 bg-gray-900 border border-gray-800 rounded-[9px] p-0.5 ${compact ? 'grid grid-cols-4' : 'inline-flex'}`}>
            {POINTS_VIEWS.map((v) => (
              <button
                key={v.id}
                aria-pressed={pointsView === v.id}
                onClick={() => setPointsView(v.id)}
                className={`text-xs px-2.5 py-1 rounded-[7px] transition-colors ${
                  pointsView === v.id ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Mount only once measured: the lines transition `d`, so a first paint at the
          placeholder width would visibly morph to the real one. */}
      {measured === null ? (
        <div style={{ height: compact ? 250 : 340 }} />
      ) : (
        <RaceChart
          data={data}
          stats={stats}
          metric={metric}
          def={defs[metric]}
          upto={upto}
          hoverWeek={hoverWeek}
          hoverTeam={hoverTeam}
          pins={pins}
          width={width}
          compact={compact}
          onHoverWeek={setHoverWeek}
          onHoverTeam={(t) => !compact && setHoverTeam(t)}
          onPick={pick}
        />
      )}

      <div className="flex items-center gap-3 mt-2.5 mb-3">
        <button
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause' : 'Play the season'}
          disabled={weeks < 2}
          className="w-[34px] h-[34px] shrink-0 grid place-items-center rounded-[10px] bg-green-600 hover:bg-green-500 text-white text-[13px] disabled:opacity-40 transition-colors"
        >
          {isPlaying ? '❚❚' : '▶'}
        </button>
        <input
          type="range"
          min={1}
          max={weeks}
          step={1}
          value={upto}
          disabled={weeks < 2}
          onChange={(e) => scrub(Number(e.target.value))}
          aria-label="Week"
          className="flex-1 min-w-0 accent-green-600"
        />
        <span className="text-xs text-gray-400 tabular-nums whitespace-nowrap">
          Wk {upto} of {data.regularWeeks}
        </span>
      </div>

      <div className={`flex gap-1.5 ${compact ? 'overflow-x-auto pb-1 hide-scrollbar' : 'flex-wrap'}`}>
        {stats.seedOrder[k].map((t) => (
          <button
            key={t}
            aria-pressed={pins.includes(t)}
            onClick={(e) => pick(t, e.shiftKey)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setHoverTeam(t)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && hoverTeam === t && setHoverTeam(null)}
            className={`inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-lg border whitespace-nowrap transition-colors ${
              pins.includes(t) ? 'border-gray-400 bg-gray-800 text-white' : 'border-gray-700 bg-gray-900 text-gray-400'
            }`}
          >
            <span className="text-[10.5px] text-gray-500 tabular-nums">{stats.seed[t][k]}</span>
            <span className="w-[9px] h-[9px] rounded-sm" style={{ background: teamColor(t), opacity: lit(t) ? 1 : 0.35 }} />
            {truncate(data.teams[t].name, compact ? 16 : 22)}
            <span className="text-[11px] text-gray-500 tabular-nums">{recordThrough(stats, t, k)}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 mt-2.5 text-xs text-gray-500">
        <label className="inline-flex items-center gap-1.5 text-gray-400 cursor-pointer">
          <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} className="accent-green-600" />
          Compare
        </label>
        <span className="flex-1 min-w-0">{hint}</span>
        <button
          onClick={() => setPins([])}
          className="border border-gray-700 text-gray-400 hover:text-white rounded-lg px-2.5 py-0.5 transition-colors"
        >
          Clear pins
        </button>
      </div>

      <TeamSpotlight
        data={data}
        stats={stats}
        team={focus}
        upto={upto}
        hoverWeek={hoverWeek}
        width={width}
        compact={compact}
        onHoverWeek={setHoverWeek}
      />
    </div>
  );
}
