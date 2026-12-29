/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  GET /api/store/merch-catalog
 *  PUBLIC. Returns the ACTIVE merchandise catalog with size/colour variants and
 *  per-variant stock.
 *
 *  This is the read side of the same `merchandise_items` table that
 *  pages/api/store/purchase-with-diamonds.js and create-checkout-session.js use
 *  as their server-side price oracle (see
 *  supabase/migrations/20260803120000_merch_catalog_and_variants.sql).
 *
 *  PRICE TRUST MODEL
 *    Prices here are FOR DISPLAY ONLY. Both checkout endpoints re-read
 *    merchandise_items server-side and price the order from the DB, never from
 *    whatever the browser posts back. Nothing in this file is authoritative and
 *    nothing in this file accepts a price.
 *
 *  ECONOMY: 1 diamond = $0.01 (src/config/diamondRewards.js). price_diamonds is
 *  stored per row; the 100-per-dollar conversion here is only a fallback for a
 *  row whose diamond price was never populated.
 *
 *  Query params (all optional):
 *    category      — filter to one category slug (e.g. 'apparel')
 *    in_stock_only — '1' to drop sold-out items. Default returns everything and
 *                    flags each item/variant with in_stock so the UI can grey
 *                    out sold-out sizes instead of silently losing them.
 *
 *  Response: { success, data: { items: [...], count, currency, catalog_available } }
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { isStoreOption, approvedMerchById, isApprovedMerch } from '../../../src/data/signatureMerch.mjs';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
const {
    isPrintfulReady,
    resolvePrintfulMapping,
} = require('../../../src/lib/store/printfulFulfillment');
const { withTransientRetry, readAllActive, DEFAULT_MAX_VARIANTS } = require('../../../src/lib/store/marketplaceReadiness');

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('store/merch-catalog');
        if (!process.env.SUPABASE_SERVICE_ROLE_KEY) console.warn('[merch-catalog] SUPABASE_SERVICE_ROLE_KEY missing - falling back to anon key; reads rely on the public RLS policy');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const DIAMONDS_PER_DOLLAR = 100;
// Match the operator catalog bound. Retired items may still be present.
const MAX_ITEMS = 500;
const VARIANT_PAGE_SIZE = 500;

/**
 * The catalog migration may not be applied yet. A missing table must degrade to
 * an empty-but-successful catalog (HTTP 200) rather than a 500 that blanks the
 * store page — same philosophy as src/lib/rewards/awardGuard.js.
 */
function isMissingTable(err) {
    if (!err) return false;
    const code = String(err.code || '');
    const msg = String(err.message || '').toLowerCase();
    return code === '42P01'
        || code === 'PGRST205'
        || code === 'PGRST106'
        || msg.includes('does not exist')
        || msg.includes('could not find the table');
}

function toNumber(v) {
    const n = typeof v === 'number' ? v : parseFloat(v);
    return Number.isFinite(n) ? n : null;
}

function diamondsFor(priceDiamonds, priceUsd) {
    const d = toNumber(priceDiamonds);
    if (d !== null && d > 0) return Math.round(d);
    const usd = toNumber(priceUsd);
    if (usd !== null && usd > 0) return Math.ceil(usd * DIAMONDS_PER_DOLLAR);
    return null;
}

export default async function handler(req, res) {
    try {
        if (req.method !== 'GET') {
            res.setHeader('Allow', 'GET');
            return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        if (!applyRateLimit(req, res, LIMITS.read)) return;

        const supabase = getSupabase();
        const strict = req.query?.strict === '1' || req.query?.strict === 'true';

        // ── Catalog rows ─────────────────────────────────────────────────────
        // is_active is filtered EXPLICITLY: the service-role key bypasses RLS,
        // so the public-read policy cannot be relied on to hide draft items.
        const category = typeof req.query.category === 'string' ? req.query.category.trim().slice(0, 64) : '';
        let catalogRows;
        try {
            catalogRows = await withTransientRetry(async () => {
                let itemQuery = supabase
                    .from('merchandise_items')
                    .select('id, name, description, category, image_url, price_usd, price_diamonds, sort_order, stock, has_variants, metadata')
                    .eq('is_active', true)
                    .order('sort_order', { ascending: true })
                    .order('name', { ascending: true })
                    // Strict reads include one sentinel row so a bounded query
                    // can prove the complete active catalog fit within the
                    // audited limit instead of silently certifying truncation.
                    .limit(MAX_ITEMS + (strict ? 1 : 0));
                if (category) itemQuery = itemQuery.eq('category', category);

                // Variant activity is public catalog data and the read is
                // bounded. Fetching it alongside items removes a full serial
                // Supabase round trip from cold storefront invocations.
                const [itemResult, variantResult] = await Promise.all([
                    itemQuery,
                    readAllActive(
                        supabase, 'merchandise_item_variants',
                        'id, item_id, sku, size, color, price_usd, price_diamonds, stock, sort_order, metadata',
                        DEFAULT_MAX_VARIANTS, VARIANT_PAGE_SIZE, ['sort_order', 'sku']
                    ).catch(error => ({ error })),
                ]);
                if (itemResult.error) throw itemResult.error;
                return {
                    itemRows: itemResult.data,
                    variantRows: variantResult.rows,
                    variantOverflow: variantResult.complete === false,
                    variantErr: variantResult.error,
                };
            });
        } catch (itemErr) {
            if (sendServiceKeyMissing(res, itemErr)) return;
            if (isMissingTable(itemErr)) {
                console.warn('[merch-catalog] merchandise_items missing - migration 20260803120000 not applied yet');
                res.setHeader('Cache-Control', 'no-store');
                if (strict) {
                    return res.status(503).json({ success: false, error: 'Current Merchandise Catalog Could Not Be Verified.' });
                }
                return res.status(200).json({
                    success: true,
                    data: { items: [], count: 0, currency: 'usd', catalog_available: false }
                });
            }
            console.warn('[merch-catalog] item fetch failed:', itemErr.message);
            return res.status(500).json({ success: false, error: 'Failed to load catalog' });
        }

        // Keep the two database reads bounded and parallel. Check the sentinel
        // before projecting approved designs, so retired rows cannot hide truncation.
        const activeRows = Array.isArray(catalogRows.itemRows) ? catalogRows.itemRows : [];
        if (strict && activeRows.length > MAX_ITEMS) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(503).json({ success: false, error: 'The Active Merchandise Catalog Exceeds Its Verified Release Bound.' });
        }
        const items = activeRows.filter((item) => isApprovedMerch(item.id));
        if (strict && items.length === 0) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(503).json({ success: false, error: 'Current Merchandise Catalog Is Empty.' });
        }

        // ── Variants ─────────────────────────────────────────────────────────
        const variantsByItem = {};
        let variantsAvailable = true;
        if (items.length > 0) {
            const { variantRows, variantErr } = catalogRows;
            if (variantErr) {
                if (!isMissingTable(variantErr)) {
                    console.warn('[merch-catalog] variant fetch failed:', variantErr.message);
                }
                // A variant outage must not take the whole store down — items
                // still render, they just render without a size picker.
                variantsAvailable = false;
            } else {
                if (catalogRows.variantOverflow) {
                    res.setHeader('Cache-Control', 'no-store');
                    return res.status(503).json({ success: false, error: 'The Active Merchandise Variant Catalog Exceeds Its Verified Release Bound.' });
                }
                // A concurrent change to the order can repeat a row across pages.
                // Never double-count inventory or return an incomplete selection.
                if (new Set(variantRows.map(v => v.id)).size !== variantRows.length) {
                    res.setHeader('Cache-Control', 'no-store');
                    return res.status(503).json({ success: false, error: 'Catalog changed. Please refresh.' });
                }
                (variantRows || []).forEach(v => {
                    if (!isStoreOption(v.item_id, v.color)) return;
                    if (!variantsByItem[v.item_id]) variantsByItem[v.item_id] = [];
                    variantsByItem[v.item_id].push(v);
                });
            }
        }
        if (strict && !variantsAvailable) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(503).json({ success: false, error: 'Current Merchandise Variants Could Not Be Verified.' });
        }
        if (strict && items.some((item) => (
            item.has_variants === true && (variantsByItem[item.id] || []).length === 0
        ))) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(503).json({ success: false, error: 'A Declared Variant Merchandise Item Has No Verified Active Variants.' });
        }

        // ── Shape ────────────────────────────────────────────────────────────
        const printfulReady = isPrintfulReady();
        const payload = items.map(item => {
            const basePriceUsd = toNumber(item.price_usd);
            const basePriceDiamonds = diamondsFor(item.price_diamonds, item.price_usd);
            const itemMetadata = item.metadata && typeof item.metadata === 'object' ? item.metadata : {};
            const fulfillmentProvider = itemMetadata.fulfillment_provider || null;
            const madeToOrder = itemMetadata.made_to_order === true || fulfillmentProvider === 'printful';

            const requiresShipping = fulfillmentProvider !== 'digital';
            const variants = (variantsByItem[item.id] || []).map(v => {
                // NULL variant price = inherit the parent item price.
                const vUsd = toNumber(v.price_usd);
                const priceUsd = vUsd !== null && vUsd > 0 ? vUsd : basePriceUsd;
                const priceDiamonds = diamondsFor(v.price_diamonds, priceUsd);
                const stock = Number.isFinite(Number(v.stock)) ? Number(v.stock) : 0;
                const variantMapping = fulfillmentProvider === 'printful'
                    // A sized/coloured product must be mapped on the exact
                    // variant. Falling back to an item-level id could send the
                    // wrong garment size to a customer.
                    ? resolvePrintfulMapping(null, v.metadata)
                    : null;
                return {
                    id: v.id,
                    sku: v.sku,
                    size: v.size || null,
                    color: v.color || null,
                    price_usd: priceUsd,
                    price_diamonds: priceDiamonds,
                    stock,
                    in_stock: stock > 0,
                    // Checkout can always fall back to the audited manual
                    // fulfillment queue. Automatic readiness is reported
                    // separately and never makes a purchasable item look sold
                    // out merely because Printful is deliberately deferred.
                    fulfillment_ready: true,
                    automatic_fulfillment_ready: Boolean(printfulReady && variantMapping),
                    card_checkout_ready: true,
                    diamond_checkout_ready: true,
                    payment_methods: ['card', 'diamonds']
                };
            });

            // Item-level stock: NULL means unlimited / made to order.
            const itemStock = item.stock === null || item.stock === undefined
                ? null
                : Number(item.stock);
            const variantStock = variants.reduce((sum, v) => sum + v.stock, 0);
            // An active parent may precede its options or outlive their availability.
            // Never convert a required selection into unlimited parent stock, even
            // when the option query succeeds with no active rows or fails entirely.
            const hasVariants = item.has_variants === true || variants.length > 0;
            const effectiveStock = hasVariants ? variantStock : itemStock;
            const effectiveInStock = hasVariants
                ? variantStock > 0
                : (itemStock === null || itemStock > 0);
            const itemMapping = fulfillmentProvider === 'printful'
                ? resolvePrintfulMapping(itemMetadata, null)
                : null;
            const fulfillmentReady = true;
            const automaticFulfillmentReady = fulfillmentProvider === 'printful'
                && (hasVariants
                    ? variants.some(variant => variant.automatic_fulfillment_ready)
                    : Boolean(printfulReady && itemMapping));

            return {
                id: item.id,
                name: item.name,
                description: approvedMerchById(item.id).description || item.description || null,
                category: item.category || null,
                image_url: approvedMerchById(item.id).image,
                right_sleeve_image_url: approvedMerchById(item.id).rightSleeveImage || null,
                // display prices — authoritative pricing happens at checkout
                price_usd: basePriceUsd,
                price_diamonds: basePriceDiamonds,
                sort_order: item.sort_order ?? 0,
                has_variants: hasVariants,
                variants,
                stock: effectiveStock,
                in_stock: effectiveInStock,
                metadata: itemMetadata,
                made_to_order: madeToOrder,
                fulfillment_provider: fulfillmentProvider,
                fulfillment_ready: fulfillmentReady,
                automatic_fulfillment_ready: automaticFulfillmentReady,
                fulfillment_mode: automaticFulfillmentReady ? 'automatic' : 'manual',
                requires_shipping: requiresShipping,
                card_checkout_ready: true,
                diamond_checkout_ready: true,
                payment_methods: ['card', 'diamonds']
            };
        });
        if (strict && payload.some((item) => item.has_variants && item.variants.length === 0)) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(503).json({ success: false, error: 'A Merchandise Item Has No Verified Active Variants.' });
        }

        // Sold-out items are RETURNED BY DEFAULT and simply flagged in_stock:false
        // so the storefront can grey them out. ?in_stock_only=1 drops them.
        const inStockOnly = req.query.in_stock_only === '1' || req.query.in_stock_only === 'true';
        const visible = inStockOnly ? payload.filter(i => i.in_stock) : payload;

        // Catalog is public and slow-moving — safe to cache at the edge.
        res.setHeader(
            'Cache-Control',
            strict || !variantsAvailable ? 'no-store, max-age=0' : 'public, s-maxage=300, stale-while-revalidate=600'
        );
        res.setHeader('Vary', 'Accept-Encoding');

        return res.status(200).json({
            success: true,
            data: {
                items: visible,
                count: visible.length,
                currency: 'usd',
                diamonds_per_dollar: DIAMONDS_PER_DOLLAR,
                catalog_available: true,
                variants_available: variantsAvailable,
                print_on_demand_available: printfulReady,
                manual_fulfillment_available: true
            }
        });

    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[merch-catalog] Error:', err);
        if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
