import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    isValidHardwareFingerprintHash,
    normalizeHardwareSignalString,
    collectHardwareSignals,
    computeHardwareFingerprintHash,
} from '../security/hardwareFingerprint.mjs';

describe('Phase 4 Hardware Fingerprint & Pre-Twilio hw_fp Gate', () => {
    it('is 100% SSG-safe when window/navigator are absent', () => {
        const signals = collectHardwareSignals();
        assert.deepEqual(signals, {});
    });

    it('produces identical 64-char SHA-256 hashes for identical hardware signals regardless of casing', async () => {
        const safariSignals = {
            screenWidth: 390,
            screenHeight: 844,
            colorDepth: 24,
            devicePixelRatio: 3,
            hardwareConcurrency: 6,
            timezone: 'America/Chicago',
            platform: 'iPhone',
            webglVendor: 'Apple Inc.',
            webglRenderer: 'Apple GPU',
        };
        const chromeIncognitoSignals = {
            ...safariSignals,
            timezone: 'america/chicago',
            webglVendor: '  apple inc. ',
        };
        const h1 = await computeHardwareFingerprintHash(safariSignals);
        const h2 = await computeHardwareFingerprintHash(chromeIncognitoSignals);
        assert.equal(isValidHardwareFingerprintHash(h1), true);
        assert.equal(h1, h2);

        const otherDevice = await computeHardwareFingerprintHash({
            ...safariSignals,
            screenWidth: 430,
            screenHeight: 932,
        });
        assert.notEqual(h1, otherDevice);
    });

    it('rejects malformed or injection strings in isValidHardwareFingerprintHash', () => {
        assert.equal(isValidHardwareFingerprintHash(null), false);
        assert.equal(isValidHardwareFingerprintHash(''), false);
        assert.equal(isValidHardwareFingerprintHash('abc123'), false);
        assert.equal(isValidHardwareFingerprintHash('Z'.repeat(64)), false);
        assert.equal(isValidHardwareFingerprintHash("'; DROP TABLE profiles;--"), false);
        assert.equal(normalizeHardwareSignalString({}), '');
    });

    it('stamps hw_fp as telemetry without hard-blocking OTP sends on hardware-model collisions', () => {
        const verifyPhone = fs.readFileSync(path.resolve('pages/hub/verify-phone.js'), 'utf8');
        const sendOtp = fs.readFileSync(path.resolve('pages/api/sms/send-otp.js'), 'utf8');
        assert.match(verifyPhone, /getHardwareFingerprintHash/);
        assert.match(verifyPhone, /hwFp/);
        assert.match(sendOtp, /isValidHardwareFingerprintHash/);
        assert.doesNotMatch(sendOtp, /identity_kind',\s*'hw_fp'/);
        assert.doesNotMatch(sendOtp, /duplicate_hw_fp/);
        assert.match(sendOtp, /app_metadata:\s*\{\s*\.\.\.prevAppMeta,\s*hw_fp:\s*hwFp\s*\}/);
    });
});
