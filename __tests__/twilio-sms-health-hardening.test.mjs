import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    MAX_TWILIO_SMS_BODY,
    isUsTollFreeNumber,
    normalizeSendablePhone,
    validateSmsDestination,
    truncateSmsBody,
    isPermanentTwilioErrorCode,
    isSuppressibleTwilioErrorCode,
    isPermanentSmsError,
} from '../src/lib/sms/smsSafety.mjs';
import { sendSms } from '../src/lib/dailyDigest/delivery.mjs';
import { runWelcomeBack, sendablePhone } from '../src/lib/welcomeBack/run.mjs';
import { sendSMS, formatPhoneNumber } from '../vendor/commander-shared/src/lib/commander/twilio.js';
import { normalizePhoneNumber } from '../vendor/commander-shared/src/lib/commander/notifications.js';

function withEnv(vars, fn) {
    const prev = {};
    for (const k of Object.keys(vars)) {
        prev[k] = process.env[k];
        if (vars[k] === undefined) delete process.env[k];
        else process.env[k] = vars[k];
    }
    return Promise.resolve().then(fn).finally(() => {
        for (const k of Object.keys(vars)) {
            if (prev[k] === undefined) delete process.env[k];
            else process.env[k] = prev[k];
        }
    });
}

test('21211 guard: fictional 555 area codes, 555-01xx, invalid NPA/NXX, and junk are rejected across all formatters', () => {
    const bad = [
        '+15552001005',
        '555-200-1031',
        '+13125550100',
        '+13125550199',
        '+10125551234',
        '+11125551234',
        '+13120551234',
        '+13121551234',
        '07700900123',
        '1111111111',
        '12345',
        '',
        null,
    ];
    for (const num of bad) {
        assert.equal(normalizeSendablePhone(num), null, `smsSafety should reject ${num}`);
        assert.equal(sendablePhone(num), null, `welcomeBack.sendablePhone should reject ${num}`);
        assert.equal(formatPhoneNumber(num), null, `commander/twilio.formatPhoneNumber should reject ${num}`);
        assert.equal(normalizePhoneNumber(num), null, `commander/notifications.normalizePhoneNumber should reject ${num}`);
    }

    assert.equal(normalizeSendablePhone('(312) 555-0001'), '+13125550001');
    assert.equal(normalizeSendablePhone('+1 702 555 0200'), '+17025550200');
    assert.equal(normalizeSendablePhone('447700900123'), '+447700900123');
});

test('21408 / 21612 guard: US toll-free sender blocks non-NANP destinations before calling Twilio', async () => {
    assert.equal(isUsTollFreeNumber('+18886085976'), true);
    assert.equal(isUsTollFreeNumber('+13125550001'), false);

    const check = validateSmsDestination('+447700900123', '+18886085976');
    assert.equal(check.ok, false);
    assert.equal(check.permanent, true);
    assert.equal(check.code, 'TOLL_FREE_UNSUPPORTED_REGION');

    let fetchCalled = false;
    await withEnv({
        TWILIO_ACCOUNT_SID: 'ACtest',
        TWILIO_AUTH_TOKEN: 'toktest',
        TWILIO_PHONE_NUMBER: '+18886085976',
    }, async () => {
        const res = await sendSms('Hello UK', {
            to: '+447700900123',
            suppressionCheck: async () => false,
            fetchImpl: async () => { fetchCalled = true; throw new Error('must not dial Twilio'); },
        });
        assert.equal(res.ok, false);
        assert.equal(res.permanent, true);
        assert.equal(res.code, 'TOLL_FREE_UNSUPPORTED_REGION');
        assert.equal(fetchCalled, false);
    });

    let clientCalled = false;
    const cmdRes = await sendSMS('+306912345678', 'Hello Greece', {
        from: '+18886085976',
        isSuppressed: async () => false,
        client: { messages: { create: async () => { clientCalled = true; return { sid: 'SM1' }; } } },
    });
    assert.equal(cmdRes.success, false);
    assert.equal(cmdRes.permanent, true);
    assert.equal(cmdRes.code, 'TOLL_FREE_UNSUPPORTED_REGION');
    assert.equal(clientCalled, false);
});

test('21610 sync rejection guard: delivery.sendSms and commander.sendSMS record synthetic receipts for suppressible sync 400s', async () => {
    const upserts = [];
    const fakeSb = {
        from: (table) => ({
            upsert: async (row) => {
                upserts.push({ table, row });
                return { error: null };
            },
        }),
    };

    await withEnv({
        TWILIO_ACCOUNT_SID: 'ACtest',
        TWILIO_AUTH_TOKEN: 'toktest',
        TWILIO_PHONE_NUMBER: '+18886085976',
    }, async () => {
        const res = await sendSms('Promo text', {
            to: '+13125550001',
            sb: fakeSb,
            suppressionCheck: async () => false,
            fetchImpl: async () => ({
                ok: false,
                status: 400,
                json: async () => ({ code: 21610, message: 'Attempt to send to unsubscribed recipient' }),
            }),
        });
        assert.equal(res.ok, false);
        assert.equal(res.code, 21610);
        assert.equal(res.permanent, true);
        assert.match(res.error, /21610/);
    });

    assert.equal(upserts.length, 1);
    assert.equal(upserts[0].table, 'sms_delivery_receipts');
    assert.equal(upserts[0].row.to_number, '+13125550001');
    assert.equal(upserts[0].row.error_code, 21610);
    assert.equal(upserts[0].row.status, 'failed');

    const cmdRes = await sendSMS('+13125550002', 'Seat ready', {
        from: '+18886085976',
        sb: fakeSb,
        isSuppressed: async () => false,
        client: {
            messages: {
                create: async () => {
                    const err = new Error('Attempt to send to unsubscribed recipient');
                    err.code = 21610;
                    throw err;
                },
            },
        },
    });
    assert.equal(cmdRes.success, false);
    assert.equal(cmdRes.code, 21610);
    assert.equal(cmdRes.permanent, true);
    assert.equal(upserts.length, 2);
    assert.equal(upserts[1].row.to_number, '+13125550002');
});

test('21617 guard: outbound SMS bodies are truncated safely below Twilio 1,600-char limit', async () => {
    const huge = 'A'.repeat(2500);
    const truncated = truncateSmsBody(huge);
    assert.ok(truncated.length <= MAX_TWILIO_SMS_BODY);
    assert.ok(truncated.length < 1600);
    assert.ok(truncated.endsWith('...'));

    let sentBody = null;
    const res = await sendSMS('+13125550001', huge, {
        from: '+18886085976',
        isSuppressed: async () => false,
        client: {
            messages: {
                create: async (payload) => {
                    sentBody = payload.body;
                    return { sid: 'SM_TRUNC', status: 'queued' };
                },
            },
        },
    });
    assert.equal(res.success, true);
    assert.ok(sentBody.length <= MAX_TWILIO_SMS_BODY);
});

test('welcomeBack never retries permanent Twilio errors (21408, 21612, 21610, 21211, suppressed) on fresh or aged awards/nudges', async () => {
    assert.equal(isPermanentTwilioErrorCode(21408), true);
    assert.equal(isPermanentTwilioErrorCode(21612), true);
    assert.equal(isPermanentTwilioErrorCode(21610), true);
    assert.equal(isSuppressibleTwilioErrorCode(21610), true);
    assert.equal(isSuppressibleTwilioErrorCode(21408), false);

    for (const err of [
        'twilio 400 (21408): Permission to send an SMS has not been enabled for the region',
        'twilio 400: Message cannot be sent with the current combination of "To" and/or "From"',
        'twilio 400 (21610): Attempt to send to unsubscribed recipient',
        'permanent: US toll-free sender cannot text non-NANP destination',
        'number refused by the carrier (suppressed)',
    ]) {
        assert.equal(isPermanentSmsError(err), true, `expected permanent: ${err}`);
    }
    assert.equal(isPermanentSmsError('twilio 503: Service Unavailable'), false);

    const freshNow = new Date(Date.now() - 60000).toISOString();
    const pendingAwards = [
        {
            user_id: 'u-perm-21408',
            email: null,
            phone: '+447700900123',
            club_id: 'kings',
            amount: 25,
            email_sent_at: null,
            sms_sent_at: null,
            email_error: null,
            sms_error: 'twilio 400 (21408): Permission to send an SMS has not been enabled for the region',
            awarded_at: freshNow,
            updated_at: freshNow,
        },
        {
            user_id: 'u-perm-21610',
            email: null,
            phone: '+13125550003',
            club_id: 'kings',
            amount: 25,
            email_sent_at: null,
            sms_sent_at: null,
            email_error: null,
            sms_error: 'twilio 400: Attempt to send to unsubscribed recipient',
            awarded_at: freshNow,
            updated_at: freshNow,
        },
        {
            user_id: 'u-transient-503',
            email: null,
            phone: '+13125550004',
            club_id: 'kings',
            amount: 25,
            email_sent_at: null,
            sms_sent_at: null,
            email_error: null,
            sms_error: 'twilio 503: Service Unavailable',
            awarded_at: freshNow,
            updated_at: freshNow,
        },
    ];

    const table = (name) => {
        const q = { _filters: [] };
        for (const m of ['select', 'eq', 'gte', 'or', 'order', 'limit', 'in', 'maybeSingle']) {
            q[m] = (...a) => { q._filters.push([m, ...a]); return q; };
        }
        q.then = (resolve) => {
            if (name === 'sp_signup_welcome_back_awards') {
                const isNudge = q._filters.some(([m, arg]) => m === 'or' && String(arg).includes('nudge'));
                return resolve({ data: isNudge ? [] : pendingAwards, error: null });
            }
            if (name === 'profiles') return resolve({ data: [{ id: 'u-transient-503', username: 'RetryMe' }], error: null });
            if (name === 'clubs') return resolve({ data: [{ id: 'kings', name: 'KINGS CLUB' }], error: null });
            return resolve({ data: [], error: null });
        };
        return q;
    };

    const sb = {
        rpc: async (name) => {
            if (name === 'fn_sp_signup_welcome_back_run') {
                return { data: { awarded: [], awarded_count: 0, no_club: [], no_club_count: 0, failed: [], failed_count: 0 }, error: null };
            }
            return { data: null, error: null };
        },
        from: table,
    };

    const texted = [];
    const summary = await runWelcomeBack(sb, {
        sendEmail: async () => ({ ok: true, id: 'e' }),
        sendSms: async (_body, o) => { texted.push(o.to); return { ok: true, id: 's' }; },
    });

    assert.equal(summary.retried, 1, 'only the transient 503 failure should be retried');
    assert.deepEqual(texted, ['+13125550004']);
});

test('client-bundle safety: smsSafety.mjs imports zero Node built-ins', () => {
    const src = fs.readFileSync(new URL('../src/lib/sms/smsSafety.mjs', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\bimport\s+.*from\b|\brequire\s*\(/);
});
