/**
 * First-Party Trivia RUM Beacon Endpoint: POST /api/trivia/rum-beacon
 *
 * Accepts compact Core Web Vitals (LCP, INP, CLS) + API latency samples.
 * Strict payload validation, max 4KB, zero PII.
 * Emits one structured JSON log line, persists a compact anonymized sample row
 * into `public.trivia_rum_samples` (best-effort, non-fatal when service key is
 * unavailable in local/test envs), and responds 204 No Content.
 */

import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { RUM_BEACON_LIMIT } from '../../../src/lib/trivia/requestBudget.mjs';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey.js';
import { isProductionRuntime } from '../../../src/lib/isProductionRuntime.mjs';

const MAX_BEACON_BYTES = 4096;
const MAX_API_LATENCIES = 20;
const SURFACE_RE = /^[a-z0-9_-]{1,40}$/i;
const ENDPOINT_RE = /^\/[a-z0-9/_.-]{1,120}$/i;

let cachedServiceClient = null;
function getServiceClient() {
    // Only the production site keeps samples. CI builds and preview deployments
    // hold the same database key, and a row carries nothing that tells a test
    // run from a player, so their browser tests were being stored as real ones.
    if (!isProductionRuntime(process.env)) return null;
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/rum-beacon');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

function computeApiLatencySummary(apiLatencies) {
    if (!Array.isArray(apiLatencies) || apiLatencies.length === 0) {
        return { apiP95Ms: null, apiErrorCount: 0 };
    }
    const durations = apiLatencies
        .map((item) => Math.round(Number(item.durationMs) || 0))
        .filter((d) => Number.isFinite(d) && d >= 0 && d <= 120_000)
        .sort((a, b) => a - b);
    const apiP95Ms = durations.length > 0
        ? durations[Math.min(durations.length - 1, Math.max(0, Math.ceil(durations.length * 0.95) - 1))]
        : null;
    const apiErrorCount = apiLatencies.reduce(
        (acc, item) => acc + ((item.status >= 500 || item.status === 0) ? 1 : 0),
        0,
    );
    return { apiP95Ms, apiErrorCount };
}

export const config = {
    api: {
        bodyParser: {
            sizeLimit: '8kb',
        },
    },
};

function parseBody(rawBody) {
    if (rawBody == null) return null;
    if (typeof rawBody === 'string') {
        if (Buffer.byteLength(rawBody, 'utf8') > MAX_BEACON_BYTES) return { __oversized: true };
        try {
            return JSON.parse(rawBody);
        } catch {
            return null;
        }
    }
    if (typeof rawBody === 'object' && !Array.isArray(rawBody)) {
        try {
            const serialized = JSON.stringify(rawBody);
            if (Buffer.byteLength(serialized, 'utf8') > MAX_BEACON_BYTES) return { __oversized: true };
            return rawBody;
        } catch {
            return null;
        }
    }
    return null;
}

function validateOptionalMetric(value, max) {
    if (value === null || value === undefined) return { ok: true, value: null };
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { ok: false, value: null };
    }
    // Drop out-of-range individual vitals (e.g. backgrounded-tab LCP > 120s or
    // anomalous CLS > 50) without discarding valid sibling metrics/apiLatencies.
    if (value < 0 || value > max) {
        return { ok: true, value: null, dropped: true };
    }
    return { ok: true, value };
}

function validateApiLatencies(raw) {
    if (raw === null || raw === undefined) return { ok: true, value: [] };
    if (!Array.isArray(raw) || raw.length > MAX_API_LATENCIES) {
        return { ok: false, value: [] };
    }
    const clean = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            return { ok: false, value: [] };
        }
        const endpoint = typeof item.endpoint === 'string' ? item.endpoint.trim() : '';
        const durationMs = item.durationMs;
        const status = item.status;
        if (!ENDPOINT_RE.test(endpoint)) return { ok: false, value: [] };
        if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0 || durationMs > 120_000) {
            return { ok: false, value: [] };
        }
        if (typeof status !== 'number' || !Number.isInteger(status) || status < 0 || status > 599) {
            return { ok: false, value: [] };
        }
        clean.push({
            endpoint,
            durationMs: Math.round(durationMs),
            status,
        });
    }
    return { ok: true, value: clean };
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
        if (req.method !== 'POST') {
            res.setHeader('Allow', 'POST');
            return res.status(405).json({ error: 'method_not_allowed' });
        }
        // TRIVIA-RUM-BEACON-BUDGET-1: a beacon has no session token, so this
        // counts per network address. The cap is the collector's own per-tab
        // ceiling times the tabs budgeted behind one address.
        // A beacon is a sample the page never waits for. Past the shared
        // network's allowance (a big room on one Wi-Fi) it is not stored and
        // the answer says so, instead of a "too many requests" nobody sees
        // that would count as a refusal a person met (RATELIMIT-SAMPLED-1).
        if (!applyRateLimit(req, res, { ...RUM_BEACON_LIMIT, scope: 'trivia-rum-beacon', sampled: true })) return;

        const contentLength = Number(req.headers?.['content-length']);
        if (Number.isFinite(contentLength) && contentLength > MAX_BEACON_BYTES) {
            return res.status(400).json({ error: 'payload_too_large' });
        }

        const body = parseBody(req.body);
        if (!body || body.__oversized) {
            return res.status(400).json({ error: body?.__oversized ? 'payload_too_large' : 'invalid_payload' });
        }

        const surface = typeof body.surface === 'string' ? body.surface.trim() : '';
        if (!SURFACE_RE.test(surface)) {
            return res.status(400).json({ error: 'invalid_surface' });
        }

        const lcp = validateOptionalMetric(body.lcpMs, 120_000);
        const inp = validateOptionalMetric(body.inpMs, 60_000);
        const cls = validateOptionalMetric(body.cls, 50);
        const apiLatencies = validateApiLatencies(body.apiLatencies);

        if (!lcp.ok || !inp.ok || !cls.ok || !apiLatencies.ok) {
            return res.status(400).json({ error: 'invalid_metrics' });
        }

        const hasAnyValidSample = lcp.value !== null
            || inp.value !== null
            || cls.value !== null
            || apiLatencies.value.length > 0;
        if (!hasAnyValidSample) {
            return res.status(400).json({ error: 'invalid_metrics' });
        }

        const record = {
            event: 'trivia_rum_beacon',
            ts: new Date().toISOString(),
            surface,
            lcpMs: lcp.value === null ? null : Math.round(lcp.value),
            inpMs: inp.value === null ? null : Math.round(inp.value),
            cls: cls.value === null ? null : Number(cls.value.toFixed(4)),
            apiLatencies: apiLatencies.value,
        };

        console.info(JSON.stringify(record));

        try {
            const sb = getServiceClient();
            if (sb) {
                const { apiP95Ms, apiErrorCount } = computeApiLatencySummary(apiLatencies.value);
                await sb.from('trivia_rum_samples').insert({
                    surface: surface.toLowerCase(),
                    lcp_ms: record.lcpMs,
                    inp_ms: record.inpMs,
                    cls: record.cls,
                    api_p95_ms: apiP95Ms,
                    api_error_count: apiErrorCount,
                });
            }
        } catch {
            // Non-fatal: beacon still responds 204 if DB persistence is unavailable.
        }

        return res.status(204).end();
    } catch {
        if (!res.headersSent) {
            return res.status(400).json({ error: 'invalid_payload' });
        }
        return undefined;
    }
}
