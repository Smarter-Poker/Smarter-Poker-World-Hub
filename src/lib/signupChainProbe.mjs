/**
 * THE SIGNUP CHAIN, WALKED ONCE A DAY (2026-12-31).
 *
 * signup -> phone verified -> email verified -> the free 25 chips, on the
 * throwaway account /api/cron/signup-probe makes and deletes. The account is set
 * up as a Facebook signup that skipped the email, the only kind that has to
 * prove both, and the database is asked for the free chips at each step:
 *
 *   nothing proven   phone_not_verified
 *   phone proven     email_not_verified
 *   both proven      ineligible_account
 *
 * The last answer is the proof. fn_ca_signup_bonus gives it only after the phone
 * and the email gates have both let the account through, and it refuses because
 * the address ends in .invalid. NOTHING CAN BE PAID: sp_real_humans leaves out
 * every .invalid address, and behind it the free gate refuses an account no
 * device has been seen on. So this proves the gates, not the payment itself.
 * No text or email is sent: the two proofs are written the way the routes
 * write them, by the service role, with no phone number.
 */
export const LIVE_ART = Object.freeze([
    '/images/micro-tasks/email-verify-envelope-burst.webp',
    '/images/micro-tasks/shield-checkmark-chips.webp',
    '/images/micro-tasks/vault-door-chip-spill.webp',
    '/images/micro-tasks/kings-club-crown-cushion-chip-wall.webp',
]);
const PROBE_ADDRESS = /^signup-probe-\d+-[a-z0-9]+@example\.invalid$/;
export const isProbeAddress = (email) => PROBE_ADDRESS.test(String(email || ''));

const failed = (error, extra = {}) => ({ ok: false, error, ...extra });

async function askForFreeChips(admin, userId, expected) {
    const { data, error } = await admin.rpc('fn_ca_signup_bonus', { p_user_id: userId });
    if (error) return failed(error.message, { expected });
    if (data?.success === true || Number(data?.amount) > 0) return failed('a test account was paid', { expected, answer: data });
    return data?.status === expected ? { ok: true, status: expected } : failed(`answered ${data?.status}`, { expected });
}

/** True, false, or null when the database would not say. */
async function inABreak(admin) {
    const answers = await Promise.all([admin.rpc('fn_platform_frozen'), admin.rpc('fn_entry_purchases_frozen')]);
    if (answers.some((a) => a.data === true)) return true;
    return answers.every((a) => !a.error && a.data === false) ? false : null;
}

/** Each step depends on the one before, so the first broken one ends the walk. */
export async function walkSignupChain(admin, { userId, email }) {
    const checks = {};
    if (!isProbeAddress(email)) return { chain_account: failed('not a probe address') };

    const { data: made, error: madeError } = await admin.auth.admin.updateUserById(userId, {
        app_metadata: { provider: 'facebook', providers: ['facebook'] },
    });
    checks.chain_account = !madeError && made?.user?.app_metadata?.provider === 'facebook'
        ? { ok: true } : failed(madeError?.message || 'the account was not set up as a Facebook signup');
    if (!checks.chain_account.ok) return checks;

    checks.chips_need_the_phone = await askForFreeChips(admin, userId, 'phone_not_verified');
    if (!checks.chips_need_the_phone.ok) return checks;

    const { data: phone, error: phoneError } = await admin.from('profiles')
        .update({ phone_verified: true }).eq('id', userId).select('phone_verified').maybeSingle();
    checks.phone_verified = !phoneError && phone?.phone_verified === true
        ? { ok: true } : failed(phoneError?.message || 'the phone did not stay verified');
    if (!checks.phone_verified.ok) return checks;

    checks.chips_need_the_email = await askForFreeChips(admin, userId, 'email_not_verified');
    if (!checks.chips_need_the_email.ok) return checks;

    const { data: proven, error: provenError } = await admin.auth.admin.updateUserById(userId, { email_confirm: true });
    const { data: profile, error: profileError } = await admin.from('profiles')
        .select('email_verified').eq('id', userId).maybeSingle();
    checks.email_verified = !provenError && proven?.user?.email_confirmed_at && profile?.email_verified === true
        ? { ok: true } : failed(provenError?.message || profileError?.message || 'the confirmed email did not reach the profile');
    if (!checks.email_verified.ok) return checks;

    // In a break the answer is 'frozen' and the account is put on a list to be
    // paid later, so it is not asked. Said as not checked, never as passed.
    const paused = await inABreak(admin);
    if (paused === null) checks.chips_open_when_both_are_proven = failed('the database would not say whether it is in a break');
    else if (paused) checks.chips_open_when_both_are_proven = { ok: null, not_checked: 'the platform was in a break' };
    else checks.chips_open_when_both_are_proven = await askForFreeChips(admin, userId, 'ineligible_account');
    return checks;
}

/** The published verify page and its artwork, as a player's browser asks for them. */
export async function checkLivePages({ fetchImpl = fetch, base = 'https://smarter.poker', timeoutMs = 8000 } = {}) {
    const get = async (path, type, holds) => {
        try {
            const res = await fetchImpl(`${base}${path}`, {
                redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'smarter-poker-probe/1.0' },
            });
            const body = holds ? await res.text() : (await res.body?.cancel?.(), '');
            const got = res.headers.get('content-type') || '';
            if (res.status !== 200) return `${path}: ${res.status}`;
            if (!got.startsWith(type)) return `${path}: ${got || 'no type'}`;
            return holds && !holds.test(body) ? `${path}: not the verify page` : null;
        } catch (error) {
            return `${path}: ${error?.name === 'TimeoutError' ? 'timed out' : error?.message || error}`;
        }
    };
    const [page, ...art] = await Promise.all([
        get('/hub/verify-phone', 'text/html', /pages\/hub\/verify-phone-[^"]+\.js/),
        ...LIVE_ART.map((src) => get(src, 'image/')),
    ]);
    const broken = art.filter(Boolean);
    return {
        verify_page_live: page ? failed(page) : { ok: true },
        verify_art_live: broken.length ? failed(broken.join('; ')) : { ok: true, images: LIVE_ART.length },
    };
}

/** Accounts an earlier run could not delete. Best effort: today's own account has its own check. */
export async function sweepOldProbeAccounts(admin, { now = Date.now(), limit = 5 } = {}) {
    try {
        const { data, error } = await admin.from('profiles').select('id, email, created_at')
            .like('email', 'signup-probe-%@example.invalid')
            .lt('created_at', new Date(now - 3_600_000).toISOString())
            .order('created_at', { ascending: true }).limit(limit);
        if (error) return { ok: true, error: error.message };
        const out = { ok: true, found: 0, deleted: 0 };
        for (const row of data || []) {
            if (!isProbeAddress(row.email)) continue;
            out.found += 1;
            const { error: deleteError } = await admin.auth.admin.deleteUser(row.id);
            if (deleteError) out.error = deleteError.message;
            else out.deleted += 1;
        }
        return out;
    } catch (error) {
        return { ok: true, error: error?.message || String(error) };
    }
}
