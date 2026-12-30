import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    canonicalizeEmail,
    canonicalEmailHash,
    isDisposableEmailDomain,
    checkDatacenterOrVpnAsn,
    checkBotVelocityAndAgent,
    checkGeoCountryMismatch,
    isBlockedVoipCarrier,
    NON_LEAKING_OFFRAMP_MESSAGE,
} from '../smsSendGuard.mjs';
import {
    VIP_DISCOUNTED_ADMISSION_DENIALS,
    vipDiscountedAdmissionDecision,
} from '../store/vipDiscountedAdmission.mjs';
import { VIP_INTRO_OFFER } from '../store/vipIntroOffer.mjs';

describe('Phase 3 Anti-Abuse Adversarial Replay Suite', () => {
    it('canonicalizes Gmail dot/plus aliases and googlemail.com to identical hashes', () => {
        const a = canonicalizeEmail('Michael.Cannon+alt1@Gmail.com');
        const b = canonicalizeEmail('michaelcannon@googlemail.com');
        const c = canonicalizeEmail('  m.i.c.h.a.e.l.cannon+bonus2@gmail.com ');
        assert.equal(a, 'michaelcannon@gmail.com');
        assert.equal(b, 'michaelcannon@gmail.com');
        assert.equal(c, 'michaelcannon@gmail.com');
        assert.equal(canonicalEmailHash('Michael.Cannon+alt1@Gmail.com'), canonicalEmailHash('michaelcannon@gmail.com'));
        assert.equal(canonicalEmailHash('m.i.c.h.a.e.l.cannon+bonus2@gmail.com').length, 64);
    });

    it('preserves dots on non-Gmail providers while still stripping +subaddress tags', () => {
        assert.equal(canonicalizeEmail('john.doe+promo@yahoo.com'), 'john.doe@yahoo.com');
        assert.notEqual(
            canonicalEmailHash('john.doe@yahoo.com'),
            canonicalEmailHash('johndoe@yahoo.com')
        );
    });

    it('blocks disposable/burner email domains and their subdomains while allowing legitimate providers', () => {
        for (const bad of [
            'farmer1@mailinator.com',
            'alt@guerrillamail.com',
            'bonus@sub.yopmail.com',
            'chip@10minutemail.com',
            'test@temp-mail.org',
            'farm@sharklasers.com',
        ]) {
            assert.equal(isDisposableEmailDomain(bad), true, `Expected disposable block for ${bad}`);
        }
        for (const good of ['dan@smarter.poker', 'player@gmail.com', 'user@icloud.com', 'real@outlook.com']) {
            assert.equal(isDisposableEmailDomain(good), false, `Expected allow for ${good}`);
        }
    });

    it('blocks US datacenter / commercial VPN ASNs while allowing residential ISP ASNs and missing headers', () => {
        for (const asn of ['14061', 'AS9009', '24940', '16509', '39351', '209103']) {
            const res = checkDatacenterOrVpnAsn({ 'x-vercel-ip-as-number': asn });
            assert.equal(res.ok, false, `Expected block for ASN ${asn}`);
            assert.equal(res.reason, 'datacenter_vpn_asn');
            assert.equal(res.error, NON_LEAKING_OFFRAMP_MESSAGE);
        }
        // Comcast (7922) & AT&T Mobility (20057) pass cleanly.
        assert.equal(checkDatacenterOrVpnAsn({ 'x-vercel-ip-as-number': '7922' }).ok, true);
        assert.equal(checkDatacenterOrVpnAsn({ 'x-vercel-ip-as-number': '20057' }).ok, true);
        assert.equal(checkDatacenterOrVpnAsn({}).ok, true);
    });

    it('blocks headless bot user-agents and sub-2s empty-UA signup bursts while allowing real browsers', () => {
        for (const ua of [
            'Mozilla/5.0 HeadlessChrome/125.0.0.0 Safari/537.36',
            'Playwright/1.44',
            'curl/8.4.0',
            'python-requests/2.31.0',
        ]) {
            const res = checkBotVelocityAndAgent({ 'user-agent': ua }, null);
            assert.equal(res.ok, false, `Expected bot UA block for ${ua}`);
            assert.equal(res.error, NON_LEAKING_OFFRAMP_MESSAGE);
        }
        const now = Date.now();
        const fastBot = checkBotVelocityAndAgent({}, now - 500, now);
        assert.equal(fastBot.ok, false);
        assert.equal(fastBot.reason, 'bot_signup_velocity');

        const realMobile = checkBotVelocityAndAgent(
            { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' },
            now - 1000,
            now
        );
        assert.equal(realMobile.ok, true);
    });

    it('replays Indonesian +122677* VoIP farm attack: blocked by geo-country AND wholesale carrier', () => {
        const geo = checkGeoCountryMismatch({ 'x-vercel-ip-country': 'ID' }, 'CA');
        assert.equal(geo.ok, false);
        assert.equal(isBlockedVoipCarrier('Onvoy Spectrum, LLC'), true);
        assert.equal(isBlockedVoipCarrier('Iristel Inc.'), true);
    });

    it('blocks prepaid/virtual burner cards on $1 intro VIP while admitting normal credit/debit cards', async () => {
        const baseSub = {
            id: 'sub_intro_1',
            status: 'active',
            metadata: { vip_intro_offer: VIP_INTRO_OFFER.metadataValue },
        };
        const baseInvoice = {
            id: 'in_intro_1',
            billing_reason: 'subscription_create',
            subscription: 'sub_intro_1',
            paid: true,
            status: 'paid',
            charge: 'ch_prepaid_1',
            amount_paid: 100,
        };
        const prepaidStripe = {
            charges: {
                retrieve: async () => ({
                    id: 'ch_prepaid_1',
                    payment_method_details: {
                        type: 'card',
                        card: { fingerprint: 'fp_prepaid_virtual_1', funding: 'prepaid' },
                    },
                }),
            },
        };
        const denied = await vipDiscountedAdmissionDecision({
            supabase: {},
            stripe: prepaidStripe,
            subscription: baseSub,
            userId: 'user-prepaid-1',
            paymentContext: { kind: 'initial', invoice: baseInvoice },
        });
        assert.equal(denied.admit, false);
        assert.equal(denied.reason, VIP_DISCOUNTED_ADMISSION_DENIALS.cardReused);
        assert.equal(denied.blockedFunding, 'prepaid');
    });

    it('wires non-leaking copy in send-otp.js and two-way chargeback sync in stripe.js', () => {
        const sendOtp = fs.readFileSync(path.resolve('pages/api/sms/send-otp.js'), 'utf8');
        const stripeWebhook = fs.readFileSync(path.resolve('pages/api/store/webhooks/stripe.js'), 'utf8');
        assert.match(sendOtp, /NON_LEAKING_OFFRAMP_MESSAGE/);
        assert.match(sendOtp, /isDisposableEmailDomain/);
        assert.match(sendOtp, /canonicalEmailHash/);
        assert.match(sendOtp, /checkDatacenterOrVpnAsn/);
        assert.match(sendOtp, /checkBotVelocityAndAgent/);
        assert.match(sendOtp, /ca_signup_promo_identity_claims/);
        assert.match(stripeWebhook, /syncChargebackPromoDenial/);
        assert.match(stripeWebhook, /stripe_chargeback_dispute/);
        const admission = fs.readFileSync(path.resolve('src/lib/store/vipDiscountedAdmission.mjs'), 'utf8');
        assert.match(admission, /blockedFunding:\s*'prepaid'/);
    });
});
