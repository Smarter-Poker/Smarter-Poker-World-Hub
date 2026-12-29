const { createHash, timingSafeEqual } = require('node:crypto');

const PRINTFUL_API_BASE = 'https://api.printful.com';
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_SYNC_PRODUCTS = 500;

/**
 * READ-ONLY PRINTFUL STATUS (2026-10-17).
 *
 * The four Printful variables in Vercel are write-only ("sensitive"), so no
 * operator and no agent can read the API token to ask Printful what the store
 * holds. This module runs inside the deployment that does hold it and answers
 * two questions, without ever returning a secret:
 *
 *   1. Is the v2 webhook configured, to which URL, for which events, and does
 *      the signing secret Printful holds equal PRINTFUL_WEBHOOK_SECRET? The
 *      webhook's public key is returned because it is not a secret: Printful
 *      sends it in the x-pf-webhook-public-key header of every delivery.
 *   2. Which sync products and sync variants exist in the store, so catalog
 *      rows can be mapped to real sync_variant_ids by name, size and colour.
 *
 * It never writes to Printful, never places or confirms an order.
 */
function clean(value, max = 4096) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text.slice(0, max) : null;
}

function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ha = createHash('sha256').update(a.trim().toLowerCase()).digest();
  const hb = createHash('sha256').update(b.trim().toLowerCase()).digest();
  return timingSafeEqual(ha, hb);
}

async function printfulGet(path, { token, storeId, fetchImpl, apiBase }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const headers = { Authorization: `Bearer ${token}` };
  if (storeId) {
    headers['X-PF-Store-Id'] = storeId;
  }
  try {
    const response = await fetchImpl(`${apiBase}${path}`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, payload };
  } catch (error) {
    return { ok: false, status: error?.name === 'AbortError' ? 504 : 502, payload: null };
  } finally {
    clearTimeout(timer);
  }
}

function webhookFrom(payload) {
  const data = payload?.data ?? payload?.result ?? null;
  if (!data || typeof data !== 'object') return null;
  const events = Array.isArray(data.events)
    ? data.events.map((e) => clean(e?.type ?? e, 80)).filter(Boolean)
    : Array.isArray(data.types)
      ? data.types.map((t) => clean(t, 80)).filter(Boolean)
      : [];
  return {
    url: clean(data.default_url ?? data.url, 2048),
    events,
    expiresAt: clean(data.expires_at, 64),
    publicKey: clean(data.public_key, 512),
    secretKey: clean(data.secret_key, 512),
  };
}

async function readPrintfulStatus({
  env = process.env,
  fetchImpl = globalThis.fetch,
  apiBase = PRINTFUL_API_BASE,
} = {}) {
  const token = clean(env.PRINTFUL_API_TOKEN);
  const storeId = clean(env.PRINTFUL_STORE_ID, 64);
  const result = {
    tokenConfigured: Boolean(token),
    storeConfigured: Boolean(storeId),
    webhook: null,
    syncProducts: [],
    errors: [],
  };
  if (!token) {
    result.errors.push('PRINTFUL_API_TOKEN is not configured');
    return result;
  }
  const ctx = { token, storeId, fetchImpl, apiBase: String(apiBase).replace(/\/$/, '') };

  const hook = await printfulGet('/v2/webhooks', ctx);
  if (hook.ok) {
    const parsed = webhookFrom(hook.payload);
    result.webhook = parsed
      ? {
          configured: Boolean(parsed.url),
          url: parsed.url,
          events: parsed.events,
          expiresAt: parsed.expiresAt,
          publicKey: parsed.publicKey,
          secretMatchesEnv: parsed.secretKey
            ? sameSecret(parsed.secretKey, clean(env.PRINTFUL_WEBHOOK_SECRET) || '')
            : null,
          envPublicKeyMatches: parsed.publicKey
            ? clean(env.PRINTFUL_WEBHOOK_PUBLIC_KEY, 512) === parsed.publicKey
            : null,
        }
      : { configured: false };
  } else {
    result.errors.push(`Webhook configuration read failed (${hook.status})`);
  }

  // What this token can reach: the store-info endpoint the readiness probe
  // used to call, and the orders endpoint fulfillment actually uses. Status
  // codes only; an order list's body never leaves this function.
  result.probes = {};
  for (const path of ['/store', '/orders?limit=1']) {
    const probe = await printfulGet(path, ctx);
    result.probes[path] = {
      ok: probe.ok,
      status: probe.status,
      reason: probe.ok ? null : clean(probe.payload?.error?.message ?? probe.payload?.result, 160),
    };
  }

  for (let offset = 0; offset < MAX_SYNC_PRODUCTS; offset += 100) {
    const page = await printfulGet(`/store/products?limit=100&offset=${offset}`, ctx);
    if (!page.ok) {
      result.errors.push(`Sync product list read failed (${page.status})`);
      break;
    }
    const rows = Array.isArray(page.payload?.result) ? page.payload.result : [];
    for (const row of rows) {
      const detail = await printfulGet(`/store/products/${encodeURIComponent(row.id)}`, ctx);
      const variants =
        detail.ok && Array.isArray(detail.payload?.result?.sync_variants)
          ? detail.payload.result.sync_variants.map((v) => ({
              syncVariantId: v.id,
              catalogVariantId: v.variant_id ?? v.product?.variant_id ?? null,
              name: clean(v.name, 255),
              size: clean(v.size, 40),
              color: clean(v.color, 60),
              sku: clean(v.sku, 64),
              externalId: clean(v.external_id, 64),
              synced: v.synced !== false,
            }))
          : [];
      if (!detail.ok) result.errors.push(`Sync product ${row.id} read failed (${detail.status})`);
      result.syncProducts.push({
        syncProductId: row.id,
        name: clean(row.name, 255),
        externalId: clean(row.external_id, 64),
        variantCount: Number(row.variants) || variants.length,
        variants,
      });
    }
    if (rows.length < 100) break;
  }
  return result;
}

module.exports = { readPrintfulStatus, PRINTFUL_API_BASE };

// Only accept the store and product pinned in the approved catalog. Never send
// a caller-supplied URL, price, design or size to the fulfillment provider.
async function readGarmentOptions(item, group, env = process.env, fetchImpl = globalThis.fetch) {
  const info = item.metadata || {};
  const product = info.printful_product_ids?.[group];
  const token = clean(env.PRINTFUL_API_TOKEN);
  // Use the same whitespace normalization as the fulfillment client.
  if (!token) throw new Error('Printful access missing');
  if (env.PRINTFUL_STORE_ID && clean(env.PRINTFUL_STORE_ID, 64) !== '18845008') {
    throw new Error('Unverified Printful store configuration');
  }
  if (String(info.printful_store_id) !== '18845008' ||
      !Number.isSafeInteger(product) || product <= 0 || info.fulfillment_provider !== 'printful' ||
      !/^graphic-(tee|pullover|full-zip)-[a-z]\d{2}$/.test(item.id) || !item.has_variants) {
    throw new Error('Unverified Printful product reference');
  }
  const result = await printfulGet('/store/products/' + product, {
    token, storeId: '18845008', fetchImpl, apiBase: PRINTFUL_API_BASE,
  });
  if (!result.ok) throw new Error('Printful read failed ' + result.status);
  const { sync_product: parent, sync_variants: options } = result.payload?.result || {};
  if (Number(parent?.id) !== product || !Array.isArray(options) ||
      !options.length || options.length > 100 || Number(parent.variants) !== options.length) {
    throw new Error('Incomplete Printful product');
  }
  const fit = group.startsWith('performance') ? 'Dry Fit' : group.startsWith('oversized') ? 'Oversized'
    : ['full-zip', 'pullover', 'original'].includes(group) ? '' : 'Classic';
  const ids = new Set();
  const sizes = new Set();
  return options.map(option => {
    const parts = String(option.name || '').split(' / ');
    // A custom title can omit the size. The underlying catalog garment carries it.
    const catalog = String(option.product?.name || '').match(/\(([^()]+) \/ ([^()]+)\)$/);
    const size = String(option.size || (parts.length > 1 ? parts.at(-1) : catalog?.[2]) || '').trim();
    const color = String(option.color || catalog?.[1] || (parts.length >= 3 ? parts.at(-2) : '') || '').trim();
    const external = String(option.external_id || '');
    const key = color + '/' + size;
    if (Number(option.sync_product_id) !== product || option.synced !== true ||
        option.is_ignored || !/^[0-9a-f]{10,24}$/.test(external) ||
        !/^(XS|S|M|L|XL|[2-5]XL)$/.test(size) || !color || color.length > 60 ||
        option.currency !== 'USD' || Number(option.retail_price) !== Number(item.price_usd) ||
        ids.has(external) || sizes.has(key)) throw new Error('Conflicting Printful option');
    ids.add(external);
    sizes.add(key);
    return {
      item_id: item.id, sku: 'PF-' + external.toUpperCase(), size,
      color: fit ? fit + ' - ' + color : color,
      price_usd: Number(item.price_usd), price_diamonds: Number(item.price_diamonds),
      stock: 0, is_active: false,
      sort_order: ['XS','S','M','L','XL','2XL','3XL','4XL','5XL'].indexOf(size) + 1,
      metadata: { fulfillment_provider: 'printful', fulfillment_status: 'mapped',
        external_variant_id: external, printful_product_id: product,
        printful_store_id: 18845008, fit, printful_color: color },
    };
  });
}

module.exports.readGarmentOptions = readGarmentOptions;
