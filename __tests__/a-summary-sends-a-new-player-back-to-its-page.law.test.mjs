// LAW (2027-01-01): "Create Free Account" under a page's summary brings the new player back to a page that exists.
//
// The return address was made from the summary's key: trivia-endless became /hub/trivia-endless. 49 of the keys
// made an address that is a 404, so a player who signed up from Endless Trivia or a calculator landed on one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_ROUTES } from '../src/lib/seo/summarySchema.js';
import { HUB_PAGE_SUMMARIES } from '../src/lib/seo/hubPageSummariesData.js';
import { loadConfigSources, loadContentSlugs, loadRoutes, makeResolver } from '../scripts/ci/check-internal-links.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(path.join(root, 'src/components/seo/HubPageSummary.js'), 'utf8');

test('every summary key sends a new player to a real page', async () => {
  const body = /function resolveSafeHubRedirectPath[\s\S]*?\n}\n/.exec(source)?.[0];
  assert.ok(body);
  const back = new Function('SCHEMA_ROUTES', `${body}return resolveSafeHubRedirectPath;`)(SCHEMA_ROUTES);
  const resolve = makeResolver({ root, routes: loadRoutes(root), configSources: loadConfigSources(root), contentSlugs: await loadContentSlugs(root) });
  const keys = Object.keys(HUB_PAGE_SUMMARIES);
  assert.ok(keys.length > 100, `read ${keys.length} keys`);
  assert.deepEqual(keys.map((key) => `${key} ${back(key)}`).filter((line) => !resolve(line.split(' ')[1]).ok), []);
  assert.equal(back('trivia-survival'), '/hub/trivia/survival-game');
});

test('only a page about rooms offers to save rooms', () => {
  assert.match(source, /variant=\{isDiscovery \? 'daily' : isPractice \? 'learn' : 'compare'\}/);
});
