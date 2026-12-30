import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    VIP_CANCEL_MIN_ACTIVE_DAYS,
    VIP_CANCEL_MIN_ACTIVE_MS,
    parseVipActivationMs,
    evaluateVipCancelEligibility,
} from '../store/vipPurchaseGuards.mjs';
import { withVerifiedBilling } from '../store/vipMemberTools.mjs';

describe('VIP 10-Day Minimum Active Period Before Cancellation & Lifecycle Resilience', () => {
    it('blocks cancellation during the first 10 days after activation and allows anytime at or after day 10', () => {
        assert.equal(VIP_CANCEL_MIN_ACTIVE_DAYS, 10);
        const startMs = Date.parse('2026-12-01T12:00:00.000Z');
        const startUnixSec = Math.floor(startMs / 1000);

        // Day 0 (1 minute after activation) -> blocked, 10 days remaining
        const day0 = evaluateVipCancelEligibility({ activatedAt: startUnixSec, nowMs: startMs + 60_000 });
        assert.equal(day0.eligible, false);
        assert.equal(day0.daysRemaining, 10);
        assert.equal(day0.cancelableAt, '2026-12-11T12:00:00.000Z');

        // Day 5 -> blocked, 5 days remaining
        const day5 = evaluateVipCancelEligibility({
            activatedAt: '2026-12-01T12:00:00.000Z',
            nowMs: startMs + 5 * 86_400_000,
        });
        assert.equal(day5.eligible, false);
        assert.equal(day5.daysRemaining, 5);

        // Day 9.99 (1 second before day 10) -> still blocked, 1 day remaining
        const almost10 = evaluateVipCancelEligibility({
            activatedAt: startUnixSec,
            nowMs: startMs + VIP_CANCEL_MIN_ACTIVE_MS - 1000,
        });
        assert.equal(almost10.eligible, false);
        assert.equal(almost10.daysRemaining, 1);

        // Exact day 10 -> allowed!
        const exact10 = evaluateVipCancelEligibility({
            activatedAt: startUnixSec,
            nowMs: startMs + VIP_CANCEL_MIN_ACTIVE_MS,
        });
        assert.equal(exact10.eligible, true);
        assert.equal(exact10.daysRemaining, 0);

        // Day 25 -> allowed!
        const day25 = evaluateVipCancelEligibility({
            activatedAt: '2026-12-01T12:00:00.000Z',
            nowMs: startMs + 25 * 86_400_000,
        });
        assert.equal(day25.eligible, true);
        assert.equal(day25.daysRemaining, 0);
    });

    it('fails safe to eligible=true when legacy/test records lack an activation timestamp', () => {
        assert.equal(parseVipActivationMs(null), null);
        assert.equal(parseVipActivationMs(''), null);
        const legacy = evaluateVipCancelEligibility({ activatedAt: null });
        assert.equal(legacy.eligible, true);
        assert.equal(legacy.cancelableAt, null);
        assert.equal(legacy.daysRemaining, 0);
    });

    it('wires 10-day cancel enforcement into cancel-vip.js, vip-membership-status.js, and manage.js', () => {
        const cancelRoute = fs.readFileSync(path.resolve('pages/api/store/cancel-vip.js'), 'utf8');
        const statusRoute = fs.readFileSync(path.resolve('pages/api/store/vip-membership-status.js'), 'utf8');
        const managePage = fs.readFileSync(path.resolve('pages/hub/vip-membership/manage.js'), 'utf8');

        assert.match(cancelRoute, /VIP_CANCEL_MIN_ACTIVE_PERIOD/);
        assert.match(cancelRoute, /evaluateVipCancelEligibility/);
        assert.ok(
            cancelRoute.indexOf('VIP_CANCEL_MIN_ACTIVE_PERIOD') < cancelRoute.indexOf('stripe.subscriptions.update('),
            '10-day minimum active period must be checked BEFORE calling stripe.subscriptions.update'
        );
        assert.match(statusRoute, /evaluateVipCancelEligibility/);
        assert.match(statusRoute, /cancelEligibility\.eligible/);
        assert.match(statusRoute, /cancelableAt:/);
        assert.match(managePage, /First 10 Days Of Activation/);
    });

    it('preserves canCancel=false through withVerifiedBilling when cancelLockDaysRemaining > 0 across all billing states', () => {
        const base = {
            tier: 'monthly',
            expiresAt: '2027-01-30T00:00:00.000Z',
            cancelAtPeriodEnd: false,
            canCancel: false,
            cancelableAt: '2027-01-09T00:00:00.000Z',
            cancelLockDaysRemaining: 9,
        };

        // Active healthy subscription inside first 10 days -> MUST stay canCancel: false
        const activeLocked = withVerifiedBilling({
            ...base,
            billingStatus: 'active',
            billingChecked: true,
        });
        assert.equal(activeLocked.canCancel, false);
        assert.equal(activeLocked.cancelLockDaysRemaining, 9);

        // Past-due subscription inside first 10 days -> MUST stay canCancel: false
        const pastDueLocked = withVerifiedBilling({
            ...base,
            billingStatus: 'past_due',
            billingChecked: true,
        });
        assert.equal(pastDueLocked.canCancel, false);

        // Unchecked/recovering subscription inside first 10 days -> MUST stay canCancel: false
        const uncheckedLocked = withVerifiedBilling({
            ...base,
            billingStatus: null,
            billingChecked: false,
        });
        assert.equal(uncheckedLocked.canCancel, false);

        // After day 10 (cancelLockDaysRemaining === 0) -> canCancel: true
        const unlocked = withVerifiedBilling({
            ...base,
            canCancel: true,
            cancelLockDaysRemaining: 0,
            billingStatus: 'active',
            billingChecked: true,
        });
        assert.equal(unlocked.canCancel, true);
    });

    it('deep-links billing-portal straight to payment_method_update so members inside 10 days cannot bypass via portal home', () => {
        const portalRoute = fs.readFileSync(path.resolve('pages/api/store/billing-portal.js'), 'utf8');
        assert.match(portalRoute, /type:\s*'payment_method_update'/);
        assert.match(portalRoute, /after_completion:\s*\{/);
    });

    it('wires vipOffRamp from /api/sms/send-otp into verify-phone.js and VerificationConsole.jsx', () => {
        const verifyPhone = fs.readFileSync(path.resolve('pages/hub/verify-phone.js'), 'utf8');
        const consoleCmp = fs.readFileSync(path.resolve('src/components/gates/VerificationConsole.jsx'), 'utf8');

        assert.match(verifyPhone, /setVipOffRamp\(Boolean\(data\.vipOffRamp\)\)/);
        assert.match(verifyPhone, /vipOffRamp=\{vipOffRamp\}/);
        assert.match(consoleCmp, /vipOffRamp = false/);
        assert.match(consoleCmp, /data-vip-offramp-cta=""/);
        assert.match(consoleCmp, /Unlock Club Arena With \$1 VIP/);
    });
});
