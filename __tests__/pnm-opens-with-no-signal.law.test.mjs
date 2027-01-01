/**
 * On a casino floor with no signal Poker Near Me did not open at all: every page's HTML was
 * NetworkOnly, so the saved rooms and schedules on the phone had no page to show them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const config = fs.readFileSync(new URL('../next.config.js', import.meta.url), 'utf8');
const rule = config.slice(config.indexOf('Poker Near Me opens with no signal'), config.indexOf('Dan-fix/mobile-white-screen: HTML'));
const matches = new Function(`return ${rule.slice(rule.indexOf('urlPattern:') + 11, rule.indexOf("handler: 'NetworkFirst'")).trim().replace(/,$/, '')}`)();
const open = (pathname, destination = 'document', sameOrigin = true) => matches({ url: { pathname }, request: { destination }, sameOrigin });

test('a Poker Near Me page is kept for when there is no signal, and nothing else is', () => {
  for (const path of ['/hub/poker-near-me', '/hub/poker-near-me/lobby', '/hub/venues/3096', '/hub/daily-tournaments', '/hub/events-calendar']) assert.equal(open(path), true, path);
  for (const path of ['/', '/hub', '/auth/login', '/hub/messenger', '/hub/venuesque', '/hub/bankroll-manager', '/hub/club-arena/']) assert.equal(open(path), false, path);
  assert.equal(open('/hub/poker-near-me', 'script'), false);
  assert.equal(open('/hub/poker-near-me', 'document', false), false);
});

test('a stored page is only for no connection: a slow network is waited for', () => {
  assert.match(rule, /handler: 'NetworkFirst'/);
  assert.doesNotMatch(rule, /networkTimeoutSeconds/, 'a timeout served old pages after a release (2026-05-12)');
  assert.ok(config.indexOf("cacheName: 'pnm-offline-pages-v1'") < config.indexOf("cacheName: 'pages-html'"), 'the first matching rule wins');
});

test('the page already open when the worker arrives is kept too', async () => {
  const worker = fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8');
  const source = worker.slice(worker.indexOf('const POKER_PAGES'), worker.indexOf("self.addEventListener('activate'"));
  assert.match(worker, /await self\.clients\.claim\(\);[\s\S]{0,300}await keepOpenPokerPages\(clients\)/);
  // One list of pages and one cache, in both places.
  assert.ok(rule.includes(source.match(/POKER_PAGES = (\/.+\/);/)[1]), 'the worker and next.config.js name the same pages');
  const kept = [];
  const run = new Function('self', 'caches', 'fetch', `${source}; return keepOpenPokerPages;`)(
    { location: { origin: 'https://smarter.poker' } },
    { open: async (name) => ({ put: async (url) => kept.push([name, url]) }) },
    async (url) => { if (url.includes('down')) throw new Error('no signal'); return { ok: !url.includes('gone'), redirected: false }; });
  await run(['/hub/venues/2036#games', '/hub/venues/gone', '/hub/venues/down', '/hub/messenger'].map((path) => ({ url: `https://smarter.poker${path}` })));
  await run([{ url: 'https://elsewhere.example/hub/venues/1' }]);
  assert.deepEqual(kept, [['pnm-offline-pages-v1', 'https://smarter.poker/hub/venues/2036']]);
});
