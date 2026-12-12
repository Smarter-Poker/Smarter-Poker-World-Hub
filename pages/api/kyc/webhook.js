/**
 * POST /api/kyc/webhook
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase 7.1.4 — Identity & KYC stub
 *
 * Receives KYC provider callbacks and updates profiles.kyc_status. Each
 * provider has its own signature verification scheme — we dispatch on the
 * `provider` query param. For the stub provider, the payload is trusted
 * locally (dev/staging only); in production a bearer secret guards the stub
 * endpoint so only admin tools can flip statuses.
 *
 * Query: ?provider=persona|veriff|jumio|onfido|stub
 * Body:  provider-specific JSON payload. Required canonical fields:
 *          { inquiry_id, outcome: 'approved'|'rejected'|'expired',
 *            rejection_reason?: string }
 * Auth:
 *   - stub: Bearer ${KYC_WEBHOOK_SECRET} (required — no anon access).
 *   - persona: HMAC-SHA256 signature in `Persona-Signature` header (TBD).
 *   - veriff: HMAC-SHA256 signature in `x-hmac-signature` header (TBD).
 *   - jumio/onfido: HTTP Basic or HMAC per provider (TBD).
 *
 * Response: { ok, user_id, previous_status, new_status }
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from "../../../src/lib/supabaseServerClient";
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { verifyWebhookTimestamp, claimWebhookEventId } from '../../../src/lib/security/webhookReplay.mjs';

const VALID_KYC_OUTCOMES = new Set(['approved', 'rejected', 'expired']);

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url =
            process.env.NEXT_PUBLIC_SUPABASE_URL ||
            "https://kuklfnapbkmacvwxktbh.supabase.co";
        const key =
            requireServiceRoleKey('kyc/webhook');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Provider-specific signature checks. Returns { ok, payload } or { ok: false, status, error }.
function verifyStub(req) {
    const secret = process.env.KYC_WEBHOOK_SECRET;
    if (!secret) {
        return {
            ok: false,
            status: 503,
            error: "KYC webhook is not configured"
        };
    }
    // [2026-12-10] Constant-time compare (authorizedAlert). Was `!==`.
    if (!authorizedAlert(req, secret)) {
        return { ok: false, status: 401, error: "Unauthorized" };
    }
    let payload;
    try {
        payload = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    } catch {
        return { ok: false, status: 400, error: "Invalid JSON payload" };
    }
    return { ok: true, payload };
}

// Persona / Veriff / Jumio / Onfido signature verification stubs.
// Replace each with real HMAC checks when the provider is selected.
function verifyNotYetImplemented(providerName) {
    return () => ({
        ok: false,
        status: 501,
        error: `${providerName} webhook signature verification not yet implemented`
    });
}

const VERIFIERS = {
    stub: verifyStub,
    persona: verifyNotYetImplemented("persona"),
    veriff: verifyNotYetImplemented("veriff"),
    jumio: verifyNotYetImplemented("jumio"),
    onfido: verifyNotYetImplemented("onfido")
};

export default async function handler(req, res) {
  try {

    if (req.method !== "POST") {
        return res.status(405).json({ error: "Method not allowed" });
    }

    const provider = (req.query.provider || "stub").toString().toLowerCase();
    const verifier = VERIFIERS[provider];
    if (!verifier) {
        return res.status(400).json({ error: `Unknown provider: ${provider}` });
    }

    const verified = verifier(req);
    if (!verified.ok) {
        return res.status(verified.status || 401).json({ error: verified.error || "Unauthorized" });
    }

    const payload = verified.payload;

    // Timestamp freshness replay protection (>5 min rejected when supplied)
    const suppliedTs = req.headers?.['x-webhook-timestamp'] ?? payload?.timestamp;
    if (suppliedTs !== undefined && suppliedTs !== null && suppliedTs !== '') {
        const freshness = verifyWebhookTimestamp(suppliedTs);
        if (!freshness.ok) {
            return res.status(401).json({ error: "Stale or invalid webhook timestamp" });
        }
    }

    const inquiry_id = typeof payload?.inquiry_id === 'string' ? payload.inquiry_id.trim() : '';
    const outcome = typeof payload?.outcome === 'string' ? payload.outcome.trim().toLowerCase() : '';

    if (!inquiry_id || inquiry_id.length > 128 || !VALID_KYC_OUTCOMES.has(outcome)) {
        return res
            .status(400)
            .json({ error: "Valid inquiry_id and outcome (approved|rejected|expired) are required" });
    }

    try {
        const supabase = getSupabase();

        // Durable event_id replay protection when a delivery/event id is supplied
        const rawEventId = String(
            req.headers?.['x-webhook-id'] || payload?.event_id || payload?.idempotency_key || ''
        ).trim();
        if (rawEventId) {
            const claim = await claimWebhookEventId(supabase, {
                provider: `kyc-${provider}`,
                eventId: rawEventId,
                ttlSeconds: 900,
            });
            if (claim.duplicate) {
                return res.status(200).json({ ok: true, duplicate: true });
            }
            if (claim.unavailable) {
                return res.status(503).json({ error: "Webhook idempotency service unavailable" });
            }
        }

        const { data, error } = await supabase.rpc("fn_kyc_resolve_inquiry", {
            p_inquiry_id: inquiry_id,
            p_outcome: outcome,
            p_rejection_reason: payload?.rejection_reason || null,
            p_raw_payload: payload
        });

        if (error) {
            console.warn("[kyc/webhook] RPC error:", error);
            return res.status(500).json({ error: 'Internal server error' });
        }

        if (!data?.ok) {
            return res.status(404).json(data);
        }

        return res.status(200).json(data);
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn("[kyc/webhook] unhandled:", err);
        return res
            .status(500)
            .json({ error: "Internal server error" });
    }

  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    console.warn('[API] Unhandled exception in handler:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
