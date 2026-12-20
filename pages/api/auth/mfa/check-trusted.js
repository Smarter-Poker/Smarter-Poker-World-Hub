/* ═══════════════════════════════════════════════════════════════════════════
   MFA STATUS + TRUSTED-DEVICE EXCHANGE  ·  POST /api/auth/mfa/check-trusted

   SMS FACTOR + 30-DAY TRUSTED DEVICE (Phase 6.1.27) — Aug 2026
   ─────────────────────────────────────────────────────────────────────────
   Called by pages/auth/login.js immediately after a successful password
   sign-in. It answers, in ONE round trip, the only two questions the client
   has at that moment:

     mfaEnabled  — is there a second factor on this account at all?
     trusted     — does this browser hold a live 30-day trusted device?

   If both are true it mints a fresh 12-hour `mfa_session` so every
   server-side gate is satisfied immediately, and login proceeds straight to
   the hub. That exchange is what makes "one code every 30 days" true in
   practice: the trusted cookie by itself already satisfies mfaGate, but
   handing back a session cookie too keeps the 12-hour token in circulation
   for anything that inspects it directly.

   If `mfaEnabled` is false, login proceeds — MFA is opt-in per account.
   If `mfaEnabled` is true and `trusted` is false, the client sends the user
   to /auth/mfa for a text code.

   Verification is delegated to src/lib/mfaGate.js — this route used to
   re-implement the HMAC check inline with a plain `!==` comparison rather
   than a constant-time one, and with no user-id binding on the session
   cookie it issued.
   ═══════════════════════════════════════════════════════════════════════════ */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { resolveMfaSigningSecret } from '../../../../src/lib/adminMfaProof.js';
import { verifyTrustedDevice, signMfaProofToken } from '../../../../src/lib/mfaGate';
import { listAuthenticatorFactors, factorMethods } from '../../../../src/lib/authenticatorFactor';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('auth/mfa/check-trusted');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const MFA_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;


export default async function handler(req, res) {
  try {
    if (!applyRateLimit(req, res, LIMITS.auth)) return;

    if (req.method !== 'POST' && req.method !== 'GET') {
        return res.status(405).json({ error: 'Method not allowed' });
    }
    const isReadOnlyStatus = req.method === 'GET';
    if (isReadOnlyStatus) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
    }

    const supabase = getSupabase();

    if (!req.headers.authorization) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    const { user, error: authErr } = await getServerUserWithFallback(req, supabase);
    if (authErr || !user) {
        return res.status(401).json({ error: 'Invalid session' });
    }

    // ── Is there a factor at all? ───────────────────────────────────────
    const { data: factor, error: factorError } = await supabase
        .from('user_mfa_factors')
        .select('enabled, proof_epoch, secret')
        .eq('user_id', user.id)
        .maybeSingle();

    if (factorError) {
        // [2026-12-10] "Could not tell" is not "no second factor". This used
        // to answer 200 { mfaEnabled: false }, a false statement the settings
        // card then showed as "off". It now answers 503. The login page treats
        // any non-200 as "do not prompt" and lets the player in, as before;
        // every server-side gate still enforces independently via mfaGate.
        console.warn('[mfa/check-trusted] Factor lookup failed:', factorError.message);
        return res.status(503).json({ error: 'Second Factor Could Not Be Checked. Try Again', code: 'mfa_unavailable' });
    }

    const mfaEnabled = factor?.enabled === true;
    if (!mfaEnabled) {
        return res.status(200).json({ mfaEnabled: false, trusted: false, methods: { sms: false, authenticator: false, preferred: null } });
    }

    // [2026-12-11, wave 2] Which factors are on: the text code, the
    // authenticator app, or both. The app is preferred when it is on. An
    // unreadable factor list reads as "unknown" (null), never "off".
    const listed = await listAuthenticatorFactors(supabase, user.id);
    const methods = factorMethods(factor, listed.ok ? listed.verified : null);

    // ── Does this browser hold a live 30-day trusted device? ────────────
    const trusted = verifyTrustedDevice(req, user.id);
    if (!trusted.ok) {
        return res.status(200).json({ mfaEnabled: true, trusted: false, reason: trusted.reason, methods });
    }
    // [2026-12-10, F2.12] A trusted device signed before the factor's proof
    // epoch was last raised (password change, re-enrolment, factor moved) is
    // void, and must not mint a fresh session at the new epoch.
    const proofEpoch = Number.isSafeInteger(factor?.proof_epoch) && factor.proof_epoch >= 0 ? factor.proof_epoch : 0;
    if (!(trusted.epoch >= proofEpoch)) {
        return res.status(200).json({ mfaEnabled: true, trusted: false, reason: 'Second factor was reset on this account - please re-verify', methods });
    }

    // Read-only GET requests (used by OperatorConsoleShell status pills) inspect
    // factor and trusted-device state without mutating cookies or minting a session.
    if (isReadOnlyStatus) {
        return res.status(200).json({
            mfaEnabled: true,
            trusted: true,
            methods,
        });
    }

    // ── Trusted. Mint a fresh 12h session cookie. ───────────────────────
    const secret = resolveMfaSigningSecret(process.env)?.secret || null;

    if (!secret) {
        console.warn('[mfa/check-trusted] MFA_SESSION_SECRET not configured');
        return res.status(500).json({ error: 'MFA service not configured' });
    }

    const issuedAt = Date.now();
    res.setHeader(
        'Set-Cookie',
        `mfa_session=${signMfaProofToken(user.id, issuedAt, secret, proofEpoch)}; Path=/; Max-Age=${MFA_TOKEN_TTL_MS / 1000}; HttpOnly; Secure; SameSite=Lax`,
    );

    return res.status(200).json({
        mfaEnabled: true,
        trusted: true,
        methods,
        mfaVerifiedUntil: new Date(issuedAt + MFA_TOKEN_TTL_MS).toISOString(),
    });

  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch (_e) { console.warn('[App] Handled exception:', _e?.message || _e); }
    console.warn('[mfa/check-trusted] Error:', err);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}
