import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { readPrintfulStatus } = require('../src/lib/store/printfulStatus.js');

function fakeFetch(routes, calls) {
  return async (url, init) => {
    calls.push({ url, init });
    const path = url.replace('https://api.printful.com', '');
    const hit = routes[path];
    if (!hit) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => hit };
  };
}

const ENV = {
  PRINTFUL_API_TOKEN: 'tkn-zq9x',
  PRINTFUL_STORE_ID: '123',
  PRINTFUL_WEBHOOK_SECRET: 'abcd',
  PRINTFUL_WEBHOOK_PUBLIC_KEY: '',
};

test('reports the webhook without ever returning its secret, and maps sync variants', async () => {
  const calls = [];
  const fetchImpl = fakeFetch(
    {
      '/v2/webhooks': {
        data: {
          default_url: 'https://smarter.poker/api/store/webhooks/printful',
          expires_at: null,
          events: [{ type: 'shipment_sent' }],
          public_key: 'pk_live',
          secret_key: 'ABCD',
        },
      },
      '/store/products?limit=100&offset=0': {
        result: [{ id: 7, name: 'Hoodie', external_id: 'h1', variants: 1 }],
      },
      '/store/products/7': {
        result: {
          sync_variants: [
            {
              id: 99,
              variant_id: 4012,
              name: 'Hoodie / Black / L',
              size: 'L',
              color: 'Black',
              sku: 'H-L',
              external_id: 'v1',
              synced: true,
            },
          ],
        },
      },
    },
    calls
  );
  const out = await readPrintfulStatus({ env: ENV, fetchImpl });
  assert.equal(out.webhook.configured, true);
  assert.equal(out.webhook.publicKey, 'pk_live');
  assert.equal(out.webhook.secretMatchesEnv, true);
  assert.equal(out.webhook.envPublicKeyMatches, false);
  assert.equal(JSON.stringify(out).includes('ABCD'), false, 'the secret never leaves');
  assert.equal(JSON.stringify(out).includes('tkn-zq9x'), false, 'the token never leaves');
  assert.deepEqual(out.syncProducts[0].variants[0], {
    syncVariantId: 99,
    catalogVariantId: 4012,
    name: 'Hoodie / Black / L',
    size: 'L',
    color: 'Black',
    sku: 'H-L',
    externalId: 'v1',
    synced: true,
  });
  assert.ok(
    calls.every((c) => c.init.method === 'GET'),
    'read only'
  );
  assert.equal(calls[0].init.headers['X-PF-Store-Id'], '123');
  assert.deepEqual(Object.keys(out.probes), ['/store', '/orders?limit=1']);
  assert.equal(JSON.stringify(out.probes).includes('tkn-zq9x'), false);
});

test('without a token it says so and calls nothing', async () => {
  const calls = [];
  const out = await readPrintfulStatus({ env: {}, fetchImpl: fakeFetch({}, calls) });
  assert.equal(out.tokenConfigured, false);
  assert.equal(calls.length, 0);
});

test('garment reconciliation uses store-bound GETs and maps each size without activating sales', async () => {
  const { readGarmentOptions } = require('../src/lib/store/printfulStatus.js');
  const item = { id: 'graphic-tee-r01', has_variants: true, price_usd: 39, price_diamonds: 3900,
    metadata: { printful_store_id: 18845008, fulfillment_provider: 'printful', printful_product_ids: { performance: 777 } } };
  const env = { ...ENV, PRINTFUL_STORE_ID: '18845008' };
  const v = { sync_product_id: 777, synced: true, external_id: '6b336bd7ce6bf4',
    name: 'Original Steel / Navy / L', retail_price: '39.00', currency: 'USD' };
  const calls = [];
  const fetchFor = (changes = {}, variants = 1, id = 777) => fakeFetch({
    '/store/products/777': { result: { sync_product: { id, variants }, sync_variants: [{ ...v, ...changes }] } },
  }, calls);
  const read = (...args) => readGarmentOptions(item, 'performance', env, fetchFor(...args));
  const [option] = await read();
  const [catalogOption] = await readGarmentOptions(item, 'performance',
    { ...env, PRINTFUL_STORE_ID: ' 18845008\n' },
    fetchFor({ name: 'Custom', product: { name: 'Blank (Navy / L)' } }));
  assert.deepEqual(catalogOption, option);
  await assert.rejects(readGarmentOptions(item, 'performance', {}, fetchFor()), /access missing/);
  await assert.rejects(readGarmentOptions(item, 'performance', ENV, fetchFor()), /store configuration/);
  assert.equal(calls.length, 2);
  assert.deepEqual((await read({ name: 'Original Steel / L', product: { name: 'Tee (Navy / L)' } }))[0], option);
  await assert.rejects(read({ name: 'Original Steel / L' }), /Conflicting/);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers['X-PF-Store-Id'], '18845008');
  assert.equal(option.color, 'Dry Fit - Navy');
  assert.equal(option.size, 'L');
  assert.equal(option.is_active, false);
  assert.equal(option.stock, 0);
  assert.equal(option.metadata.external_variant_id, v.external_id);
  assert.equal(option.metadata.sync_variant_id, undefined);
  for (const changes of [{ synced: false }, { is_ignored: true }, { external_id: '' }, { currency: 'CAD' },
    { retail_price: '19' }, { sync_product_id: 999 }, { size: 'Unknown' }]) {
    await assert.rejects(read(changes), /Conflicting/);
  }
  await assert.rejects(read({}, 2), /Incomplete/);
  await assert.rejects(read({}, 1, 999), /Incomplete/);
  await assert.rejects(readGarmentOptions(item, 'performance', ENV, fetchFor()), /Unverified/);
  await assert.rejects(readGarmentOptions(item, 'unknown', env, fetchFor()), /Unverified/);
});
