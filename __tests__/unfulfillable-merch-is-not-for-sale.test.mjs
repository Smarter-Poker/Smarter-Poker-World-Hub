import * as signatureMerch from '../src/data/signatureMerch.mjs';
import test from 'node:test';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRouteContext, fakeSupabase, loadModule, response } from './helpers/api-route-vm.mjs';
import * as apiEnvelope from '../src/lib/horses/apiEnvelope.js';
import * as validate from '../src/lib/horses/validate.js';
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

test('only approved identities reach new sales even if retired rows are reactivated', async () => {
  const { isApprovedMerch, approvedMerchById, signatureMerch: designs } = signatureMerch;
  assert.equal(designs.length, 208);
  const hidden = signatureMerch.merchArchive.filter(i => !isApprovedMerch(i.key));
  assert.equal(hidden.length, 17);
  for (const item of hidden) {
    assert.match(item.name + ' ' + item.description, /Sand|Green|Forest|Harbor Blue|Team Purple|Natural/);
    assert.equal(approvedMerchById(item.key), undefined);
    assert.equal(signatureMerch.isVisibleCartLine({ catalogId: item.key }), false);
  }
  for (const item of designs) {
    assert.equal(isApprovedMerch(item.key), true);
    assert.equal(approvedMerchById(item.key), item);
  }
  const unapprovedWarmups = Array.from({ length: 10 }, (_, i) => 'warmup-' + String(i + 9).padStart(2, '0'));
  for (const id of [...unapprovedWarmups, 'duffel-07', 'laptop-07', 'tshirt-gto', 'hoodie-neural', 'hat-diamond', 'unreviewed', '__proto__', null]) {
    assert.equal(isApprovedMerch(id), false);
    assert.equal(approvedMerchById(id), undefined);
  }
  const route = (name) => readFile(new URL('../pages/api/store/' + name + '.js', import.meta.url), 'utf8');
  assert.match(await route('create-checkout-session'), /if \(!isApprovedMerch\(item\?\.id\)\) \{\s*throw new CheckoutInputError\('ITEM_NOT_FOUND'/);
  assert.match(await route('purchase-with-diamonds'), /!requestedIds\.every\(isApprovedMerch\)\) \{\s*return res.status\(400\)/);
});

test('a mixed Stripe cart with a retired product is refused before reservation or billing', async () => {
  const source = await readFile(new URL('../pages/api/store/create-checkout-session.js', import.meta.url), 'utf8');
  const checkout = source.slice(source.indexOf('async function prepareCheckout('), source.indexOf('function isMissingStripeCheckout('));
  const inputError = source.slice(source.indexOf('class CheckoutInputError '), source.indexOf('function isConcurrentStripeReplay('));
  const prepare = runInNewContext([inputError, checkout, 'prepareCheckout'].join('\n'), {
    isApprovedMerch: signatureMerch.isApprovedMerch,
    getSupabase() { assert.fail('unapproved line reached the database'); },
  });
  const approved = { id: 'polo-onyx-white', name: 'Polo', quantity: 1 };
  for (const id of ['tshirt-gto', 'hoodie-neural', 'hat-diamond', 'unreviewed']) {
    await assert.rejects(prepare('merchandise', [approved, { ...approved, id }]), { code: 'ITEM_NOT_FOUND' });
  }
});

test('cart contents and badge agree after retirement without modifying order records', () => {
  const { isVisibleCartLine, visibleCartCount } = signatureMerch;
  assert.equal(isVisibleCartLine({ catalogId: 'graphic-tee-r01', variantLabel: 'Classic - Mint / M' }), false);
  assert.equal(isVisibleCartLine({ catalogId: 'graphic-tee-r01', variantLabel: 'Classic - Navy / M' }), true);
  const items = [
    { id: 'hoodie-neural::large', quantity: 3 },
    { id: 'legacy', catalogId: 'tshirt-gto', quantity: 1 },
    { id: 'signature-tee-black-white::small', quantity: 2 },
    { id: 'opaque', catalogId: 'polo-onyx-white', quantity: 2 },
    { type: 'diamonds', quantity: 1 },
    { type: 'vip', quantity: 1 },
  ];
  assert.deepEqual(items.filter(isVisibleCartLine), items.slice(2));
  assert.equal(visibleCartCount({ items }), 6);
  assert.equal(items.length, 6);
});

test('a required option cannot disappear and leave the parent item for sale', async () => {
  const failures = {};
  const size = { id: 'size-m', item_id: 'signature-tee-black-white', stock: 7, is_active: false };
  const client = fakeSupabase({
    tables: {
      merchandise_items: [
        ...['hoodie-neural', 'tshirt-gto', 'unreviewed'].map((id) => ({
          id, is_active: true, has_variants: false, stock: 5, price_usd: 29,
        })),
        { id: 'signature-tee-black-white', is_active: true, has_variants: true, stock: null, price_usd: 39 },
        { id: 'spade-black-sapphire', is_active: true, has_variants: false, stock: null, price_usd: 49 },
      ],
      merchandise_item_variants: [size],
    },
    failures,
  });
  const { default: handler } = await loadRoute('pages/api/store/merch-catalog.js', {
    imports: {
      signatureMerch,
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
    assert.equal(res.body.data.items.length, 2);
    assert.equal(res.body.data.variants_available, !outage);
    if (outage) assert.match(res.headers['Cache-Control'], /no-store/);
    const tee = res.body.data.items.find((item) => item.id === 'signature-tee-black-white');
    assert.equal(tee.has_variants, true);
    assert.deepEqual(tee.variants, []);
    assert.equal(tee.stock, 0);
    assert.equal(tee.in_stock, false);
    const available = await catalog({ in_stock_only: '1' });
    assert.deepEqual(available.body.data.items.map((item) => item.id), ['spade-black-sapphire']);
    assert.equal((await catalog({ strict: '1' })).statusCode, 503);
  }

  delete failures.merchandise_item_variants;
  size.is_active = true;
  const restored = await catalog({ strict: '1', in_stock_only: '1' });
  assert.equal(restored.statusCode, 200);
  const tee = restored.body.data.items.find((item) => item.id === 'signature-tee-black-white');
  assert.equal(tee.stock, 7);
  assert.equal(tee.variants[0].id, size.id);
});

// Checkout reads has_variants=false as "sold without a choice" and with no stock limit.
// Staff set the stock of one size before putting it on sale, and the product stopped
// asking for a size (found 2026-12-28, before any product was put back on sale).
test('a product whose sizes are all off sale still needs a size', async () => {
  const SIZE = '99999999-9999-4999-8999-999999999999';
  const context = createRouteContext({ console, require: createRequire(new URL('../pages/api/horses/merch-catalog-admin.js', import.meta.url)) });
  const route = await loadModule('pages/api/horses/merch-catalog-admin.js', {
    operatorRoute: { withOperatorRoute: (_spec, handler) => handler },
    permissions: { PERMISSIONS: { CONSOLE_READ: 'r', CATALOG_WRITE: 'w' } },
    apiEnvelope: { ...apiEnvelope },
    operatorAudit: { auditOperatorAction: async () => ({ ok: true }) },
    dbErrors: { mapDbError: (error) => error },
    validate: { ...validate },
  }, context);
  for (const [method, change] of [['PATCH', { stock: 50 }], ['DELETE', {}]]) {
    const db = fakeSupabase({
      tables: {
        merchandise_items: [{ id: 'signature-hoodie', has_variants: true, is_active: false, metadata: { fulfillment_provider: 'printful', sync_variant_id: 123 } }],
        merchandise_item_variants: [{ id: SIZE, item_id: 'signature-hoodie', is_active: false, stock: 0, metadata: {} }],
      },
    });
    const catalog = await route.namespace.handle({ method: 'GET', db, res: response() });
    assert.equal(catalog.items[0].fulfillment_mapped, false);
    assert.equal(catalog.items[0].fulfillment_ready, false);
    const answer = await route.namespace.handle({
      req: {}, res: {}, op: {}, db, method, body: { entity: 'variant', id: SIZE, ...change },
    });
    assert.deepEqual([answer.hasVariantsSynced, answer.hasVariants], [true, true], method);
    assert.equal(db.tables.merchandise_items[0].has_variants, true, method);
  }
});

test('all approved products fit the public read even with retired products sorted first', async () => {
  const rows = signatureMerch.signatureMerch.map(i => ({ id: i.key, is_active: true, has_variants: false, price_usd: i.launchUsd }));
  const client = fakeSupabase({ tables: {
    merchandise_items: [{ id: 'retired', is_active: true }, ...rows],
    merchandise_item_variants: [],
  } });
  const { default: handler } = await loadRoute('pages/api/store/merch-catalog.js', {
    imports: {
      signatureMerch,
      supabaseServerClient: { createClient: () => client },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: {} },
      apiErrorHandler: { reportApiError() {} },
    },
  });
  for (const strict of ['0', '1']) {
    const res = response();
    await handler({ method: 'GET', query: { strict } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.items.length, rows.length);
    assert.ok(res.body.data.items.every(i => signatureMerch.isApprovedMerch(i.id)));
  }
});

test('Printful reconciliation reads only pinned products, preserves operator settings and is idempotent', async () => {
  const localRequire = createRequire(new URL('../pages/api/horses/merch-catalog-admin.js', import.meta.url));
  const variant = { item_id: 'graphic-tee-r01', sku: 'PF-0123456789', size: 'S', color: 'Classic - Navy',
    price_usd: 39, stock: 0, is_active: false, metadata: { external_variant_id: '0123456789', printful_product_id: 123 } };
  let audits = 0;
  const context = createRouteContext({ console, require: path => path.endsWith('/printfulStatus')
    ? { readGarmentOptions: async () => [variant] } : localRequire(path) });
  const route = await loadModule('pages/api/horses/merch-catalog-admin.js', {
    operatorRoute: { withOperatorRoute: (_spec, handler) => handler },
    permissions: { PERMISSIONS: { CONSOLE_READ: 'r', CATALOG_WRITE: 'w' } },
    apiEnvelope: { ...apiEnvelope }, operatorAudit: { auditOperatorAction: async () => { audits++; } },
    dbErrors: { mapDbError: error => error }, validate: { ...validate },
  }, context);
  const item = { id: variant.item_id, is_active: false, metadata: { printful_product_ids: { Midnight: 123 } } };
  const db = fakeSupabase({ tables: { merchandise_items: [item], merchandise_item_variants: [] } });
  const run = (groups = ['Midnight']) => route.namespace.handle({ method: 'POST', db, req: {}, op: {},
    body: { entity: 'printful_options', item_id: item.id, groups } });
  await assert.rejects(run(['unknown']), /linked/);
  assert.equal((await run()).inserted, 1);
  assert.equal((await run()).inserted, 0);
  assert.equal(audits, 1);
  assert.equal(db.tables.merchandise_item_variants.length, 1);
  assert.equal(db.tables.merchandise_item_variants[0].is_active, false);
  db.tables.merchandise_item_variants[0].size = 'XL';
  await assert.rejects(run(), /conflicting/);
  item.is_active = true;
  await assert.rejects(run(), /inactive/);
  assert.equal(audits, 1);
});

test('public catalog excludes hidden garments and unlisted swatches before counting stock', async () => {
  const id = 'graphic-tee-r01';
  const client = fakeSupabase({ tables: {
    merchandise_items: [id, 'warmup-07'].map(id => ({ id, is_active: true, has_variants: true, price_usd: 39 })),
    merchandise_item_variants: ['Classic - Black', 'Classic - Mint', 'Dry Fit - Safety Orange'].map((color, i) =>
      ({ id: 'sku-' + i, item_id: id, is_active: true, color, price_usd: 39, stock: i ? 20 : 1 })),
  } });
  const { default: handler } = await loadRoute('pages/api/store/merch-catalog.js', { imports: {
    signatureMerch, supabaseServerClient: { createClient: () => client },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: {} }, apiErrorHandler: { reportApiError() {} },
  } });
  const res = response();
  await handler({ method: 'GET', query: {} }, res);
  assert.equal(res.body.data.items.length, 1);
  const [item] = res.body.data.items;
  assert.equal(item.variants.length, 1);
  assert.equal(item.variants[0].color, 'Classic - Black');
  assert.equal(item.stock, 1);
});

test('direct product pages filter colors before checking stock even with an active retired shade', async () => {
  const source = await readFile(new URL('../pages/hub/merch-store/[productId].js', import.meta.url), 'utf8');
  const bindings = source.match(/import \{ ([^}]+) \} from '[^']+signatureMerch\.mjs'/)[1].split(', ');
  const id = 'graphic-tee-r01';
  const item = { id, has_variants: true, price_usd: 39 };
  const rows = [{ color: 'Classic - Navy', stock: 0 }, { color: 'Classic - Mint', stock: 4 }];
  const catalogProduct = runInNewContext(source.slice(source.indexOf('async function catalogProduct('),
    source.indexOf('async function boundedCatalogProduct(')) + '\ncatalogProduct', {
    ...Object.fromEntries(bindings.map(name => [name, signatureMerch[name]])),
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'test' } },
    serviceRoleKeyOrNull: () => 'test',
    createServerClient: () => ({ from: () => ({
      select() { return this; }, eq() { return this; }, order() { return this; },
      abortSignal() { return this; }, maybeSingle() { return { data: item }; }, data: rows,
    }) }),
    resolveReviewedMerchArt: () => ({}), publicGallery: () => [],
  });
  const result = await catalogProduct(id);
  assert.equal(result.variants.length, 1);
  assert.equal(result.variants[0].color, 'Classic - Navy');
  assert.equal(result.inStock, false);
});

test('both storefront reads retain late sizes after full pages of hidden colors and reject repeated IDs', async () => {
  const id = 'graphic-tee-r01';
  const variants = Array.from({ length: 1500 }, (_, i) => ({
    id: String(i).padStart(5, '0'), item_id: id, is_active: true, stock: 1,
    color: i === 1499 ? 'Dry Fit - Graphite' : 'Classic - Mint',
  }));
  const client = fakeSupabase({ tables: {
    merchandise_items: [{ id, is_active: true, has_variants: true, price_usd: 39 }],
    merchandise_item_variants: variants,
  } });
  const { default: handler } = await loadRoute('pages/api/store/merch-catalog.js', { imports: {
    signatureMerch, supabaseServerClient: { createClient: () => client },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: {} }, apiErrorHandler: { reportApiError() {} },
  } });
  for (const strict of ['0', '1']) {
    const res = response();
    await handler({ method: 'GET', query: { strict } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.items[0].variants[0].id, '01499');
    assert.equal(res.body.data.items[0].stock, 1);
  }
  variants.push({ ...variants.at(-1) });
  const res = response();
  await handler({ method: 'GET', query: {} }, res);
  assert.equal(res.statusCode, 503);
});
