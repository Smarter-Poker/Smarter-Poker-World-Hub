/**
 * Idempotent Printful order reconciliation and bounded retry queue.
 *
 * Before submitting any `retry_pending` or `provider_unknown` order, ALWAYS
 * probes `GET /orders/@<external_id>` first:
 *   1. If Printful returns HTTP 200 (`found: true`), Printful already accepted
 *      the order on an earlier attempt whose response was lost. We record
 *      `printful_order_id` and transition `status = 'processing'` with ZERO
 *      duplicate submission risk.
 *   2. If Printful returns HTTP 404 (`found: false`) and `submitIfAbsent` is
 *      false (`reconcile_printful`), we mark `fulfillment_status = 'retry_pending'`
 *      (`provider_confirmed_absent: true`) so an operator can either retry
 *      Printful submission or switch/refund cleanly.
 *   3. If Printful returns HTTP 404 (`found: false`) and `submitIfAbsent` is
 *      true (`retry_printful` or queue drain), we submit `createPrintfulOrder`
 *      using the deterministic `@external_id` (`update_existing=true`) and
 *      transition `status = 'processing'`.
 */
import printful from './printfulFulfillment.js';

const {
    buildPrintfulItems,
    classifyPrintfulFailure,
    createPrintfulOrder,
    getPrintfulOrderByExternalId,
    isAutoConfirmEnabled,
    isPrintfulConfigured,
    normalizePrintfulRecipient,
    resolvePrintfulMapping,
    sanitizeExternalOrderId,
} = printful;

function metadataObject(v) {
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

async function resolveItemsForRetry(supabase, order) {
    const meta = metadataObject(order?.metadata);
    if (Array.isArray(meta.printful_items) && meta.printful_items.length > 0) {
        const valid = meta.printful_items.every(
            (it) =>
                it
                && Number.isSafeInteger(Number(it.quantity))
                && Number(it.quantity) > 0
                && (Number.isSafeInteger(Number(it.sync_variant_id)) || typeof it.external_variant_id === 'string'),
        );
        if (valid) return meta.printful_items;
    }

    const rawItems = Array.isArray(order?.items) ? order.items : [];
    if (!rawItems.length) {
        throw new TypeError('Merchandise order has no items to submit to Printful');
    }

    const itemIds = [...new Set(rawItems.map((it) => it?.id || it?.item_id).filter(Boolean))];
    const catalogById = new Map();
    if (itemIds.length > 0 && supabase) {
        const { data: catalogRows } = await supabase
            .from('merchandise_catalog')
            .select('id, metadata, variants')
            .in('id', itemIds);
        for (const row of catalogRows || []) {
            catalogById.set(String(row.id), row);
        }
    }

    const mapped = rawItems.map((it) => {
        const itemId = String(it?.id || it?.item_id || '');
        const variantId = String(it?.variantId || it?.variant_id || '');
        const cat = catalogById.get(itemId);
        const catVariants = Array.isArray(cat?.variants) ? cat.variants : [];
        const matchedVariant = variantId
            ? catVariants.find((v) => String(v?.id || v?.variantId || '') === variantId)
            : null;
        const directMapping = resolvePrintfulMapping(
            it?.fulfillmentMetadata || cat?.metadata,
            it?.variantFulfillmentMetadata || matchedVariant?.metadata || matchedVariant,
        ) || resolvePrintfulMapping(it?.providerVariant, it?.providerVariant);
        return {
            quantity: it?.quantity ?? it?.qty,
            providerVariant: directMapping,
        };
    });

    return buildPrintfulItems(mapped);
}

export async function reconcileSinglePrintfulOrder(
    supabase,
    order,
    {
        submitIfAbsent = true,
        fetchImpl = globalThis.fetch,
        env = process.env,
        nowIso = new Date().toISOString(),
    } = {},
) {
    if (!order?.id) throw new TypeError('Order id is required');
    const meta = metadataObject(order.metadata);
    const externalId = sanitizeExternalOrderId(order.id);

    const lookup = await getPrintfulOrderByExternalId({
        orderId: order.id,
        externalId,
        fetchImpl,
        env,
    });

    if (lookup.found && lookup.order) {
        const providerStatus = String(lookup.order.status || 'submitted').slice(0, 80);
        const nextMeta = {
            ...meta,
            fulfillment_provider: 'printful',
            fulfillment_mode: 'automatic',
            fulfillment_status: providerStatus,
            printful_order_id: lookup.order.id ? String(lookup.order.id).slice(0, 80) : null,
            printful_external_id: externalId,
            needs_review: false,
            reconciled_at: nowIso,
            reason: null,
        };
        const { error: updateErr } = await supabase
            .from('merchandise_orders')
            .update({
                status: order.status === 'paid' ? 'processing' : order.status,
                metadata: nextMeta,
                updated_at: nowIso,
            })
            .eq('id', order.id);
        if (updateErr) throw updateErr;
        return {
            ok: true,
            orderId: order.id,
            outcome: 'reconciled_existing',
            printfulOrderId: nextMeta.printful_order_id,
            fulfillmentStatus: providerStatus,
        };
    }

    if (!submitIfAbsent) {
        const nextMeta = {
            ...meta,
            fulfillment_provider: 'printful',
            fulfillment_mode: 'automatic',
            fulfillment_status: 'retry_pending',
            printful_external_id: externalId,
            provider_confirmed_absent: true,
            provider_checked_at: nowIso,
            needs_review: true,
            reason: 'printful_confirmed_absent_ready_for_retry',
        };
        const { error: updateErr } = await supabase
            .from('merchandise_orders')
            .update({
                metadata: nextMeta,
                updated_at: nowIso,
            })
            .eq('id', order.id);
        if (updateErr) throw updateErr;
        return {
            ok: true,
            orderId: order.id,
            outcome: 'confirmed_absent',
            printfulOrderId: null,
            fulfillmentStatus: 'retry_pending',
        };
    }

    const recipient = normalizePrintfulRecipient(order.shipping_address || meta.shipping_address || {});
    const items = await resolveItemsForRetry(supabase, order);
    try {
        const created = await createPrintfulOrder({
            orderId: order.id,
            recipient,
            items,
            confirm: isAutoConfirmEnabled(env),
            fetchImpl,
            env,
        });
        const providerStatus = String(created?.status || 'submitted').slice(0, 80);
        const nextMeta = {
            ...meta,
            fulfillment_provider: 'printful',
            fulfillment_mode: 'automatic',
            fulfillment_status: providerStatus,
            printful_order_id: created?.id ? String(created.id).slice(0, 80) : null,
            printful_external_id: externalId,
            needs_review: false,
            submitted_at: nowIso,
            retried_at: nowIso,
            reason: null,
        };
        const { error: updateErr } = await supabase
            .from('merchandise_orders')
            .update({
                status: 'processing',
                metadata: nextMeta,
                updated_at: nowIso,
            })
            .eq('id', order.id);
        if (updateErr) throw updateErr;
        return {
            ok: true,
            orderId: order.id,
            outcome: 'submitted_after_absent_proof',
            printfulOrderId: nextMeta.printful_order_id,
            fulfillmentStatus: providerStatus,
        };
    } catch (submitErr) {
        const classified = classifyPrintfulFailure(submitErr);
        const attempts = (Number(meta.printful_retry_attempts) || 0) + 1;
        const nextMeta = {
            ...meta,
            fulfillment_provider: 'printful',
            fulfillment_mode: 'automatic',
            fulfillment_status: classified.fulfillmentStatus,
            printful_external_id: externalId,
            needs_review: true,
            reason: classified.reason,
            failure_code: classified.failureCode,
            failure_http_status: classified.httpStatus,
            printful_retry_attempts: attempts,
            last_retry_at: nowIso,
        };
        await supabase
            .from('merchandise_orders')
            .update({ metadata: nextMeta, updated_at: nowIso })
            .eq('id', order.id);
        return {
            ok: false,
            orderId: order.id,
            outcome: classified.fulfillmentStatus,
            reason: classified.reason,
            httpStatus: classified.httpStatus,
        };
    }
}

export async function drainPrintfulRetryQueue(
    supabase,
    {
        limit = 10,
        fetchImpl = globalThis.fetch,
        env = process.env,
        nowIso = new Date().toISOString(),
    } = {},
) {
    if (!isPrintfulConfigured(env)) {
        return { skipped: true, reason: 'printful_not_configured', processed: 0, results: [] };
    }
    const boundedLimit = Math.min(Math.max(Number(limit) || 10, 1), 25);
    const { data: candidates, error } = await supabase
        .from('merchandise_orders')
        .select('id, status, items, shipping_address, metadata, fulfillment_version, created_at')
        .eq('status', 'paid')
        .in('metadata->>fulfillment_status', ['retry_pending', 'provider_unknown'])
        .order('created_at', { ascending: true })
        .limit(boundedLimit);
    if (error) throw error;

    const results = [];
    for (const order of candidates || []) {
        const attempts = Number(order?.metadata?.printful_retry_attempts) || 0;
        if (attempts >= 12) continue;
        try {
            const res = await reconcileSinglePrintfulOrder(supabase, order, {
                submitIfAbsent: true,
                fetchImpl,
                env,
                nowIso,
            });
            results.push(res);
            if (!res.ok && (res.httpStatus === 401 || res.httpStatus === 403)) {
                // Stop draining remaining orders if the Printful token is still rejected.
                break;
            }
        } catch (err) {
            const classified = classifyPrintfulFailure(err);
            results.push({
                ok: false,
                orderId: order.id,
                outcome: 'lookup_failed',
                reason: classified.reason,
                httpStatus: classified.httpStatus,
            });
            if (classified.authRejected) break;
        }
    }
    return {
        skipped: false,
        scanned: (candidates || []).length,
        processed: results.length,
        succeeded: results.filter((r) => r.ok).length,
        results,
    };
}
