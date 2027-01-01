/**
 * LAW: a partner feed that fails says why.
 * GemiAd, Torox and MyLead turned a refused, slow or unreadable answer into an empty
 * list. The sync stored "ok" with no error, and the morning alert (rows 465012
 * and 465954) could only say that the feed did not load.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { clearGemiadFeedCache } from '../src/lib/offerwall/adapters/gemiad.mjs';
import { probePartnerFeeds, recordDailyHealthAlerts } from '../src/lib/offerwall/dailyMicroTaskHealth.mjs';
import { fetchProviderCatalog } from '../src/lib/offerwall/engine/fetchCatalog.mjs';
import { loadRegisteredAdapters } from '../src/lib/offerwall/engine/loadAdapters.mjs';
import { providerEnabled } from '../src/lib/offerwall/engine/registry.mjs';
import { pullPartners } from '../src/lib/offerwall/engine/sync.mjs';

const answer = (status, body) => async () => ({
  ok: status < 400,
  status,
  headers: new Headers(),
  json: async () => JSON.parse(body),
  text: async () => body,
});
const FAILURES = {
  'an HTTP 503': answer(503, ''),
  'a page that is not a list': answer(200, '<html>'),
  'no connection': async () => { throw new Error('socket hang up'); },
};
const envFor = (provider) => ({
  ...Object.fromEntries((provider.credentialEnv || []).map((name) => [name, name.endsWith('_ENDPOINT') ? 'https://partner.example/api' : '1'])),
  [`${provider.id.toUpperCase()}_ENABLED`]: '1',
});

/** Partners that publish one list for everybody. */
async function sharedLists() {
  const rows = await loadRegisteredAdapters();
  return rows.filter(({ provider }) => !provider.wallOnly && !provider.perPlayer
    && (provider.credentialEnv || []).length && providerEnabled(provider, envFor(provider)));
}

test('every partner with a shared list gives a reason or throws when its answer fails', async () => {
  const partners = await sharedLists();
  const ids = partners.map(({ provider }) => provider.id);
  for (const id of ['gemiad', 'torox', 'mylead', 'ogads', 'offery', 'admantum', 'offerwallgg']) assert.ok(ids.includes(id), id);
  for (const { provider, adapter } of partners) {
    for (const [name, fetchImpl] of Object.entries(FAILURES)) {
      clearGemiadFeedCache();
      const reasons = [];
      let asked = 0;
      let threw = false;
      try {
        await fetchProviderCatalog({
          provider,
          adapter,
          env: envFor(provider),
          fetchImpl: (...args) => { asked += 1; return fetchImpl(...args); },
          onIncomplete: (reason) => reasons.push(reason),
        });
      } catch {
        threw = true;
      }
      assert.ok(asked > 0, `${provider.id} was never asked`);
      assert.ok(threw || reasons.length > 0, `${provider.id} said nothing after ${name}`);
    }
  }
});

test('the sync stores the reason instead of "ok"', async () => {
  clearGemiadFeedCache();
  const env = envFor({ id: 'gemiad', credentialEnv: ['GEMIAD_API_KEY', 'GEMIAD_SECRET_KEY', 'GEMIAD_PLACEMENT_ID_API'] });
  const { providerReports } = await pullPartners({ env, fetchImpl: answer(429, '') });
  const report = providerReports.find((row) => row.id === 'gemiad');
  assert.equal(report.health, 'no_answer');
  assert.equal(report.error, 'gemiad_rate_limited');
});

test('an honest empty list is still ok', async () => {
  clearGemiadFeedCache();
  const env = envFor({ id: 'gemiad', credentialEnv: ['GEMIAD_API_KEY', 'GEMIAD_SECRET_KEY', 'GEMIAD_PLACEMENT_ID_API'] });
  const { providerReports } = await pullPartners({ env, fetchImpl: answer(200, '{"offers":[]}') });
  const report = providerReports.find((row) => row.id === 'gemiad');
  assert.deepEqual([report.health, report.error], ['ok', null]);
});

test('the morning alert carries the reason', async () => {
  clearGemiadFeedCache();
  const env = envFor({ id: 'gemiad', credentialEnv: ['GEMIAD_API_KEY', 'GEMIAD_SECRET_KEY', 'GEMIAD_PLACEMENT_ID_API'] });
  const feeds = await probePartnerFeeds({ env, fetchImpl: answer(429, '') });
  const sent = [];
  await recordDailyHealthAlerts({ feeds }, { record: async (rows) => sent.push(...rows), openIds: async () => [] });
  const alert = sent.find((row) => row.payload.provider === 'gemiad');
  assert.equal(alert.payload.reason, 'gemiad_rate_limited');
  assert.match(alert.payload.summary, /did not load this morning \(gemiad_rate_limited\)/);
});
