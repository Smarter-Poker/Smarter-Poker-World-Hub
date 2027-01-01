import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
    sanitizeGsm7Sms,
    isSmsOptOutMessage,
    truncateSmsBody,
} from '../src/lib/sms/smsSafety.mjs';
import { smsInboundWebhookUrl } from '../src/lib/dailyDigest/delivery.mjs';
import { signatureValid } from '../src/lib/sms/twilioSignature.mjs';
import { runWelcomeBack, SMS_PROMO_RUN_CAP } from '../src/lib/welcomeBack/run.mjs';

function signTwilio(token, url, params) {
    const keys = Object.keys(params).sort();
    let data = url;
    for (const k of keys) data += k + String(params[k]);
    return crypto.createHmac('sha1', token).update(data, 'utf8').digest('base64');
}

test('GSM-7 sanitizer converts smart quotes, em/en dashes, ellipsis, and NBSP into 1-segment GSM-7 ASCII', () => {
    const dirty = 'Smarter.Poker \u2014 \u201CHey\u201D, you\u2019ve got\u00A025\u2026';
    const clean = sanitizeGsm7Sms(dirty);
    assert.equal(clean, 'Smarter.Poker - "Hey", you\'ve got 25...');
    assert.equal(truncateSmsBody(dirty), 'Smarter.Poker - "Hey", you\'ve got 25...');
});

test('inbound STOP detector catches all CTIA opt-out keywords and OptOutType=STOP', () => {
    for (const body of ['STOP', 'stop', '  Stop!  ', 'UNSUBSCRIBE', 'cancel', 'END', 'quit', 'STOPALL', 'optout']) {
        assert.equal(isSmsOptOutMessage(body), true, `expected opt-out for ${JSON.stringify(body)}`);
    }
    assert.equal(isSmsOptOutMessage('Thanks', 'STOP'), true);
    assert.equal(isSmsOptOutMessage('START'), false);
    assert.equal(isSmsOptOutMessage('When does the tournament start?'), false);
});

test('twilio-inbound webhook enforces X-Twilio-Signature, writes 21610 receipt on STOP, and returns empty TwiML', () => {
    const src = fs.readFileSync(new URL('../pages/api/webhooks/twilio-inbound.js', import.meta.url), 'utf8');
    assert.match(src, /signatureValid\(/, 'must verify X-Twilio-Signature');
    assert.match(src, /status\(403\)/, 'must reject unsigned requests with 403');
    assert.match(src, /error_code:\s*21610/, 'must record 21610 receipt so DB trigger suppresses recipient');
    assert.match(src, /<Response><\/Response>|<Response\/>/, 'must reply with empty TwiML so Twilio never sends a demo reply');
    assert.doesNotMatch(src, /\bsendSms\(/, 'must never forward inbound lead/ad SMS replies to owner phone');
    assert.doesNotMatch(src, /twilio_inbound_sms_dm/, 'must never forward inbound lead/ad SMS replies into owner Messenger DM');
    assert.doesNotMatch(src, /Inbound SMS Reply From/, 'must not emit bell notifications for inbound SMS replies');

    const token = 'test-auth-token-123';
    const url = smsInboundWebhookUrl();
    assert.match(url, /\/api\/webhooks\/twilio-inbound$/);
    const params = { From: '+13125550001', Body: 'STOP', MessageSid: 'SM123456' };
    const sig = signTwilio(token, url, params);
    assert.equal(signatureValid(token, url, params, sig), true);
    assert.equal(signatureValid(token, url, params, 'bad-signature'), false);
});

test('welcomeBack enforces per-run SMS circuit breaker cap without marking permanent failure', async () => {
    assert.equal(SMS_PROMO_RUN_CAP, 100);
    const awarded = [
        { user_id: 'u1', username: 'A', email: null, phone: '+13125550001', club_id: 'kings', club: 'KINGS CLUB', amount: 25 },
        { user_id: 'u2', username: 'B', email: null, phone: '+13125550002', club_id: 'kings', club: 'KINGS CLUB', amount: 25 },
    ];
    const marks = [];
    const sb = {
        rpc: async (name, args) => {
            if (name === 'fn_sp_signup_welcome_back_run') return { data: { awarded, awarded_count: 2, no_club: [], no_club_count: 0, failed: [], failed_count: 0 }, error: null };
            if (name === 'fn_sp_signup_welcome_back_mark') { marks.push(args); return { data: null, error: null }; }
            return { data: null, error: null };
        },
        from: () => {
            const q = {};
            for (const m of ['select', 'eq', 'gte', 'or', 'order', 'limit', 'in', 'maybeSingle']) q[m] = () => q;
            q.then = (resolve) => resolve({ data: [], error: null });
            return q;
        },
    };
    const sent = [];
    const summary = await runWelcomeBack(sb, {
        maxSmsPerRun: 1,
        sendEmail: async () => ({ ok: true, id: 'e' }),
        sendSms: async (_b, o) => { sent.push(o.to); return { ok: true, id: 's' }; },
    });
    assert.deepEqual(sent, ['+13125550001']);
    assert.equal(summary.texts_sent, 1);
    assert.equal(summary.held, 1);
    assert.equal(marks.length, 1, 'held SMS must not write a failure receipt so next run retries');
});
