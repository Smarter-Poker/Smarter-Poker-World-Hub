/**
 * First-Party Trivia RUM Beacon Endpoint: POST /api/trivia/rum-beacon
 *
 * Accepts compact Core Web Vitals (LCP, INP, CLS) + API latency samples.
 * Strict payload validation, max 4KB, zero PII, zero DB writes.
 * Emits one structured JSON log line and responds 204 No Content.
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

const MAX_BEACON_BYTES = 4096;
const MAX_API_LATENCIES = 20;
const SURFACE_RE = /^[a-z0-9_-]{1,40}$/i;
const ENDPOINT_RE = /^\/[a-z0-9/_.-]{1,120}$/i;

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
        if (!applyRateLimit(req, res, { ...LIMITS.write, scope: 'trivia-rum-beacon' })) return;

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
        return res.status(204).end();
    } catch {
        if (!res.headersSent) {
            return res.status(400).json({ error: 'invalid_payload' });
        }
        return undefined;
    }
}
