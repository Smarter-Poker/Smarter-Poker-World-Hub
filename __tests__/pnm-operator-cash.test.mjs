import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createOperatorCashReader, operatorCashVenueIds, parseOperatorCash,
} from '../src/lib/poker-near-me/operatorCash.server.mjs';

const stamp = Date.parse('2026-12-30T20:00:00.000Z');
const contact = `<title>Shark Tank Poker Club, Columbus OH</title>
  <span class="ll-contact-row__text">1508 Bethel Rd., Columbus, OH 43220</span>
  <a href="tel:(614) 459-2678">Call</a>`;
const heading = '<h3 class="ll-sub-heading">Cash games running</h3>';
const href = '/LiveLinq/Waitlist/sharktnk?waitlistId=10';
const card = `<a class="ll-game-card" href="${href}">
  <span class="ll-game-card__name">1/2 NLH</span>
  <span class="ll-game-card__badge">Running now</span>
  <span class="ll-game-card__fact"><strong>6</strong> people waiting</span>
  <span class="ll-game-card__fact"><strong>1</strong> table going</span></a>`;
const row = `<a class="ll-today-row" href="${href}">
  <span class="ll-today-row__name">1/2 NLH</span>
  <span class="ll-today-row__meta">6 waiting · 1 table</span></a>`;
const html = contact + heading + '<div class="ll-today-list">' + row + '</div>' + card;
const empty = contact + heading + '<p class="ll-today-empty">No cash game is running right now. <a>See all cash games</a></p>';
const inactive = card.replace(' class="ll-game-card__badge">Running now', '>Interested').replace('1</strong> table going', '1</strong> seat');
const response = (body = html, headers = {}, status = 200) => new Response(body, {
  status, headers: { date: new Date(stamp).toUTCString(), 'content-type': 'text/html; charset=utf-8', ...headers },
});

test('cross-checks game, room, running tables and waiting players, with no player data retained', () => {
  assert.deepEqual(operatorCashVenueIds, [2806, 2930, 2807, 2186, 3415]);
  assert.deepEqual(parseOperatorCash(2806, html), [{ game: '1/2 NLH', tables_running: 1, players_waiting: 6 }]);
  assert.deepEqual(parseOperatorCash('2806', html.replace('6 waiting · ', '')), [{ game: '1/2 NLH', tables_running: 1, players_waiting: null }]);
  const nobody = html.replace('6 waiting · ', 'Nobody waiting · ');
  assert.equal(parseOperatorCash(2806, nobody), null);
  assert.deepEqual(parseOperatorCash(2806, nobody.replace('<strong>6</strong> people waiting', 'Nobody waiting yet')),
    [{ game: '1/2 NLH', tables_running: 1, players_waiting: 0 }]);
  assert.deepEqual(parseOperatorCash(2806, html.replace('1 table', '2 tables').replace('1</strong> table', '2</strong> tables')
    .replace('6 waiting', '1 waiting').replace('6</strong> people', '1</strong> person')
    .replaceAll('1/2 NLH', '5/5 PLO')), [{ game: '5/5 PLO', tables_running: 2, players_waiting: 1 }]);
});

test('a missing, misidentified, duplicated or contradictory board cannot report a game or zero', () => {
  for (const bad of [
    '', empty, empty + card, contact + card, html + card, html + heading,
    html.replace('614', '615'), html.replace('1508', '1520'), html.replace('Columbus', 'Elsewhere'),
    html.replaceAll('sharktnk', 'bprcdemo'), html.replace('Running now', 'Waiting'),
    html.replace('waitlistId=10', 'waitlistId=1'), html.replace('6 waiting', '1 waiting'),
    html.replace('1 table', '2 tables'), html.replace('1/2 NLH', '1/3 NLH'),
    html.replaceAll('1/2 NLH', '5/25 UTH'), html.replace(row, row + row),
    html.replace('6 waiting · 1 table', '25 entries'), html + ' '.repeat(524288),
  ]) assert.equal(parseOperatorCash(2806, bad), null);
  assert.equal(parseOperatorCash(2930, html), null);
  assert.deepEqual(parseOperatorCash(2806, empty + inactive), []);
});

test('unknown hosts, stale or oversized data, failed and redirected responses fail closed', async () => {
  const never = createOperatorCashReader(() => { throw new Error('must not be called'); });
  let called = 0;
  const unknown = createOperatorCashReader(() => { called++; return response(); });
  for (const id of [null, {}, '02806', '2806/../', 'https://example.com', 1234]) assert.equal(await unknown(id), null);
  assert.equal(called, 0);
  assert.equal(await never(2806), null);
  for (const invalid of [
    response(html, { date: 'bad' }), response(html, { date: new Date(stamp + 1000).toUTCString() }),
    response(html, { age: '61' }), response(html, { age: 'bad' }), response(html, {}, 500),
    response(html, { 'content-type': 'application/json' }), response(html, { 'content-length': '524289' }),
    response(html + 'x'.repeat(524288)), Response.redirect('https://example.org/'),
    response(html, { date: new Date(stamp - 61_000).toUTCString() }),
  ]) assert.equal(await createOperatorCashReader(() => invalid, () => stamp)(2806), null);
});

test('coalesces requests, expires by original timestamp and never reuses a count on failure', async () => {
  let calls = 0, now = stamp;
  const read = createOperatorCashReader((url, options) => {
    calls++;
    assert.equal(url, 'https://sharktank.cardopz.com/');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal instanceof AbortSignal);
    if (calls === 2) throw new Error('offline');
    return response(html, { date: new Date(now - 50_000).toUTCString() });
  }, () => now);
  const [a, b] = await Promise.all([read(2806), read('2806')]);
  assert.equal(calls, 1);
  assert.equal(a, b);
  assert.equal(a.observedAt, new Date(stamp - 50_000).toISOString());
  assert.equal(a.sourceUrl, 'https://sharktank.cardopz.com/');
  now += 9999;
  assert.equal(await read(2806), a);
  now++;
  assert.equal(await read(2806), null);
  assert.equal(await read(2806), null);
  assert.equal(calls, 2);
  now += 10_000;
  assert.equal((await read(2806)).venueId, 2806);
  assert.equal(calls, 3);
});
