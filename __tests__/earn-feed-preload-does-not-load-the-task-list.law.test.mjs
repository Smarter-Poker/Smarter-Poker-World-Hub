/**
 * LAW: the app-shell Earn Diamonds preload must not download the task-list
 * helpers. /hub/personal-assistant already sat on the 850KB first-party JS
 * budget. Importing FEED_PATH from unifiedEarnFeed.mjs pulled that module and
 * its offer helpers onto every page, and the next Earn Diamonds field pushed
 * the route to 851KB.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { FEED_PATH as preloadPath } from '../src/lib/offerwall/feedPath.mjs';
import { FEED_PATH as listPath } from '../src/lib/offerwall/unifiedEarnFeed.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('the feed preload reads only the feed address, not the task-list module', () => {
  const preload = read('src/lib/offerwall/preloadEarnFeed.mjs');
  assert.match(preload, /from '\.\/feedPath\.mjs'/);
  assert.doesNotMatch(preload, /unifiedEarnFeed/);
  assert.equal(preloadPath, '/api/offerwall/feed');
  assert.equal(listPath, preloadPath);
  assert.match(read('src/lib/offerwall/unifiedEarnFeed.mjs'), /export \{ FEED_PATH \} from '\.\/feedPath\.mjs'/);
  assert.match(read('pages/_app.js'), /preloadEarnFeed/);
});
