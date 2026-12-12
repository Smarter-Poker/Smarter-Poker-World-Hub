/* ═══════════════════════════════════════════════════════════════════════════
   MFA ENROLMENT — FINISH  ·  POST /api/auth/mfa/verify

   SMS FACTOR (Phase 6.1.27) — Aug 2026
   ─────────────────────────────────────────────────────────────────────────
   Confirms the texted code (6 digits since 2026-12-08) that /api/auth/mfa/setup sent, then flips
   `user_mfa_factors.enabled` to true. The old `speakeasy.totp.verify` path
   is gone entirely — there is no authenticator-app enrolment left to be
   half-finished.

   The code check comes from src/lib/mfaSmsCode.js. It used to be a private
   copy in this file, which meant the MFA namespacing (see that file's header
   — it is what stops an unauthenticated caller burning a victim's MFA
   challenge through /api/sms/verify-otp) applied to challenge.js and
   disable.js but NOT to enrolment. Three copies of an attempt counter is
   three chances for one to drift into a free guess.

   Identity is taken from the bearer JWT. The body supplies only the code
   (and optionally the challengeId issued by setup).

   Backup codes: still issued here, ten of them, sha256-hashed at rest and
   consumed through fn_consume_mfa_backup_code (see challenge.js /
   disable.js). They are the recovery path for a lost handset — the only
   way the SMS factor stays usable when the phone does not.
   ═══════════════════════════════════════════════════════════════════════════ */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import crypto from 'crypto';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { checkSmsCode, normalizePhone, isSendablePhone, factorSecretFor } from '../../../../src/lib/mfaSmsCode';
import { raiseMfaProofEpoch } from '../../../../src/lib/mfaProofEpoch';
import { record2faFailureAndAlert } from '../../../../src/lib/security/authAnomalyAlerts.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('auth/mfa/verify');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
    if (!applyRateLimit(req, res, LIMITS.auth)) return;

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const supabase = getSupabase();

    // ── Identity: JWT ONLY. ─────────────────────────────────────────────
    if (!req.headers.authorization) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    const { user, error: authError } = await getServerUserWithFallback(req, supabase);
    if (authError || !user) {
        return res.status(401).json({ error: 'Invalid session' });
    }

    const { code, challengeId } = req.body || {};
    if (!code) {
        return res.status(400).json({ error: 'Verification code is required' });
    }

    // ── Must have started enrolment. ────────────────────────────────────
    const { data: factor, error: factorError } = await supabase
        .from('user_mfa_factors')
        .select('enabled, secret')
        .eq('user_id', user.id)
        .maybeSingle();

    if (factorError || !factor) {
        return res.status(404).json({ error: 'Two-factor setup has not been started. Call /api/auth/mfa/setup first.' });
    }
    // [2026-12-11, wave 2] Adding the text code beside the authenticator app.
    const addingTextCode = factor.enabled === true && factor.secret === 'totp';
    if (factor.enabled === true && !addingTextCode) {
        return res.status(409).json({ error: 'Two-factor authentication is already enabled.' });
    }

    // ── The code was texted to the account's verified phone. ────────────
    const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('phone, phone_verified')
        .eq('id', user.id)
        .maybeSingle();

    if (profileError) {
        console.warn('[mfa/verify] Profile lookup failed:', profileError.message);
        return res.status(503).json({ error: 'Unable to verify right now. Please try again.' });
    }

    const phone = profile?.phone ? normalizePhone(profile.phone) : null;
    if (!phone || !isSendablePhone(phone) || profile?.phone_verified !== true) {
        return res.status(400).json({
            error: 'Add and verify a mobile phone number on your account first - your text-message codes are sent there.',
            code: 'PHONE_NOT_VERIFIED',
            requiresPhoneVerification: true,
        });
    }

    const check = await checkSmsCode(supabase, phone, code, challengeId, { userId: user.id });
    if (!check.ok) {
        await record2faFailureAndAlert({ db: supabase, userId: user.id, method: 'sms_enrol', route: '/api/auth/mfa/verify' });
        const { ok, status, ...rest } = check;
        return res.status(status).json(rest);
    }

    if (addingTextCode) {
        // A factor was added and none taken away: nothing to revoke, and the
        // backup codes issued with the authenticator app stay as they are.
        const { error: bindError } = await supabase
            .from('user_mfa_factors')
            .update({ secret: factorSecretFor(phone), updated_at: new Date().toISOString() })
            .eq('user_id', user.id)
            .eq('secret', 'totp');
        if (bindError) {
            console.warn('[mfa/verify] Error adding the text code:', bindError.message);
            return res.status(500).json({ error: 'Failed to turn on text-message codes' });
        }
        return res.status(200).json({
            success: true,
            method: 'sms',
            backupCodes: [],
            message: 'Text-message codes are on beside your authenticator app.',
        });
    }

    // ── A (re-)enrolment voids every proof minted before (F2.12). ───────
    const raised = await raiseMfaProofEpoch(supabase, user.id);
    if (!raised.ok) {
        console.warn('[mfa/verify] proof epoch not raised:', raised.error?.message || raised.error);
        return res.status(503).json({ error: 'Unable to verify right now. Please try again.' });
    }

    // ── Enable the factor + issue single-use backup codes. ──────────────
    const backupCodes = Array.from({ length: 10 }, () =>
        crypto.randomBytes(4).toString('hex').toUpperCase(),
    );
    const hashedBackupCodes = backupCodes.map((c) =>
        crypto.createHash('sha256').update(c).digest('hex'),
    );

    const { error: enableError } = await supabase
        .from('user_mfa_factors')
        .update({
            enabled: true,
            // Bind the factor to the number that just proved itself. Codes go
            // here from now on, whatever profiles.phone says later (F2.3).
            secret: factorSecretFor(phone),
            // 2026-08-15 CHECK 13: verified_at is not a column (real: updated_at)
            updated_at: new Date().toISOString(),
            backup_codes: hashedBackupCodes,
        })
        .eq('user_id', user.id);

    if (enableError) {
        console.warn('[mfa/verify] Error enabling MFA:', enableError.message);
        return res.status(500).json({ error: 'Failed to enable two-factor authentication' });
    }

    return res.status(200).json({
        success: true,
        method: 'sms',
        backupCodes,
        message: 'Two-factor authentication is on. We will text you a code when you need to confirm a sensitive action.',
    });

  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch (_e) { console.warn('[App] Handled exception:', _e?.message || _e); }
    console.warn('[mfa/verify] Error:', err);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}
