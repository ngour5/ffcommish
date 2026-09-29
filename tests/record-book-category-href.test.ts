import assert from 'node:assert/strict';
import test from 'node:test';
import { recordBookCategoryHref } from '../lib/record-book-category-href';

test('keeps all selected filters when moving to another record category', () => {
  const href = recordBookCategoryHref({
    leagueId: 'league 1',
    rootLeagueId: 'root/league',
    category: 'seasons',
    timeframe: 'last5',
    managerId: 'manager&co',
    stage: 'playoffs',
    position: 'QB',
  });
  const url = new URL(href, 'https://example.test');

  assert.equal(url.pathname, '/league/league%201/records');
  assert.equal(url.searchParams.get('rootLeagueId'), 'root/league');
  assert.equal(url.searchParams.get('category'), 'seasons');
  assert.equal(url.searchParams.get('timeframe'), 'last5');
  assert.equal(url.searchParams.get('manager'), 'manager&co');
  assert.equal(url.searchParams.get('stage'), 'playoffs');
  assert.equal(url.searchParams.get('position'), 'QB');
});

test('omits default filters from category links', () => {
  const href = recordBookCategoryHref({
    leagueId: 'league-1',
    rootLeagueId: 'league-1',
    category: 'career',
    timeframe: 'all',
    managerId: 'everyone',
    stage: 'all',
    position: 'all',
  });
  const url = new URL(href, 'https://example.test');

  assert.equal(url.searchParams.get('category'), 'career');
  assert.equal(url.searchParams.get('rootLeagueId'), 'league-1');
  assert.equal(url.searchParams.has('timeframe'), false);
  assert.equal(url.searchParams.has('manager'), false);
  assert.equal(url.searchParams.has('stage'), false);
  assert.equal(url.searchParams.has('position'), false);
});
