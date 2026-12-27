import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fakeSupabase, response } from './helpers/api-route-vm.mjs';
import { loadRoute } from './helpers/route-harness.mjs';

const MIGRATION = new URL(
  '../supabase/migrations/20261017122737_unfulfillable_printful_merch_is_not_for_sale.sql',
  import.meta.url
);

test('unfulfillable Printful merch is taken off sale with the mechanism every sale path filters on', async () => {
  const sql = await readFile(MIGRATION, 'utf8');
  // is_active = false, not provider_pending: provider_pending rows still sell.
  assert.match(sql, /SET is_active = false/);
  assert.doesNotMatch(sql, /'fulfillment_provider',\s*'provider_pending'/);
  // Rows and art are kept, with the reason that lets them come back.
  assert.match(sql, /'sale_paused_reason', 'no_printful_product'/);
  assert.doesNotMatch(sql, /\bDELETE\b/i);
  // Guarded: a mapped row is never taken off sale, the two fulfillable
  // products stay on sale, and exact counts are asserted.
  assert.match(sql, /carry a Printful sync_variant_id/);
  assert.match(sql, /a mapped product went off sale/);
  assert.match(sql, /expected 13 items taken off sale/);
  assert.match(sql, /expected 4 Royal Circuit Tee White variants taken off sale/);
  for (const id of ['hoodie-neural', 'tshirt-gto']) assert.match(sql, new RegExp(`'${id}'`));
});

test('every sale path filters inactive merchandise, so an off-sale row cannot be bought', async () => {
  for (const file of [
    '../pages/api/store/create-checkout-session.js',
    '../pages/api/store/merch-catalog.js',
    '../pages/api/store/purchase-with-diamonds.js',
  ]) {
    const source = await readFile(new URL(file, import.meta.url), 'utf8');
    assert.match(source, /\.eq\('is_active', true\)/, file);
  }
});

test('a required option cannot disappear and leave the parent item for sale', async () => {
  const failures = {};
  const size = { id: 'size-m', item_id: 'tee', stock: 7, is_active: false };
  const client = fakeSupabase({
    tables: {
      merchandise_items: [
        { id: 'tee', is_active: true, has_variants: true, stock: null, price_usd: 39 },
        { id: 'hat', is_active: true, has_variants: false, stock: null, price_usd: 49 },
      ],
      merchandise_item_variants: [size],
    },
    failures,
  });
  const { default: handler } = await loadRoute('pages/api/store/merch-catalog.js', {
    imports: {
      supabaseServerClient: { createClient: () => client },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: {} },
      apiErrorHandler: { reportApiError() {} },
    },
  });
  async function catalog(query = {}) {
    const res = response();
    await handler({ method: 'GET', query }, res);
    return res;
  }

  for (const outage of [false, true]) {
    if (outage) failures.merchandise_item_variants = 'read failed';
    const res = await catalog();
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.variants_available, !outage);
    if (outage) assert.match(res.headers['Cache-Control'], /no-store/);
    const tee = res.body.data.items.find((item) => item.id === 'tee');
    assert.equal(tee.has_variants, true);
    assert.deepEqual(tee.variants, []);
    assert.equal(tee.stock, 0);
    assert.equal(tee.in_stock, false);
    const available = await catalog({ in_stock_only: '1' });
    assert.deepEqual(available.body.data.items.map((item) => item.id), ['hat']);
    assert.equal((await catalog({ strict: '1' })).statusCode, 503);
  }

  delete failures.merchandise_item_variants;
  size.is_active = true;
  const restored = await catalog({ strict: '1', in_stock_only: '1' });
  assert.equal(restored.statusCode, 200);
  const tee = restored.body.data.items.find((item) => item.id === 'tee');
  assert.equal(tee.stock, 7);
  assert.equal(tee.variants[0].id, size.id);
});
