/* ═══════════════════════════════════════════════════════════════════════════
   AUTHENTICATOR APP  ·  POST /api/auth/mfa/authenticator
   Body: { action: 'activate' | 'proof' | 'remove', rememberDevice?, backupCode? }
   (2026-12-11, security wave 2)
   ─────────────────────────────────────────────────────────────────────────
   WHY. The text-message code is defeated by a SIM swap, and it never reached
   the Supabase token, so the Club Arena and Club Commander staff doors could
   not see it. An authenticator app (Supabase Auth MFA TOTP) is the second
   choice beside it: the same factor Club Arena and Commander staff enrol, the
   same module shape (src/lib/secondFactor/totp.js).

   The browser does the code work through supabase-js (enrol, challenge,
   verify), which turns its session into aal2. Every action here then needs
   the request's OWN bearer to prove, signature verified, that a code from the
   app was verified for this user in the last five minutes, and not before
   the factor row's last change (the proof epoch moves updated_at):

     activate  the app was just enrolled (or already was, from Club Arena or
               Commander). Turns the account's two-factor on with it. A new
               factor row is 'totp' only, its proof epoch is raised, and ten
               one-time backup codes are issued (hashed at rest, shown once,
               consumed by fn_consume_mfa_backup_code exactly like the text
               code's). An account that already has the text code keeps it
               and its backup codes. Mints the proof cookies for this browser.
     proof     sign-in or step-up with the app: mints the same mfa_session /
               mfa_trusted_device cookies challenge.js mints for a text code,
               so every gate that honours a text code honours the app.
     remove    needs a current code (a fresh aal2) OR one backup code (the
               lost-phone path). Deletes the factor in Supabase Auth, raises
               the proof epoch, and if the app was the only factor turns
               two-factor off. Clears this browser's proof cookies and tells
               the account holder.

   Identity comes from the bearer only. The body never names a user.
   ═══════════════════════════════════════════════════════════════════════════ */

import crypto from 'crypto';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback, verifySupabaseJwt } from '../../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { resolveMfaSigningSecret } from '../../../../src/lib/adminMfaProof.js';
import { signMfaProofToken } from '../../../../src/lib/mfaGate';
import { raiseMfaProofEpoch, proofEpochOf } from '../../../../src/lib/mfaProofEpoch';
import { sendAccountSecurityNotice, isAuthenticatorOnlyFactor, AUTHENTICATOR_FACTOR_SECRET } from '../../../../src/lib/mfaSmsCode';
import {
    bearerTokenOf,
    deleteAuthenticatorFactors,
    factorChangedAtMs,
    freshAuthenticatorProof,
    listAuthenticatorFactors,
} from '../../../../src/lib/authenticatorFactor';
import { record2faFailureAndAlert } from '../../../../src/lib/security/authAnomalyAlerts.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('auth/mfa/authenticator');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Keep in lockstep with challenge.js, src/lib/mfaGate.js and middleware.ts.
const MFA_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const TRUSTED_DEVICE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const COOKIE_FLAGS = 'Path=/; HttpOnly; Secure; SameSite=Lax';
const BACKUP_CODE_COUNT = 10;

function looksLikeBackupCode(code) {
    return /^[0-9a-fA-F]{8}$/.test(String(code || '').trim());
}

function hashBackupCode(code) {
    return crypto.createHash('sha256').update(String(code).trim().toUpperCase()).digest('hex');
}

function newBackupCodes() {
    const plain = Array.from({ length: BACKUP_CODE_COUNT }, () => crypto.randomBytes(4).toString('hex').toUpperCase());
    return { plain, hashed: plain.map(hashBackupCode) };
}

/** The proof cookies challenge.js mints, at `epoch`. */
function proofCookies(userId, epoch, secret, rememberDevice) {
    const issuedAt = Date.now();
    const cookies = [
        `mfa_session=${signMfaProofToken(userId, issuedAt, secret, epoch)}; ${COOKIE_FLAGS}; Max-Age=${MFA_TOKEN_TTL_MS / 1000}`,
    ];
    let trustedUntil = null;
    if (rememberDevice !== false) {
        const trustedIssuedAt = issuedAt + 1; // distinct from the session token, as in challenge.js
        cookies.push(`mfa_trusted_device=${signMfaProofToken(userId, trustedIssuedAt, secret, epoch)}; ${COOKIE_FLAGS}; Max-Age=${TRUSTED_DEVICE_TTL_MS / 1000}`);
        trustedUntil = new Date(trustedIssuedAt + TRUSTED_DEVICE_TTL_MS).toISOString();
    } else {
        cookies.push(`mfa_trusted_device=; ${COOKIE_FLAGS}; Max-Age=0`);
    }
    return { cookies, verifiedUntil: new Date(issuedAt + MFA_TOKEN_TTL_MS).toISOString(), trustedUntil };
}

async function readFactorRow(db, userId) {
    const { data, error } = await db
        .from('user_mfa_factors')
        .select('enabled, secret, proof_epoch, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
    return { row: data || null, error };
}

async function verifiedClaims(req) {
    const token = bearerTokenOf(req);
    if (!token) return null;
    try {
        return (await verifySupabaseJwt(token)) || null;
    } catch (_e) {
        return null;
    }
}

const CODE_REFUSAL = {
    error: 'Enter A Current Code From Your Authenticator App First.',
    code: 'AUTHENTICATOR_CODE_REQUIRED',
    requiresAuthenticatorCode: true,
};

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    if (!applyRateLimit(req, res, LIMITS.auth)) return;
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }
    if (!req.headers.authorization) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    const db = getSupabase();
    const { user, error: authError } = await getServerUserWithFallback(req, db);
    if (authError || !user) {
        return res.status(401).json({ error: 'Invalid session' });
    }

    const action = String(req.body?.action || '');
    if (!['activate', 'proof', 'remove'].includes(action)) {
        return res.status(400).json({ error: 'Unknown action', code: 'BAD_ACTION' });
    }

    const { row: factor, error: factorError } = await readFactorRow(db, user.id);
    if (factorError) {
        console.warn('[mfa/authenticator] Factor lookup failed:', factorError.message);
        return res.status(503).json({ error: 'Second Factor Could Not Be Checked. Try Again', code: 'mfa_unavailable' });
    }
    const listed = await listAuthenticatorFactors(db, user.id);
    if (!listed.ok) {
        console.warn('[mfa/authenticator] Factor list failed:', listed.error?.message || listed.error);
        return res.status(503).json({ error: 'Second Factor Could Not Be Checked. Try Again', code: 'mfa_unavailable' });
    }

    const claims = await verifiedClaims(req);
    const rowOn = factor?.enabled === true;
    const now = Date.now();

    // ── REMOVE ────────────────────────────────────────────────────────────
    if (action === 'remove') {
        if (listed.all.length === 0 && !(rowOn && isAuthenticatorOnlyFactor(factor?.secret))) {
            return res.status(404).json({ error: 'No Authenticator App Is Set Up On This Account', code: 'AUTHENTICATOR_NOT_ENABLED' });
        }
        const backupCode = typeof req.body?.backupCode === 'string' ? req.body.backupCode.trim() : '';
        let proven = false;
        let via = 'authenticator';
        if (backupCode) {
            if (!looksLikeBackupCode(backupCode)) {
                return res.status(400).json({ error: 'Backup Codes Are 8 Characters.' });
            }
            const { data: rpcResult, error: rpcError } = await db.rpc('fn_consume_mfa_backup_code', {
                p_user_id: user.id,
                p_hashed_code: hashBackupCode(backupCode),
            });
            if (rpcError) {
                console.warn('[mfa/authenticator] consume RPC error:', rpcError.message);
                return res.status(503).json({ error: 'Backup Code Could Not Be Checked. Try Again' });
            }
            const r = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
            if (!r?.consumed) {
                await record2faFailureAndAlert({ db, userId: user.id, method: 'backup_code', route: '/api/auth/mfa/authenticator' });
                return res.status(400).json({ error: 'Invalid Or Already Used Backup Code' });
            }
            proven = true;
            via = 'backup_code';
        } else {
            proven = freshAuthenticatorProof(claims, user.id, { now, notBefore: rowOn ? factorChangedAtMs(factor) : undefined }).ok;
        }
        if (!proven) {
            await record2faFailureAndAlert({ db, userId: user.id, method: 'totp_remove', route: '/api/auth/mfa/authenticator' });
            return res.status(403).json(CODE_REFUSAL);
        }

        // Void every proof first: if this cannot happen, nothing changes.
        const raised = await raiseMfaProofEpoch(db, user.id);
        if (!raised.ok) {
            console.warn('[mfa/authenticator] proof epoch not raised:', raised.error?.message || raised.error);
            return res.status(503).json({ error: 'Unable To Update Two-Factor Right Now. Please Try Again.' });
        }
        const deleted = await deleteAuthenticatorFactors(db, user.id, listed.all);
        if (!deleted.ok) {
            console.warn('[mfa/authenticator] factor delete failed:', deleted.error?.message || deleted.error);
            return res.status(503).json({ error: 'Unable To Remove The Authenticator App Right Now. Please Try Again.' });
        }
        let twoFactorOff = false;
        if (rowOn && isAuthenticatorOnlyFactor(factor?.secret)) {
            const { error: offError } = await db
                .from('user_mfa_factors')
                .update({ enabled: false, disabled_at: new Date().toISOString(), backup_codes: [] })
                .eq('user_id', user.id);
            if (offError) {
                console.warn('[mfa/authenticator] turning two-factor off failed:', offError.message);
                return res.status(503).json({ error: 'Unable To Update Two-Factor Right Now. Please Try Again.' });
            }
            twoFactorOff = true;
        }
        await sendAccountSecurityNotice({
            userId: user.id,
            email: typeof user.email === 'string' ? user.email : '',
            phone: '',
            what: twoFactorOff
                ? 'The authenticator app was removed and two-factor sign-in was turned off on your Smarter.Poker account.'
                : 'The authenticator app was removed from your Smarter.Poker account. Text-message codes stay on.',
        });
        res.setHeader('Set-Cookie', [
            `mfa_session=; ${COOKIE_FLAGS}; Max-Age=0`,
            `mfa_trusted_device=; ${COOKIE_FLAGS}; Max-Age=0`,
        ]);
        return res.status(200).json({ success: true, removed: true, twoFactorOff, via });
    }

    // ── ACTIVATE and PROOF both need a fresh code from a verified factor ──
    if (listed.verified.length === 0) {
        return res.status(400).json({ error: 'No Authenticator App Is Set Up On This Account', code: 'AUTHENTICATOR_NOT_ENABLED' });
    }
    const signing = resolveMfaSigningSecret(process.env);
    if (!signing) {
        console.warn('[mfa/authenticator] MFA_SESSION_SECRET not configured');
        return res.status(500).json({ error: 'MFA service not configured' });
    }
    const rememberDevice = req.body?.rememberDevice !== false;

    if (action === 'proof') {
        if (!rowOn) {
            return res.status(400).json({ error: 'Two-Factor Is Not Turned On For This Account', code: 'MFA_NOT_ENABLED' });
        }
        const fresh = freshAuthenticatorProof(claims, user.id, { now, notBefore: factorChangedAtMs(factor) });
        if (!fresh.ok) {
            await record2faFailureAndAlert({ db, userId: user.id, method: 'totp_proof', route: '/api/auth/mfa/authenticator' });
            return res.status(403).json(CODE_REFUSAL);
        }
        const minted = proofCookies(user.id, proofEpochOf(factor), signing.secret, rememberDevice);
        res.setHeader('Set-Cookie', minted.cookies);
        return res.status(200).json({
            success: true,
            method: 'authenticator',
            mfaVerifiedUntil: minted.verifiedUntil,
            deviceTrusted: rememberDevice,
            deviceTrustedUntil: minted.trustedUntil,
        });
    }

    // action === 'activate'
    // The code may be older than the row's last change only for a row that is
    // not on yet (a fresh enrolment); an enabled row's change voids it.
    const fresh = freshAuthenticatorProof(claims, user.id, { now, notBefore: rowOn ? factorChangedAtMs(factor) : undefined });
    if (!fresh.ok) {
        await record2faFailureAndAlert({ db, userId: user.id, method: 'totp_activate', route: '/api/auth/mfa/authenticator' });
        return res.status(403).json(CODE_REFUSAL);
    }

    if (rowOn) {
        // Already on (text code, or the app already). Nothing to revoke: a
        // factor was added, none taken away. Keep the backup codes.
        const minted = proofCookies(user.id, proofEpochOf(factor), signing.secret, rememberDevice);
        res.setHeader('Set-Cookie', minted.cookies);
        await sendAccountSecurityNotice({
            userId: user.id,
            email: typeof user.email === 'string' ? user.email : '',
            phone: '',
            what: 'An authenticator app was turned on for two-factor sign-in on your Smarter.Poker account.',
        });
        return res.status(200).json({ success: true, method: 'authenticator', backupCodes: [], keptExisting: true });
    }

    // A new (or re-)enrolment: the app is the only factor.
    const codes = newBackupCodes();
    const patch = {
        enabled: true,
        secret: AUTHENTICATOR_FACTOR_SECRET,
        backup_codes: codes.hashed,
        updated_at: new Date().toISOString(),
    };
    const write = factor
        ? await db.from('user_mfa_factors').update(patch).eq('user_id', user.id)
        : await db.from('user_mfa_factors').insert({ user_id: user.id, ...patch });
    if (write.error) {
        console.warn('[mfa/authenticator] enabling failed:', write.error.message);
        return res.status(500).json({ error: 'Failed To Turn On Two-Factor' });
    }
    // A (re-)enrolment voids every proof minted before (F2.12).
    const raised = await raiseMfaProofEpoch(db, user.id);
    if (!raised.ok || !Number.isSafeInteger(raised.epoch)) {
        console.warn('[mfa/authenticator] proof epoch not raised:', raised.error?.message || raised.error);
        return res.status(503).json({ error: 'Two-Factor Is On, But This Device Could Not Be Confirmed. Sign In Again With Your Code.' });
    }
    const minted = proofCookies(user.id, raised.epoch, signing.secret, rememberDevice);
    res.setHeader('Set-Cookie', minted.cookies);
    await sendAccountSecurityNotice({
        userId: user.id,
        email: typeof user.email === 'string' ? user.email : '',
        phone: '',
        what: 'Two-factor sign-in with an authenticator app was turned on for your Smarter.Poker account.',
    });
    return res.status(200).json({ success: true, method: 'authenticator', backupCodes: codes.plain });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch (_e) { console.warn('[App] Handled exception:', _e?.message || _e); }
    console.warn('[mfa/authenticator] Error:', err);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}
