// LAW: A FACEBOOK SIGNUP THAT SKIPPED ITS EMAIL IS TOLD WHAT TO VERIFY FOR THE 25 CHIPS (Dan, 2026-12-31).
// Once each, naming exactly what is missing, and the page it opens asks for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classifyMessage } from '../src/lib/promoCampaigns/promoLimit.mjs';
import { runVerifyForChips, verifyForChipsCopy, verifyForChipsKey } from '../src/lib/promoCampaigns/verifyForChips.mjs';
import { isFacebookSignupWithoutEmail, resolveUserKingsClubAdOffer } from '../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const A = '11111111-1111-4111-8111-111111111111';
const facebook = { id: A, email: '', app_metadata: { provider: 'facebook' }, created_at: '2026-12-30T10:00:00Z' };

function world({ needs = { needs_email: true, needs_phone: true }, user = facebook, answer = null } = {}) {
    const bell = [];
    const sb = {
        auth: { admin: { getUserById: async () => ({ data: { user }, error: null }) } },
        rpc: async (name) => { assert.equal(name, 'fn_signup_chips_waiting_on_verification'); return { data: [{ user_id: A, ...needs }], error: null }; },
    };
    const push = async (key, userId, send) => { assert.equal(key, verifyForChipsKey(A)); assert.equal(userId, A); return answer || send(); };
    return { bell, run: () => runVerifyForChips(sb, { push, notify: async (_sb, n) => { bell.push(n); return { ok: true }; } }) };
}

test('it names exactly what is missing, and opens the verify page', async () => {
    for (const [needs, words] of [[{ needs_email: true, needs_phone: true }, /Email And Phone Number/], [{ needs_email: true, needs_phone: false }, /Verify Your Email To Get/], [{ needs_email: false, needs_phone: true }, /Verify Your Phone Number To Get/]]) {
        const w = world({ needs });
        assert.equal((await w.run()).told, 1);
        assert.match(w.bell[0].title, words);
        assert.match(w.bell[0].title, /25 Free Chips/);
        assert.match(w.bell[0].body, /25 Chip Bonus/);
        assert.equal(w.bell[0].url, '/hub/verify-phone');
    }
    const both = verifyForChipsCopy({ needsEmail: true, needsPhone: true });
    assert.ok(both.title.length <= 120 && both.body.length <= 500);
});

test('it goes through the gate that keeps the receipt and the player choices', async () => {
    assert.deepEqual(classifyMessage(verifyForChipsKey(A)), { kind: 'timed', stage: 'verify_for_chips' });
    const stopped = world({ answer: { ok: false, blocked: true } });
    assert.equal((await stopped.run()).blocked, 1);
    assert.equal(stopped.bell.length, 0);
    const probe = world({ user: { id: A, email: 'x@probe.smarter.poker' } });
    assert.equal((await probe.run()).skipped, 1);
    assert.match(read('pages/api/messenger/dispatch-scheduled.js'), /await tellWhoMustVerify\(getSupabase\(\), req\);\s+const chipsWaiting = await emailWhoseChipsWait\(getSupabase\(\), req\);\s+const vipNudges/);
});

test('a Facebook signup with no email has the chips reserved, so the page asks for the email', async () => {
    assert.equal(isFacebookSignupWithoutEmail(facebook), true);
    assert.equal(isFacebookSignupWithoutEmail({ ...facebook, email_confirmed_at: '2026-12-30T10:00:00Z' }), false);
    assert.equal(isFacebookSignupWithoutEmail({ ...facebook, app_metadata: { provider: 'google' } }), false);
    assert.equal(isFacebookSignupWithoutEmail({ ...facebook, created_at: '2026-12-20T10:00:00Z' }), false, 'only NEW players get the free chips');
    const q = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : k === 'maybeSingle' ? async () => ({ data: null }) : () => q) });
    const offer = await resolveUserKingsClubAdOffer({ from: () => q, auth: { admin: { getUserById: async () => ({ data: { user: facebook } }) } } }, { userId: A });
    assert.deepEqual([offer?.offerType, offer?.offerSource], ['chips25', 'facebook_welcome_default']);
    const page = read('pages/hub/verify-phone.js');
    assert.match(page, /const askForEmail = noEmailOnFile && !emailMasked;/);
    assert.match(page, /\{editingEmailTypo \|\| askForEmail \? \(/);
    assert.match(read('pages/api/sms/verify-otp.js'), /needsEmailAddress: true/);
});
