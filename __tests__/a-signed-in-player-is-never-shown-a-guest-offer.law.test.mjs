/**
 * A SIGNED-IN PLAYER IS NEVER SHOWN A GUEST'S OFFER (2026-12-31).
 * The server's HTML is the guest's page. Before the bundle ran, a paying member
 * read "Create Free Account" and "Join VIP, $20 /Month" on it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const { SESSION_HINT_SCRIPT } = createRequire(import.meta.url)('../src/lib/security/inlineScripts.js');
const read = (file) => readFileSync(file, 'utf8');

function markedFor(stored, getItem = () => stored) {
  const marks = {};
  vm.runInNewContext(SESSION_HINT_SCRIPT, {
    localStorage: { getItem }, JSON,
    document: { documentElement: { setAttribute: (name, value) => { marks[name] = value; } } },
  });
  return marks['data-sp-session'] === '1';
}

test('only a browser holding a session is marked, and a broken store never throws', () => {
  assert.equal(markedFor(JSON.stringify({ user: { id: 'p' }, access_token: 't' })), true);
  for (const stored of [null, '', '{}', 'null', 'not json', JSON.stringify({ user: null })]) assert.equal(markedFor(stored), false, String(stored));
  assert.equal(markedFor(null, () => { throw new Error('refused'); }), false);
});

test('the mark is set before first paint and holds every guest offer the server draws', () => {
  const doc = read('pages/_document.js');
  assert.ok(doc.indexOf('__html: SESSION_HINT_SCRIPT') < doc.indexOf('<body className'), 'runs in the head');
  assert.match(doc, /html\[data-sp-session\] \[data-guest-only="bar"\] \{ display: none !important; \}/);
  assert.match(doc, /html\[data-sp-session\] \[data-guest-only="offer"\] \{ visibility: hidden !important; \}/);
  assert.match(read('src/components/seo/GuestConversionBar.jsx'), /data-guest-only="bar"/);
  assert.match(read('src/components/seo/SmarterConversionCta.jsx'), /data-guest-only="bar"/);
  assert.match(read('src/components/vip/VipWall.jsx'), /data-guest-only=\{state === 'visitor' \? 'offer' : undefined\}/);
  const store = read('pages/hub/diamond-store.js');
  assert.match(store, /<section id="vip-plans" data-guest-only=\{committedStoreAccountId \? undefined : 'offer'\}/);
  assert.match(store, /heroCopy\} data-guest-only=/);
});

test('the mark follows the real answer, so a dead session gets its offers back', () => {
  assert.match(read('src/contexts/AvatarContext.jsx'),
    /if \(!initializing\) document\.documentElement\.toggleAttribute\('data-sp-session', Boolean\(user\)\);/);
});

test('a signed-in player whose membership is still being read is sold nothing', () => {
  const store = read('pages/hub/diamond-store.js');
  assert.match(store, /const vipStatusPending = Boolean\(committedStoreAccountId\) && !vipWall\.statusLoaded;/);
  assert.match(store, /!vipWallHasCard && !vipStatusPending && <section id="vip-plans"/);
});
