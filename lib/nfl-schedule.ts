/**
 * NFL regular-season schedule from Sleeper, used to work out bye weeks.
 *
 * ⚠️ Like `sleeper-projections.ts`, this hits an UNDOCUMENTED Sleeper endpoint
 * (not under `/v1`). Sleeper can change or remove it without notice, so every
 * function here degrades to "no bye information" rather than throwing — a bye
 * row simply doesn't render. Known quirks, verified 2026-11-05:
 *
 * - The response is the WHOLE regular season (weeks 1–18, 272 games); a `week`
 *   query param is accepted but ignored, so filter client-side.
 * - Each game is `{ week, home, away, date, status, game_id }` with `home` and
 *   `away` as team abbreviations matching `SleeperPlayer.team`.
 * - There is no bye field anywhere in Sleeper's data (not on the player object
 *   either), so a bye is inferred: a team with no game in a week is on bye.
 */

const SCHEDULE_URL = 'https://api.sleeper.app/schedule/nfl/regular';
const REVALIDATE_SECONDS = 86_400;

interface ScheduleRow {
  week?: unknown;
  home?: unknown;
  away?: unknown;
}

export interface SeasonSchedule {
  /** Every team abbreviation that appears anywhere in the season. */
  teams: Set<string>;
  /** Team abbreviations playing in a given week, keyed by week number. */
  playingByWeek: Map<number, Set<string>>;
}

const EMPTY_SCHEDULE: SeasonSchedule = { teams: new Set(), playingByWeek: new Map() };

/**
 * The season's games grouped by week. Returns an empty schedule if the endpoint
 * is unavailable or shaped unexpectedly.
 */
export async function getSeasonSchedule(season: string): Promise<SeasonSchedule> {
  let rows: unknown;
  try {
    const res = await fetch(`${SCHEDULE_URL}/${season}`, {
      next: { revalidate: REVALIDATE_SECONDS },
    });
    if (!res.ok) return EMPTY_SCHEDULE;
    rows = await res.json();
  } catch {
    return EMPTY_SCHEDULE;
  }

  if (!Array.isArray(rows)) return EMPTY_SCHEDULE;

  const teams = new Set<string>();
  const playingByWeek = new Map<number, Set<string>>();

  for (const row of rows as ScheduleRow[]) {
    const { week, home, away } = row ?? {};
    if (typeof week !== 'number' || !Number.isInteger(week)) continue;
    if (typeof home !== 'string' || typeof away !== 'string') continue;

    let playing = playingByWeek.get(week);
    if (!playing) {
      playing = new Set();
      playingByWeek.set(week, playing);
    }
    for (const team of [home, away]) {
      teams.add(team);
      playing.add(team);
    }
  }

  if (teams.size === 0) return EMPTY_SCHEDULE;
  return { teams, playingByWeek };
}

/**
 * Teams on bye in a given week. Empty when the week isn't in the schedule at
 * all — an unplayed week and a week every team is idle are indistinguishable
 * from absence, and claiming 32 byes would be worse than claiming none.
 */
export function byeTeams(schedule: SeasonSchedule, week: number): Set<string> {
  const playing = schedule.playingByWeek.get(week);
  if (!playing || playing.size === 0) return new Set();

  const byes = new Set<string>();
  for (const team of schedule.teams) {
    if (!playing.has(team)) byes.add(team);
  }
  return byes;
}
