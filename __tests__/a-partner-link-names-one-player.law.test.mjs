// LAW (2027-01-01): the link a player opens names that player, once, with nothing around the id.
//
// Offery's adapter knew USER_ID and [USER_ID]. {USER_ID} became {<player>}: the link passed our check,
// because the id is in it, and the partner would have read a player who does not exist.
// A stored link names the sync player. GemiAd's adapter added userId=<player> beside a sync id it did not
// recognise, so the link named two players.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureOfferwallAdaptersLoaded, OFFERWALL_ADAPTERS } from '../src/lib/offerwall/adapters/index.mjs';
import { clickUrlCarriesUserId, fillPlayerPlaceholder } from '../src/lib/offerwall/adapters/contract.mjs';
import { CATALOG_SYNC_USER_ID, MICRO_TASK_PROVIDERS } from '../src/lib/offerwall/engine/registry.mjs';
import { stampCatalogRowClickUrl } from '../src/lib/offerwall/feed/aggregate.mjs';

// As the feed and the launch route do before they build a link. CI runs many files in one process, so
// the list is put back as it was.
async function withAdapters(run) {
  const before = [...OFFERWALL_ADAPTERS];
  await ensureOfferwallAdaptersLoaded();
  try { run(); } finally { OFFERWALL_ADAPTERS.splice(0, OFFERWALL_ADAPTERS.length, ...before); }
}

const PLAYER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const COMPACT = PLAYER.replaceAll('-', '');
const SPELLINGS = ['{USER_ID}', '[USER_ID]', '{{USER_ID}}', '{user_id}', '%7BUSER_ID%7D', '%5BUSER_ID%5D'];
const LINKS = {
  offery: (id) => `https://offery.io/click/key/9529/${id}`,
  gemiad: (id) => `https://gemiwall.com/click/${id}?offerId=9529`,
  mylead: (id) => `https://go.mylead.global/click/9529?ml_sub1=${id}`,
  admantum: (id) => `https://www.admantum.com/click/redirect?offer=9529&user=${id}`,
  ogads: (id) => `https://lockverify.org/click/9529?aff_sub4=${id}`,
};
const problems = (link) => {
  const text = decodeURIComponent(link);
  return [
    clickUrlCarriesUserId(link, PLAYER) ? '' : 'does not name the player',
    /[[\]{}]|USER_ID/i.test(text) ? 'a placeholder is left' : '',
    text.includes(CATALOG_SYNC_USER_ID) || text.includes(CATALOG_SYNC_USER_ID.replaceAll('-', '')) ? 'names the sync player' : '',
  ].filter(Boolean);
};

test('every spelling of the placeholder is filled, brackets included', () => {
  for (const spelling of SPELLINGS) assert.equal(fillPlayerPlaceholder(`https://x.example/${spelling}/go`, COMPACT), `https://x.example/${COMPACT}/go`, spelling);
});

test('a stored link opens for the player alone, with no partner settings and with them', () => withAdapters(() => {
  const settings = Object.fromEntries(MICRO_TASK_PROVIDERS.flatMap((p) => [...p.credentialEnv, p.postbackSecretEnv]).map((name) => [name, 'fixture']));
  const found = [];
  for (const [provider, link] of Object.entries(LINKS)) for (const env of [{}, settings]) {
    const ids = [CATALOG_SYNC_USER_ID, CATALOG_SYNC_USER_ID.replaceAll('-', ''), ...SPELLINGS];
    for (const id of ids) {
      const built = stampCatalogRowClickUrl({ id: `${provider}:9529`, provider, offer_id: '9529', tracking_url: link(id) }, { userId: PLAYER, env });
      // No link is honest: the task is not offered. A link must be right.
      if (built && problems(built).length) found.push(`${provider} ${id}: ${problems(built)} (${built})`);
    }
  }
  assert.deepEqual(found, []);
}));

test('Offery links open for each spelling', () => withAdapters(() => {
  for (const spelling of ['USER_ID', ...SPELLINGS]) {
    assert.equal(stampCatalogRowClickUrl({ id: 'offery:9529', provider: 'offery', offer_id: '9529', tracking_url: LINKS.offery(spelling) }, { userId: PLAYER, env: {} }),
      LINKS.offery(COMPACT), spelling);
  }
}));
