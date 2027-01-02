import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    ALLOWED_SMS_OTP_OUTCOMES,
    ANTI_ABUSE_RULE_MODES,
    isAllowedSmsOtpOutcome,
    assertStandaloneRuleUsesUniqueIdentifier,
    defineAntiAbuseRuleRegistry,
    extractPublicClientIp,
    extractIpSubnetPrefix,
    extractBrowserUserAgent,
    computeCompoundHwFpSubnetHash,
    evaluateCompoundHwFpSubnetShadow,
    recordShadowEvaluation,
    computeSignupPhoneBindingHash,
    maskRecoveryEmail,
    extractLoginProviders,
} from '../security/antiAbuseShadow.mjs';
import { computeHardwareFingerprintHash } from '../security/hardwareFingerprint.mjs';
import {
    isAuthenticatedNonAnonymousSession,
    formatSignedInAccountIdentity,
    resolveActiveSessionContinueDestination,
    formatRecoveryPhoneForCard,
    describeExistingAccountSignInCallout,
    buildSwitchToExistingAccountLoginHref,
} from '../auth/activeSignupSessionGuard.mjs';
import {
    CLUB_ARENA_DEVICE_ID_KEY,
    getOrCreateClubArenaDeviceId,
    isValidDeviceUuid,
} from '../promoCampaigns/promoSignupStorage.mjs';
import {
    loadSmsStack,
    loadModule,
    response,
    fakeSupabase,
    strictLimiter,
} from '../../../__tests__/helpers/api-route-vm.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PLAYER_NY = '11111111-1111-4111-8111-111111111111';
const PLAYER_KY = '22222222-2222-4222-8222-222222222222';
const PLAYER_EXISTING = '33333333-3333-4333-8333-333333333333';
const PLAYER_DUP = '44444444-4444-4444-8444-444444444444';

async function createOtpTestHarness({
    tables = {},
    authUsers = {},
    onVipSignupChips = null,
    failures = {},
} = {}) {
    const stack = await loadSmsStack();
    const limiter = strictLimiter();
    const sharedTables = {
        sms_otp_codes: [],
        sms_otp_send_log: [],
        profiles: [],
        user_mfa_factors: [],
        ca_signup_bonus_reviews: [],
        ca_signup_promo_identity_claims: [],
        ca_signup_promo_verified_phones: [],
        anti_cheat_device_sightings: [],
        ...tables,
    };

    let activeUserId = Object.keys(authUsers)[0] || PLAYER_NY;
    const dbsByUser = {};
    for (const uid of Object.keys(authUsers)) {
        dbsByUser[uid] = fakeSupabase({
            tables: sharedTables,
            rpc: { check_rate_limit_strict: limiter },
            authUsers: { ...authUsers },
            failures,
        });
        // Ensure auth.getUser resolves the active caller while auth.admin.getUserById sees all users.
        dbsByUser[uid].auth.getUser = async () => ({
            data: { user: authUsers[uid] },
            error: null,
        });
    }

    const proxyDb = new Proxy({}, {
        get(_target, prop) {
            return dbsByUser[activeUserId][prop];
        },
    });

    const common = {
        ...stack.shared,
        supabaseServerClient: { createClient: () => proxyDb },
        apiRateLimit: {
            applyRateLimit: () => true,
            LIMITS: {},
            durableCallerKey: (req) => `caller:${req?.headers?.['x-forwarded-for'] || activeUserId}`,
        },
        apiErrorHandler: { reportApiError() {} },
        mfaSmsCode: stack.mfaSmsCode,
        mfaGate: stack.mfaGate,
        adminMfaProof: stack.shared.adminMfaProof,
        antiAbuse: { isDisposableEmail: () => false },
        welcomePackage: { welcomePackageAlreadyPaid: async () => ({ paid: true, reason: 'test' }) },
        promoSignupToken: { isValidDeviceUuid: () => false, verifyPromoSignupToken: () => ({ valid: false }) },
        sendEmailVerification: { sendEmailVerification: async () => ({ ok: true }) },
        vipSignupPromo: {
            requestVipSignupChips: async (db, uid) => {
                if (typeof onVipSignupChips === 'function') return onVipSignupChips(db, uid, sharedTables);
                return { status: 'not_eligible', amount: 0 };
            },
        },
    };

    const sendMod = await loadModule('pages/api/sms/send-otp.js', common, stack.context);
    const verifyMod = await loadModule('pages/api/sms/verify-otp.js', common, stack.context);

    const invoke = async (mod, asUserId, body, headers = {}, socket = {}) => {
        activeUserId = asUserId;
        const res = response();
        await mod.namespace.default(
            {
                method: 'POST',
                headers: {
                    authorization: 'Bearer local-test-token-0000000000',
                    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
                    ...headers,
                },
                body,
                socket,
            },
            res
        );
        return res;
    };

    return {
        ...stack,
        tables: sharedTables,
        authUsers,
        sendOtp: (asUserId, body, headers, socket) => invoke(sendMod, asUserId, body, headers, socket),
        verifyOtp: (asUserId, body, headers, socket) => invoke(verifyMod, asUserId, body, headers, socket),
    };
}

describe('1. iPhone Safari Collision Regression (NY vs KY Identical hw_fp)', () => {
    it('produces distinct compound hw_fp + /24 hashes across NY and KY IPs and never blocks either player in send-otp.js', async () => {
        const iphone15SafariSignals = {
            screenWidth: 393,
            screenHeight: 852,
            colorDepth: 24,
            devicePixelRatio: 3,
            hardwareConcurrency: 6,
            timezone: 'America/New_York',
            platform: 'iPhone',
            webglVendor: 'Apple Inc.',
            webglRenderer: 'Apple GPU',
        };
        const nyHwFp = await computeHardwareFingerprintHash(iphone15SafariSignals);
        const kyHwFp = await computeHardwareFingerprintHash({ ...iphone15SafariSignals });
        assert.equal(nyHwFp, kyHwFp, 'Identical iPhone 15 Safari models in America/New_York share the same raw hw_fp');

        const nySubnet = extractIpSubnetPrefix({ 'x-forwarded-for': '76.38.140.6' });
        const kySubnet = extractIpSubnetPrefix({ 'x-forwarded-for': '74.255.59.18' });
        assert.equal(nySubnet, '76.38.140.0/24');
        assert.equal(kySubnet, '74.255.59.0/24');

        const nyCompound = computeCompoundHwFpSubnetHash(nyHwFp, nySubnet);
        const kyCompound = computeCompoundHwFpSubnetHash(kyHwFp, kySubnet);
        assert.match(nyCompound, /^[0-9a-f]{64}$/);
        assert.match(kyCompound, /^[0-9a-f]{64}$/);
        assert.notEqual(nyCompound, kyCompound, 'Different /24 subnets must produce distinct compound hashes');

        const harness = await createOtpTestHarness({
            authUsers: {
                [PLAYER_NY]: { id: PLAYER_NY, email: 'ny.player@gmail.com', user_metadata: {}, app_metadata: {} },
                [PLAYER_KY]: { id: PLAYER_KY, email: 'ky.player@icloud.com', user_metadata: {}, app_metadata: {} },
            },
            tables: {
                profiles: [
                    { id: PLAYER_NY, email: 'ny.player@gmail.com', phone: null, phone_verified: false, created_at: '2026-12-31T00:00:00Z' },
                    { id: PLAYER_KY, email: 'ky.player@icloud.com', phone: null, phone_verified: false, created_at: '2026-12-31T00:05:00Z' },
                ],
            },
        });

        const resNy = await harness.sendOtp(
            PLAYER_NY,
            { phone: '2125550191', countryCode: '+1', hwFp: nyHwFp },
            { 'x-forwarded-for': '76.38.140.6' }
        );
        const resKy = await harness.sendOtp(
            PLAYER_KY,
            { phone: '5025550142', countryCode: '+1', hwFp: kyHwFp },
            { 'x-forwarded-for': '74.255.59.18' }
        );

        assert.equal(resNy.statusCode, 200, `NY player must not be blocked: ${JSON.stringify(resNy.body)}`);
        assert.equal(resKy.statusCode, 200, `KY player must not be blocked: ${JSON.stringify(resKy.body)}`);
        assert.equal(harness.authUsers[PLAYER_NY].app_metadata.hw_fp_subnet_hash, nyCompound);
        assert.equal(harness.authUsers[PLAYER_KY].app_metadata.hw_fp_subnet_hash, kyCompound);
    });
});

describe('2. Same-Wi-Fi Incognito Farm Shadow Detection & Standalone hw_fp Invariant', () => {
    it('matches compound hw_fp + /24 hash across IPs in the same /24 subnet in shadow mode without 403 blocking', async () => {
        const sharedHwFp = 'a'.repeat(64);
        const seen = new Set();

        const firstEval = evaluateCompoundHwFpSubnetShadow({
            hwFp: sharedHwFp,
            headers: { 'x-real-ip': '76.38.140.6' },
            seenCompoundHashes: seen,
        });
        assert.equal(firstEval.mode, 'shadow');
        assert.equal(firstEval.blocked, false);
        assert.equal(firstEval.shadowCollision, false);
        assert.equal(firstEval.subnetPrefix, '76.38.140.0/24');
        seen.add(firstEval.compoundHash);

        const secondEval = evaluateCompoundHwFpSubnetShadow({
            hwFp: sharedHwFp,
            headers: { 'x-forwarded-for': '76.38.140.99, 10.0.0.1' },
            seenCompoundHashes: seen,
        });
        assert.equal(secondEval.mode, 'shadow');
        assert.equal(secondEval.blocked, false, 'Shadow rule must never hard-block');
        assert.equal(secondEval.shadowCollision, true, 'Same iPhone + same /24 subnet must trigger shadow collision');
        assert.equal(secondEval.compoundHash, firstEval.compoundHash);

        // Run both through real send-otp.js and verify neither returns 403
        const harness = await createOtpTestHarness({
            authUsers: {
                [PLAYER_NY]: { id: PLAYER_NY, email: 'wifi1@gmail.com', user_metadata: {}, app_metadata: {} },
                [PLAYER_KY]: { id: PLAYER_KY, email: 'wifi2@yahoo.com', user_metadata: {}, app_metadata: {} },
            },
            tables: {
                profiles: [
                    { id: PLAYER_NY, email: 'wifi1@gmail.com', phone: null, phone_verified: false, created_at: '2026-12-31T01:00:00Z' },
                    { id: PLAYER_KY, email: 'wifi2@yahoo.com', phone: null, phone_verified: false, created_at: '2026-12-31T01:02:00Z' },
                ],
            },
        });

        const send1 = await harness.sendOtp(
            PLAYER_NY,
            { phone: '2125550177', countryCode: '+1', hwFp: sharedHwFp },
            { 'x-real-ip': '76.38.140.6' }
        );
        const send2 = await harness.sendOtp(
            PLAYER_KY,
            { phone: '2125550188', countryCode: '+1', hwFp: sharedHwFp },
            { 'x-real-ip': '76.38.140.99' }
        );

        assert.equal(send1.statusCode, 200);
        assert.equal(send2.statusCode, 200, 'Shadow mode must never 403 hard-block same-subnet hw_fp match');
        assert.equal(
            harness.authUsers[PLAYER_NY].app_metadata.hw_fp_subnet_hash,
            harness.authUsers[PLAYER_KY].app_metadata.hw_fp_subnet_hash
        );
    });

    it('throws when attempting to register standalone hw_fp or any heuristic browser trait in enforce mode', () => {
        assert.equal(ANTI_ABUSE_RULE_MODES.hw_fp_standalone.mode, 'shadow');
        assert.equal(ANTI_ABUSE_RULE_MODES.hw_fp_subnet24.mode, 'shadow');

        assert.throws(
            () => assertStandaloneRuleUsesUniqueIdentifier({
                name: 'bad_hw_fp_block',
                mode: 'enforce',
                identifierKind: 'hw_fp',
                standalone: true,
            }),
            /cannot run in "enforce" mode/i
        );

        assert.throws(
            () => defineAntiAbuseRuleRegistry({
                bad_compound_enforce: {
                    mode: 'enforce',
                    identifierKind: 'hw_fp_subnet24',
                    identifiers: ['hw_fp'],
                    isUniqueIdentifier: false,
                },
            }),
            /cannot run in "enforce" mode/i
        );

        // Unique identifiers (e.g. verified phone) are permitted in enforce mode.
        assert.equal(
            assertStandaloneRuleUsesUniqueIdentifier({
                name: 'verified_phone_uniqueness',
                mode: 'enforce',
                identifierKind: 'phone',
                isUniqueIdentifier: true,
                standalone: true,
            }),
            true
        );
    });

    it('extracts IPv6 /48 public prefixes and rejects loopback, private, and synthetic node IPs', () => {
        assert.equal(extractIpSubnetPrefix('2601:180:4000:12ab::1'), '2601:0180:4000::/48');
        for (const nonPublic of ['node', '127.0.0.1', '::1', '', '10.0.0.8', '192.168.1.20', '172.20.0.5', 'fe80::1']) {
            assert.equal(extractPublicClientIp({ 'x-real-ip': nonPublic }), null, `must reject ${nonPublic}`);
            assert.equal(computeCompoundHwFpSubnetHash('b'.repeat(64), nonPublic), null);
        }
        assert.equal(extractBrowserUserAgent({ 'user-agent': 'node' }), null);
        assert.equal(extractBrowserUserAgent({ 'user-agent': '' }), null);
    });
});

describe('3. Canonical sms_otp_send_log Outcome Contract', () => {
    it('ensures every logSendAttempt call in pages/api/sms/send-otp.js uses an outcome in ALLOWED_SMS_OTP_OUTCOMES', () => {
        const sendOtpSrc = readRepo('pages/api/sms/send-otp.js');
        const smsGuardSrc = readRepo('src/lib/smsSendGuard.mjs');

        // Match every invocation site (excluding the function declaration itself)
        const callRegex = /(?<!function\s+)\blogSendAttempt\s*\(\s*supabase\s*,\s*[^,]+,\s*([^,)\n]+)/g;
        const rawOutcomeExprs = [];
        let match;
        while ((match = callRegex.exec(sendOtpSrc)) !== null) {
            rawOutcomeExprs.push(match[1].trim());
        }
        assert.ok(rawOutcomeExprs.length >= 8, `Expected at least 8 logSendAttempt call sites, found ${rawOutcomeExprs.length}`);

        for (const expr of rawOutcomeExprs) {
            const literalMatch = /^'([a-z0-9_]+)'$/.exec(expr);
            if (literalMatch) {
                assert.equal(
                    isAllowedSmsOtpOutcome(literalMatch[1]),
                    true,
                    `Outcome literal '${literalMatch[1]}' in send-otp.js violates sms_otp_send_log_outcome_check`
                );
            } else if (expr === "botVerdict.reason || 'bot_velocity'") {
                assert.equal(isAllowedSmsOtpOutcome('bot_velocity'), true);
                const botFnStart = smsGuardSrc.indexOf('export function checkBotVelocityAndAgent');
                const botFnSlice = smsGuardSrc.slice(botFnStart, smsGuardSrc.indexOf('export function checkGeoCountryMismatch'));
                const botReasons = [...botFnSlice.matchAll(/reason:\s*'([a-z0-9_]+)'/g)].map((m) => m[1]);
                assert.ok(botReasons.length >= 2);
                for (const r of botReasons) {
                    assert.equal(
                        isAllowedSmsOtpOutcome(r),
                        true,
                        `checkBotVelocityAndAgent reason '${r}' must be in ALLOWED_SMS_OTP_OUTCOMES`
                    );
                }
            } else {
                assert.fail(`Unrecognized dynamic outcome expression in logSendAttempt: ${expr}`);
            }
        }
    });

    it('never inserts unallowed shadow outcomes into sms_otp_send_log in recordShadowEvaluation', async () => {
        const inserts = [];
        const fakeDb = {
            from(table) {
                return {
                    async insert(row) {
                        inserts.push({ table, row });
                        return { error: null };
                    },
                };
            },
            auth: {
                admin: {
                    async getUserById() { return { data: { user: { app_metadata: {} } }, error: null }; },
                    async updateUserById() { return { data: {}, error: null }; },
                },
            },
        };
        const res = await recordShadowEvaluation(fakeDb, {
            userId: PLAYER_NY,
            ruleName: 'hw_fp_subnet24',
            compoundHash: 'c'.repeat(64),
            subnetPrefix: '76.38.140.0/24',
            hwFp: 'a'.repeat(64),
        });
        assert.equal(isAllowedSmsOtpOutcome('duplicate_hw_fp'), false);
        assert.equal(isAllowedSmsOtpOutcome('shadow_hw_fp_subnet24'), false);
        assert.equal(res.loggedToSendLog, false);
        assert.equal(inserts.length, 0, 'Must never write constraint-violating outcome to sms_otp_send_log');
        assert.equal(res.stampedAppMetadata, true);
        assert.equal(ALLOWED_SMS_OTP_OUTCOMES.length, 16);
    });
});

describe('4. Post-OTP Duplicate-Phone Self-Resolution & Pre-Bonus Device Sighting', () => {
    it('never leaks PHONE_BOUND_TO_EXISTING_ACCOUNT in send-otp.js or on wrong OTP, and returns masked hints ONLY after valid OTP in verify-otp.js', async () => {
        const phone = '+13125551234';
        const harness = await createOtpTestHarness({
            authUsers: {
                [PLAYER_EXISTING]: {
                    id: PLAYER_EXISTING,
                    email: 'jeritt1@gmail.com',
                    user_metadata: { poker_alias: 'jeritt7936' },
                    app_metadata: { provider: 'facebook', providers: ['facebook'] },
                    identities: [{ provider: 'facebook' }],
                },
                [PLAYER_DUP]: {
                    id: PLAYER_DUP,
                    email: 'jeritt.alt@gmail.com',
                    user_metadata: { poker_alias: 'Jeritt052' },
                    app_metadata: { provider: 'email', providers: ['email'] },
                },
            },
            tables: {
                profiles: [
                    {
                        id: PLAYER_EXISTING,
                        username: 'jeritt7936',
                        email: 'jeritt1@gmail.com',
                        phone,
                        phone_verified: true,
                        created_at: '2026-12-30T10:00:00Z',
                    },
                    {
                        id: PLAYER_DUP,
                        username: 'Jeritt052',
                        email: 'jeritt.alt@gmail.com',
                        phone: null,
                        phone_verified: false,
                        created_at: '2026-12-31T10:00:00Z',
                    },
                ],
            },
        });

        // Step 1: send-otp.js MUST NOT leak account existence before OTP proof
        const sendRes = await harness.sendOtp(
            PLAYER_DUP,
            { phone: '(312) 555-1234', countryCode: '+1' },
            { 'x-real-ip': '76.38.140.6' }
        );
        assert.equal(sendRes.statusCode, 200);
        assert.equal(sendRes.body.code, undefined);
        assert.equal(sendRes.body.existingAccount, undefined);

        const realOtp = harness.lastCodeTo(phone);
        const wrongOtp = realOtp === '1111' ? '2222' : '1111';

        // Step 2: wrong OTP in verify-otp.js MUST NOT leak existingAccount
        const wrongRes = await harness.verifyOtp(
            PLAYER_DUP,
            { phone, countryCode: '+1', code: wrongOtp },
            { 'x-real-ip': '76.38.140.6' }
        );
        assert.equal(wrongRes.statusCode, 400);
        assert.equal(wrongRes.body.code, undefined);
        assert.equal(wrongRes.body.existingAccount, undefined);

        // Step 3: valid OTP proves possession -> returns 409 PHONE_BOUND_TO_EXISTING_ACCOUNT with masked hints
        const verifyRes = await harness.verifyOtp(
            PLAYER_DUP,
            { phone, countryCode: '+1', code: realOtp },
            { 'x-real-ip': '76.38.140.6' }
        );
        assert.equal(verifyRes.statusCode, 409);
        assert.equal(verifyRes.body.success, false);
        assert.equal(verifyRes.body.code, 'PHONE_BOUND_TO_EXISTING_ACCOUNT');
        assert.equal(
            verifyRes.body.error,
            'This Phone Number Is Already Verified On Your Existing Smarter.Poker Account.'
        );
        assert.deepEqual(verifyRes.body.existingAccount, {
            handle: '@jeritt7936',
            maskedEmail: 'j***1@gmail.com',
            providers: ['facebook'],
        });
    });

    it('also detects phone bindings in ca_signup_promo_verified_phones after valid OTP', async () => {
        const phone = '+13125559876';
        const bindingHash = computeSignupPhoneBindingHash(phone);
        const harness = await createOtpTestHarness({
            authUsers: {
                [PLAYER_EXISTING]: {
                    id: PLAYER_EXISTING,
                    email: 'cade.pierre@gmail.com',
                    user_metadata: {},
                    app_metadata: { providers: ['google', 'email'] },
                },
                [PLAYER_DUP]: {
                    id: PLAYER_DUP,
                    email: 'cade2@outlook.com',
                    user_metadata: {},
                    app_metadata: { providers: ['email'] },
                },
            },
            tables: {
                profiles: [
                    { id: PLAYER_EXISTING, username: 'CadeP99', phone: null, phone_verified: true, created_at: '2026-12-20T00:00:00Z' },
                    { id: PLAYER_DUP, username: 'CadeDup', phone: null, phone_verified: false, created_at: '2026-12-31T00:00:00Z' },
                ],
                ca_signup_promo_verified_phones: [{ user_id: PLAYER_EXISTING, phone_hash: bindingHash }],
            },
        });

        await harness.sendOtp(PLAYER_DUP, { phone, countryCode: '+1' }, { 'x-real-ip': '74.255.59.18' });
        const verifyRes = await harness.verifyOtp(
            PLAYER_DUP,
            { phone, countryCode: '+1', code: harness.lastCodeTo(phone) },
            { 'x-real-ip': '74.255.59.18' }
        );
        assert.equal(verifyRes.statusCode, 409);
        assert.equal(verifyRes.body.code, 'PHONE_BOUND_TO_EXISTING_ACCOUNT');
        assert.deepEqual(verifyRes.body.existingAccount, {
            handle: '@CadeP99',
            maskedEmail: 'c***e@gmail.com',
            providers: ['google', 'email'],
        });
    });

    it('asks only the table the server may read, and a refused read is never "nobody has this number"', async () => {
        const { resolveExistingVerifiedPhoneOwner } = await import('../security/antiAbuseShadow.mjs');
        const asked = [];
        // Production on 2027-01-02: the service role has no grant on arena_phone_bindings.
        const db = (refused) => ({
            from(table) {
                asked.push(table);
                const result = refused.includes(table)
                    ? { data: null, error: { code: '42501', message: `permission denied for table ${table}` } }
                    : { data: [], error: null };
                const query = { select: () => query, eq: () => query, neq: () => query, limit: async () => result, maybeSingle: async () => result };
                return query;
            },
        });
        const who = { cleanPhone: '+13125559876', authedUserId: PLAYER_DUP };
        assert.deepEqual(await resolveExistingVerifiedPhoneOwner(db(['arena_phone_bindings']), who), { ownerId: null });
        assert.deepEqual(asked, ['profiles', 'ca_signup_promo_verified_phones']);
        for (const table of ['profiles', 'ca_signup_promo_verified_phones']) {
            const answer = await resolveExistingVerifiedPhoneOwner(db([table]), who);
            assert.equal(answer.dbError?.code, '42501', `${table} refused must stop the verification`);
            assert.equal('ownerId' in answer, false);
        }
    });

    it('a phone check that cannot be read says Try Again, and the same code then works', async () => {
        for (const unreadable of ['ca_signup_promo_verified_phones', 'profiles']) {
            const phone = '+13125550147';
            const failures = {};
            const harness = await createOtpTestHarness({
                failures,
                authUsers: { [PLAYER_NY]: { id: PLAYER_NY, email: 'ny@gmail.com', user_metadata: {}, app_metadata: {} } },
                tables: {
                    profiles: [{ id: PLAYER_NY, username: 'ny', email: 'ny@gmail.com', phone: null, phone_verified: false, created_at: '2026-12-31T12:00:00Z' }],
                },
            });
            await harness.sendOtp(PLAYER_NY, { phone, countryCode: '+1' }, { 'x-real-ip': '76.38.140.6' });
            const body = { phone, countryCode: '+1', code: harness.lastCodeTo(phone) };
            failures[unreadable] = 'permission denied';
            const refused = await harness.verifyOtp(PLAYER_NY, body, { 'x-real-ip': '76.38.140.6' });
            assert.ok(refused.statusCode >= 500, `${unreadable}: ${refused.statusCode}`);
            assert.match(refused.body.error, /try again/i);
            assert.equal(harness.tables.profiles[0].phone_verified, false);
            delete failures[unreadable];
            const passed = await harness.verifyOtp(PLAYER_NY, body, { 'x-real-ip': '76.38.140.6' });
            assert.equal(passed.statusCode, 200, `${unreadable}: ${JSON.stringify(passed.body)}`);
            const again = await harness.verifyOtp(PLAYER_NY, body, { 'x-real-ip': '76.38.140.6' });
            assert.equal(again.statusCode, 400, 'a code that verified the number works once');
        }
    });

    it('records anti_cheat_device_sightings BEFORE fn_ca_signup_bonus (requestVipSignupChips) runs, and never stores node/127.0.0.1', async () => {
        const phone = '+13125554321';
        const deviceId = '550e8400-e29b-41d4-a716-446655440000';
        let sightingsSeenDuringBonus = 0;

        const harness = await createOtpTestHarness({
            authUsers: {
                [PLAYER_NY]: { id: PLAYER_NY, email: 'blakeh@gmail.com', user_metadata: {}, app_metadata: {} },
            },
            tables: {
                profiles: [
                    { id: PLAYER_NY, username: 'blakeh', email: 'blakeh@gmail.com', phone: null, phone_verified: false, created_at: '2026-12-31T12:00:00Z' },
                ],
            },
            onVipSignupChips: async (_db, uid, tables) => {
                sightingsSeenDuringBonus = tables.anti_cheat_device_sightings.filter(
                    (r) => r.user_id === uid && r.device_id === deviceId && r.ip === '76.38.140.6'
                ).length;
                return { status: 'granted', amount: 25, operation: 'free', clubId: 'kings' };
            },
        });

        await harness.sendOtp(PLAYER_NY, { phone, countryCode: '+1' }, { 'x-real-ip': '76.38.140.6' });
        const verifyRes = await harness.verifyOtp(
            PLAYER_NY,
            { phone, countryCode: '+1', code: harness.lastCodeTo(phone), deviceId },
            { 'x-forwarded-for': '127.0.0.1, 76.38.140.6, 10.0.0.5' }
        );
        assert.equal(verifyRes.statusCode, 200);
        assert.equal(sightingsSeenDuringBonus, 1, 'Device sighting MUST exist in anti_cheat_device_sightings BEFORE signup bonus check executes');
        assert.equal(harness.tables.anti_cheat_device_sightings.length, 1);
        assert.equal(harness.tables.anti_cheat_device_sightings[0].ip, '76.38.140.6');
        assert.equal(harness.tables.anti_cheat_device_sightings[0].device_id, deviceId);
        assert.equal(harness.tables.anti_cheat_device_sightings[0].hits, 1);
    });

    it('wires Account Recovery Card + deviceId in pages/hub/verify-phone.js and provider_hint in pages/auth/login.js', () => {
        const sendOtpSrc = readRepo('pages/api/sms/send-otp.js');
        const verifyOtpSrc = readRepo('pages/api/sms/verify-otp.js');
        const verifyPhoneSrc = readRepo('pages/hub/verify-phone.js');
        const loginSrc = readRepo('pages/auth/login.js');

        assert.doesNotMatch(sendOtpSrc, /PHONE_BOUND_TO_EXISTING_ACCOUNT/);
        assert.doesNotMatch(sendOtpSrc, /phone_taken/);
        assert.match(verifyOtpSrc, /PHONE_BOUND_TO_EXISTING_ACCOUNT/);
        assert.match(verifyPhoneSrc, /getOrCreateClubArenaDeviceId/);
        assert.match(verifyPhoneSrc, /deviceId/);
        assert.match(verifyPhoneSrc, /PHONE_BOUND_TO_EXISTING_ACCOUNT/);
        assert.match(verifyPhoneSrc, /verify-phone-account-recovery-card/);
        assert.match(verifyPhoneSrc, /Switch To My Existing Account/);
        assert.match(loginSrc, /login-provider-hint-banner/);

        // Storage & UI helper verification
        const memStore = new Map();
        const storage = {
            getItem: (k) => memStore.get(k) ?? null,
            setItem: (k, v) => memStore.set(k, String(v)),
        };
        const generatedId = getOrCreateClubArenaDeviceId(storage);
        assert.equal(isValidDeviceUuid(generatedId), true);
        assert.equal(memStore.get(CLUB_ARENA_DEVICE_ID_KEY), generatedId);

        assert.equal(formatRecoveryPhoneForCard('+13125551234'), '+1 312-555-1234');
        assert.equal(maskRecoveryEmail('jeritt1@gmail.com'), 'j***1@gmail.com');
        assert.deepEqual(extractLoginProviders({ app_metadata: { providers: ['email', 'facebook'] } }), ['facebook', 'email']);
        assert.equal(
            describeExistingAccountSignInCallout({ maskedEmail: 'j***1@gmail.com', providers: ['facebook'] }),
            'Tap Continue With Facebook Or Sign In With j***1@gmail.com'
        );
        assert.equal(
            buildSwitchToExistingAccountLoginHref({
                existingAccount: { providers: ['facebook'] },
                nextPath: '/hub/club-arena/?join=25450',
            }),
            '/auth/login?provider_hint=facebook&redirect=%2Fhub%2Fclub-arena%2F%3Fjoin%3D25450'
        );
    });
});

describe('5. Active-Session Signup Duplicate-Account Guard', () => {
    it('detects non-anonymous sessions, ignores anonymous/empty sessions, and preserves invite/next routing', () => {
        assert.equal(isAuthenticatedNonAnonymousSession(null), false);
        assert.equal(isAuthenticatedNonAnonymousSession({ user: { id: PLAYER_NY, is_anonymous: true }, access_token: 'tok' }), false);
        assert.equal(isAuthenticatedNonAnonymousSession({ user: { id: PLAYER_NY, is_anonymous: false }, access_token: 'tok' }), true);

        const withHandle = formatSignedInAccountIdentity({
            profileUsername: 'jeritt7936',
            email: 'jeritt1@gmail.com',
        });
        assert.equal(withHandle.displayIdentity, '@jeritt7936');
        assert.equal(withHandle.handle, '@jeritt7936');

        const emailOnly = formatSignedInAccountIdentity({
            profileUsername: '',
            email: 'jeritt1@gmail.com',
        });
        assert.equal(emailOnly.displayIdentity, 'jeritt1@gmail.com');

        // Unverified phone -> routes to /hub/verify-phone preserving club invite & promo token
        assert.equal(
            resolveActiveSessionContinueDestination({
                phoneVerified: false,
                claimedJoinPath: '/hub/club-arena/?join=25450',
                promoToken: 'tok12345.sig1234567890123456',
            }),
            '/hub/verify-phone?welcome=1&next=%2Fhub%2Fclub-arena%2F%3Fjoin%3D25450&pt=tok12345.sig1234567890123456'
        );

        // Verified phone -> routes directly to ?next= / club destination
        assert.equal(
            resolveActiveSessionContinueDestination({
                phoneVerified: true,
                queryRedirect: '/tools/gto-leak-finder?unlocked=1',
            }),
            '/tools/gto-leak-finder?unlocked=1'
        );

        // Incomplete social Step 2 -> finishes existing social account instead of creating a duplicate
        assert.equal(
            resolveActiveSessionContinueDestination({
                profileDetailsPending: true,
                phoneVerified: false,
                clubReferralJoinPath: '/hub/club-arena/?join=25450',
                inviteCode: 'ZG9YGMZ',
            }),
            '/auth/signup?profile=social&next=%2Fhub%2Fclub-arena%2F%3Fjoin%3D25450&signup_referral=ZG9YGMZ'
        );
    });

    it('wires AbortError-safe session resolution, Continue As @username CTA, explicit Sign Out action, and form submission guard in pages/auth/signup.js', () => {
        const signupSrc = readRepo('pages/auth/signup.js');
        assert.match(signupSrc, /ensureAuthReady\(supabase\)/);
        assert.match(signupSrc, /isAuthenticatedNonAnonymousSession\(session\)/);
        assert.match(signupSrc, /data-testid="signup-active-session-guard"/);
        assert.match(signupSrc, /Continue As \$\{activeSessionAccount\.displayIdentity\}/);
        assert.match(signupSrc, /Sign Out To Create A Separate Account/);
        assert.match(signupSrc, /handleContinueAsActiveSession/);
        assert.match(signupSrc, /handleSignOutForSeparateAccount/);
    });
});
