import test from 'node:test';
import { paymentTest } from './helpers/vip-payment-fixtures.mjs';
import assert from 'node:assert/strict';
import { vipCancelTerms } from '../src/lib/store/vipCancelTerms.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    VIP_NOTICE_TYPES,
    buildVipPaymentFailedNotice,
    buildVipRenewalRewardNotice,
} from '../src/lib/store/vipLifecycleNotices.mjs';
import {
    findMissingVipPromoAwards,
    summarizeFailedVipPromoAwards,
} from '../src/lib/store/vipPromoReconciliation.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(resolve(REPO, rel), 'utf8');

test('VerificationConsole never flashes phone-welcome artwork while checking auth', () => {
    const src = read('src/components/gates/VerificationConsole.jsx');
    const checkingReturn = src.indexOf('if (checking) return');
    const artImg = src.indexOf('phone-welcome-v2.webp');
    assert.ok(checkingReturn > 0, 'VerificationConsole must short-circuit while checking');
    assert.ok(checkingReturn < artImg, 'checking return must precede the legacy artwork');
    assert.match(src, /data-phone-only-vip-nudge/);
});

test('verify-phone emits funnel analytics for vip, phone, and skip picks', () => {
    const src = read('pages/hub/verify-phone.js');
    assert.match(src, /capture\('vip_welcome_choice_picked',\s*\{\s*choice:\s*value/);
    assert.match(src, /capture\('vip_welcome_choice_picked',\s*\{\s*choice:\s*'skip'/);
    assert.match(src, /showVipUpgradeNudge=\{choice === 'phone'/);
});

test('WelcomePackageNudge keeps the phone reward separate from paid VIP chips', () => {
    const nudge = read('src/components/hub/WelcomePackageNudge.jsx');
    const hub = read('pages/hub/index.js');
    assert.doesNotMatch(nudge, /Claim Your 25 VIP Signup Chips/);
    assert.match(nudge, /const oneStep = decemberChips === true && phoneUnverified === true;/);
    assert.match(nudge, /Verify Your Phone For 25 Chips And 500 Diamonds/);
    assert.match(hub, /<WelcomePackageNudge[^>]*isVip=\{/);
});

test('VIP Manage displays Next Renewal Reward and the cancel screen names it plainly', () => {
    const src = read('pages/hub/vip-membership/manage.js');
    assert.match(src, /Next Renewal Reward/);
    assert.match(src, /\+25 Promo Chips &amp; \+500 Diamonds/);
    const { stop } = vipCancelTerms({ isVip: true, tier: 'monthly', currentPeriodEnd: '2027-01-11T21:30:37Z' });
    assert.ok(stop.includes('25 Promo Chips And 500 Diamonds With Each Monthly Charge'));
});

test('diamond-store FAQ uses plural Diamonds and mentions 25 Promo Chips on renewal', () => {
    const src = read('pages/hub/diamond-store.js');
    assert.doesNotMatch(src, /2,000 Diamond Monthly/);
    // VIP is bought with money only (Dan, 2026-12-22): the FAQ quotes no Diamond price for a term.
    assert.doesNotMatch(src, /2,000 Diamonds Monthly/);
    assert.match(src, /VIP Is Bought With Money Only\. Diamonds Cannot Buy VIP\./);
    assert.match(src, /a: VIP_RENEWAL_BONUS_ANSWER,/);
    assert.match(read('src/lib/promo/promoChipRules.mjs'), /500 Diamonds And 25 Promo Chips Credited On Every Paid Monthly And Yearly Renewal/);
});

test('buildVipRenewalRewardNotice builds a deduped receipt only for paid renewal invoices', () => {
    const baseSub = { id: 'sub_123', current_period_end: 1798761600 };
    const paidRenewal = {
        id: 'in_ren_1',
        subscription: 'sub_123',
        billing_reason: 'subscription_cycle',
        paid: true,
        amount_paid: 2000,
    };
    const notice = buildVipRenewalRewardNotice({
        award: { success: true, status: 'awarded', diamonds: 500, amount: 25 },
        subscription: baseSub,
        invoice: paidRenewal,
        tier: 'monthly',
        status: 'active',
    });
    assert.ok(notice, 'paid renewal must build a notice');
    assert.equal(notice.type, VIP_NOTICE_TYPES.renewalReward);
    assert.equal(notice.dedupeKey, 'vip_renewal_reward:in_ren_1');
    assert.match(notice.title, /\+25 Promo Chips & \+500 Diamonds/);
    assert.match(notice.message, /\$20/);

    // Must not fire on the $1 invoice, unpaid invoice, or inactive subscription
    assert.equal(
        buildVipRenewalRewardNotice({
            award: { success: true, status: 'awarded', diamonds: 500, amount: 25 },
            subscription: { ...baseSub, metadata: { vip_intro_offer: 'first_month_1usd' } },
            invoice: { ...paidRenewal, billing_reason: 'subscription_create' },
            tier: 'monthly',
            status: 'active',
        }),
        null
    );
    assert.equal(
        buildVipRenewalRewardNotice({
            award: { success: true, status: 'awarded', diamonds: 500, amount: 25 },
            subscription: baseSub,
            invoice: { ...paidRenewal, paid: false },
            tier: 'monthly',
            status: 'active',
        }),
        null
    );
    assert.equal(
        buildVipRenewalRewardNotice({
            award: { success: true, status: 'awarded', diamonds: 500, amount: 25 },
            subscription: baseSub,
            invoice: paidRenewal,
            tier: 'monthly',
            status: 'past_due',
        }),
        null
    );

    // Webhook wires buildVipRenewalRewardNotice
    const webhook = read('pages/api/store/webhooks/stripe.js');
    assert.match(webhook, /buildVipRenewalRewardNotice\(/);
});

test('VIP visual polish: Promo Chips badge, guest bar single-line desktop & no VIP overlap', () => {
    const wall = read('src/data/vipWall.js');
    assert.match(wall, /label: `\$\{VIP_SIGNUP_PROMO\.renewalChips\} Promo Chips`/);
    assert.match(wall, /label: `\$\{count\(VIP_SIGNUP_PROMO\.renewalDiamonds\)\} Diamonds`/);

    const prompt = read('src/components/seo/SmarterEngagedConversionPrompt.jsx');
    assert.match(prompt, /currentPath\.startsWith\('\/hub\/vip-membership'\)/);

    const bar = read('src/components/seo/GuestConversionBar.jsx');
    assert.match(bar, /@media \(min-width: 1024px\)/);
    assert.match(bar, /\.sd-guest-bar__inner\s*\{\s*flex-wrap:\s*nowrap;/);
});

paymentTest('buildVipPaymentFailedNotice reminds members of their 25 Promo Chips and 500 Diamonds', () => {
    const notice = buildVipPaymentFailedNotice({
        subscription: { id: 'sub_fail_1', latest_invoice: 'in_fail_1', customer: 'cus_fail_1', livemode: false },
        invoice: {
            id: 'in_fail_1',
            customer: 'cus_fail_1', livemode: false, currency: 'usd', status: 'open',
            subscription: 'sub_fail_1',
            billing_reason: 'subscription_cycle',
            paid: false,
            amount_due: 2000,
        },
        status: 'past_due',
    });
    assert.ok(notice);
    assert.match(notice.message, /25 Promo Chips And 500 Diamonds/);
    assert.match(notice.email.text, /25 Promo Chips And 500 Diamonds/);
});

test('findMissingVipPromoAwards flags paid invoices missing signup or renewal promo receipts', () => {
    const clean = findMissingVipPromoAwards({
        paidIntroInvoices: [{ id: 'in_intro_1', paid: true }],
        paidRenewalInvoices: [{ id: 'in_ren_1', paid: true }],
        signupAwards: [{ stripe_invoice_id: 'in_intro_1' }],
        renewalAwards: [{ stripe_invoice_id: 'in_ren_1' }],
    });
    assert.equal(clean.ok, true);
    assert.equal(clean.missingIntro.length, 0);
    assert.equal(clean.missingRenewal.length, 0);

    const gaps = findMissingVipPromoAwards({
        paidIntroInvoices: [
            { id: 'in_intro_1', paid: true },
            { id: 'in_intro_missed', paid: true },
            { id: 'in_intro_unpaid', paid: false },
        ],
        paidRenewalInvoices: [
            { id: 'in_ren_1', paid: true },
            { id: 'in_ren_missed', paid: true },
        ],
        signupAwards: [{ stripe_invoice_id: 'in_intro_1' }],
        renewalAwards: [{ stripe_invoice_id: 'in_ren_1' }],
    });
    assert.equal(gaps.ok, false);
    assert.deepEqual(gaps.missingIntro.map((x) => x.id), ['in_intro_missed']);
    assert.deepEqual(gaps.missingRenewal.map((x) => x.id), ['in_ren_missed']);
});

test('summarizeFailedVipPromoAwards and dailyDigest surface failed VIP promo awards', () => {
    const clean = summarizeFailedVipPromoAwards({
        signupAwards: [{ stripe_invoice_id: 'in_1', diamonds_status: 'awarded', chips_status: 'awarded' }],
        renewalAwards: [{ stripe_invoice_id: 'in_2', status: 'awarded' }],
    });
    assert.equal(clean.ok, true);
    assert.equal(clean.failedTotal, 0);

    const failed = summarizeFailedVipPromoAwards({
        signupAwards: [{ stripe_invoice_id: 'in_bad_1', diamonds_status: 'failed', chips_status: 'pending' }],
        renewalAwards: [{ stripe_invoice_id: 'in_bad_2', status: 'failed' }],
    });
    assert.equal(failed.ok, false);
    assert.equal(failed.failedTotal, 2);

    const digestSrc = read('src/lib/dailyDigest/assemble.mjs');
    assert.match(digestSrc, /loadVipPromoReconciliation\(/);
    assert.match(digestSrc, /rule:\s*'vip_promo_award_failed'/);
});
