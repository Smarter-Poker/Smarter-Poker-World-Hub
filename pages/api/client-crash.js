/**
 * /api/client-crash — durable sink for React error-boundary crashes
 * ═══════════════════════════════════════════════════════════════════════════
 * HubErrorBoundary and PageErrorBoundary POST here from componentDidCatch.
 *
 * A sessionStorage-only log dies with the tab, so crashes are persisted here.
 *
 * So on 2026-08-19 a live page showed "Temporarily Unavailable" and there was
 * no way to learn what threw. Rows in public.client_crash_log are that answer.
 *
 * Contract: this endpoint NEVER fails loudly. A crash reporter that throws
 * inside an error boundary turns one broken section into a broken page, so
 * every path returns 200 and swallows.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { createClient } from '../../src/lib/supabaseServerClient';
import { applyRateLimit } from '../../src/lib/apiRateLimit';
import { nonProductionCrashReason } from '../../src/lib/crashSource.mjs';
import { expectedAuthRejectionReason } from '../../src/lib/expectedAuthRejections.mjs';
import { buildPersistedCrashStack, enrichClientCrash } from '../../src/lib/crashTriage.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) return null; // no service role -> nothing to write with
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const ALLOWED_BOUNDARIES = new Set(['hub', 'page']);
const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;
const clip = (v, n) => (v === undefined || v === null ? null : String(v).slice(0, n));

export default async function handler(req, res) {
    // Generous but bounded: a render loop could fire this repeatedly, and we
    // would rather drop duplicates than let one tab fill the table.
    if (!applyRateLimit(req, res, { max: 20, windowMs: 60_000, scope: ':client-crash' })) return;

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const body = req.body || {};
        const boundary = ALLOWED_BOUNDARIES.has(body.boundary) ? body.boundary : 'page';

        const message = clip(body.message, 1000);
        const stack = clip(body.stack, 6000);
        const componentStack = clip(body.componentStack, 6000);

        if (!message && !stack && !componentStack) {
            return res.status(200).json({ ok: false, reason: 'empty' });
        }

        const route = clip(body.route, 300);
        const url = clip(body.url || req.headers.referer, 800);
        const errorName = clip(body.errorName, 120);
        const rawClientSha = clip(body.buildSha || body.clientSha, 60);
        const clientBuildSha = rawClientSha && HEX_SHA_RE.test(rawClientSha.trim())
            ? rawClientSha.trim()
            : null;
        const clientBuildId = clip(body.buildId, 60);

        // Fail-open crash enrichment: fingerprinting, stale-SHA tagging, and
        // private server-side source-map symbolication (never drops a report).
        let triage = null;
        try {
            triage = enrichClientCrash(
                {
                    route: route || url,
                    url,
                    errorName,
                    message,
                    stack,
                    componentStack,
                    clientSha: clientBuildSha,
                    buildId: clientBuildId,
                },
                {
                    knownFixedFingerprints: process.env.CRASH_KNOWN_FIXED_FINGERPRINTS,
                },
            );
            console.info('[client-crash] triage:', JSON.stringify({
                fingerprint: triage.fingerprint,
                freshness: triage.freshness?.status,
                reason: triage.freshness?.reason,
                route: triage.signature?.route || route,
                errorName: triage.signature?.errorName || errorName,
                symbolicated: Boolean(triage.symbolication?.symbolicated),
                clientSha: triage.freshness?.clientSha || null,
                serverSha: triage.freshness?.serverSha || null,
            }));
        } catch (_) { /* enrichment must never block crash persistence */ }

        // Always persist deterministic [fp:<hash>|<freshness>] digestTag in
        // client_crash_log.stack, even when private source maps are absent.
        const persistedStack = buildPersistedCrashStack(triage, stack);

        // A local or preview build is not a player. Its crash is in the log
        // line above; it never becomes a row the digest counts.
        const notProduction = nonProductionCrashReason({ url });
        if (notProduction) {
            console.warn('[client-crash] not persisted (%s):', notProduction, message);
            return res.status(200).json({
                ok: false,
                reason: notProduction,
                fingerprint: triage?.fingerprint || null,
                freshness: triage?.freshness?.status || 'active_regression',
            });
        }

        const expectedAuthReason = expectedAuthRejectionReason({
            errorName,
            code: clip(body.code, 120),
            errorCode: clip(body.error_code || body.errorCode, 120),
            message,
        });
        if (expectedAuthReason) {
            return res.status(200).json({
                ok: false,
                reason: expectedAuthReason,
                fingerprint: triage?.fingerprint || null,
                freshness: triage?.freshness?.status || 'active_regression',
            });
        }

        const supabase = getSupabase();
        if (!supabase) {
            // Still surface it in the function log so it is not lost entirely.
            console.warn('[client-crash] no service role key; crash not persisted:', message);
            return res.status(200).json({
                ok: false,
                reason: 'no-service-key',
                fingerprint: triage?.fingerprint || null,
                freshness: triage?.freshness?.status || 'active_regression',
            });
        }

        // [2026-12-10] Who crashed is the account the bearer token proves, or
        // nobody. It used to be body.userId, so anyone could file crash rows
        // under another player's account. A token that cannot be verified
        // (expired, auth down) stores no account; the crash is still kept.
        let userId = null;
        const bearer = typeof req.headers?.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
            ? req.headers.authorization.slice(7).trim()
            : '';
        if (bearer) {
            try {
                const { data: authData, error: authError } = await supabase.auth.getUser(bearer);
                if (!authError && authData?.user?.id) userId = authData.user.id;
            } catch (_) { /* attribution is optional; the crash row is not */ }
        }

        const { error } = await supabase.from('client_crash_log').insert({
            boundary,
            section: clip(body.section, 120),
            route,
            url,
            error_name: errorName,
            message,
            stack: persistedStack,
            component_stack: componentStack,
            user_agent: clip(body.userAgent || req.headers['user-agent'], 400),
            user_id: userId,
            embedded: body.embedded === true,
            build_sha: clip(clientBuildSha || process.env.VERCEL_GIT_COMMIT_SHA, 60),
        });

        if (error) {
            console.warn('[client-crash] insert failed:', error.message);
            return res.status(200).json({
                ok: false,
                reason: 'insert-failed',
                fingerprint: triage?.fingerprint || null,
                freshness: triage?.freshness?.status || 'active_regression',
            });
        }

        return res.status(200).json({
            ok: true,
            fingerprint: triage?.fingerprint || null,
            freshness: triage?.freshness?.status || 'active_regression',
        });
    } catch (err) {
        console.warn('[client-crash] handler internal error:', err?.message);
        return res.status(200).json({ ok: false, swallowed: true });
    }
}
