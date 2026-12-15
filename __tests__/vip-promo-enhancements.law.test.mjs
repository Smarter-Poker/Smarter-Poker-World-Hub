import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    VIP_NOTICE_TYPES,
    buildVipRenewalRewardNotice,
} from '../src/lib/store/vipLifecycleNotices.mjs';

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

test('WelcomePackageNudge prompts paid VIP subscribers to claim pending 25 signup chips', () => {
    const nudge = read('src/components/hub/WelcomePackageNudge.jsx');
    const hub = read('pages/hub/index.js');
    assert.match(nudge, /Claim Your 25 VIP Signup Chips/);
    assert.match(nudge, /Verify Your Phone Number To Unlock Your 25 Chips/);
    assert.match(hub, /<WelcomePackageNudge[^>]*isVip=\{/);
});

test('VIP Manage displays Next Renewal Reward and cancel dialog warns about losing it', () => {
    const src = read('pages/hub/vip-membership/manage.js');
    assert.match(src, /Next Renewal Reward/);
    assert.match(src, /\+20 Promo Chips &amp; \+500 Diamonds/);
    assert.match(src, /Give Up Your Monthly Renewal Reward Of 20 Promo Chips And 500/);
});

test('diamond-store FAQ uses plural Diamonds and mentions 20 Promo Chips on renewal', () => {
    const src = read('pages/hub/diamond-store.js');
    assert.doesNotMatch(src, /2,000 Diamond Monthly/);
    assert.match(src, /2,000 Diamonds Monthly/);
    assert.match(src, /500 Diamonds And 20 Promo Chips Credited On Every Paid Monthly And Yearly Renewal/);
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
        subscription: baseSub,
        invoice: paidRenewal,
        tier: 'monthly',
        status: 'active',
    });
    assert.ok(notice, 'paid renewal must build a notice');
    assert.equal(notice.type, VIP_NOTICE_TYPES.renewalReward);
    assert.equal(notice.dedupeKey, 'vip_renewal_reward:in_ren_1');
    assert.match(notice.title, /\+20 Promo Chips & \+500 Diamonds/);
    assert.match(notice.message, /\$20/);

    // Must not fire on intro invoice, unpaid invoice, or inactive subscription
    assert.equal(
        buildVipRenewalRewardNotice({
            subscription: baseSub,
            invoice: { ...paidRenewal, billing_reason: 'subscription_create' },
            tier: 'monthly',
            status: 'active',
        }),
        null
    );
    assert.equal(
        buildVipRenewalRewardNotice({
            subscription: baseSub,
            invoice: { ...paidRenewal, paid: false },
            tier: 'monthly',
            status: 'active',
        }),
        null
    );
    assert.equal(
        buildVipRenewalRewardNotice({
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
