import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { operatorCalendar } from '../src/lib/poker-near-me/operatorCalendar.mjs';
import { publicVenueShareUrl, redactPublicVenue } from '../src/lib/poker-near-me/publicVenuePrivacy.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('a page built from an unverified self-registration stays out of search after its source is removed', () => {
  const row = { id: 9001, name: 'A PERSON', source: 'self_registration', data_quality: 'unverified' };
  assert.equal(publicVenueShareUrl(row), null);
  const { source, data_quality, ...stripped } = redactPublicVenue(row);
  // This is what the page sees. Without the flag it looks like any other room.
  assert.ok(publicVenueShareUrl(stripped));
  assert.equal(publicVenueShareUrl({ ...stripped, is_unlisted: true }), null);

  const page = read('pages/hub/venues/[id].js');
  const pick = page.slice(page.indexOf('function pickPublicVenueFields'), page.indexOf('export async function getServerSideProps'));
  assert.match(pick, /if \(isUnverifiedSelfRegistration\(row\)\) redacted\.is_unlisted = true;/);
  assert.ok(pick.indexOf('is_unlisted = true') < pick.indexOf('delete redacted.source'));
  assert.match(page, /isIndexable = !!shareUrl/);
});

test('every club whose calendar the collector reads also links players to it', () => {
  const clubs = [...read('scripts/pnm_club_calendars.py').matchAll(
    /^ {4}(\d+): dict\(name="([^"]+)".*?host="([^"]+)"/gms)];
  assert.ok(clubs.length >= 5);
  for (const [, id, name, host] of clubs) {
    const calendar = operatorCalendar({ id: Number(id), name, website: `https://www.${host}/`, is_active: true });
    assert.ok(calendar, name);
    assert.match(calendar.href, /^https:\/\//);
    assert.equal(operatorCalendar({ id: Number(id), website: 'https://other.example/' }), null);
  }
});

test('a tournament whose game the club does not state is never called No Limit Hold\'em', () => {
  const page = read('pages/hub/venues/[id].js');
  assert.doesNotMatch(page, /(?:\|\||:) 'No Limit Hold\\'em/);
  assert.match(page, /s\.game_type \? formatGameType\(s\.game_type\) : 'Game Not Listed'/);
  for (const file of ['DailyTournamentsPanel.jsx', 'DailyTournamentsTabPanel.jsx']) {
    assert.doesNotMatch(read('src/components/poker-near-me/' + file), /if \(!raw\) return 'NLH'/, file);
  }
});
