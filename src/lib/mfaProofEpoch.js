/**
 * The second-factor proof epoch (2026-12-10, finding F2.12).
 *
 * A signed `mfa_session` / `mfa_trusted_device` cookie used to stay valid
 * after a password change, a re-enrolment or a factor that was turned off or
 * moved to another phone, because nothing in the signed payload could be
 * moved on the server. Club Arena migration 20261210071256 gave
 * user_mfa_factors a `proof_epoch` integer (NULL reads as 0, no browser grant).
 * The mint signs it into every proof (src/lib/mfaGate.js signMfaProofToken),
 * the Node verifiers refuse a proof signed with a lower epoch
 * (src/lib/adminSecondFactor.js, src/lib/mfaGate.js), and this file raises it.
 *
 * Raised by, through the service-role client:
 *   - pages/api/auth/mfa/disable.js      the factor is turned off
 *   - pages/api/auth/mfa/verify.js       the factor is (re-)enrolled
 *   - pages/api/sms/verify-otp.js        the factor is moved to a new number
 *   - pages/api/auth/password-changed-notice.js   the password was changed
 *
 * Raising also stamps updated_at, the moment an authenticator-app (aal2)
 * sign-in must postdate to count as a proof (src/lib/adminSecondFactor.js).
 *
 * PostgREST cannot write `proof_epoch = proof_epoch + 1`, so the raise is a
 * compare-and-set on the value read: of two raises at once, each moves the
 * counter past the value it read, and the counter only ever goes up. A proof
 * minted before a raise carries an epoch lower than the value after it.
 */

/**
 * A factor row's proof epoch: NULL, missing or not a non-negative integer
 * reads as 0. Same rule as proofEpochOf in src/lib/adminMfaProof.js, which
 * keeps its own copy because it is an import-free edge module.
 */
export function proofEpochOf(row) {
    const value = row?.proof_epoch;
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

const RAISE_ATTEMPTS = 6;

/**
 * The account's factor row as the verifiers need it.
 *   { ok: true, exists, enabled, epoch }
 *   { ok: false, error }   could not tell; callers refuse
 */
export async function readMfaProofFactor(db, userId) {
    try {
        const { data, error } = await db
            .from('user_mfa_factors')
            .select('enabled, proof_epoch')
            .eq('user_id', userId)
            .maybeSingle();
        if (error) return { ok: false, error };
        return { ok: true, exists: !!data, enabled: data?.enabled === true, epoch: proofEpochOf(data) };
    } catch (error) {
        return { ok: false, error };
    }
}

/**
 * Raise the account's proof epoch by one, voiding every second-factor proof
 * minted before. An account with no factor row has no proof to void.
 *   { ok: true, raised: true, epoch }   the new value
 *   { ok: true, raised: false }         no factor row
 *   { ok: false, error }                not raised
 */
export async function raiseMfaProofEpoch(db, userId) {
    if (typeof userId !== 'string' || !userId) return { ok: false, error: new Error('raiseMfaProofEpoch: a user id is required') };
    try {
        for (let attempt = 0; attempt < RAISE_ATTEMPTS; attempt += 1) {
            const { data: row, error: readError } = await db
                .from('user_mfa_factors')
                .select('proof_epoch')
                .eq('user_id', userId)
                .maybeSingle();
            if (readError) return { ok: false, error: readError };
            if (!row) return { ok: true, raised: false };
            const raw = row.proof_epoch;
            const next = proofEpochOf(row) + 1;
            let write = db
                .from('user_mfa_factors')
                // updated_at moves with the epoch (2026-12-11, wave 2): an
                // authenticator (aal2) sign-in verified before this moment is
                // void in src/lib/adminSecondFactor.js, as an older cookie is.
                .update({ proof_epoch: next, updated_at: new Date().toISOString() })
                .eq('user_id', userId);
            // Only the value read is replaced; NULL is matched as NULL.
            write = raw === null || raw === undefined ? write.is('proof_epoch', null) : write.eq('proof_epoch', raw);
            const { data: moved, error } = await write.select('proof_epoch');
            if (error) return { ok: false, error };
            if (Array.isArray(moved) && moved.length === 1) return { ok: true, raised: true, epoch: next };
            // Another raise moved it first: read again and move past that.
        }
        return { ok: false, error: new Error('the proof epoch kept moving') };
    } catch (error) {
        return { ok: false, error };
    }
}
