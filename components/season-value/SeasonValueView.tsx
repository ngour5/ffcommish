'use client';

import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  expectedPayout,
  placesDecided,
  simulateSeason,
  type PayoutStructure,
  type SeasonSimInput,
} from '@/lib/season-sim';

interface Props {
  input: SeasonSimInput;
  defaultStdDev: number;
  initialPayouts: PayoutStructure;
  initialVig: number;
}

interface ModelSettings {
  simulations: number;
  stdDev: string;
  shrinkWeeks: string;
  seed: number;
}

const SIMULATION_OPTIONS = [1000, 10000, 50000];

function ordinal(place: number): string {
  const suffix = place % 100 >= 11 && place % 100 <= 13
    ? 'th'
    : ['th', 'st', 'nd', 'rd'][place % 10] ?? 'th';
  return `${place}${suffix}`;
}

function toNumber(value: string, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatPercent(probability: number): string {
  if (probability <= 0) return '—';
  if (probability >= 1) return '100%';
  if (probability < 0.005) return '<1%';
  if (probability > 0.995) return '>99%';
  return `${Math.round(probability * 100)}%`;
}

function formatMoney(value: number): string {
  return `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function MoneyInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center gap-3">
      <span className="w-28 shrink-0 text-sm text-gray-400">{label}</span>
      <span className="flex flex-1 items-center rounded-lg border border-gray-700 bg-gray-900 focus-within:border-green-500">
        <span className="pl-3 text-sm text-gray-500">$</span>
        <input
          type="number"
          inputMode="decimal"
          min={0}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full bg-transparent px-2 py-1.5 text-sm text-white outline-none"
        />
      </span>
    </label>
  );
}

export default function SeasonValueView({ input, defaultStdDev, initialPayouts, initialVig }: Props) {
  const maxPlaces = placesDecided(input);
  const [placePayouts, setPlacePayouts] = useState(() =>
    initialPayouts.places.slice(0, maxPlaces).map(String),
  );
  const [topSeed, setTopSeed] = useState(initialPayouts.topSeed ? String(initialPayouts.topSeed) : '');
  const [mostPoints, setMostPoints] = useState(initialPayouts.mostPoints ? String(initialPayouts.mostPoints) : '');
  const [vig, setVig] = useState(String(initialVig));
  const [model, setModel] = useState<ModelSettings>({
    simulations: 10000,
    stdDev: defaultStdDev.toFixed(1),
    shrinkWeeks: '3',
    seed: 1,
  });

  // The simulation only depends on the model settings, so payout and vig edits re-price
  // instantly while model edits re-run in the background.
  const deferredModel = useDeferredValue(model);
  const simulating = deferredModel !== model;
  const odds = useMemo(() => simulateSeason(input, {
    simulations: deferredModel.simulations,
    stdDev: Math.max(toNumber(deferredModel.stdDev, defaultStdDev), 0),
    shrinkWeeks: Math.max(toNumber(deferredModel.shrinkWeeks, 3), 0),
    seed: deferredModel.seed,
  }), [input, deferredModel, defaultStdDev]);

  const payouts: PayoutStructure = {
    places: placePayouts.map((value) => Math.max(toNumber(value), 0)),
    topSeed: Math.max(toNumber(topSeed), 0),
    mostPoints: Math.max(toNumber(mostPoints), 0),
  };
  const vigRate = Math.min(Math.max(toNumber(vig), 0), 100) / 100;
  const pot = payouts.places.reduce((sum, value) => sum + value, 0) + payouts.topSeed + payouts.mostPoints;

  const teamById = new Map(input.teams.map((team) => [team.rosterId, team]));
  const rows = odds
    .map((teamOdds) => ({ ...teamOdds, team: teamById.get(teamOdds.rosterId)!, value: expectedPayout(teamOdds, payouts) }))
    .sort((a, b) => b.value - a.value || b.placeOdds[0] - a.placeOdds[0]);
  const shownPlaces = Math.max(Math.min(3, maxPlaces), payouts.places.length);
  const hasByes = odds.some((teamOdds) => teamOdds.byeOdds > 0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set('payouts', placePayouts.map((value) => toNumber(value)).join(','));
    params.set('vig', String(toNumber(vig)));
    if (toNumber(topSeed)) params.set('seedBonus', String(toNumber(topSeed)));
    else params.delete('seedBonus');
    if (toNumber(mostPoints)) params.set('pointsBonus', String(toNumber(mostPoints)));
    else params.delete('pointsBonus');
    window.history.replaceState(null, '', `${window.location.pathname}?${params}`);
  }, [placePayouts, topSeed, mostPoints, vig]);

  const updateModel = (patch: Partial<ModelSettings>) => setModel((current) => ({ ...current, ...patch }));

  return (
    <>
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-gray-700 bg-gray-800 p-5">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500">Payouts</h2>
            <span className="text-xs text-gray-500">Pot {formatMoney(pot)}</span>
          </div>
          <div className="flex flex-col gap-2">
            {placePayouts.map((value, index) => (
              <div key={index} className="flex items-center gap-2">
                <div className="flex-1">
                  <MoneyInput
                    label={`${ordinal(index + 1)} place`}
                    value={value}
                    onChange={(next) => setPlacePayouts((current) => current.map((item, i) => (i === index ? next : item)))}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${ordinal(index + 1)} place payout`}
                  disabled={index !== placePayouts.length - 1}
                  onClick={() => setPlacePayouts((current) => current.slice(0, -1))}
                  className="h-8 w-8 shrink-0 rounded-lg text-gray-500 transition-colors hover:text-red-400 disabled:invisible"
                >
                  ×
                </button>
              </div>
            ))}
            {placePayouts.length < maxPlaces && (
              <button
                type="button"
                onClick={() => setPlacePayouts((current) => [...current, '0'])}
                className="self-start text-sm text-green-400 hover:text-green-300"
              >
                + Add {ordinal(placePayouts.length + 1)} place
              </button>
            )}
            <div className="mt-3 flex flex-col gap-2 border-t border-gray-700 pt-3">
              <MoneyInput label="#1 seed" value={topSeed} onChange={setTopSeed} />
              <MoneyInput label="Most points" value={mostPoints} onChange={setMostPoints} />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-gray-700 bg-gray-800 p-5">
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-widest text-gray-500">Pricing &amp; model</h2>
          <div className="flex flex-col gap-3 text-sm">
            <label className="flex items-center gap-3">
              <span className="w-36 shrink-0 text-gray-400">Vig</span>
              <span className="flex flex-1 items-center rounded-lg border border-gray-700 bg-gray-900 focus-within:border-green-500">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={vig}
                  onChange={(event) => setVig(event.target.value)}
                  className="w-full bg-transparent px-3 py-1.5 text-white outline-none"
                />
                <span className="pr-3 text-gray-500">%</span>
              </span>
            </label>
            <label className="flex items-center gap-3">
              <span className="w-36 shrink-0 text-gray-400">Weekly std dev</span>
              <span className="flex flex-1 items-center rounded-lg border border-gray-700 bg-gray-900 focus-within:border-green-500">
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={model.stdDev}
                  onChange={(event) => updateModel({ stdDev: event.target.value })}
                  className="w-full bg-transparent px-3 py-1.5 text-white outline-none"
                />
                <span className="pr-3 text-gray-500">pts</span>
              </span>
            </label>
            <label className="flex items-center gap-3">
              <span className="w-36 shrink-0 text-gray-400">Shrink toward avg</span>
              <span className="flex flex-1 items-center rounded-lg border border-gray-700 bg-gray-900 focus-within:border-green-500">
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={model.shrinkWeeks}
                  onChange={(event) => updateModel({ shrinkWeeks: event.target.value })}
                  className="w-full bg-transparent px-3 py-1.5 text-white outline-none"
                />
                <span className="pr-3 text-gray-500">wks</span>
              </span>
            </label>
            <label className="flex items-center gap-3">
              <span className="w-36 shrink-0 text-gray-400">Simulations</span>
              <select
                value={model.simulations}
                onChange={(event) => updateModel({ simulations: Number(event.target.value) })}
                className="flex-1 rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-white outline-none focus:border-green-500"
              >
                {SIMULATION_OPTIONS.map((option) => (
                  <option key={option} value={option}>{option.toLocaleString()}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => updateModel({ seed: model.seed + 1 })}
              className="mt-1 self-start rounded-lg bg-gray-700 px-3 py-1.5 text-gray-200 transition-colors hover:bg-gray-600"
            >
              Re-run simulation
            </button>
          </div>
        </section>
      </div>

      <div className={`overflow-x-auto rounded-2xl border border-gray-700 bg-gray-800 transition-opacity ${simulating ? 'opacity-60' : ''}`}>
        <table className="w-full min-w-[780px] text-sm">
          <thead>
            <tr className="border-b border-gray-700 text-left text-xs uppercase tracking-wider text-gray-500">
              <th className="px-4 py-3 font-semibold">Team</th>
              <th className="px-2 py-3 text-right font-semibold">Record</th>
              <th className="px-2 py-3 text-right font-semibold" title="Average final win total across simulations">Proj W</th>
              <th className="px-2 py-3 text-right font-semibold" title="Expected weekly score after shrinkage">Exp pts</th>
              <th className="px-2 py-3 text-right font-semibold">Playoffs</th>
              {hasByes && <th className="px-2 py-3 text-right font-semibold">Bye</th>}
              {Array.from({ length: shownPlaces }, (_, place) => (
                <th key={place} className="px-2 py-3 text-right font-semibold">{ordinal(place + 1)}</th>
              ))}
              <th className="px-2 py-3 text-right font-semibold text-gray-400">Bid</th>
              <th className="px-2 py-3 text-right font-semibold text-green-400">Fair value</th>
              <th className="px-4 py-3 text-right font-semibold text-gray-400">Ask</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.rosterId} className="border-b border-gray-700/60 last:border-0">
                <td className="px-4 py-3">
                  <p className="font-medium text-white">{row.team.teamName}</p>
                  {row.team.ownerName !== row.team.teamName && (
                    <p className="text-xs text-gray-500">{row.team.ownerName}</p>
                  )}
                </td>
                <td className="px-2 py-3 text-right font-mono text-gray-300">
                  {row.team.wins}-{row.team.losses}{row.team.ties ? `-${row.team.ties}` : ''}
                </td>
                <td className="px-2 py-3 text-right font-mono text-gray-300">{row.projectedWins.toFixed(1)}</td>
                <td className="px-2 py-3 text-right font-mono text-gray-400">{row.expectedScore.toFixed(1)}</td>
                <td className="px-2 py-3 text-right font-mono text-gray-300">{formatPercent(row.playoffOdds)}</td>
                {hasByes && <td className="px-2 py-3 text-right font-mono text-gray-300">{formatPercent(row.byeOdds)}</td>}
                {Array.from({ length: shownPlaces }, (_, place) => (
                  <td key={place} className="px-2 py-3 text-right font-mono text-gray-300">
                    {formatPercent(row.placeOdds[place] ?? 0)}
                  </td>
                ))}
                <td className="px-2 py-3 text-right font-mono text-gray-400">{formatMoney(row.value * (1 - vigRate))}</td>
                <td className="px-2 py-3 text-right font-mono font-semibold text-green-400">{formatMoney(row.value)}</td>
                <td className="px-4 py-3 text-right font-mono text-gray-400">{formatMoney(row.value * (1 + vigRate))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-gray-500">
        Projected wins include the median game when the league plays one. Fair values add up to the full pot. Bid is what the book pays to
        buy a team&apos;s season, ask is what it sells for.
      </p>
    </>
  );
}
