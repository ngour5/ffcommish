import type { MatchupStage } from './matchup-records';
import type { RecordBookTimeframe } from './season-records';

export type RecordBookCategory = 'career' | 'seasons' | 'matchups' | 'streaks' | 'players' | 'front-office';

interface RecordBookCategoryHrefInput {
  leagueId: string;
  rootLeagueId: string;
  category: RecordBookCategory;
  timeframe: RecordBookTimeframe;
  managerId: string;
  stage: 'all' | MatchupStage;
  position: string;
}

export function recordBookCategoryHref({
  leagueId,
  rootLeagueId,
  category,
  timeframe,
  managerId,
  stage,
  position,
}: RecordBookCategoryHrefInput): string {
  const query = new URLSearchParams({ rootLeagueId, category });
  if (timeframe !== 'all') query.set('timeframe', timeframe);
  if (managerId !== 'everyone') query.set('manager', managerId);
  if (stage !== 'all') query.set('stage', stage);
  if (position !== 'all') query.set('position', position);
  return `/league/${encodeURIComponent(leagueId)}/records?${query.toString()}`;
}
