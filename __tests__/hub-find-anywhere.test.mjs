import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';
import { LOOKING_FOR_MAX, cleanLookingFor } from '../src/lib/hub/lookingFor.mjs';
import { OPEN_SEARCH, hubOwnsSearch, openSearch } from '../src/lib/hub/openSearch.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('one search opens from any page, and never twice on the Hub', () => {
  const page = new EventTarget();
  const heard = [];
  page.addEventListener(OPEN_SEARCH, event => heard.push(event.detail.query));
  openSearch('free buys', page);
  openSearch(undefined, page);
  assert.deepEqual(heard, ['free buys', '']);
  for (const path of ['/hub', '/hub/', '/hub?section=media']) assert.equal(hubOwnsSearch(path), true, path);
  for (const path of ['/hub/help', '/', '/hub/training', undefined]) assert.equal(hubOwnsSearch(path), false);
  assert.match(read('src/components/ui/SiteSearch.jsx'), /if \(!hubOwnsSearch\(window\.location\.pathname\)\) setQuery/);
  assert.match(read('pages/_app.js'), /<SiteSearch \/>/);
  assert.match(read('src/components/ui/HamburgerMenu.jsx'), /<SearchEverywhereRow query=\{query\} onClose=\{onClose\} \/>/);
});

test('what a player was looking for is kept without anything that points at a person', () => {
  assert.equal(cleanLookingFor('  1/2 No Limit   tables '), '1/2 No Limit tables');
  assert.equal(cleanLookingFor('$200 buy in at 7pm'), '$200 buy in at 7pm');
  assert.equal(cleanLookingFor('call me 312-555-0142 or a.b@c.com please'), 'call me or please');
  assert.equal(cleanLookingFor('card 4111 1111 1111 1111 refund'), 'card refund');
  assert.equal(cleanLookingFor('see https://x.y/z <b>now</b>'), 'see b now /b');
  assert.equal(cleanLookingFor('x'.repeat(500)).length, LOOKING_FOR_MAX);
  for (const nothing of ['', ' ', 'a', null, 5, {}, '3125550142', 'x'.repeat(2001)]) assert.equal(cleanLookingFor(nothing), '');
});

test('the note is sent only by the live site, and only when it says something', async () => {
  const post = async (words, { live = true, method = 'POST', error = null } = {}) => {
    const saved = [];
    const res = response();
    res.end = () => { res.headersSent = true; };
    const route = await loadModule('pages/api/hub/looking-for.js', {
      apiRateLimit: { applyRateLimit: () => true },
      apiSupabase: { getServiceSupabase: () => ({ rpc: async (name, args) => { saved.push([name, args.p_words]); return { error }; } }) },
      isProductionRuntime: { isProductionRuntime: () => live },
      lookingFor: { cleanLookingFor },
    }, createRouteContext());
    await route.namespace.default({ method, body: { words, userId: 'someone' } }, res);
    return [res.statusCode, saved];
  };
  assert.deepEqual(await post('  spin wheel '), [204, [['record_hub_looking_for', 'spin wheel']]]);
  assert.deepEqual(await post('spin wheel', { live: false }), [204, []]);
  assert.deepEqual(await post('a@b.co'), [400, []]);
  assert.deepEqual(await post('spin', { method: 'GET' }), [405, []]);
  assert.equal((await post('spin', { error: {} }))[0], 503);
});

test('Help stays short: everything long opens on a tap and stays readable to search engines', () => {
  const help = read('pages/hub/help.js');
  assert.equal((help.match(/<Part /g) || []).length, 4);
  for (const block of ['<TutorialLibrary />', '<BusinessHubGuide />', 'faqSections.map']) {
    const before = help.slice(0, help.indexOf(block));
    assert.ok(before.lastIndexOf('<Part ') > before.lastIndexOf('</Part>'), block + ' sits inside a section');
  }
  for (const [, question] of help.matchAll(/q: '([^']*)'/g)) {
    for (const word of question.split(/[\s-]+/)) assert.match(word, /^[A-Z0-9]/, question);
  }
  assert.equal(JSON.parse(read('src/config/world-footer-navigation.json')).fallback.theme, 'dark');
});
