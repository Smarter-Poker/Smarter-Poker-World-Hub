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
    assert.ok(COUNTRY_CODES.length >= 40);
    assert.ok(COUNTRY_CODES.some((c) => c.code === '+44'));
    assert.ok(COUNTRY_CODES.some((c) => c.code === 'other'));
});

test('send-otp and verify-otp allow international E.164 numbers plus SMS, Voice Call, and WhatsApp', () => {
    const send = read('pages/api/sms/send-otp.js');
    const verify = read('pages/api/sms/verify-otp.js');

    assert.match(send, /isValidPhoneE164\(cleanPhone\)/);
    assert.doesNotMatch(send, /Please enter a valid 10-digit US phone number/);
    assert.match(send, /client\.calls\.create\(/);
    assert.match(send, /channel === 'whatsapp'/);
    assert.match(send, /TWILIO_VERIFY_SERVICE_SID/);
    assert.match(send, /TWILIO_WHATSAPP_NUMBER/);
    assert.match(send, /describeOtpDeliveryError\(error\?\.code, requestedChannel\)/);
    assert.match(send, /deliveryRoute === 'verify'/);
    assert.match(send, /TWILIO_VERIFY_WHATSAPP_ENABLED/);
    // A Verify service alone never switches WhatsApp on (Twilio answers 68008
    // until the account's own WhatsApp sender is registered).
    assert.doesNotMatch(send, /verifyServiceSid \|\| twilioWhatsAppPhone/);

    assert.match(verify, /isValidPhoneE164\(cleanPhone\)/);
    assert.match(verify, /__TWILIO_VERIFY__/);
    assert.match(verify, /verificationChecks\.create/);
});

test('VerificationConsole exposes country code selector and SMS / Phone Call / WhatsApp delivery choices', () => {
    const consoleSrc = read('src/components/gates/VerificationConsole.jsx');
    assert.match(consoleSrc, /aria-label="Country Code"/);
    assert.match(consoleSrc, /SMS Text/);
    assert.match(consoleSrc, /Phone Call/);
    assert.match(consoleSrc, /WhatsApp/);
});

test('a text outside +1 goes through Twilio Verify, because the toll-free sender only reaches the US and Canada', () => {
    const verifyServiceSid = 'VAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
    // International SMS: Verify when a service exists, the direct sender otherwise.
    assert.equal(otpDeliveryRoute({ channel: 'sms', phone: '+447911123456', verifyServiceSid }), 'verify');
    assert.equal(otpDeliveryRoute({ channel: 'sms', phone: '+61412345678', verifyServiceSid }), 'verify');
    assert.equal(otpDeliveryRoute({ channel: 'sms', phone: '+447911123456', verifyServiceSid: '' }), 'direct');
    // US and Canada keep the existing sender and its delivery receipts.
    assert.equal(otpDeliveryRoute({ channel: 'sms', phone: '+12025550123', verifyServiceSid }), 'direct');
    assert.equal(otpDeliveryRoute({ channel: 'sms', phone: '+14165550123', verifyServiceSid }), 'direct');
    // Calls stay direct everywhere (voice dialing permissions carry them).
    assert.equal(otpDeliveryRoute({ channel: 'call', phone: '+447911123456', verifyServiceSid }), 'direct');
    assert.equal(otpDeliveryRoute({ channel: 'call', phone: '+12025550123', verifyServiceSid }), 'direct');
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
    assert.equal(
        otpDeliveryRoute({ channel: 'whatsapp', phone: '+447911123456', whatsappNumber: '+18885550100' }),
        'direct'
    );
    assert.equal(otpDeliveryRoute({ channel: 'whatsapp', phone: '+447911123456' }), 'unavailable');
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
    for (const effect of [".from('sms_otp_codes')", 'client.calls.create(', 'client.messages.create(', '.verifications.create(']) {
        const at = send.indexOf(effect);
        assert.ok(at > guard, effect);
    }
    // The page that calls it already sends the session token.
    assert.match(read('pages/hub/verify-phone.js'), /authedFetch\('\/api\/sms\/send-otp'/);
});
