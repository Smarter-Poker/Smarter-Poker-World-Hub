/**
 * MERCHANDISE CATALOG ADMIN
 *   GET    - the whole catalog, shaped with Printful mapping state
 *   POST   - create an item or a variant
 *   PATCH  - update an item or a variant
 *   DELETE - archive (is_active = false); nothing here ever hard-deletes
 *
 * Built on withOperatorRoute. Every validation, every Printful mapping rule and
 * every zero-row check below is unchanged; what moved is the auth preamble, the
 * rate limit, the response envelope and the audit shape.
 *
 * A variant id is validated with the shared uuid() helper, which accepts every
 * RFC 4122 layout. The regex that used to live here only accepted v1 to v5, so
 * a v7 variant id was rejected with a 400 that named no real problem.
 */
import { withOperatorRoute } from '../../../src/lib/horses/operatorRoute.js';
import { PERMISSIONS } from '../../../src/lib/horses/permissions.js';
import { ApiError } from '../../../src/lib/horses/apiEnvelope.js';
import { auditOperatorAction } from '../../../src/lib/horses/operatorAudit.js';
import { mapDbError } from '../../../src/lib/horses/dbErrors.js';
import { uuid } from '../../../src/lib/horses/validate.js';
const { isPrintfulReady, resolvePrintfulMapping } = require('../../../src/lib/store/printfulFulfillment');

const CATEGORIES = ['apparel', 'headwear', 'eyewear', 'tabletop', 'accessories', 'lifestyle'];
const PROVIDERS = ['printful', 'provider_pending', 'manual'];
const FULFILLMENT_STATUSES = ['mapping_required', 'mapped', 'provider_required', 'paused', 'disabled'];
const ITEM_ID_RE = /^[a-z0-9][a-z0-9-]{2,63}$/;
const SKU_RE = /^[A-Z0-9][A-Z0-9-]{2,63}$/;

/** A 400 the operator can act on. Extends ApiError so the wrapper keeps its
 *  status and its message instead of scrubbing it as an unknown throw. */
class CatalogInputError extends ApiError {
  constructor(message) {
    super(400, message, 'invalid_catalog_input');
    this.name = 'CatalogInputError';
  }
}

/**
 * Turn the Postgres error codes this table actually produces into operator-safe
 * 400s. An unmapped error used to be re-thrown raw and reach the shared
 * scrubber, whose heuristic list does not match, for example, `value too long
 * for type character varying(64)` - so that text was echoed to the browser
 * verbatim. Anything not named here now goes through mapDbError (addendum
 * item 17): the database sentence is logged, and the operator gets a status
 * that describes the failure with a request id to find it by.
 */
function catalogWriteError(error) {
  if (error?.code === '22001') {
    return new CatalogInputError('One Of Those Values Is Too Long For Its Column');
  }
  if (error?.code === '23514') {
    return new CatalogInputError('One Of Those Values Is Outside What This Catalog Allows');
  }
  if (error?.code === '22P02' || error?.code === '22003') {
    return new CatalogInputError('One Of Those Values Is Not A Number This Column Accepts');
  }
  return mapDbError(error, 'That Catalog Record');
}

function cleanString(value, maxLength, { required = false } = {}) {
  if (value === undefined) return undefined;
  if (value === null) return required ? undefined : null;
  const cleaned = String(value).trim().replace(/[\u0000-\u001f\u007f]/g, ' ');
  if (required && !cleaned) return undefined;
  return cleaned ? cleaned.slice(0, maxLength) : null;
}

function finiteNumber(value, min, max, { integer = false, nullable = false } = {}) {
  if (value === undefined) return undefined;
  if (nullable && (value === null || value === '')) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return undefined;
  return integer ? Math.round(parsed) : Math.round(parsed * 100) / 100;
}

function validImageUrl(value) {
  if (value === undefined) return undefined;
  const cleaned = cleanString(value, 500);
  if (cleaned === null) return null;
  if (cleaned.startsWith('/images/merch/') || cleaned.startsWith('/merch/')) return cleaned;
  try {
    const url = new URL(cleaned);
    return url.protocol === 'https:' ? url.toString().slice(0, 500) : undefined;
  } catch {
    return undefined;
  }
}

function metadataPatch(input = {}) {
  const patch = {};
  if (typeof input.made_to_order === 'boolean') patch.made_to_order = input.made_to_order;

  if (input.fulfillment_provider !== undefined) {
    if (input.fulfillment_provider === null || input.fulfillment_provider === '') patch.fulfillment_provider = null;
    else if (PROVIDERS.includes(input.fulfillment_provider)) patch.fulfillment_provider = input.fulfillment_provider;
  }

  if (input.fulfillment_status !== undefined) {
    if (input.fulfillment_status === null || input.fulfillment_status === '') patch.fulfillment_status = null;
    else if (FULFILLMENT_STATUSES.includes(input.fulfillment_status)) patch.fulfillment_status = input.fulfillment_status;
  }

  for (const field of ['design_collection', 'product_type']) {
    const value = cleanString(input[field], 100);
    if (value !== undefined) patch[field] = value;
  }

  if (input.sync_variant_id !== undefined) {
    if (input.sync_variant_id === null || input.sync_variant_id === '') patch.sync_variant_id = null;
    else {
      const id = finiteNumber(input.sync_variant_id, 1, Number.MAX_SAFE_INTEGER, { integer: true });
      if (id !== undefined) patch.sync_variant_id = id;
    }
  }

  if (input.external_variant_id !== undefined) {
    patch.external_variant_id = cleanString(input.external_variant_id, 64);
  }

  return patch;
}

function mergeMetadata(current, input) {
  const next = { ...(current && typeof current === 'object' ? current : {}), ...metadataPatch(input) };
  for (const key of ['fulfillment_provider', 'fulfillment_status', 'design_collection', 'product_type', 'sync_variant_id', 'external_variant_id']) {
    if (next[key] === null) delete next[key];
  }
  const mapping = resolvePrintfulMapping(next, next);
  if (next.fulfillment_provider === 'printful') {
    next.fulfillment_status = mapping ? 'mapped' : 'mapping_required';
    next.made_to_order = true;
  }
  return next;
}

function itemPayload(body, { creating = false } = {}) {
  const payload = {};
  if (creating) {
    const id = cleanString(body.id, 64, { required: true });
    if (!id || !ITEM_ID_RE.test(id)) throw new CatalogInputError('Product ID must be a 3-64 character lowercase slug');
    payload.id = id;
  }

  const name = cleanString(body.name, 120, { required: creating });
  if (creating && !name) throw new CatalogInputError('Product Name is required');
  if (name !== undefined) payload.name = name;

  const description = cleanString(body.description, 500);
  if (description !== undefined) payload.description = description;

  if (body.category !== undefined) {
    if (!CATEGORIES.includes(body.category)) throw new CatalogInputError('Invalid merchandise category');
    payload.category = body.category;
  } else if (creating) payload.category = 'accessories';

  if (body.image_url !== undefined) {
    const imageUrl = validImageUrl(body.image_url);
    if (imageUrl === undefined) throw new CatalogInputError('Image URL must be HTTPS or a merchandise asset path');
    payload.image_url = imageUrl;
  }

  if (body.price_usd !== undefined || creating) {
    const priceUsd = finiteNumber(body.price_usd, 0.01, 2000);
    if (priceUsd === undefined) throw new CatalogInputError('USD Price must be between $0.01 and $2,000');
    payload.price_usd = priceUsd;
  }

  if (body.price_diamonds !== undefined) {
    const diamonds = finiteNumber(body.price_diamonds, 1, 200000, { integer: true, nullable: true });
    if (diamonds === undefined) throw new CatalogInputError('Diamond Price must be between 1 and 200,000');
    payload.price_diamonds = diamonds;
  } else if (creating) payload.price_diamonds = Math.ceil(payload.price_usd * 100);

  if (body.sort_order !== undefined) {
    const sortOrder = finiteNumber(body.sort_order, -100000, 100000, { integer: true });
    if (sortOrder === undefined) throw new CatalogInputError('Sort Order is invalid');
    payload.sort_order = sortOrder;
  } else if (creating) payload.sort_order = 0;

  if (body.stock !== undefined) {
    const stock = finiteNumber(body.stock, 0, 1000000, { integer: true, nullable: true });
    if (stock === undefined) throw new CatalogInputError('Stock must be blank or a whole number between 0 and 1,000,000');
    payload.stock = stock;
  }

  for (const field of ['is_active', 'has_variants']) {
    if (typeof body[field] === 'boolean') payload[field] = body[field];
  }

  return payload;
}

function variantPayload(body, { creating = false } = {}) {
  const payload = {};
  if (creating) {
    const itemId = cleanString(body.item_id, 64, { required: true });
    const sku = cleanString(body.sku, 64, { required: true })?.toUpperCase();
    if (!itemId || !ITEM_ID_RE.test(itemId)) throw new CatalogInputError('A valid Product ID is required');
    if (!sku || !SKU_RE.test(sku)) throw new CatalogInputError('SKU must use uppercase letters, digits, and dashes');
    payload.item_id = itemId;
    payload.sku = sku;
  } else if (body.sku !== undefined) {
    const sku = cleanString(body.sku, 64, { required: true })?.toUpperCase();
    if (!sku || !SKU_RE.test(sku)) throw new CatalogInputError('SKU must use uppercase letters, digits, and dashes');
    payload.sku = sku;
  }

  for (const field of ['size', 'color']) {
    const value = cleanString(body[field], 50);
    if (value !== undefined) payload[field] = value;
  }

  for (const [field, min, max, options] of [
    ['price_usd', 0.01, 2000, { nullable: true }],
    ['price_diamonds', 1, 200000, { integer: true, nullable: true }],
    ['stock', 0, 1000000, { integer: true }],
    ['sort_order', -100000, 100000, { integer: true }],
  ]) {
    if (body[field] !== undefined || (creating && field === 'stock')) {
      const value = finiteNumber(body[field] ?? 0, min, max, options);
      if (value === undefined) throw new CatalogInputError(`${field.replaceAll('_', ' ')} is invalid`);
      payload[field] = value;
    }
  }
  if (typeof body.is_active === 'boolean') payload.is_active = body.is_active;
  return payload;
}

async function reconcileGarment(db, req, op, body) {
  const { readGarmentOptions } = require('../../../src/lib/store/printfulStatus');
  const { item_id: id, groups } = body;
  if (typeof id !== 'string' || !/^graphic-(tee|pullover|full-zip)-[a-z]\d{2}$/.test(id) ||
      !Array.isArray(groups) || !groups.length || groups.length > 4 ||
      new Set(groups).size !== groups.length) throw new CatalogInputError('Invalid garment selection');
  const { data: item, error } = await db.from('merchandise_items').select('*').eq('id', id).maybeSingle();
  if (error) throw catalogWriteError(error);
  const refs = item?.metadata?.printful_product_ids;
  if (!item || item.is_active || !refs || !groups.every(g => typeof g === 'string' && Object.hasOwn(refs, g))) {
    throw new CatalogInputError('Select a linked, inactive garment');
  }
  let expected;
  try {
    expected = (await Promise.all(groups.map(group => readGarmentOptions(item, group)))).flat();
  } catch (e) {
    const reason = /^(Printful read failed \d+|Conflicting Printful option|Incomplete Printful product|Printful access missing|Unverified Printful store configuration|Unverified Printful product reference)$/.test(e.message)
      ? e.message : 'Printful unavailable';
    throw new CatalogInputError(reason + ' for ' + id);
  }
  const read = async () => {
    const result = await db.from('merchandise_item_variants').select('*').eq('item_id', id).limit(901);
    if (result.error) throw catalogWriteError(result.error);
    if (!result.data || result.data.length > 900) throw new CatalogInputError('Check garment option count');
    return result.data;
  };
  const missing = saved => expected.filter(option => {
    const found = saved.find(v => v.sku === option.sku || (v.color === option.color && v.size === option.size));
    if (!found) return true;
    if (found.size !== option.size || found.color !== option.color ||
        Number(found.price_usd) !== option.price_usd ||
        resolvePrintfulMapping(null, found.metadata)?.external_variant_id !== option.metadata.external_variant_id ||
        found.metadata.printful_product_id !== option.metadata.printful_product_id) {
      throw new CatalogInputError('Review conflicting option for ' + id);
    }
    return false;
  });
  const additions = missing(await read());
  if (additions.length) {
    const inserted = await db.from('merchandise_item_variants').insert(additions);
    if (inserted.error) throw catalogWriteError(inserted.error);
    await auditOperatorAction(op, req, {
      action: 'merchandise.variants_linked', targetType: 'merchandise_item', targetId: id,
      details: { groups, count: additions.length, active: false },
    });
    if (missing(await read()).length) throw new CatalogInputError('Incomplete readback for ' + id);
  }
  return { verified: expected.length, inserted: additions.length };
}

const PRINTFUL_BATCH_MAX_TASKS = 4;
const PRINTFUL_BATCH_MAX_GROUPS = 8;

async function reconcileGarmentBatch(db, req, op, tasks) {
  if (!Array.isArray(tasks) || tasks.length < 1 || tasks.length > PRINTFUL_BATCH_MAX_TASKS) {
    throw new CatalogInputError('Printful option batch requires 1 to 4 garment tasks');
  }
  let totalGroups = 0;
  for (const task of tasks) {
    if (!task || typeof task !== 'object' || typeof task.item_id !== 'string' || !Array.isArray(task.groups) || !task.groups.length || task.groups.length > 4) {
      throw new CatalogInputError('Invalid garment selection in batch');
    }
    totalGroups += task.groups.length;
  }
  if (totalGroups > PRINTFUL_BATCH_MAX_GROUPS) {
    throw new CatalogInputError('Printful option batch allows at most 8 product groups per request');
  }

  const results = [];
  let verified = 0;
  let inserted = 0;
  for (const task of tasks) {
    try {
      const outcome = await reconcileGarment(db, req, op, { item_id: task.item_id, groups: task.groups });
      verified += outcome.verified;
      inserted += outcome.inserted;
      results.push({
        item_id: task.item_id,
        groups: task.groups,
        ok: true,
        verified: outcome.verified,
        inserted: outcome.inserted,
      });
    } catch (err) {
      if (err instanceof CatalogInputError) {
        results.push({
          item_id: task.item_id,
          groups: task.groups,
          ok: false,
          error: err.message,
          verified: 0,
          inserted: 0,
        });
      } else {
        throw err;
      }
    }
  }
  return { results, verified, inserted };
}

async function loadCatalog(supabase, offset) {
  const query = supabase.from('merchandise_item_variants').select('*')
    .order('sort_order').order('sku');
  if (offset) {
    const page = await query.range(offset, offset + 500);
    if (page.error) throw mapDbError(page.error, 'That Catalog Record');
    return { options: page.data.slice(0, 500).map(v => ({ ...v, fulfillment_mapped: Boolean(resolvePrintfulMapping(null, v.metadata)) })), more: page.data.length > 500 };
  }
  const [{ data: items, error: itemError }, { data: variants, error: variantError }] = await Promise.all([
    supabase.from('merchandise_items').select('*').order('sort_order').order('name').limit(500),
    query.limit(501),
  ]);
  if (itemError) throw mapDbError(itemError, 'That Catalog Record');
  if (variantError) throw mapDbError(variantError, 'That Catalog Record');

  const variantsByItem = new Map();
  for (const variant of (variants || []).slice(0, 500)) {
    if (!variantsByItem.has(variant.item_id)) variantsByItem.set(variant.item_id, []);
    const mapping = resolvePrintfulMapping(null, variant.metadata);
    variantsByItem.get(variant.item_id).push({ ...variant, fulfillment_mapped: Boolean(mapping) });
  }
  const ready = isPrintfulReady();
  const shaped = (items || []).map(item => {
    const itemVariants = variantsByItem.get(item.id) || [];
    const metadata = item.metadata && typeof item.metadata === 'object' ? item.metadata : {};
    const activeVariants = itemVariants.filter(variant => variant.is_active);
    const mappedVariants = activeVariants.filter(variant => variant.fulfillment_mapped);
    const itemMapped = Boolean(resolvePrintfulMapping(metadata, null));
    // Product references and parent mappings cannot select a garment size.
    const requiresOption = item.has_variants === true || itemVariants.length > 0;
    const mapped = requiresOption
      ? activeVariants.length > 0 && mappedVariants.length === activeVariants.length
      : itemMapped;
    return {
      ...item,
      metadata,
      variants: itemVariants,
      fulfillment_mapped: mapped,
      fulfillment_ready: Boolean(ready && metadata.fulfillment_provider === 'printful' && mapped),
    };
  });
  return {
    items: shaped,
    more: variants?.length > 500,
    categories: CATEGORIES,
    providers: PROVIDERS,
    fulfillmentStatuses: FULFILLMENT_STATUSES,
    printfulReady: ready,
  };
}

/**
 * Recompute merchandise_items.has_variants from the variant rows, on sale or not.
 *
 * It says the product needs a size or colour, so it may not turn false because
 * every size is off sale: checkout reads false as "sold without a choice", with
 * no stock limit, and would take money for a hoodie with no size (2026-12-28).
 *
 * NEVER THROWS (re-verification M-5). This runs AFTER the primary write has
 * landed and been audited: a variant is already archived, created or updated
 * by the time it is called. It used to throw, and it used to run BEFORE the
 * audit row, so a failed count or item update turned a completed write into a
 * 500 with no record of itself. Now the outcome is returned and the route
 * reports it as `hasVariantsSynced`; the database sentence is logged under
 * the request id and never returned.
 *
 * Returns { synced: boolean, hasVariants: boolean|null, reason: string|null }.
 */
async function syncHasVariants(supabase, itemId, requestId) {
  const tag = `[merch-catalog-admin] ${requestId || ''} has_variants sync for ${itemId}`.replace('  ', ' ');
  const { count, error } = await supabase
    .from('merchandise_item_variants')
    .select('id', { count: 'exact', head: true })
    .eq('item_id', itemId);
  if (error) {
    console.error(`${tag}: variant count failed:`, error.message || error);
    return { synced: false, hasVariants: null, reason: 'variant_count_failed' };
  }
  const hasVariants = Number(count || 0) > 0;
  const { data: updatedItem, error: updateError } = await supabase
    .from('merchandise_items')
    .update({ has_variants: hasVariants })
    .eq('id', itemId)
    .select('id')
    .maybeSingle();
  if (updateError) {
    console.error(`${tag}: item update failed:`, updateError.message || updateError);
    return { synced: false, hasVariants, reason: 'item_update_failed' };
  }
  if (!updatedItem) {
    console.error(`${tag}: item update matched no row`);
    return { synced: false, hasVariants, reason: 'item_not_found' };
  }
  return { synced: true, hasVariants, reason: null };
}

export const spec = {
  name: 'horses.merch-catalog-admin',
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  permission: {
    GET: PERMISSIONS.CONSOLE_READ,
    POST: PERMISSIONS.CATALOG_WRITE,
    PATCH: PERMISSIONS.CATALOG_WRITE,
    DELETE: PERMISSIONS.CATALOG_WRITE,
  },
  limit: { GET: 'read', POST: 'write', PATCH: 'write', DELETE: 'write' },
};

export async function handle({ req, res, op, db, method, body: rawBody }) {
  const supabase = db;

  if (method === 'GET') {
    const offset = Number(req?.query?.offset || 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000 || offset % 500) {
      throw new CatalogInputError('Invalid catalog offset');
    }
    const catalog = await loadCatalog(supabase, offset);
    res.setHeader('Cache-Control', 'no-store');
    return catalog;
  }

  const body = rawBody && typeof rawBody === 'object' ? rawBody : {};
  const entity = body.entity;
  if (method === 'POST' && entity === 'printful_options') {
    if (Array.isArray(body.tasks)) return reconcileGarmentBatch(db, req, op, body.tasks);
    return reconcileGarment(db, req, op, body);
  }
  if (method === 'POST' && entity === 'printful_options_batch') {
    return reconcileGarmentBatch(db, req, op, body.tasks);
  }
  if (!['item', 'variant'].includes(entity)) {
    throw new CatalogInputError('Entity Must Be Item Or Variant');
  }

  if (method === 'POST') {
    if (entity === 'item') {
      const payload = itemPayload(body, { creating: true });
      payload.metadata = mergeMetadata({}, body.metadata || {});
      const { data, error } = await supabase.from('merchandise_items').insert(payload).select().maybeSingle();
      if (error) {
        if (error.code === '23505') throw new ApiError(409, 'That Product ID Already Exists', 'duplicate_item_id');
        throw catalogWriteError(error);
      }
      if (!data) throw new ApiError(500, 'Product Creation Could Not Be Verified', 'create_unverified');
      await auditOperatorAction(op, req, {
        action: 'merchandise.item_created',
        targetType: 'merchandise_item',
        targetId: data.id,
        after: data,
      });
      return { item: data };
    }

    const payload = variantPayload(body, { creating: true });
    payload.metadata = mergeMetadata({}, body.metadata || {});
    const { data, error } = await supabase.from('merchandise_item_variants').insert(payload).select().maybeSingle();
    if (error) {
      if (error.code === '23505') throw new ApiError(409, 'That SKU Already Exists', 'duplicate_sku');
      if (error.code === '23503') throw new ApiError(404, 'Product Not Found', 'item_not_found');
      throw catalogWriteError(error);
    }
    if (!data) throw new ApiError(500, 'Variant Creation Could Not Be Verified', 'create_unverified');
    // The audit row is filed for the write that LANDED, before anything
    // derived from it runs (re-verification M-5).
    await auditOperatorAction(op, req, {
      action: 'merchandise.variant_created',
      targetType: 'merchandise_variant',
      targetId: data.id,
      details: { item_id: data.item_id, sku: data.sku },
      after: data,
    });
    const sync = await syncHasVariants(supabase, data.item_id, op?.requestId);
    return { variant: data, hasVariantsSynced: sync.synced, hasVariants: sync.hasVariants };
  }

  const rawId = cleanString(body.id, 64, { required: true });
  // uuid() accepts every RFC 4122 layout, v7 included. The old inline regex
  // only matched v1 to v5, so a v7 variant id 400'd for no real reason.
  const id = entity === 'item' ? (rawId && ITEM_ID_RE.test(rawId) ? rawId : null) : uuid(rawId);
  if (!id) throw new CatalogInputError('A Valid Record ID Is Required');

  const table = entity === 'item' ? 'merchandise_items' : 'merchandise_item_variants';
  const { data: before, error: beforeError } = await supabase.from(table).select('*').eq('id', id).maybeSingle();
  if (beforeError) throw mapDbError(beforeError, 'That Catalog Record');
  if (!before) throw new ApiError(404, 'Record Not Found', 'not_found');

  if (method === 'DELETE') {
    const { data, error } = await supabase.from(table).update({ is_active: false }).eq('id', id).select().maybeSingle();
    if (error) throw mapDbError(error, 'That Catalog Record');
    if (!data) throw new ApiError(409, 'Record Changed Before It Could Be Archived', 'stale_record');
    // Audit the archive that landed FIRST; the derived has_variants sync
    // reports its own outcome and cannot un-record the write.
    await auditOperatorAction(op, req, {
      action: `merchandise.${entity}_archived`,
      targetType: `merchandise_${entity}`,
      targetId: id,
      before,
      after: data,
    });
    if (entity === 'variant') {
      const sync = await syncHasVariants(supabase, before.item_id, op?.requestId);
      return { record: data, hasVariantsSynced: sync.synced, hasVariants: sync.hasVariants };
    }
    return { record: data };
  }

  const payload = entity === 'item' ? itemPayload(body) : variantPayload(body);
  if (body.metadata !== undefined) payload.metadata = mergeMetadata(before.metadata, body.metadata || {});
  if (Object.keys(payload).length === 0) {
    throw new CatalogInputError('No Editable Fields Supplied');
  }
  const { data, error } = await supabase.from(table).update(payload).eq('id', id).select().maybeSingle();
  if (error) {
    if (error.code === '23505') throw new ApiError(409, 'That SKU Already Exists', 'duplicate_sku');
    throw catalogWriteError(error);
  }
  if (!data) throw new ApiError(409, 'Record Changed Before It Could Be Updated', 'stale_record');
  await auditOperatorAction(op, req, {
    action: `merchandise.${entity}_updated`,
    targetType: `merchandise_${entity}`,
    targetId: id,
    before,
    after: data,
  });
  if (entity === 'variant') {
    const sync = await syncHasVariants(supabase, before.item_id, op?.requestId);
    return { record: data, hasVariantsSynced: sync.synced, hasVariants: sync.hasVariants };
  }
  return { record: data };
}

export default withOperatorRoute(spec, handle);
