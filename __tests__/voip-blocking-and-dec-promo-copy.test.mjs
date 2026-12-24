import test from 'node:test';
import assert from 'node:assert/strict';
import {
    SMS_ALLOWED_LINE_TYPES,
    VOIP_REFUSAL_MESSAGE,
    isBlockedVoipLineType,
    isDecemberFreeChipsPromoWindow,
    checkTwilioVoipLineType,
} from '../src/lib/smsSendGuard.mjs';

test('SMS_ALLOWED_LINE_TYPES excludes VOIP', () => {
    assert.equal(SMS_ALLOWED_LINE_TYPES.includes('VOIP'), false);
    assert.equal(SMS_ALLOWED_LINE_TYPES.includes('MOBILE'), true);
});

test('isBlockedVoipLineType blocks virtual/app VoIP types and allows real mobile/landline', () => {
    assert.equal(isBlockedVoipLineType('nonFixedVoip'), true);
    assert.equal(isBlockedVoipLineType('non_fixed_voip'), true);
    assert.equal(isBlockedVoipLineType('voip'), true);
    assert.equal(isBlockedVoipLineType('VOIP'), true);
    assert.equal(isBlockedVoipLineType('mobile'), false);
    assert.equal(isBlockedVoipLineType('landline'), false);
    assert.equal(isBlockedVoipLineType('fixedVoip'), false);
    assert.equal(isBlockedVoipLineType(null), false);
});

test('checkTwilioVoipLineType blocks nonFixedVoip on Twilio Lookup v2 and caches verdict', async () => {
    const upserts = [];
    const mockSupabase = {
        from() {
            return {
                select() {
                    return {
                        eq() {
                            return {
                                maybeSingle: async () => ({ data: null, error: null }),
                            };
                        },
                    };
                },
                upsert: async (row) => {
                    upserts.push(row);
                    return { error: null };
                },
            };
        },
    };
    const mockFetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
            line_type_intelligence: {
                type: 'nonFixedVoip',
                carrier_name: 'TextNow',
            },
        }),
    });

    const res = await checkTwilioVoipLineType(mockSupabase, '+16365350960', {
        creds: { accountSid: 'AC_TEST', authToken: 'AUTH_TEST' },
        fetchImpl: mockFetch,
    });

    assert.equal(res.ok, false);
    assert.equal(res.status, 400);
    assert.equal(res.reason, 'voip_not_allowed');
    assert.equal(res.error, VOIP_REFUSAL_MESSAGE);
    assert.equal(upserts.length, 1);
    assert.equal(upserts[0].is_voip, true);
    assert.equal(upserts[0].line_type, 'nonFixedVoip');
});

test('checkTwilioVoipLineType uses cached mobile verdict without calling Twilio Lookup again', async () => {
    let fetchCalled = false;
    const mockSupabase = {
        from() {
            return {
                select() {
                    return {
                        eq() {
                            return {
                                maybeSingle: async () => ({
                                    data: { line_type: 'mobile', carrier_name: 'AT&T', is_voip: false },
                                    error: null,
                                }),
                            };
                        },
                    };
                },
            };
        },
    };
    const res = await checkTwilioVoipLineType(mockSupabase, '+14058234393', {
        creds: { accountSid: 'AC_TEST', authToken: 'AUTH_TEST' },
        fetchImpl: async () => {
            fetchCalled = true;
            throw new Error('should not fetch');
        },
    });
    assert.equal(res.ok, true);
    assert.equal(res.cached, true);
    assert.equal(fetchCalled, false);
});

test('checkTwilioVoipLineType fails open on transient Twilio Lookup error', async () => {
    const res = await checkTwilioVoipLineType(null, '+14058234393', {
        creds: { accountSid: 'AC_TEST', authToken: 'AUTH_TEST' },
        fetchImpl: async () => {
            throw new Error('network timeout');
        },
    });
    assert.equal(res.ok, true);
    assert.equal(res.skipped, 'lookup_error');
});

test('isDecemberFreeChipsPromoWindow matches Dec 23-31 CST and rolls off cleanly Jan 1 06:00 UTC', () => {
    assert.equal(isDecemberFreeChipsPromoWindow('2026-12-23T05:59:59Z'), false);
    assert.equal(isDecemberFreeChipsPromoWindow('2026-12-23T06:00:00Z'), true);
    assert.equal(isDecemberFreeChipsPromoWindow('2026-12-31T23:59:59Z'), true);
    assert.equal(isDecemberFreeChipsPromoWindow('2027-01-01T05:59:59Z'), true);
    assert.equal(isDecemberFreeChipsPromoWindow('2027-01-01T06:00:00Z'), false);
});
