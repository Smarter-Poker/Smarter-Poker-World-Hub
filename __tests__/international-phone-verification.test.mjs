/**
 * INTERNATIONAL PHONE VERIFICATION & MULTI-CHANNEL OTP (SMS / VOICE CALL / WHATSAPP)
 * Dan, 2026-12-03: overseas players must be able to verify their phone numbers
 * via international SMS, automated Voice Call, or WhatsApp.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    COUNTRY_CODES,
    normalizePhone,
    isValidPhoneE164,
    formatPhoneDisplay,
    splitStoredPhone,
    normalizeChannel,
    buildVoiceOtpTwiml,
    toWhatsAppAddress,
    otpDeliveryRoute,
    describeOtpDeliveryError,
    sendTwilioVerification,
    checkTwilioVerification,
    sendTwilioCodeText,
    mapChannelToTwilioVerify,
    twilioCredentials,
    twilioVerifyConfigured,
    TWILIO_VERIFY_MARKER,
} from '../src/lib/phoneVerification.mjs';
import {
    savePendingPhoneVerification,
    readPendingPhoneVerification,
    PHONE_CODE_WINDOW_MS,
} from '../src/lib/pendingPhoneVerification.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('normalizes US, Canada, and international phone numbers to strict E.164', () => {
    // US/Canada backwards compatibility
    assert.equal(normalizePhone('(202) 555-0123', '+1'), '+12025550123');
    assert.equal(normalizePhone('2025550123', '+1'), '+12025550123');
    assert.equal(normalizePhone('12025550123', '+1'), '+12025550123');
    assert.equal(normalizePhone('+1 202 555 0123', '+1'), '+12025550123');

    // Overseas numbers with selected country code (including leading trunk 0)
    assert.equal(normalizePhone('07911 123456', '+44'), '+447911123456');
    assert.equal(normalizePhone('7911123456', '+44'), '+447911123456');
    assert.equal(normalizePhone('0412 345 678', '+61'), '+61412345678');
    assert.equal(normalizePhone('0151 23456789', '+49'), '+4915123456789');
    assert.equal(normalizePhone('11 98765-4321', '+55'), '+5511987654321');
    assert.equal(normalizePhone('98765 43210', '+91'), '+919876543210');

    // Explicit + or 00 prefix overrides default dial code
    assert.equal(normalizePhone('+44 7911 123456', '+1'), '+447911123456');
    assert.equal(normalizePhone('0044 7911 123456', '+1'), '+447911123456');
    assert.equal(normalizePhone('+353 87 123 4567', 'other'), '+353871234567');
});

test('validates E.164 international numbers and rejects malformed inputs', () => {
    for (const ok of ['+12025550123', '+447911123456', '+61412345678', '+5511987654321', '+919876543210', '+353871234567', '+6581234567']) {
        assert.equal(isValidPhoneE164(ok), true, `expected valid: ${ok}`);
    }
    for (const bad of ['', '+1555', '+120255501234', '+0123456789', '+44123', '+1234567890123456', '2025550123']) {
        assert.equal(isValidPhoneE164(bad), false, `expected invalid: ${bad}`);
    }
});

test('pending verification storage preserves both legacy 10-digit US and E.164 international numbers', () => {
    const entries = new Map();
    const storage = { getItem: (k) => entries.get(k), setItem: (k, v) => entries.set(k, v), removeItem: (k) => entries.delete(k) };
    const now = 2000000;
    const saved = savePendingPhoneVerification(storage, 'intl-user', '+447911123456', now);
    assert.deepEqual(saved, { phone: '+447911123456', sentAt: now, expiresAt: now + PHONE_CODE_WINDOW_MS });
    assert.deepEqual(readPendingPhoneVerification(storage, 'intl-user', now + 1000), saved);
    assert.deepEqual(splitStoredPhone('+447911123456'), { countryCode: '+44', localPhone: '7911123456' });
    assert.deepEqual(splitStoredPhone('+12025550123'), { countryCode: '+1', localPhone: '2025550123' });
    assert.deepEqual(splitStoredPhone('2025550123'), { countryCode: '+1', localPhone: '2025550123' });
});

test('channel normalization, Voice TwiML, WhatsApp address, and display formatting work cleanly', () => {
    assert.equal(normalizeChannel('sms'), 'sms');
    assert.equal(normalizeChannel('call'), 'call');
    assert.equal(normalizeChannel('whatsapp'), 'whatsapp');
    assert.equal(normalizeChannel('WHATSAPP'), 'whatsapp');
    assert.equal(normalizeChannel('pigeon'), null);

    const twiml = buildVoiceOtpTwiml('4829');
    assert.match(twiml, /<Response>.*4\. 8\. 2\. 9\..*4\. 8\. 2\. 9\..*<\/Response>/);
    assert.equal(toWhatsAppAddress('+447911123456'), 'whatsapp:+447911123456');
    assert.equal(toWhatsAppAddress('whatsapp:+447911123456'), 'whatsapp:+447911123456');

    assert.equal(formatPhoneDisplay('2025550123', '+1'), '(202) 555-0123');
    assert.equal(formatPhoneDisplay('7911 123456', '+44'), '7911123456');
    // The menu is held to the server's list by the-phone-country-menu-is-what-we-text.law.test.mjs.
    assert.ok(COUNTRY_CODES.length >= 40);
    assert.ok(COUNTRY_CODES.some((c) => c.code === '+44'));
    assert.ok(COUNTRY_CODES.some((c) => c.code === 'other'));
});

test('send-otp and verify-otp allow international E.164 numbers plus SMS, Voice Call, and WhatsApp', () => {
    const send = read('pages/api/sms/send-otp.js');
    const verify = read('pages/api/sms/verify-otp.js');

    assert.match(send, /isValidPhoneE164\(cleanPhone\)/);
    assert.doesNotMatch(send, /Please enter a valid 10-digit US phone number/);
    // 2026-12-19: every channel (SMS, voice call, WhatsApp) is carried by
    // Twilio Verify. The stand-in provider used while Twilio was locked is gone.
    assert.match(send, /channel === 'whatsapp' && !twilio\.verifyWhatsAppEnabled/);
    assert.match(send, /sendTwilioVerification\(\{/);
    assert.match(send, /describeOtpDeliveryError\(error\?\.code, requestedChannel\)/);
    assert.doesNotMatch(send, /from 'twilio'|client\.calls\.create|client\.messages\.create|PRELUDE|prelude\.dev/i);

    assert.match(verify, /isValidPhoneE164\(cleanPhone\)/);
    assert.match(verify, /checkTwilioVerification\(\{/);
    assert.doesNotMatch(verify, /from 'twilio'|PRELUDE|prelude\.dev/i);
});

test('VerificationConsole exposes country code selector and SMS / Phone Call / WhatsApp delivery choices', () => {
    const consoleSrc = read('src/components/gates/VerificationConsole.jsx');
    assert.match(consoleSrc, /aria-label="Country Code"/);
    assert.match(consoleSrc, /SMS Text/);
    assert.match(consoleSrc, /Phone Call/);
    assert.match(consoleSrc, /WhatsApp/);
});

test('Twilio Verify carries SMS and voice codes in the US and abroad', () => {
    const verifyServiceSid = 'VAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
    for (const phone of ['+12025550123', '+14165550123', '+447911123456', '+61412345678']) {
        assert.equal(otpDeliveryRoute({ channel: 'sms', phone, verifyServiceSid }), 'verify', phone);
        assert.equal(otpDeliveryRoute({ channel: 'call', phone, verifyServiceSid }), 'verify', phone);
    }
    // No Verify service configured: nothing can carry a code.
    assert.equal(otpDeliveryRoute({ channel: 'sms', phone: '+12025550123', verifyServiceSid: '' }), 'unavailable');
    assert.equal(mapChannelToTwilioVerify('sms'), 'sms');
    assert.equal(mapChannelToTwilioVerify('call'), 'call');
    assert.equal(mapChannelToTwilioVerify('whatsapp'), 'whatsapp');
    assert.equal(TWILIO_VERIFY_MARKER, '__TWILIO_VERIFY__');
});

test('WhatsApp is on only with a registered sender, never from a Verify service alone', () => {
    const verifyServiceSid = 'VAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
    assert.equal(otpDeliveryRoute({ channel: 'whatsapp', phone: '+447911123456', verifyServiceSid }), 'unavailable');
    assert.equal(
        otpDeliveryRoute({ channel: 'whatsapp', phone: '+447911123456', verifyServiceSid, verifyWhatsAppEnabled: false }),
        'unavailable'
    );
    assert.equal(
        otpDeliveryRoute({ channel: 'whatsapp', phone: '+447911123456', verifyServiceSid, verifyWhatsAppEnabled: true }),
        'verify'
    );
    assert.equal(
        otpDeliveryRoute({ channel: 'whatsapp', phone: '+447911123456', verifyServiceSid: '', verifyWhatsAppEnabled: true }),
        'unavailable'
    );
});

test('Twilio refusals from Messaging, Voice and Verify reach the player as a next step, not a 500', () => {
    for (const code of [21408, 21215, 60605]) {
        const sms = describeOtpDeliveryError(code, 'sms');
        assert.equal(sms.status, 400);
        assert.equal(sms.body.geoBlocked, true);
        assert.equal(sms.body.suggestedChannel, 'call');
        assert.equal(describeOtpDeliveryError(code, 'call').body.suggestedChannel, 'whatsapp');
    }
    assert.equal(describeOtpDeliveryError(60410, 'sms').body.suggestedChannel, 'call');
    assert.equal(describeOtpDeliveryError(60203, 'sms').status, 429);
    assert.equal(describeOtpDeliveryError(60200, 'sms').status, 400);
    assert.equal(describeOtpDeliveryError(21211, 'sms').status, 400);
    assert.equal(describeOtpDeliveryError(68008, 'whatsapp').body.suggestedChannel, 'call');
    assert.equal(describeOtpDeliveryError(21614, 'sms').body.suggestedChannel, 'call');
    assert.equal(describeOtpDeliveryError('60605', 'sms').status, 400);
    assert.equal(describeOtpDeliveryError(99999, 'sms'), null);
    assert.equal(describeOtpDeliveryError(undefined, 'sms'), null);
});

test('a verification code is only sent for a signed-in account', () => {
    const send = read('pages/api/sms/send-otp.js');
    const guard = send.indexOf("error: 'Sign in to verify your phone number'");
    assert.ok(guard > -1);
    assert.match(send, /supabase\.auth\.getUser\(token\)/);
    // The session is checked before anything is stored or sent.
    for (const effect of [".from('sms_otp_codes')", 'sendTwilioVerification(', 'await guardSmsSend(']) {
        const at = send.indexOf(effect);
        assert.ok(at > guard, effect);
    }
    // The page that calls it already sends the session token.
    assert.match(read('pages/hub/verify-phone.js'), /authedFetch\('\/api\/sms\/send-otp'/);
});

test('Twilio credentials are read trimmed, and Verify needs the account, token and service', () => {
    const creds = twilioCredentials({
        TWILIO_ACCOUNT_SID: ' AC123\n', TWILIO_AUTH_TOKEN: 'tok\n', TWILIO_PHONE_NUMBER: '+18885550100\n',
        TWILIO_VERIFY_SERVICE_SID: 'VA123\n', TWILIO_VERIFY_WHATSAPP_ENABLED: 'TRUE',
    });
    assert.deepEqual(creds, {
        accountSid: 'AC123', authToken: 'tok', fromNumber: '+18885550100', verifyServiceSid: 'VA123', verifyWhatsAppEnabled: true,
    });
    assert.equal(twilioVerifyConfigured(creds), true);
    assert.equal(twilioVerifyConfigured({ ...creds, verifyServiceSid: '' }), false);
    assert.equal(twilioVerifyConfigured({ ...creds, authToken: '' }), false);
});

test('Twilio Verify send and check, and the direct code text, call the Twilio REST API and handle answers cleanly', async () => {
    const creds = { accountSid: 'AC123', authToken: 'tok', fromNumber: '+18885550100', verifyServiceSid: 'VA123', verifyWhatsAppEnabled: false };
    const auth = `Basic ${Buffer.from('AC123:tok').toString('base64')}`;
    const calls = [];
    const mockFetch = (status, body) => async (url, init) => {
        calls.push({ url, init, form: Object.fromEntries(new URLSearchParams(init.body)) });
        return { ok: status >= 200 && status < 300, status, json: async () => body };
    };

    const sent = await sendTwilioVerification({
        phone: '+17126359594', channel: 'call', creds,
        fetchImpl: mockFetch(201, { sid: 'VE123', status: 'pending', channel: 'call' }),
    });
    assert.deepEqual(sent, { id: 'VE123', status: 'pending', channel: 'call' });
    assert.equal(calls[0].url, 'https://verify.twilio.com/v2/Services/VA123/Verifications');
    assert.equal(calls[0].init.headers.Authorization, auth);
    assert.deepEqual(calls[0].form, { To: '+17126359594', Channel: 'call' });

    // Refusals keep the Twilio code; a burst is 'too_many_requests' and an
    // account or service problem is 'unauthorized' (the routes answer 503).
    await assert.rejects(
        () => sendTwilioVerification({ phone: '+17126359594', creds, fetchImpl: mockFetch(400, { code: 60410, message: 'blocked' }) }),
        (err) => err.code === 60410 && err.twilioCode === 60410 && err.provider === 'twilio',
    );
    await assert.rejects(
        () => sendTwilioVerification({ phone: '+17126359594', creds, fetchImpl: mockFetch(429, { code: 60203, message: 'Max send attempts' }) }),
        (err) => err.code === 'too_many_requests',
    );
    await assert.rejects(
        () => sendTwilioVerification({ phone: '+17126359594', creds, fetchImpl: mockFetch(401, { code: 20003, message: 'Authenticate' }) }),
        (err) => err.code === 'unauthorized',
    );
    await assert.rejects(
        () => sendTwilioVerification({ phone: '+17126359594', creds: { ...creds, verifyServiceSid: '' }, fetchImpl: mockFetch(201, {}) }),
        (err) => err.code === 'unauthorized' && err.status === 503,
    );

    const okCheck = await checkTwilioVerification({
        phone: '+17126359594', code: '4829', creds,
        fetchImpl: mockFetch(200, { sid: 'VE123', status: 'approved' }),
    });
    assert.equal(calls.at(-1).url, 'https://verify.twilio.com/v2/Services/VA123/VerificationCheck');
    assert.deepEqual(calls.at(-1).form, { To: '+17126359594', Code: '4829' });
    assert.equal(okCheck.approved, true);
    assert.equal(okCheck.expired, false);

    const wrong = await checkTwilioVerification({ phone: '+17126359594', code: '0000', creds, fetchImpl: mockFetch(200, { sid: 'VE123', status: 'pending' }) });
    assert.equal(wrong.approved, false);
    assert.equal(wrong.expired, false);

    const gone = await checkTwilioVerification({ phone: '+17126359594', code: '4829', creds, fetchImpl: mockFetch(404, { code: 20404 }) });
    assert.equal(gone.approved, false);
    assert.equal(gone.expired, true);

    const text = await sendTwilioCodeText({
        phone: '+17126359594', body: 'Your Smarter.Poker code is: 123456.', statusCallback: 'https://smarter.poker/api/webhooks/twilio-status', creds,
        fetchImpl: mockFetch(201, { sid: 'SM1', status: 'queued' }),
    });
    assert.deepEqual(text, { id: 'SM1', status: 'queued' });
    assert.equal(calls.at(-1).url, 'https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json');
    assert.deepEqual(calls.at(-1).form, {
        To: '+17126359594', From: '+18885550100', Body: 'Your Smarter.Poker code is: 123456.',
        StatusCallback: 'https://smarter.poker/api/webhooks/twilio-status',
    });
    await assert.rejects(
        () => sendTwilioCodeText({ phone: '+17126359594', body: 'x', creds, fetchImpl: mockFetch(400, { code: 21614, message: 'not mobile' }) }),
        (err) => err.code === 21614,
    );
    for (const call of calls) assert.doesNotMatch(call.url, /prelude/i);
});

test('account-level outages (Twilio 20003/20005, unauthorized) return 503, and the code paths use Twilio only', () => {
    for (const code of [20003, 20005, 'unauthorized']) {
        const res = describeOtpDeliveryError(code, 'sms');
        assert.equal(res.status, 503, `expected 503 for ${code}`);
        assert.equal(res.body.serviceUnavailable, true);
    }
    assert.equal(describeOtpDeliveryError('too_many_requests', 'sms').status, 429);
    const verify = read('pages/api/sms/verify-otp.js');
    const mfa = read('src/lib/mfaSmsCode.js');
    assert.match(verify, /TWILIO_VERIFY_MARKER/);
    assert.match(mfa, /sendTwilioCodeText\(\{/);
    assert.match(mfa, /checkTwilioVerification\(\{/);
    for (const [name, src] of [['verify-otp', verify], ['mfaSmsCode', mfa], ['phoneVerification', read('src/lib/phoneVerification.mjs')]]) {
        assert.doesNotMatch(src, /prelude/i, `${name} has no trace of the retired provider`);
    }
});
