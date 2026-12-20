/**
 * External Vendor Auth & Hetzner Public-IP Block Health Watch (2026-12-19).
 *
 * Proactively verifies read-only credential & infrastructure health across:
 *   1. Printful (`GET https://api.printful.com/orders?limit=1` with `PRINTFUL_API_TOKEN`)
 *   2. Stripe   (`GET https://api.stripe.com/v1/balance` with `STRIPE_SECRET_KEY`)
 *   3. Resend   (`GET https://api.resend.com/domains` with `RESEND_API_KEY`)
 *   4. Prelude  (`POST https://api.prelude.dev/v2/verification/check` invalid-id probe:
 *                HTTP 400/404/422 proves auth key is valid without sending an SMS;
 *                HTTP 401/403 proves `PRELUDE_API_KEY` is rejected!)
 *   5. Hetzner  (`GET https://engine.smarter.poker/health` reachability +
 *                `GET https://api.hetzner.cloud/v1/servers` checking
 *                `public_net.ipv4.blocked` / `public_net.ipv6.blocked` / `locked`
 *                whenever `HETZNER_CLOUD_API_TOKEN` is configured).
 *
 * Uses twin-event operational alerts (`worldhub.vendor-health`) so every
 * `VendorAuthRejected` or `HetznerServerIpBlocked` firing row auto-resolves
 * on the first subsequent probe where that vendor returns healthy.
 * Never logs, stores, or returns secret values.
 */
import { openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const VENDOR_HEALTH_SOURCE = 'worldhub.vendor-health';
export const VENDOR_AUTH_ALERT = 'VendorAuthRejected';
export const HETZNER_BLOCK_ALERT = 'HetznerServerIpBlocked';

const trim = (v) => (typeof v === 'string' ? v.trim() : '');

async function safeProbe(fetchImpl, url, init = {}, timeoutMs = 6_000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetchImpl(url, { ...init, signal: controller.signal });
        let json = null;
        try {
            json = await res.json();
        } catch {
            json = null;
        }
        return { ok: res.ok, status: res.status, json, networkError: null };
    } catch (err) {
        return {
            ok: false,
            status: null,
            json: null,
            networkError: String(err?.name === 'AbortError' ? 'timeout' : err?.message || 'network_error').slice(0, 120),
        };
    } finally {
        clearTimeout(timer);
    }
}

export async function probeExternalVendors({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
    const checks = {};

    // 1. Printful
    const printfulToken = trim(env.PRINTFUL_API_TOKEN);
    if (!printfulToken) {
        checks.printful = { configured: false, status: 'not_configured', healthy: null };
    } else {
        const headers = { Authorization: `Bearer ${printfulToken}` };
        const storeId = trim(env.PRINTFUL_STORE_ID);
        if (storeId) headers['X-PF-Store-ID'] = storeId;
        const r = await safeProbe(fetchImpl, 'https://api.printful.com/orders?limit=1', { headers });
        const authRejected = r.status === 401 || r.status === 403;
        checks.printful = {
            configured: true,
            httpStatus: r.status,
            healthy: authRejected ? false : r.ok ? true : null,
            authRejected,
            reason: authRejected
                ? `Printful rejected PRINTFUL_API_TOKEN (HTTP ${r.status})`
                : r.networkError || (r.ok ? null : `HTTP ${r.status}`),
        };
    }

    // 2. Stripe
    const stripeKey = trim(env.STRIPE_SECRET_KEY);
    if (!stripeKey) {
        checks.stripe = { configured: false, status: 'not_configured', healthy: null };
    } else {
        const r = await safeProbe(fetchImpl, 'https://api.stripe.com/v1/balance', {
            headers: { Authorization: `Bearer ${stripeKey}` },
        });
        const authRejected = r.status === 401 || r.status === 403;
        checks.stripe = {
            configured: true,
            httpStatus: r.status,
            healthy: authRejected ? false : r.ok ? true : null,
            authRejected,
            reason: authRejected
                ? `Stripe rejected STRIPE_SECRET_KEY (HTTP ${r.status})`
                : r.networkError || (r.ok ? null : `HTTP ${r.status}`),
        };
    }

    // 3. Resend
    const resendKey = trim(env.RESEND_API_KEY);
    if (!resendKey) {
        checks.resend = { configured: false, status: 'not_configured', healthy: null };
    } else {
        const r = await safeProbe(fetchImpl, 'https://api.resend.com/domains', {
            headers: { Authorization: `Bearer ${resendKey}` },
        });
        // Note: a send-only Resend key can return 401 ("This API key is restricted to only send emails")
        // vs an invalid key ("API key is invalid"). Distinguish restricted-send-only from invalid!
        const errMsg = String(r.json?.message || '');
        const sendOnlyRestricted = r.status === 401 && /restricted to only send/i.test(errMsg);
        const authRejected = !sendOnlyRestricted && (r.status === 401 || r.status === 403);
        checks.resend = {
            configured: true,
            httpStatus: r.status,
            healthy: sendOnlyRestricted || r.ok ? true : authRejected ? false : null,
            authRejected,
            sendOnlyKey: sendOnlyRestricted,
            reason: authRejected
                ? `Resend rejected RESEND_API_KEY (HTTP ${r.status})`
                : r.networkError || null,
        };
    }

    // 4. Prelude (zero-SMS auth check against /v2/verification/check with synthetic dry payload)
    const preludeKey = trim(env.PRELUDE_API_KEY);
    if (!preludeKey) {
        checks.prelude = { configured: false, status: 'not_configured', healthy: null };
    } else {
        const r = await safeProbe(fetchImpl, 'https://api.prelude.dev/v2/verification/check', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${preludeKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ target: { type: 'phone_number', value: '+15005550006' }, code: '000000' }),
        });
        const authRejected = r.status === 401 || r.status === 403;
        const authAccepted = r.ok || r.status === 400 || r.status === 404 || r.status === 422;
        checks.prelude = {
            configured: true,
            httpStatus: r.status,
            healthy: authRejected ? false : authAccepted ? true : null,
            authRejected,
            reason: authRejected
                ? `Prelude rejected PRELUDE_API_KEY (HTTP ${r.status})`
                : r.networkError || null,
        };
    }

    // 5. Hetzner Engine Reachability + Cloud API IP-block check (when HETZNER_CLOUD_API_TOKEN is set)
    const engineHealth = await safeProbe(fetchImpl, 'https://engine.smarter.poker/health', {}, 5_000);
    const hetznerToken = trim(env.HETZNER_CLOUD_API_TOKEN || env.HCLOUD_TOKEN);
    if (!hetznerToken) {
        checks.hetzner = {
            configured: false,
            engineReachable: engineHealth.ok,
            engineHttpStatus: engineHealth.status,
            blockedServers: [],
            authRejected: false,
            healthy: engineHealth.ok ? true : null,
        };
    } else {
        const r = await safeProbe(fetchImpl, 'https://api.hetzner.cloud/v1/servers?per_page=50', {
            headers: { Authorization: `Bearer ${hetznerToken}` },
        });
        const authRejected = r.status === 401 || r.status === 403;
        const servers = Array.isArray(r.json?.servers) ? r.json.servers : [];
        const blockedServers = servers
            .filter(
                (s) =>
                    s?.public_net?.ipv4?.blocked === true
                    || s?.public_net?.ipv6?.blocked === true
                    || s?.locked === true,
            )
            .map((s) => ({
                id: s.id,
                name: String(s.name || s.id),
                status: String(s.status || 'unknown'),
                ipv4Blocked: s?.public_net?.ipv4?.blocked === true,
                ipv6Blocked: s?.public_net?.ipv6?.blocked === true,
                locked: s?.locked === true,
            }));
        checks.hetzner = {
            configured: true,
            httpStatus: r.status,
            engineReachable: engineHealth.ok,
            engineHttpStatus: engineHealth.status,
            serverCount: servers.length,
            blockedServers,
            authRejected,
            healthy: authRejected || blockedServers.length > 0 ? false : r.ok ? true : null,
            reason: authRejected
                ? `Hetzner Cloud API rejected HETZNER_CLOUD_API_TOKEN (HTTP ${r.status})`
                : blockedServers.length > 0
                    ? `Hetzner blocked public IP or locked ${blockedServers.length} server(s): ${blockedServers.map((s) => s.name).join(', ')}`
                    : r.networkError || null,
        };
    }

    return checks;
}

export async function watchVendorHealth({
    env = process.env,
    fetchImpl = globalThis.fetch,
    nowMs = Date.now(),
    findOpen = openFiringAlertIds,
    record = recordOperationalAlerts,
} = {}) {
    const checks = await probeExternalVendors({ env, fetchImpl });
    const at = new Date(nowMs).toISOString();
    const day = at.slice(0, 10);
    const events = [];

    for (const vendor of ['printful', 'stripe', 'resend', 'prelude', 'hetzner']) {
        const c = checks[vendor];
        if (!c || !c.configured) continue;
        const openAuth = await findOpen({
            source: VENDOR_HEALTH_SOURCE,
            alertname: VENDOR_AUTH_ALERT,
            field: 'vendor',
            value: vendor,
        });
        if (c.authRejected === true) {
            if (!openAuth.length) {
                events.push({
                    source: VENDOR_HEALTH_SOURCE,
                    event_key: `${VENDOR_AUTH_ALERT}:${vendor}:${day}`,
                    alertname: VENDOR_AUTH_ALERT,
                    status: 'firing',
                    severity: vendor === 'stripe' || vendor === 'prelude' ? 'critical' : 'warning',
                    payload: {
                        vendor,
                        http_status: c.httpStatus,
                        detected_at: at,
                        summary: `${c.reason}. Rotate or restore the ${vendor} credential in Vercel hub-vanguard env.`,
                    },
                });
            }
        } else if (c.healthy === true && openAuth.length > 0) {
            events.push({
                source: VENDOR_HEALTH_SOURCE,
                event_key: `${VENDOR_AUTH_ALERT}:resolved:${vendor}:${openAuth.join(',')}`,
                alertname: VENDOR_AUTH_ALERT,
                status: 'resolved',
                severity: 'info',
                payload: {
                    vendor,
                    resolves_event_ids: openAuth,
                    resolved_at: at,
                    summary: `${vendor} credential check succeeded again`,
                },
            });
        }
    }

    if (checks.hetzner?.configured) {
        const openBlocked = await findOpen({
            source: VENDOR_HEALTH_SOURCE,
            alertname: HETZNER_BLOCK_ALERT,
            field: 'scope',
            value: 'hetzner_servers',
        });
        const blocked = checks.hetzner.blockedServers || [];
        if (blocked.length > 0) {
            if (!openBlocked.length) {
                events.push({
                    source: VENDOR_HEALTH_SOURCE,
                    event_key: `${HETZNER_BLOCK_ALERT}:${day}:${blocked.map((s) => s.id).sort().join(',')}`,
                    alertname: HETZNER_BLOCK_ALERT,
                    status: 'firing',
                    severity: 'critical',
                    payload: {
                        scope: 'hetzner_servers',
                        blocked_count: blocked.length,
                        blocked_servers: blocked,
                        engine_reachable: checks.hetzner.engineReachable,
                        detected_at: at,
                        summary: checks.hetzner.reason,
                    },
                });
            }
        } else if (checks.hetzner.httpStatus === 200 && openBlocked.length > 0) {
            events.push({
                source: VENDOR_HEALTH_SOURCE,
                event_key: `${HETZNER_BLOCK_ALERT}:resolved:${openBlocked.join(',')}`,
                alertname: HETZNER_BLOCK_ALERT,
                status: 'resolved',
                severity: 'info',
                payload: {
                    scope: 'hetzner_servers',
                    resolves_event_ids: openBlocked,
                    resolved_at: at,
                    summary: 'All Hetzner Cloud servers report public IPs unblocked and unlocked',
                },
            });
        }
    }

    if (events.length > 0) {
        await record(events);
    }

    return { checks, alertsRecorded: events.length };
}
