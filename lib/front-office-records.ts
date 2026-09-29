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
import { loadSeasonHistory, ownerIds, type SeasonData } from './season-data';
import { getPlayerObservationRosterWeeks, getPlayerObservations } from './player-records';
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
  playerIds: string[];
  droppedPlayerIds: string[];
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

interface TransactionObservationIndex {
  points: Map<string, number>;
  rosterWeeks: Set<string>;
}

const definitions: RecordDefinition[] = [
  { id: 'F01', group: 'Activity', title: 'Most Trades', description: 'Career completed trades in the selected era.', format: 'count', direction: 'high' },
  { id: 'F02', group: 'Activity', title: 'Most Roster Moves', description: 'Adds, drops, waivers, and trades.', format: 'count', direction: 'high' },
  { id: 'F03', group: 'Trades', title: 'Most Frequent Trade Partners', description: 'The pairs who kept finding reasons to make a deal.', format: 'count', direction: 'high' },
  { id: 'F04', group: 'Waivers & FAAB', title: 'Career Waiver Value', description: 'Managers who created the most realized lineup value on the wire.', format: 'points', direction: 'high' },
  { id: 'F05', group: 'Trades', title: 'Career Trade Value', description: 'Net useful player points and supported pick values across scored trades.', format: 'signed-points', direction: 'high' },
  { id: 'F06', group: 'Waivers & FAAB', title: 'Greatest Pickup', description: 'The waiver claim that returned the most realized lineup value.', format: 'points', direction: 'high' },
  { id: 'F07', group: 'Waivers & FAAB', title: 'The Ones That Got Away', description: 'Drops and swaps that kept producing somewhere else.', format: 'signed-points', direction: 'low' },
  { id: 'F08', group: 'Waivers & FAAB', title: 'Highest FAAB Bid', description: 'The largest successful paid claims in the transaction archive.', format: 'currency', direction: 'high' },
  { id: 'F09', group: 'Waivers & FAAB', title: 'Best FAAB Acquisition', description: 'The paid pickup that returned the most realized lineup value.', format: 'signed-points', direction: 'high' },
  { id: 'F10', group: 'Waivers & FAAB', title: 'Worst FAAB Acquisition', description: 'The paid pickup with the weakest realized lineup return.', format: 'signed-points', direction: 'low' },
  { id: 'F11', group: 'Trades', title: 'Biggest Trade Heist', description: 'One side of one deal, settled by everything that happened after.', format: 'points', direction: 'high' },
  { id: 'F12', group: 'Trades', title: 'Costliest Trade Side', description: 'The deals whose receipts aged the worst.', format: 'signed-points', direction: 'low' },
  { id: 'F13', group: 'Draft', title: 'Greatest Draft Pick', description: 'One pick measured against what its slot historically returns.', format: 'signed-points', direction: 'high' },
  { id: 'F14', group: 'Draft', title: 'Biggest Draft Bust', description: 'The picks that missed their league-specific slot expectation by the most.', format: 'signed-points', direction: 'low' },
  { id: 'F15', group: 'Draft', title: 'Greatest Keeper', description: 'Keeper production measured against its retained slot or price.', format: 'signed-points', direction: 'high' },
  { id: 'F16', group: 'Draft', title: 'Best Career Drafter', description: 'Average realized value per non-keeper pick.', format: 'signed-points', direction: 'high' },
  { id: 'F17', group: 'Draft', title: 'Best Draft Season', description: 'Average realized pick value within one draft class.', format: 'signed-points', direction: 'high' },
  { id: 'F18', group: 'Draft', title: 'Worst Draft Season', description: 'The draft classes with the lowest average realized pick value.', format: 'signed-points', direction: 'low' },
  { id: 'F19', group: 'Draft', title: 'Best Drafter by Position', description: 'Career average pick value within each position.', format: 'signed-points', direction: 'high' },
  { id: 'F20', group: 'Waivers & FAAB', title: 'FAAB Return on Investment', description: 'Realized waiver value per FAAB dollar spent.', format: 'ratio', direction: 'high' },
];

const MINIMUM_PAID_PICKUPS_FOR_FAAB_ROI = 5;

function emptyRows(): Map<string, FrontOfficeRecordRow[]> {
  return new Map(definitions.map(({ id }) => [id, []]));
}

function seasonKey(season: SeasonData): string {
  return `${season.entry.leagueId}:${season.entry.season}`;
}

function rosterWeekKey(season: SeasonData, week: number, rosterId: number): string {
  return `${seasonKey(season)}:${week}:${rosterId}`;
}

function transactionObservationKey(season: SeasonData, week: number, rosterId: number, playerId: string): string {
  return `${rosterWeekKey(season, week, rosterId)}:${playerId}`;
}

function transactionObservationIndex(seasons: SeasonData[], players: Record<string, SleeperPlayer>): TransactionObservationIndex {
  const points = new Map<string, number>();
  const rosterWeeks = new Set<string>();
  for (const rosterWeek of getPlayerObservationRosterWeeks({ seasons })) {
    rosterWeeks.add(`${rosterWeek.leagueId}:${rosterWeek.season}:${rosterWeek.week}:${rosterWeek.rosterId}`);
  }
  for (const season of seasons) {
    for (const observation of getPlayerObservations({ seasons: [season], players })) {
      points.set(transactionObservationKey(season, observation.week, observation.rosterId, observation.playerId), observation.points);
    }
  }
  return { points, rosterWeeks };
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

function transactionPlayerDropWeek(
  events: FrontOfficeTransactionEvent[],
  source: FrontOfficeTransactionEvent,
  playerId: string,
  rosterId: number,
): number | null {
  const key = seasonKey(source.season);
  const futureDrops = completedTransactions(events)
    .filter(({ season, week, transaction }) => seasonKey(season) === key
      && week > source.week
      && transaction.drops?.[playerId] === rosterId)
    .map(({ week }) => week);
  return futureDrops.length > 0 ? Math.min(...futureDrops) : null;
}

function pointsHeldAfterTransaction({
  event,
  playerId,
  rosterId,
  events,
  observations,
}: {
  event: FrontOfficeTransactionEvent;
  playerId: string;
  rosterId: number;
  events: FrontOfficeTransactionEvent[];
  observations: TransactionObservationIndex;
}): number | null {
  const totalWeeks = event.season.weeklyMatchups.length;
  if (event.week >= totalWeeks) return 0;
  const nextDropWeek = transactionPlayerDropWeek(events, event, playerId, rosterId);
  let points = 0;
  for (let week = event.week + 1; week <= totalWeeks && (nextDropWeek === null || week < nextDropWeek); week += 1) {
    const matchup = event.season.weeklyMatchups[week - 1]?.find((item) => item.roster_id === rosterId);
    if (!matchup) return null;
    if (!(matchup.starters ?? []).includes(playerId)) continue;
    const rosterWeek = rosterWeekKey(event.season, week, rosterId);
    if (!observations.rosterWeeks.has(rosterWeek)) continue;
    const playerPoints = observations.points.get(transactionObservationKey(event.season, week, rosterId, playerId));
    if (playerPoints === undefined) return null;
    points += playerPoints;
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
  observations: TransactionObservationIndex;
}): number | null {
  if (event.week >= event.season.weeklyMatchups.length) return 0;
  let points = 0;
  for (let week = event.week + 1; week <= event.season.weeklyMatchups.length; week += 1) {
    const playerRows = (event.season.weeklyMatchups[week - 1] ?? []).filter((matchup) =>
      matchup.roster_id !== oldRosterId
      && (matchup.starters ?? []).includes(playerId));
    const eligibleRows = playerRows.filter((matchup) => observations.rosterWeeks.has(
      rosterWeekKey(event.season, week, matchup.roster_id),
    ));
    const weekPoints: number[] = [];
    for (const matchup of eligibleRows) {
      const playerPoints = observations.points.get(transactionObservationKey(event.season, week, matchup.roster_id, playerId));
      if (playerPoints === undefined) return null;
      weekPoints.push(playerPoints);
    }
    if (weekPoints.length > 0) points += Math.max(...weekPoints);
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
  players,
  drafts,
  draftValues,
  observations,
}: {
  rowsById: Map<string, FrontOfficeRecordRow[]>;
  events: FrontOfficeTransactionEvent[];
  lookupBySeason: Map<string, SeasonManagerData>;
  players: Record<string, SleeperPlayer>;
  drafts: FrontOfficeDraftData[];
  draftValues: DraftPickValue[];
  observations: TransactionObservationIndex;
}): void {
  const tradesByManager = new Map<string, number>();
  const movesByManager = new Map<string, number>();
  const partners = new Map<string, { managerIds: string[]; managerName: string; count: number }>();
  const tradeTotals = new Map<string, { managerIds: string[]; managerName: string; value: number; trades: number }>();
  const heists: FrontOfficeRecordRow[] = [];
  const costliest: FrontOfficeRecordRow[] = [];
  const finished = completedTransactions(events);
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
        events: finished,
        observations,
      }));
      const sentValues = sent.map(([playerId]) => {
        const receivingRoster = adds[playerId];
        return receivingRoster === undefined ? null : pointsHeldAfterTransaction({
          event,
          playerId,
          rosterId: receivingRoster,
          events: finished,
          observations,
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
    rowsById.get('F05')?.push(recordRow({
      key,
      managerIds: total.managerIds,
      managerName: total.managerName,
      context: `${total.trades} scored trade sides · ${total.value.toFixed(1)} net points`,
      value: total.value,
    }));
  }
  rowsById.set('F11', heists);
  rowsById.set('F12', costliest);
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
  players,
  observations,
}: {
  rowsById: Map<string, FrontOfficeRecordRow[]>;
  events: FrontOfficeTransactionEvent[];
  lookupBySeason: Map<string, SeasonManagerData>;
  players: Record<string, SleeperPlayer>;
  observations: TransactionObservationIndex;
}): void {
  const finished = completedTransactions(events);
  const waiverTotals = new Map<string, { value: number; pickups: number }>();
  const faabReturns = new Map<string, { points: number; dollars: number; pickups: number; complete: boolean }>();
  const acquisitions: ScoredAcquisition[] = [];
  const droppedRows: FrontOfficeRecordRow[] = [];

  for (const event of finished) {
    const { transaction, season } = event;
    const lookup = lookupBySeason.get(seasonKey(season));
    if (!lookup) continue;
    const bid = transaction.settings?.waiver_bid ?? null;
    const adds = Object.entries(transaction.adds ?? {});
    if (transaction.type !== 'waiver' && transaction.type !== 'free_agent') continue;
    const drops = Object.entries(transaction.drops ?? {});
    const affectedRosters = [...new Set([
      ...adds.map(([, rosterId]) => rosterId),
      ...drops.map(([, rosterId]) => rosterId),
    ])];

    for (const rosterId of affectedRosters) {
      const playerIds = adds.filter(([, addedRosterId]) => addedRosterId === rosterId).map(([playerId]) => playerId);
      const droppedPlayerIds = drops.filter(([, droppedRosterId]) => droppedRosterId === rosterId).map(([playerId]) => playerId);
      const managerIds = lookup.ownersByRoster.get(rosterId) ?? [];
      if (managerIds.length === 0 || (playerIds.length === 0 && droppedPlayerIds.length === 0)) continue;
      const name = managerName(managerIds, lookup.names);
      const addedNames = playerIds.map((playerId) => playerLabel(playerId, players));
      const droppedNames = droppedPlayerIds.map((playerId) => playerLabel(playerId, players));

      if (transaction.type === 'waiver' && bid !== null && bid > 0 && playerIds.length > 0) {
        rowsById.get('F08')?.push(recordRow({
          key: `${transaction.transaction_id}:${rosterId}`,
          managerIds,
          managerName: name,
          subjectLabel: addedNames.join(', '),
          context: `${season.entry.season} · Week ${event.week} · claimed by ${name}`,
          value: bid,
        }));
      }

      const addedValues = playerIds.map((playerId) => pointsHeldAfterTransaction({
        event,
        playerId,
        rosterId,
        events: finished,
        observations,
      }));
      const droppedValues = droppedPlayerIds.map((playerId) => pointsAfterDrop({
        event,
        playerId,
        oldRosterId: rosterId,
        observations,
      }));
      const addedValue = addedValues.some((points) => points === null)
        ? null
        : addedValues.reduce<number>((sum, points) => sum + (points ?? 0), 0);
      const value = [...addedValues, ...droppedValues].some((points) => points === null)
        ? null
        : (addedValue ?? 0)
          - droppedValues.reduce<number>((sum, points) => sum + (points ?? 0), 0);

      if (transaction.type === 'waiver' && bid !== null && bid > 0 && playerIds.length > 0) {
        for (const managerId of managerIds) {
          const current = faabReturns.get(managerId) ?? { points: 0, dollars: 0, pickups: 0, complete: true };
          current.dollars += bid;
          current.pickups += playerIds.length;
          if (value === null) current.complete = false;
          else current.points += value;
          faabReturns.set(managerId, current);
        }
      }

      if (playerIds.length > 0 && addedValue !== null) {
        for (const managerId of managerIds) {
          const current = waiverTotals.get(managerId) ?? { value: 0, pickups: 0 };
          current.value += addedValue;
          current.pickups += playerIds.length;
          waiverTotals.set(managerId, current);
        }
      }

      if (value === null) continue;
      if (playerIds.length > 0) {
        acquisitions.push({
          event,
          rosterId,
          playerIds,
          droppedPlayerIds,
          managerIds,
          managerName: name,
          value,
          bid: transaction.type === 'waiver' ? bid : null,
        });
      }

      if (droppedPlayerIds.length > 0) {
        droppedRows.push(recordRow({
          key: `${transaction.transaction_id}:${rosterId}`,
          managerIds,
          managerName: name,
          subjectLabel: droppedNames.join(', '),
          context: `${season.entry.season} · Week ${event.week} · dropped by ${name}${addedNames.length > 0 ? ` · replaced with ${addedNames.join(', ')}` : ''}`,
          value,
        }));
      }
    }
  }

  const namesByManager = new Map<string, string>();
  for (const lookup of lookupBySeason.values()) {
    for (const [managerId, name] of lookup.names) namesByManager.set(managerId, name);
  }
  for (const [managerId, total] of waiverTotals) {
    rowsById.get('F04')?.push(recordRow({
      key: managerId,
      managerIds: [managerId],
      managerName: namesByManager.get(managerId) ?? managerId,
      context: `${total.pickups} completed pickups · ${total.value.toFixed(1)} started points`,
      value: total.value,
    }));
  }
  rowsById.set('F06', acquisitions.map((acquisition) => recordRow({
    key: `${acquisition.event.transaction.transaction_id}:${acquisition.rosterId}`,
    managerIds: acquisition.managerIds,
    managerName: acquisition.managerName,
    subjectLabel: acquisition.playerIds.map((playerId) => playerLabel(playerId, players)).join(', '),
    context: `${acquisition.event.season.entry.season} · Week ${acquisition.event.week} · picked up by ${acquisition.managerName}${acquisition.droppedPlayerIds.length > 0 ? ` · released ${acquisition.droppedPlayerIds.map((playerId) => playerLabel(playerId, players)).join(', ')}` : ''}`,
    value: acquisition.value,
  })));
  rowsById.set('F07', droppedRows);
  rowsById.set('F09', acquisitions.filter(({ event, bid }) => event.transaction.type === 'waiver' && bid !== null && bid > 0).map((acquisition) => recordRow({
    key: `${acquisition.event.transaction.transaction_id}:${acquisition.rosterId}`,
    managerIds: acquisition.managerIds,
    managerName: acquisition.managerName,
    subjectLabel: acquisition.playerIds.map((playerId) => playerLabel(playerId, players)).join(', '),
    context: `${acquisition.event.season.entry.season} · Week ${acquisition.event.week} · claimed by ${acquisition.managerName} · $${acquisition.bid}${acquisition.droppedPlayerIds.length > 0 ? ` · released ${acquisition.droppedPlayerIds.map((playerId) => playerLabel(playerId, players)).join(', ')}` : ''}`,
    value: acquisition.value,
  })));
  rowsById.set('F10', [...(rowsById.get('F09') ?? [])]);
  for (const [managerId, total] of faabReturns) {
    if (!total.complete || total.pickups < MINIMUM_PAID_PICKUPS_FOR_FAAB_ROI) continue;
    rowsById.get('F20')?.push(recordRow({
      key: managerId,
      managerIds: [managerId],
      managerName: namesByManager.get(managerId) ?? managerId,
      context: `$${total.dollars} spent · ${total.pickups} paid pickups · ${total.points.toFixed(1)} net started points`,
      value: total.points / total.dollars,
    }));
  }
}

function draftPickValues({
  drafts,
  lookupBySeason,
  players,
}: {
  drafts: FrontOfficeDraftData[];
  lookupBySeason: Map<string, SeasonManagerData>;
  players: Record<string, SleeperPlayer>;
}): DraftPickValue[] {
  const pointsByPlayerWeek = new Map<string, { season: string; playerId: string; points: number }>();
  for (const { season } of lookupBySeason.values()) {
    for (const [weekIndex, matchups] of season.weeklyMatchups.entries()) {
      for (const matchup of matchups) {
        for (const [playerId, points] of Object.entries(matchup.players_points ?? {})) {
          if (!Number.isFinite(points)) continue;
          const key = `${season.entry.season}:${weekIndex + 1}:${playerId}`;
          const current = pointsByPlayerWeek.get(key);
          pointsByPlayerWeek.set(key, {
            season: season.entry.season,
            playerId,
            points: Math.max(current?.points ?? Number.NEGATIVE_INFINITY, points),
          });
        }
      }
    }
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
      rowsById.get('F15')?.push(recordRow({
        key: `${pick.draftId}:${pick.pickNo ?? pick.playerId}`,
        managerIds: pick.managerIds,
        managerName: pick.managerName,
        subjectLabel: pick.playerName,
        context,
        value,
      }));
      continue;
    }
    rowsById.get('F13')?.push(recordRow({
      key: `${pick.draftId}:${pick.pickNo ?? pick.playerId}`,
      managerIds: pick.managerIds,
      managerName: pick.managerName,
      subjectLabel: pick.playerName,
      context,
      value,
    }));
    if (value < 0) rowsById.get('F14')?.push(recordRow({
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
    rowsById.get('F16')?.push(recordRow({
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
    rowsById.get('F17')?.push(row);
    rowsById.get('F18')?.push(row);
  }
  for (const total of positions.values()) {
    const name = namesByManager.get(total.managerId) ?? total.managerId;
    rowsById.get('F19')?.push(recordRow({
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
  const lookupBySeason = managerData(input.seasons);
  const observations = transactionObservationIndex(input.seasons, input.players);
  const draftValues = draftPickValues({
    drafts: input.drafts,
    lookupBySeason,
    players: input.players,
  });
  addActivityAndTradeRows({
    rowsById,
    events: input.transactions,
    lookupBySeason,
    players: input.players,
    drafts: input.drafts,
    draftValues,
    observations,
  });
  addWaiverRows({
    rowsById,
    events: input.transactions,
    lookupBySeason,
    players: input.players,
    observations,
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

async function loadFrontOfficeSeason({ season, entry }: { season: SeasonData; entry: LeagueYearEntry }): Promise<{
  transactions: FrontOfficeTransactionEvent[];
  drafts: FrontOfficeDraftData[];
}> {
  const options = season.completedSeason ? { revalidate: 86400 } : undefined;
  const [transactionWeeks, drafts] = await Promise.all([
    Promise.all(season.weeklyMatchups.map((_, index) => getLeagueTransactions(entry.leagueId, index + 1, options))),
    getLeagueDrafts(entry.leagueId, options),
  ]);
  const transactions = transactionWeeks.flatMap((weekTransactions, index) => weekTransactions.map((transaction) => ({
    season,
    week: index + 1,
    transaction,
  })));
  const completedDrafts = drafts.filter((draft) => draft.status === 'complete');
  const draftPicks = await Promise.all(completedDrafts.map(async (draft) => {
    const [draftDetails, picks] = await Promise.all([
      draft.slot_to_roster_id === null ? getDraft(draft.draft_id, options) : Promise.resolve(draft),
      getDraftPicks(draft.draft_id, options),
    ]);
    return { season, draft: draftDetails, picks };
  }));
  return { transactions, drafts: draftPicks };
}

export async function getFrontOfficeRecords(
  leagueChain: LeagueYearEntry[],
  timeframe: RecordBookTimeframe,
): Promise<FrontOfficeRecordBookData> {
  const chain = selectedChain(leagueChain, timeframe);
  const [seasons, players] = await Promise.all([loadSeasonHistory(chain, { includeLosersBracket: true }), getPlayers()]);
  const sources = await Promise.all(seasons.map((season, index) => loadFrontOfficeSeason({
    season,
    entry: chain[index],
  })));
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
