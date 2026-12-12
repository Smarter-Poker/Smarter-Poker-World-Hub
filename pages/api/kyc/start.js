/**
 * POST /api/kyc/start
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase 7.1.4 — Identity & KYC stub
 *
 * Starts a KYC inquiry for the authenticated user. Returns an inquiry URL
 * that the client redirects the user to. For the stub provider, the URL
 * points at a local placeholder that can be used to simulate approval
 * via the admin tools. For Persona/Veriff/Jumio/Onfido, the URL is the
 * hosted flow issued by the provider.
 *
 * Body: { provider?: 'persona'|'veriff'|'jumio'|'onfido'|'stub', jurisdiction_country?: string }
 * Auth: Bearer <access_token>
 * Response: { ok, inquiry_id, provider, kyc_status, inquiry_url, is_stub }
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from "../../../src/lib/supabaseServerClient";
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';

import { rateLimit } from "../../../src/lib/apiRateLimit";
import { reportApiError } from '../../../src/lib/apiErrorHandler';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url =
            process.env.NEXT_PUBLIC_SUPABASE_URL ||
            "https://kuklfnapbkmacvwxktbh.supabase.co";
        const key =
            requireServiceRoleKey('kyc/start');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const DEFAULT_PROVIDER =
    process.env.KYC_PROVIDER || "stub"; // flip to 'persona' / 'veriff' post-launch
// The providers /api/kyc/webhook dispatches on. Nothing else is a provider.
const KYC_PROVIDERS = new Set(['persona', 'veriff', 'jumio', 'onfido', 'stub']);

export default async function handler(req, res) {
    if (req.method !== "POST") {
        return res.status(405).json({ error: "Method not allowed" });
    }

    // Rate-limit: 10 inquiry-starts/hour/IP (prevent probing + accidental loops)
    const rl = rateLimit(req, { max: 10, windowMs: 3600000 });
    if (!rl.ok) {
        return res
            .status(429)
            .json({ error: "Too many requests", retryAfter: rl.retryAfter });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Not authenticated" });
    }

    try {
        const token = authHeader.replace("Bearer ", "");
        const supabase = getSupabase();
        const { user, error: authError } = await getServerUserWithFallback(req, supabase);

        if (authError || !user) {
            return res.status(401).json({ error: "Invalid or expired session" });
        }

        const body =
            typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
        // [2026-12-10] The provider is one of the five the webhook knows, or
        // the request is refused. It used to be stored exactly as sent.
        const provider = body.provider == null || body.provider === '' ? DEFAULT_PROVIDER : body.provider;
        if (typeof provider !== 'string' || !KYC_PROVIDERS.has(provider)) {
            return res.status(400).json({ error: 'Unsupported verification provider' });
        }
        const jurisdiction_country = typeof body.jurisdiction_country === 'string' && body.jurisdiction_country.trim()
            ? body.jurisdiction_country.trim().slice(0, 64)
            : null;

        const { data, error } = await supabase.rpc("fn_kyc_start_inquiry", {
            p_user_id: user.id,
            p_provider: provider,
            p_jurisdiction_country: jurisdiction_country
        });

        if (error) {
            console.warn("[kyc/start] RPC error:", error);
            return res.status(500).json({ error: 'Internal server error' });
        }

        return res.status(200).json(data);
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn("[kyc/start] unhandled:", err);
        return res
            .status(500)
            .json({ error: 'Internal server error' });
    }
}
