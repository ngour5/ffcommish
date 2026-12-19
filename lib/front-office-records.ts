import {
  getDraft,
  getDraftPicks,
  getLeagueDrafts,
  getLeagueTransactions,
  getPlayers,
  type LeagueYearEntry,
  type SleeperDraft,
  type SleeperDraftPick,
  type SleeperPlayer,
  type SleeperTransaction,
} from './sleeper';
import { getPlayerObservations, type PlayerObservation } from './player-records';
import { loadSeasonHistory, ownerIds, type SeasonData } from './season-data';
import { createRecordBookCache } from './record-book-cache';
import type { RecordBookTimeframe } from './season-records';

export type FrontOfficeRecordFormat = 'count' | 'points' | 'signed-points' | 'currency' | 'ratio';

export interface FrontOfficeRecordRow {
  key: string;
  managerIds: string[];
  managerName: string;
  subjectLabel?: string;
  context: string;
  value: number;
}

export interface FrontOfficeRecord {
  id: string;
  group: 'Activity' | 'Trades' | 'Waivers & FAAB' | 'Draft';
  title: string;
  description: string;
  format: FrontOfficeRecordFormat;
  direction: 'high' | 'low';
  rows: FrontOfficeRecordRow[];
}

export interface FrontOfficeTransactionEvent {
  season: SeasonData;
  week: number;
  transaction: SleeperTransaction;
}

export interface FrontOfficeDraftData {
  season: SeasonData;
  draft: SleeperDraft;
  picks: SleeperDraftPick[];
}

export interface FrontOfficeRecordBookData {
  records: FrontOfficeRecord[];
  managers: { id: string; name: string }[];
  seasons: string[];
}

interface RecordDefinition {
  id: string;
  group: FrontOfficeRecord['group'];
  title: string;
  description: string;
  format: FrontOfficeRecordFormat;
  direction: FrontOfficeRecord['direction'];
}

export interface FrontOfficeInputs {
  seasons: SeasonData[];
  transactions: FrontOfficeTransactionEvent[];
  drafts: FrontOfficeDraftData[];
  players: Record<string, SleeperPlayer>;
}

interface SeasonManagerData {
  season: SeasonData;
  names: Map<string, string>;
  ownersByRoster: Map<number, string[]>;
}

interface ScoredAcquisition {
  event: FrontOfficeTransactionEvent;
  rosterId: number;
  playerId: string;
  managerIds: string[];
  managerName: string;
  value: number;
  bid: number | null;
}

interface DraftPickValue {
  draftId: string;
  season: SeasonData;
  playerId: string;
  playerName: string;
  position: string | null;
  managerIds: string[];
  managerName: string;
  round: number | null;
  draftSlot: number | null;
  pickNo: number | null;
  keeper: boolean | null;
  points: number;
}

const definitions: RecordDefinition[] = [
  { id: 'F01', group: 'Activity', title: 'Most Trades', description: 'Most completed trade transactions by roster managers in the selected history.', format: 'count', direction: 'high' },
  { id: 'F02', group: 'Activity', title: 'Most Roster Moves', description: 'Adds, drops, waivers, and trades. Each completed transaction counts once per affected roster.', format: 'count', direction: 'high' },
  { id: 'F03', group: 'Trades', title: 'Most Frequent Trade Partners', description: 'Manager pairs who completed the most trades together.', format: 'count', direction: 'high' },
  { id: 'F04', group: 'Trades', title: 'Career Trade Value', description: 'Net started fantasy points from traded players, plus realized fantasy points from traded picks once their draft has completed.', format: 'signed-points', direction: 'high' },
  { id: 'F05', group: 'Trades', title: 'Biggest Trade Heist', description: 'The most positive net realized fantasy points from players and picks received in one completed trade.', format: 'points', direction: 'high' },
  { id: 'F06', group: 'Trades', title: 'Costliest Trade Side', description: 'The largest negative net realized fantasy points from players and picks sent in one completed trade.', format: 'signed-points', direction: 'low' },
  { id: 'F07', group: 'Waivers & FAAB', title: 'Career Waiver Value', description: 'Started fantasy points from waiver and free-agent pickups, counted while each player remained on the acquiring roster.', format: 'points', direction: 'high' },
  { id: 'F08', group: 'Waivers & FAAB', title: 'Greatest Pickup', description: 'The most started fantasy points from one completed waiver or free-agent pickup after the claim week.', format: 'points', direction: 'high' },
  { id: 'F09', group: 'Waivers & FAAB', title: 'The Ones That Got Away', description: 'The largest negative started-point total produced by a dropped player for another league roster after the drop week.', format: 'signed-points', direction: 'low' },
  { id: 'F10', group: 'Waivers & FAAB', title: 'Highest FAAB Bid', description: 'The largest successful FAAB bid recorded on a completed waiver claim.', format: 'currency', direction: 'high' },
  { id: 'F11', group: 'Waivers & FAAB', title: 'Best FAAB Acquisition', description: 'The paid waiver pickup with the most started fantasy points after the claim week, minus its bid.', format: 'signed-points', direction: 'high' },
  { id: 'F12', group: 'Waivers & FAAB', title: 'Worst FAAB Acquisition', description: 'The paid waiver pickup with the fewest started fantasy points after the claim week, minus its bid.', format: 'signed-points', direction: 'low' },
  { id: 'F13', group: 'Waivers & FAAB', title: 'FAAB Return on Investment', description: 'Started fantasy points from paid waiver claims divided by FAAB spent. Zero-dollar bids are excluded.', format: 'ratio', direction: 'high' },
  { id: 'F14', group: 'Draft', title: 'Greatest Draft Pick', description: 'The largest signed difference between one non-keeper pick and the historical average for the same round and draft slot in other completed league drafts.', format: 'signed-points', direction: 'high' },
  { id: 'F15', group: 'Draft', title: 'Biggest Draft Bust', description: 'The most negative difference between one non-keeper pick and the historical average for the same round and draft slot in other completed league drafts.', format: 'signed-points', direction: 'low' },
  { id: 'F16', group: 'Draft', title: 'Greatest Keeper', description: 'A keeper pick’s realized points above the historical average for the same round and draft slot in other completed league drafts.', format: 'signed-points', direction: 'high' },
  { id: 'F17', group: 'Draft', title: 'Best Career Drafter', description: 'Highest average realized pick value above historical round-and-slot averages across a manager’s non-keeper picks.', format: 'signed-points', direction: 'high' },
  { id: 'F18', group: 'Draft', title: 'Best Draft Season', description: 'Highest average realized pick value above historical round-and-slot averages for one manager in one draft season.', format: 'signed-points', direction: 'high' },
  { id: 'F19', group: 'Draft', title: 'Worst Draft Season', description: 'Lowest average realized pick value above historical round-and-slot averages for one manager in one draft season.', format: 'signed-points', direction: 'low' },
  { id: 'F20', group: 'Draft', title: 'Best Drafter by Position', description: 'Highest average realized pick value above historical round-and-slot averages, grouped by drafted player position.', format: 'signed-points', direction: 'high' },
];

function emptyRows(): Map<string, FrontOfficeRecordRow[]> {
  return new Map(definitions.map(({ id }) => [id, []]));
}

function seasonKey(season: SeasonData): string {
  return `${season.entry.leagueId}:${season.entry.season}`;
}

function cohortKey(managerIds: string[]): string {
  return [...managerIds].sort().join('|');
}

function managerName(managerIds: string[], names: Map<string, string>): string {
  return managerIds.map((managerId) => names.get(managerId) ?? managerId).join(' & ');
}

function managerData(seasons: SeasonData[]): Map<string, SeasonManagerData> {
  return new Map(seasons.map((season) => [seasonKey(season), {
    season,
    names: new Map(season.users.map((user) => [
      user.user_id,
      user.display_name || user.username || user.user_id,
    ])),
    ownersByRoster: new Map(season.rosters.map((roster) => [roster.roster_id, ownerIds(roster)])),
  }]));
}

function addValue(values: Map<string, number>, managerId: string, value: number): void {
  values.set(managerId, (values.get(managerId) ?? 0) + value);
}

function actionRosterIds(transaction: SleeperTransaction): number[] {
  return [...new Set([
    ...transaction.roster_ids,
    ...Object.values(transaction.adds ?? {}),
    ...Object.values(transaction.drops ?? {}),
  ])];
}

function completedTransactions(events: FrontOfficeTransactionEvent[]): FrontOfficeTransactionEvent[] {
  return events.filter(({ transaction }) => transaction.status === 'complete');
}

function observationKey(season: string, week: number, rosterId: number, playerId: string): string {
  return `${season}:${week}:${rosterId}:${playerId}`;
}

function observationIndex(observations: PlayerObservation[]): Map<string, PlayerObservation> {
  return new Map(observations.map((item) => [
    observationKey(item.season, item.week, item.rosterId, item.playerId),
    item,
  ]));
}

function transactionDropIndex(events: FrontOfficeTransactionEvent[]): Map<string, number[]> {
  const weeksByPlayer = new Map<string, number[]>();
  for (const { season, week, transaction } of events) {
    for (const [playerId, rosterId] of Object.entries(transaction.drops ?? {})) {
      const key = `${seasonKey(season)}:${rosterId}:${playerId}`;
      const weeks = weeksByPlayer.get(key) ?? [];
      weeks.push(week);
      weeksByPlayer.set(key, weeks);
    }
  }
  for (const weeks of weeksByPlayer.values()) weeks.sort((first, second) => first - second);
  return weeksByPlayer;
}

function pointsHeldAfterTransaction({
  event,
  playerId,
  rosterId,
  dropWeeks,
  observations,
}: {
  event: FrontOfficeTransactionEvent;
  playerId: string;
  rosterId: number;
  dropWeeks: Map<string, number[]>;
  observations: Map<string, PlayerObservation>;
}): number | null {
  const totalWeeks = event.season.weeklyMatchups.length;
  if (event.week >= totalWeeks) return null;
  const nextDropWeek = dropWeeks.get(`${seasonKey(event.season)}:${rosterId}:${playerId}`)?.find((week) => week > event.week);
  let points = 0;
  for (let week = event.week + 1; week <= totalWeeks && (nextDropWeek === undefined || week < nextDropWeek); week += 1) {
    const matchup = event.season.weeklyMatchups[week - 1]?.find((item) => item.roster_id === rosterId);
    if (!matchup) return null;
    if (!(matchup.starters ?? []).includes(playerId)) continue;
    const observation = observations.get(observationKey(event.season.entry.season, week, rosterId, playerId));
    if (!observation) return null;
    points += observation.points;
  }
  return points;
}

function pointsAfterDrop({
  event,
  playerId,
  oldRosterId,
  observations,
}: {
  event: FrontOfficeTransactionEvent;
  playerId: string;
  oldRosterId: number;
  observations: Map<string, PlayerObservation[]>;
}): number | null {
  if (event.week >= event.season.weeklyMatchups.length) return null;
  let points = 0;
  for (let week = event.week + 1; week <= event.season.weeklyMatchups.length; week += 1) {
    const playerRows = observations.get(`${event.season.entry.season}:${week}:${playerId}`) ?? [];
    const missingStartedPoints = event.season.weeklyMatchups[week - 1]?.some((matchup) =>
      matchup.roster_id !== oldRosterId
      && (matchup.starters ?? []).includes(playerId)
      && !Number.isFinite(matchup.players_points?.[playerId]),
    );
    if (missingStartedPoints) return null;
    let bestPoints: number | undefined;
    for (const row of playerRows) {
      if (row.rosterId === oldRosterId) continue;
      bestPoints = bestPoints === undefined ? row.points : Math.max(bestPoints, row.points);
    }
    points += bestPoints ?? 0;
  }
  return points;
}

function recordRow({
  key,
  managerIds,
  managerName: name,
  subjectLabel,
  context,
  value,
}: FrontOfficeRecordRow): FrontOfficeRecordRow {
  return { key, managerIds, managerName: name, subjectLabel, context, value };
}

function addActivityAndTradeRows({
  rowsById,
  events,
  lookupBySeason,
  observations,
  players,
  drafts,
  draftValues,
}: {
  rowsById: Map<string, FrontOfficeRecordRow[]>;
  events: FrontOfficeTransactionEvent[];
  lookupBySeason: Map<string, SeasonManagerData>;
  observations: PlayerObservation[];
  players: Record<string, SleeperPlayer>;
  drafts: FrontOfficeDraftData[];
  draftValues: DraftPickValue[];
}): void {
  const tradesByManager = new Map<string, number>();
  const movesByManager = new Map<string, number>();
  const partners = new Map<string, { managerIds: string[]; managerName: string; count: number }>();
  const tradeTotals = new Map<string, { managerIds: string[]; managerName: string; value: number; trades: number }>();
  const heists: FrontOfficeRecordRow[] = [];
  const costliest: FrontOfficeRecordRow[] = [];
  const observationByKey = observationIndex(observations);
  const finished = completedTransactions(events);
  const dropWeeks = transactionDropIndex(finished);
  const pickPointsByOriginalSlot = draftPickOutcomeIndex(drafts, draftValues);

  for (const event of finished) {
    const { transaction, season } = event;
    const lookup = lookupBySeason.get(seasonKey(season));
    if (!lookup) continue;
    const rosterIds = actionRosterIds(transaction);
    for (const rosterId of rosterIds) {
      const owners = lookup.ownersByRoster.get(rosterId) ?? [];
      for (const managerId of owners) {
        addValue(movesByManager, managerId, 1);
        if (transaction.type === 'trade') addValue(tradesByManager, managerId, 1);
      }
    }

    if (transaction.type !== 'trade') continue;
    const tradeRosterIds = transaction.roster_ids.length > 0 ? [...new Set(transaction.roster_ids)] : rosterIds;
    for (let firstIndex = 0; firstIndex < tradeRosterIds.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < tradeRosterIds.length; secondIndex += 1) {
        const firstOwners = lookup.ownersByRoster.get(tradeRosterIds[firstIndex]) ?? [];
        const secondOwners = lookup.ownersByRoster.get(tradeRosterIds[secondIndex]) ?? [];
        for (const firstOwner of firstOwners) {
          for (const secondOwner of secondOwners) {
            if (firstOwner === secondOwner) continue;
            const managerIds = [firstOwner, secondOwner].sort();
            const key = managerIds.join('|');
            const current = partners.get(key) ?? {
              managerIds,
              managerName: `${managerName([managerIds[0]], lookup.names)} ↔ ${managerName([managerIds[1]], lookup.names)}`,
              count: 0,
            };
            current.count += 1;
            partners.set(key, current);
          }
        }
      }
    }

    const adds = transaction.adds ?? {};
    const drops = transaction.drops ?? {};
    for (const rosterId of tradeRosterIds) {
      const received = Object.entries(adds).filter(([, receivingRoster]) => receivingRoster === rosterId);
      const sent = Object.entries(drops).filter(([, formerRoster]) => formerRoster === rosterId);
      const receivedPicks = transaction.draft_picks.filter((pick) => pick.owner_id === rosterId);
      const sentPicks = transaction.draft_picks.filter((pick) => pick.previous_owner_id === rosterId);
      if (received.length + sent.length + receivedPicks.length + sentPicks.length === 0) continue;
      const receivedValues = received.map(([playerId]) => pointsHeldAfterTransaction({
        event,
        playerId,
        rosterId,
        dropWeeks,
        observations: observationByKey,
      }));
      const sentValues = sent.map(([playerId]) => {
        const receivingRoster = adds[playerId];
        return receivingRoster === undefined ? null : pointsHeldAfterTransaction({
          event,
          playerId,
          rosterId: receivingRoster,
          dropWeeks,
          observations: observationByKey,
        });
      });
      const receivedPickValues = receivedPicks.map((pick) => pickPointsByOriginalSlot.get(
        `${pick.season}:${pick.round}:${pick.roster_id}`,
      ) ?? null);
      const sentPickValues = sentPicks.map((pick) => pickPointsByOriginalSlot.get(
        `${pick.season}:${pick.round}:${pick.roster_id}`,
      ) ?? null);
      if ([...receivedValues, ...sentValues, ...receivedPickValues, ...sentPickValues].some((value) => value === null)) continue;
      const receivedPoints = [...receivedValues, ...receivedPickValues].reduce<number>((sum, value) => sum + (value ?? 0), 0);
      const sentPoints = [...sentValues, ...sentPickValues].reduce<number>((sum, value) => sum + (value ?? 0), 0);
      const net = receivedPoints - sentPoints;
      const managerIds = lookup.ownersByRoster.get(rosterId) ?? [];
      if (managerIds.length === 0) continue;
      const cohort = cohortKey(managerIds);
      const teamName = managerName(managerIds, lookup.names);
      const tradeTotal = tradeTotals.get(cohort) ?? { managerIds, managerName: teamName, value: 0, trades: 0 };
      tradeTotal.value += net;
      tradeTotal.trades += 1;
      tradeTotals.set(cohort, tradeTotal);
      const receivedAssets = [
        ...received.map(([playerId]) => playerLabel(playerId, players)),
        ...receivedPicks.map((pick) => `${pick.season} Round ${pick.round} pick`),
      ];
      const sentAssets = [
        ...sent.map(([playerId]) => playerLabel(playerId, players)),
        ...sentPicks.map((pick) => `${pick.season} Round ${pick.round} pick`),
      ];
      const context = `${season.entry.season} · Week ${event.week} · received ${receivedPoints.toFixed(1)} pts · sent ${sentPoints.toFixed(1)} pts${receivedAssets.length > 0 ? ` · received ${receivedAssets.join(', ')}` : ''}${sentAssets.length > 0 ? ` · sent ${sentAssets.join(', ')}` : ''}`;
      if (net > 0) heists.push(recordRow({
        key: `${transaction.transaction_id}:${rosterId}`,
        managerIds,
        managerName: teamName,
        context,
        value: net,
      }));
      if (net < 0) costliest.push(recordRow({
        key: `${transaction.transaction_id}:${rosterId}`,
        managerIds,
        managerName: teamName,
        context,
        value: net,
      }));
    }
  }

  for (const [managerId, value] of tradesByManager) {
    const name = [...lookupBySeason.values()].map(({ names }) => names.get(managerId)).find(Boolean) ?? managerId;
    rowsById.get('F01')?.push(recordRow({ key: managerId, managerIds: [managerId], managerName: name, context: `${value} completed trades`, value }));
  }
  for (const [managerId, value] of movesByManager) {
    if (value === 0) continue;
    const name = [...lookupBySeason.values()].map(({ names }) => names.get(managerId)).find(Boolean) ?? managerId;
    rowsById.get('F02')?.push(recordRow({ key: managerId, managerIds: [managerId], managerName: name, context: `${value} completed moves`, value }));
  }
  for (const [key, partner] of partners) {
    rowsById.get('F03')?.push(recordRow({
      key,
      managerIds: partner.managerIds,
      managerName: partner.managerName,
      context: `${partner.count} completed trades`,
      value: partner.count,
    }));
  }
  for (const [key, total] of tradeTotals) {
    rowsById.get('F04')?.push(recordRow({
      key,
      managerIds: total.managerIds,
      managerName: total.managerName,
      context: `${total.trades} scored trade sides · ${total.value.toFixed(1)} net points`,
      value: total.value,
    }));
  }
  rowsById.set('F05', heists);
  rowsById.set('F06', costliest);
}

function playerLabel(playerId: string, players: Record<string, SleeperPlayer>): string {
  return players[playerId]?.full_name?.trim() || playerId;
}

function draftPickOutcomeIndex(
  drafts: FrontOfficeDraftData[],
  values: DraftPickValue[],
): Map<string, number> {
  const draftsById = new Map(drafts.map(({ draft }) => [draft.draft_id, draft]));
  const outcomes = new Map<string, number[]>();
  for (const pick of values) {
    if (pick.round === null || pick.draftSlot === null) continue;
    const draft = draftsById.get(pick.draftId);
    const originalRosterId = draft?.slot_to_roster_id?.[String(pick.draftSlot)];
    if (originalRosterId === undefined) continue;
    const key = `${pick.season.entry.season}:${pick.round}:${originalRosterId}`;
    const candidates = outcomes.get(key) ?? [];
    candidates.push(pick.points);
    outcomes.set(key, candidates);
  }
  return new Map([...outcomes].flatMap(([key, candidates]) => candidates.length === 1 ? [[key, candidates[0]] as const] : []));
}

function addWaiverRows({
  rowsById,
  events,
  lookupBySeason,
  observations,
  players,
}: {
  rowsById: Map<string, FrontOfficeRecordRow[]>;
  events: FrontOfficeTransactionEvent[];
  lookupBySeason: Map<string, SeasonManagerData>;
  observations: PlayerObservation[];
  players: Record<string, SleeperPlayer>;
}): void {
  const finished = completedTransactions(events);
  const dropWeeks = transactionDropIndex(finished);
  const observationByKey = observationIndex(observations);
  const startedByPlayerWeek = new Map<string, PlayerObservation[]>();
  for (const observation of observations) {
    if (!observation.started) continue;
    const key = `${observation.season}:${observation.week}:${observation.playerId}`;
    const rows = startedByPlayerWeek.get(key) ?? [];
    rows.push(observation);
    startedByPlayerWeek.set(key, rows);
  }
  const waiverTotals = new Map<string, { value: number; pickups: number }>();
  const faabReturns = new Map<string, { points: number; dollars: number; pickups: number }>();
  const acquisitions: ScoredAcquisition[] = [];
  const droppedRows: FrontOfficeRecordRow[] = [];

  for (const event of finished) {
    const { transaction, season } = event;
    const lookup = lookupBySeason.get(seasonKey(season));
    if (!lookup) continue;
    const bid = transaction.settings?.waiver_bid ?? null;
    const adds = Object.entries(transaction.adds ?? {});
    const acquisitionRows: ScoredAcquisition[] = [];
    if (transaction.type === 'waiver' || transaction.type === 'free_agent') {
      for (const [playerId, rosterId] of adds) {
        const value = pointsHeldAfterTransaction({
          event,
          playerId,
          rosterId,
          dropWeeks,
          observations: observationByKey,
        });
        if (value === null) continue;
        const managerIds = lookup.ownersByRoster.get(rosterId) ?? [];
        if (managerIds.length === 0) continue;
        const acquisition: ScoredAcquisition = {
          event,
          rosterId,
          playerId,
          managerIds,
          managerName: managerName(managerIds, lookup.names),
          value,
          bid: transaction.type === 'waiver' ? bid : null,
        };
        acquisitionRows.push(acquisition);
        acquisitions.push(acquisition);
        for (const managerId of managerIds) {
          const current = waiverTotals.get(managerId) ?? { value: 0, pickups: 0 };
          current.value += value;
          current.pickups += 1;
          waiverTotals.set(managerId, current);
        }
      }
    }

    if (transaction.type === 'waiver' && bid !== null && bid > 0) {
      const addedRosters = [...new Set(adds.map(([, rosterId]) => rosterId))];
      for (const rosterId of addedRosters) {
        const managerIds = lookup.ownersByRoster.get(rosterId) ?? [];
        if (managerIds.length === 0) continue;
        const addedNames = adds.filter(([, id]) => id === rosterId).map(([playerId]) => playerLabel(playerId, players));
        rowsById.get('F10')?.push(recordRow({
          key: `${transaction.transaction_id}:${rosterId}`,
          managerIds,
          managerName: managerName(managerIds, lookup.names),
          subjectLabel: addedNames.join(', ') || undefined,
          context: `${season.entry.season} · Week ${event.week} · claimed by ${managerName(managerIds, lookup.names)}`,
          value: bid,
        }));
      }
    }

    if (transaction.type === 'waiver' && bid !== null && bid > 0 && acquisitionRows.length > 0 && acquisitionRows.length === adds.length) {
      const byRoster = new Map<number, ScoredAcquisition[]>();
      for (const acquisition of acquisitionRows) {
        const group = byRoster.get(acquisition.rosterId) ?? [];
        group.push(acquisition);
        byRoster.set(acquisition.rosterId, group);
      }
      for (const claims of byRoster.values()) {
        const managerIds = claims[0].managerIds;
        for (const managerId of managerIds) {
          const current = faabReturns.get(managerId) ?? { points: 0, dollars: 0, pickups: 0 };
          current.points += claims.reduce((sum, claim) => sum + claim.value, 0);
          current.dollars += bid;
          current.pickups += claims.length;
          faabReturns.set(managerId, current);
        }
      }
    }

    if (transaction.type === 'waiver' || transaction.type === 'free_agent') {
      for (const [playerId, oldRosterId] of Object.entries(transaction.drops ?? {})) {
        const value = pointsAfterDrop({ event, playerId, oldRosterId, observations: startedByPlayerWeek });
        const managerIds = lookup.ownersByRoster.get(oldRosterId) ?? [];
        if (value === null || managerIds.length === 0) continue;
        droppedRows.push(recordRow({
          key: `${transaction.transaction_id}:${playerId}:${oldRosterId}`,
          managerIds,
          managerName: managerName(managerIds, lookup.names),
          subjectLabel: playerLabel(playerId, players),
          context: `${season.entry.season} · Week ${event.week} · dropped by ${managerName(managerIds, lookup.names)}`,
          value: -value,
        }));
      }
    }
  }

  const namesByManager = new Map<string, string>();
  for (const lookup of lookupBySeason.values()) {
    for (const [managerId, name] of lookup.names) namesByManager.set(managerId, name);
  }
  for (const [managerId, total] of waiverTotals) {
    rowsById.get('F07')?.push(recordRow({
      key: managerId,
      managerIds: [managerId],
      managerName: namesByManager.get(managerId) ?? managerId,
      context: `${total.pickups} completed pickups · ${total.value.toFixed(1)} started points`,
      value: total.value,
    }));
  }
  rowsById.set('F08', acquisitions.map((acquisition) => recordRow({
    key: `${acquisition.event.transaction.transaction_id}:${acquisition.playerId}:${acquisition.rosterId}`,
    managerIds: acquisition.managerIds,
    managerName: acquisition.managerName,
    subjectLabel: playerLabel(acquisition.playerId, players),
    context: `${acquisition.event.season.entry.season} · Week ${acquisition.event.week} · picked up by ${acquisition.managerName}`,
    value: acquisition.value,
  })));
  rowsById.set('F09', droppedRows);
  rowsById.set('F11', acquisitions.filter(({ event, bid }) => event.transaction.type === 'waiver' && bid !== null && bid > 0).map((acquisition) => recordRow({
    key: `${acquisition.event.transaction.transaction_id}:${acquisition.playerId}:${acquisition.rosterId}`,
    managerIds: acquisition.managerIds,
    managerName: acquisition.managerName,
    subjectLabel: playerLabel(acquisition.playerId, players),
    context: `${acquisition.event.season.entry.season} · Week ${acquisition.event.week} · claimed by ${acquisition.managerName} · $${acquisition.bid}`,
    value: acquisition.value - (acquisition.bid ?? 0),
  })));
  rowsById.set('F12', [...(rowsById.get('F11') ?? [])]);
  for (const [managerId, total] of faabReturns) {
    rowsById.get('F13')?.push(recordRow({
      key: managerId,
      managerIds: [managerId],
      managerName: namesByManager.get(managerId) ?? managerId,
      context: `$${total.dollars} spent · ${total.pickups} paid pickups · ${total.points.toFixed(1)} started points`,
      value: total.points / total.dollars,
    }));
  }
}

function draftPickValues({
  drafts,
  observations,
  lookupBySeason,
  players,
}: {
  drafts: FrontOfficeDraftData[];
  observations: PlayerObservation[];
  lookupBySeason: Map<string, SeasonManagerData>;
  players: Record<string, SleeperPlayer>;
}): DraftPickValue[] {
  const pointsByPlayerWeek = new Map<string, { season: string; playerId: string; points: number }>();
  for (const observation of observations) {
    const key = `${observation.season}:${observation.week}:${observation.playerId}`;
    const current = pointsByPlayerWeek.get(key);
    pointsByPlayerWeek.set(key, {
      season: observation.season,
      playerId: observation.playerId,
      points: Math.max(current?.points ?? Number.NEGATIVE_INFINITY, observation.points),
    });
  }
  const pointsByPlayerSeason = new Map<string, number>();
  for (const { season, playerId, points } of pointsByPlayerWeek.values()) {
    const playerKey = `${season}:${playerId}`;
    pointsByPlayerSeason.set(playerKey, (pointsByPlayerSeason.get(playerKey) ?? 0) + points);
  }

  const values: DraftPickValue[] = [];
  for (const draftData of drafts) {
    const { draft, season } = draftData;
    if (!season.completedSeason || draft.status !== 'complete' || draft.season !== season.entry.season) continue;
    const lookup = lookupBySeason.get(seasonKey(season));
    if (!lookup) continue;
    for (const pick of draftData.picks) {
      if (!pick.player_id) continue;
      const pointsKey = `${season.entry.season}:${pick.player_id}`;
      const points = pointsByPlayerSeason.get(pointsKey);
      if (points === undefined) continue;
      const rosterId = pick.roster_id ?? season.rosters.find((roster) => pick.picked_by !== null && ownerIds(roster).includes(pick.picked_by))?.roster_id ?? null;
      const managerIds = rosterId === null ? [] : lookup.ownersByRoster.get(rosterId) ?? [];
      if (managerIds.length === 0) continue;
      values.push({
        draftId: draft.draft_id,
        season,
        playerId: pick.player_id,
        playerName: playerLabel(pick.player_id, players),
        position: players[pick.player_id]?.position?.toUpperCase() ?? null,
        managerIds,
        managerName: managerName(managerIds, lookup.names),
        round: pick.round,
        draftSlot: pick.draft_slot,
        pickNo: pick.pick_no,
        keeper: pick.is_keeper,
        points,
      });
    }
  }
  return values;
}

function addDraftRows({
  rowsById,
  picks,
  lookupBySeason,
}: {
  rowsById: Map<string, FrontOfficeRecordRow[]>;
  picks: DraftPickValue[];
  lookupBySeason: Map<string, SeasonManagerData>;
}): void {
  const bySlot = new Map<string, DraftPickValue[]>();
  for (const pick of picks.filter((item) => item.keeper !== true && item.round !== null && item.draftSlot !== null)) {
    const key = `${pick.round}:${pick.draftSlot}`;
    const group = bySlot.get(key) ?? [];
    group.push(pick);
    bySlot.set(key, group);
  }

  const scoredPicks = picks.flatMap((pick) => {
    if (pick.round === null || pick.draftSlot === null) return [];
    const comparable = (bySlot.get(`${pick.round}:${pick.draftSlot}`) ?? [])
      .filter((other) => other.draftId !== pick.draftId);
    if (comparable.length === 0) return [];
    const expected = comparable.reduce((sum, other) => sum + other.points, 0) / comparable.length;
    return [{ pick, expected, value: pick.points - expected }];
  });

  for (const { pick, expected, value } of scoredPicks) {
    const context = `${pick.season.entry.season} · ${draftPickContext(pick)} · ${pick.points.toFixed(1)} pts vs ${expected.toFixed(1)} slot average · ${pick.managerName}`;
    if (pick.keeper === true) {
      rowsById.get('F16')?.push(recordRow({
        key: `${pick.draftId}:${pick.pickNo ?? pick.playerId}`,
        managerIds: pick.managerIds,
        managerName: pick.managerName,
        subjectLabel: pick.playerName,
        context,
        value,
      }));
      continue;
    }
    rowsById.get('F14')?.push(recordRow({
      key: `${pick.draftId}:${pick.pickNo ?? pick.playerId}`,
      managerIds: pick.managerIds,
      managerName: pick.managerName,
      subjectLabel: pick.playerName,
      context,
      value,
    }));
    if (value < 0) rowsById.get('F15')?.push(recordRow({
      key: `${pick.draftId}:${pick.pickNo ?? pick.playerId}`,
      managerIds: pick.managerIds,
      managerName: pick.managerName,
      subjectLabel: pick.playerName,
      context,
      value,
    }));
  }

  const career = new Map<string, { value: number; picks: number }>();
  const draftSeasons = new Map<string, { managerId: string; season: string; value: number; picks: number }>();
  const positions = new Map<string, { managerId: string; position: string; value: number; picks: number }>();
  const namesByManager = new Map<string, string>();
  for (const lookup of lookupBySeason.values()) {
    for (const [managerId, name] of lookup.names) namesByManager.set(managerId, name);
  }
  for (const { pick, value } of scoredPicks.filter(({ pick: item }) => item.keeper !== true)) {
    for (const managerId of pick.managerIds) {
      const total = career.get(managerId) ?? { value: 0, picks: 0 };
      total.value += value;
      total.picks += 1;
      career.set(managerId, total);
      const seasonKeyForManager = `${managerId}:${pick.season.entry.season}`;
      const seasonTotal = draftSeasons.get(seasonKeyForManager) ?? {
        managerId,
        season: pick.season.entry.season,
        value: 0,
        picks: 0,
      };
      seasonTotal.value += value;
      seasonTotal.picks += 1;
      draftSeasons.set(seasonKeyForManager, seasonTotal);
      if (pick.position) {
        const positionKey = `${managerId}:${pick.position}`;
        const positionTotal = positions.get(positionKey) ?? { managerId, position: pick.position, value: 0, picks: 0 };
        positionTotal.value += value;
        positionTotal.picks += 1;
        positions.set(positionKey, positionTotal);
      }
    }
  }

  for (const [managerId, total] of career) {
    const name = namesByManager.get(managerId) ?? managerId;
    rowsById.get('F17')?.push(recordRow({
      key: managerId,
      managerIds: [managerId],
      managerName: name,
      context: `${total.picks} non-keeper picks · ${total.value.toFixed(1)} total value above slot averages`,
      value: total.value / total.picks,
    }));
  }
  for (const total of draftSeasons.values()) {
    const name = namesByManager.get(total.managerId) ?? total.managerId;
    const row = recordRow({
      key: `${total.managerId}:${total.season}`,
      managerIds: [total.managerId],
      managerName: name,
      context: `${total.season} · ${total.picks} non-keeper picks · ${total.value.toFixed(1)} total value above slot averages`,
      value: total.value / total.picks,
    });
    rowsById.get('F18')?.push(row);
    rowsById.get('F19')?.push(row);
  }
  for (const total of positions.values()) {
    const name = namesByManager.get(total.managerId) ?? total.managerId;
    rowsById.get('F20')?.push(recordRow({
      key: `${total.managerId}:${total.position}`,
      managerIds: [total.managerId],
      managerName: `${name} · ${total.position}`,
      context: `${total.picks} non-keeper ${total.position} picks · ${total.value.toFixed(1)} total value above slot averages`,
      value: total.value / total.picks,
    }));
  }
}

function draftPickContext(pick: DraftPickValue): string {
  const round = pick.round === null ? 'Round unknown' : `Round ${pick.round}`;
  const slot = pick.draftSlot === null ? 'slot unknown' : `slot ${pick.draftSlot}`;
  const pickNo = pick.pickNo === null ? '' : ` · pick ${pick.pickNo}`;
  return `${round} · ${slot}${pickNo}`;
}

export function calculateFrontOfficeRecords(input: FrontOfficeInputs): FrontOfficeRecord[] {
  const rowsById = emptyRows();
  const observations = getPlayerObservations({ seasons: input.seasons, players: input.players, includeConsolation: true });
  const lookupBySeason = managerData(input.seasons);
  const draftValues = draftPickValues({
    drafts: input.drafts,
    observations,
    lookupBySeason,
    players: input.players,
  });
  addActivityAndTradeRows({
    rowsById,
    events: input.transactions,
    lookupBySeason,
    observations,
    players: input.players,
    drafts: input.drafts,
    draftValues,
  });
  addWaiverRows({
    rowsById,
    events: input.transactions,
    lookupBySeason,
    observations,
    players: input.players,
  });
  addDraftRows({
    rowsById,
    picks: draftValues,
    lookupBySeason,
  });

  return definitions.map((definition) => {
    const rows = rowsById.get(definition.id) ?? [];
    rows.sort((first, second) => (definition.direction === 'high' ? second.value - first.value : first.value - second.value)
      || first.managerName.localeCompare(second.managerName)
      || first.key.localeCompare(second.key));
    return { ...definition, rows };
  });
}

function selectedChain(leagueChain: LeagueYearEntry[], timeframe: RecordBookTimeframe): LeagueYearEntry[] {
  return timeframe === 'all' ? leagueChain : leagueChain.slice(-Number(timeframe.slice(4)));
}

async function loadFrontOfficeSeason(season: SeasonData): Promise<{
  transactions: FrontOfficeTransactionEvent[];
  drafts: FrontOfficeDraftData[];
}> {
  const { leagueId } = season.entry;
  const options = season.completedSeason ? { revalidate: 86400 } : undefined;
  const [transactionWeeks, drafts] = await Promise.all([
    Promise.all(season.weeklyMatchups.map((_, index) => getLeagueTransactions(leagueId, index + 1, options))),
    loadCompletedDrafts(season, options),
  ]);
  const transactions = transactionWeeks.flatMap((weekTransactions, index) => weekTransactions.map((transaction) => ({
    season,
    week: index + 1,
    transaction,
  })));
  return { transactions, drafts };
}

async function loadCompletedDrafts(season: SeasonData, options?: { revalidate: number }): Promise<FrontOfficeDraftData[]> {
  const drafts = await getLeagueDrafts(season.entry.leagueId, options);
  const completedDrafts = drafts.filter((draft) => draft.status === 'complete');
  return Promise.all(completedDrafts.map(async (draft) => {
    const [draftDetails, picks] = await Promise.all([
      draft.slot_to_roster_id === null ? getDraft(draft.draft_id, options) : Promise.resolve(draft),
      getDraftPicks(draft.draft_id, options),
    ]);
    return { season, draft: draftDetails, picks };
  }));
}

const cachedFrontOfficeRecords = createRecordBookCache<FrontOfficeRecordBookData>();

export function getFrontOfficeRecords(
  leagueChain: LeagueYearEntry[],
  timeframe: RecordBookTimeframe,
): Promise<FrontOfficeRecordBookData> {
  const chain = selectedChain(leagueChain, timeframe);
  return cachedFrontOfficeRecords(JSON.stringify(chain), () => loadFrontOfficeRecords(chain));
}

async function loadFrontOfficeRecords(chain: LeagueYearEntry[]): Promise<FrontOfficeRecordBookData> {
  const history = loadSeasonHistory(chain);
  const [seasons, players, sources] = await Promise.all([
    history,
    getPlayers(),
    history.then((seasons) => Promise.all(seasons.map(loadFrontOfficeSeason))),
  ]);
  const names = new Map<string, string>();
  for (const season of seasons) {
    for (const user of season.users) names.set(user.user_id, user.display_name || user.username || user.user_id);
  }
  for (const season of seasons) {
    for (const roster of season.rosters) {
      for (const managerId of ownerIds(roster)) {
        if (!names.has(managerId)) names.set(managerId, managerId);
      }
    }
  }
  const transactions = sources.flatMap(({ transactions }) => transactions);
  const drafts = sources.flatMap(({ drafts }) => drafts);
  return {
    records: calculateFrontOfficeRecords({ seasons, transactions, drafts, players }),
    managers: [...names].map(([id, name]) => ({ id, name })).sort((first, second) => first.name.localeCompare(second.name)),
    seasons: seasons.map(({ entry }) => entry.season),
  };
}
