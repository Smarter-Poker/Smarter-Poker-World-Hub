/**
 * Security Wave 3 — World Hub Routes, Proxy, Uploads, Webhooks, Redaction,
 * Provider-Watch Coverage, Auth/2FA Anomalies, LiveKit, Push, LLM & Fail-Closed Chaos.
 *
 * All hooks stay inside describe() (never top-level beforeEach/afterEach).
 * Run: node --experimental-vm-modules --test __tests__/wave3-routes-proxy-webhooks-redaction.test.mjs
 */
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    assertFetchableUrl,
    fetchGuarded,
    isAllowedProxyHost,
    isBlockedAddress,
    isSameRedirectHost,
} from '../src/lib/security/fetchableUrl.js';
import {
    detectMagicMime,
    looksLikeActiveScriptOrMarkup,
    stripImageExif,
    validateBase64Image,
    validateUploadBuffer,
    validateUploadMetadata,
} from '../src/lib/security/uploadValidation.mjs';
import {
    claimWebhookEventId,
    verifyWebhookTimestamp,
} from '../src/lib/security/webhookReplay.mjs';
import {
    redactError,
    redactHeaders,
    redactObject,
    redactString,
    redactUrl,
} from '../src/lib/security/redactSecrets.mjs';
import { reportApiError, withApiErrorHandler } from '../src/lib/apiErrorHandler.js';
import {
    buildCoverageGapAlerts,
    COVERAGE_GAP_ALERT_NAME,
    runProviderAccountWatch,
} from '../src/lib/security/providerAccountWatch.mjs';
import {
    __resetAuthAnomalyStateForTests,
    ALERT_2FA_FAILURE_SPIKE,
    ALERT_MULTI_ACCOUNT_DEVICE,
    ALERT_SIGN_OUT_EVERYWHERE_BURST,
    record2faFailureAndAlert,
    recordDeviceAccountSightingAndAlert,
    recordSignOutEverywhereAndAlert,
} from '../src/lib/security/authAnomalyAlerts.mjs';
import {
    GENERIC_DM_PUSH_BODY,
    sanitizePushPayload,
} from '../src/lib/push/redactPushPayload.mjs';
import { decideFrontDoor } from '../src/lib/security/frontDoorGate.mjs';
import { createRequire } from 'node:module';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';

const require = createRequire(import.meta.url);
const { handleRevenueCatWebhook } = require('../src/lib/store/revenuecatWebhook.js');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

const VALID_1X1_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNgYGD4DwABBAEAW926VwAAAABJRU5ErkJggg==',
    'base64'
);
const VALID_JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const VALID_WEBP_HEADER = Buffer.from('524946461a0000005745425056503820', 'hex');
const VALID_GIF_HEADER = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1');
const VALID_PDF_HEADER = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n', 'ascii');
const VALID_MP4_HEADER = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00]);

// ============================================================================
// 1. Dead Debug & Retired Routes Removed; Active Routes Remain Locked Down
// ============================================================================
describe('1. dead production debug/test routes are deleted and active routes stay locked down', () => {
    const DEAD_ROUTES = [
        'pages/api/debug/check-auth-uid.js',
        'pages/api/debug/check-daniel-profile.js',
        'pages/api/debug/check-friendship.js',
        'pages/api/debug/check-messages.js',
        'pages/api/debug/cleanup-synthetic-news.js',
        'pages/api/debug/find-user.js',
        'pages/api/debug/fix-conversation-access.js',
        'pages/api/debug/fix-orphan.js',
        'pages/api/debug/friend-requests.js',
        'pages/api/debug/new-users.js',
        'pages/api/debug/orphaned-users.js',
        'pages/api/debug/test-grok-scenario.js',
        'pages/api/debug/test-messaging.js',
        'pages/api/training/test-generate.js',
    ];

    test('all 14 dead debug/test tombstone files are deleted from pages/api', () => {
        for (const rel of DEAD_ROUTES) {
            assert.equal(existsSync(join(ROOT, rel)), false, `${rel} must remain deleted`);
        }
        assert.equal(existsSync(join(ROOT, 'pages/api/debug')), false, 'pages/api/debug directory must not exist');
    });

    test('retained live/law-tested routes stay strictly authenticated and signature-verified', () => {
        assert.match(read('pages/api/admin/load-test.js'), /withAdminSecondFactor\(handler, \{ adminSession: 'always' \}\)/);
        assert.match(read('pages/api/admin/load-test.js'), /authorizedAlert\(req, adminApiToken\)/);
        assert.match(read('pages/api/push/test.js'), /getServerUserWithFallback/);
        assert.match(read('pages/api/webhooks/twilio-inbound.js'), /signatureValid\(/);
        assert.match(read('pages/api/webhooks/twilio-status.js'), /signatureValid\(/);
    });
});

// ============================================================================
// 2. Proxy SSRF, Host Allowlist, Cross-Host Redirect & Size Cap Hardening
// ============================================================================
describe('2. proxy SSRF, host allowlist, redirect restrictions and upload magic-byte validation', () => {
    const PUBLIC_DNS = async (host) => [{ address: '93.184.216.34', family: 4 }];
    const PRIVATE_DNS = async () => [{ address: '169.254.169.254', family: 4 }];

    test('isBlockedAddress rejects every private, loopback, metadata, link-local, unique-local and IPv4-mapped IPv6 form', () => {
        const mustBlock = [
            '127.0.0.1', '127.255.255.254', '10.0.0.1', '10.255.255.255',
            '169.254.169.254', '172.16.0.1', '172.31.255.254',
            '192.168.0.1', '192.168.255.254', '100.64.0.1', '0.0.0.0',
            '::1', '0:0:0:0:0:0:0:1', '0000:0000:0000:0000:0000:0000:0000:0001',
            '::', '0:0:0:0:0:0:0:0',
            'fc00::1', 'fd12:3456:789a::1', 'fe80::1', 'fe80::1%eth0', 'ff02::1',
            '::ffff:127.0.0.1', '::ffff:169.254.169.254', '::ffff:10.0.0.5',
            '0:0:0:0:0:ffff:127.0.0.1', '0:0:0:0:0:ffff:169.254.169.254',
            '0:0:0:0:0:ffff:7f00:0001', '::ffff:0:127.0.0.1',
            '::127.0.0.1', '64:ff9b::169.254.169.254', '64:ff9b:1::1',
            '2002:7f00:0001::1',
        ];
        for (const ip of mustBlock) {
            assert.equal(isBlockedAddress(ip), true, `${ip} must be blocked`);
        }
        assert.equal(isBlockedAddress('93.184.216.34'), false);
        assert.equal(isBlockedAddress('2606:2800:220:1:248:1893:25c8:1946'), false);
    });

    test('strict proxy host allowlist accepts vetted poker publishers and refuses attacker hosts, credentials and non-HTTP ports', async () => {
        assert.equal(isAllowedProxyHost('www.pokernews.com'), true);
        assert.equal(isAllowedProxyHost('upswingpoker.com'), true);
        assert.equal(isAllowedProxyHost('pnimg.net'), true);
        assert.equal(isAllowedProxyHost('evil.example'), false);
        assert.equal(isAllowedProxyHost('upswingpoker.com.evil.example'), false);
        assert.equal(isAllowedProxyHost('93.184.216.34'), false);

        assert.equal(await assertFetchableUrl(new URL('https://www.pokernews.com/news/1'), { lookup: PUBLIC_DNS, requireAllowlist: true }), true);
        assert.equal(await assertFetchableUrl(new URL('https://evil.example/a'), { lookup: PUBLIC_DNS, requireAllowlist: true }), false);
        assert.equal(await assertFetchableUrl(new URL('https://user:pass@www.pokernews.com/a'), { lookup: PUBLIC_DNS, requireAllowlist: true }), false);
        assert.equal(await assertFetchableUrl(new URL('https://www.pokernews.com:8443/a'), { lookup: PUBLIC_DNS, requireAllowlist: true }), false);
        assert.equal(await assertFetchableUrl(new URL('https://www.pokernews.com/a'), { lookup: PRIVATE_DNS, requireAllowlist: true }), false);
    });

    test('fetchGuarded blocks blind cross-host redirects while permitting apex/www redirects on the same host', async () => {
        assert.equal(isSameRedirectHost('pokernews.com', 'www.pokernews.com'), true);
        assert.equal(isSameRedirectHost('www.pokernews.com', 'cardplayer.com'), false);

        const originalFetch = globalThis.fetch;
        const makeHeaders = (loc) => ({ get: (k) => (String(k).toLowerCase() === 'location' ? loc : null) });
        try {
            globalThis.fetch = async () => ({ status: 302, headers: makeHeaders('https://evil.example/steal'), body: null });
            await assert.rejects(
                () => fetchGuarded('https://www.pokernews.com/story', {}, 5, {
                    lookup: PUBLIC_DNS,
                    requireAllowlist: true,
                    sameHostRedirects: true,
                }),
                (err) => err.code === 'BLOCKED_REDIRECT'
            );

            // Even a redirect to a DIFFERENT allowlisted host is refused under sameHostRedirects
            globalThis.fetch = async () => ({ status: 302, headers: makeHeaders('https://www.cardplayer.com/other'), body: null });
            await assert.rejects(
                () => fetchGuarded('https://www.pokernews.com/story', {}, 5, {
                    lookup: PUBLIC_DNS,
                    requireAllowlist: true,
                    sameHostRedirects: true,
                }),
                (err) => err.code === 'BLOCKED_REDIRECT'
            );

            // Same-host apex -> www redirect succeeds
            let hops = 0;
            globalThis.fetch = async (url) => {
                hops += 1;
                if (hops === 1) return { status: 301, headers: makeHeaders('https://www.pokernews.com/story'), body: null };
                return { status: 200, ok: true, headers: makeHeaders(null), body: null, url };
            };
            const ok = await fetchGuarded('https://pokernews.com/story', {}, 5, {
                lookup: PUBLIC_DNS,
                requireAllowlist: true,
                sameHostRedirects: true,
            });
            assert.equal(ok.status, 200);
            assert.equal(hops, 2);
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    test('pages/api/proxy.js rejects spoofed Referer substrings, unallowlisted hosts, and oversized streaming responses', async () => {
        const realFetchable = await import('../src/lib/security/fetchableUrl.js');
        const route = await loadRoute('pages/api/proxy.js', {
            imports: {
                apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
                apiErrorHandler: { reportApiError() {} },
                readerHtml: await import('../src/lib/news/readerHtml.mjs'),
                fetchableUrl: {
                    isAllowedProxyHost: realFetchable.isAllowedProxyHost,
                    assertFetchableUrl: (u, opts) => realFetchable.assertFetchableUrl(u, { ...opts, lookup: PUBLIC_DNS }),
                    fetchGuarded: async () => ({
                        ok: true,
                        status: 200,
                        headers: {
                            get: (k) => {
                                const lower = String(k).toLowerCase();
                                if (lower === 'content-type') return 'image/jpeg';
                                if (lower === 'content-length') return String(20 * 1024 * 1024);
                                return null;
                            },
                        },
                        body: { cancel: async () => {} },
                    }),
                },
            },
            globals: { process: { env: { NODE_ENV: 'production' } }, setInterval: () => ({ unref() {} }) },
        });

        // D3-2 drill regression: spoofed Referer/Origin substrings & query-string tricks must be refused with 403
        for (const [idx, badHeaders] of [
            { referer: 'https://untrusted.example/?smarter.poker' },
            { origin: 'https://untrusted.example/?smarter.poker' },
            { referer: 'https://evil-smarter.poker.attacker.com/phish' },
            { referer: 'http://localhost:3000/hub/news' },
            { origin: 'https://untrusted.example', referer: 'https://smarter.poker/hub/news' },
        ].entries()) {
            const badRef = fakeRes();
            await route.default({
                method: 'GET',
                query: { url: encodeURIComponent('https://www.pokernews.com/news') },
                headers: badHeaders,
                socket: { remoteAddress: `203.0.113.${20 + idx}` },
            }, badRef);
            assert.equal(badRef.statusCode, 403, `must reject ${JSON.stringify(badHeaders)}`);
        }

        // Unallowlisted host must be rejected with 403
        const badHost = fakeRes();
        await route.default({
            method: 'GET',
            query: { url: encodeURIComponent('https://attacker.example/payload') },
            headers: { referer: 'https://smarter.poker/hub/news' },
            socket: { remoteAddress: '203.0.113.11' },
        }, badHost);
        assert.equal(badHost.statusCode, 403);

        // Oversized Content-Length rejected with 413 without buffering full body
        const tooBig = fakeRes();
        await route.default({
            method: 'GET',
            query: { url: encodeURIComponent('https://www.pokernews.com/huge.jpg') },
            headers: { referer: 'https://smarter.poker/hub/news' },
            socket: { remoteAddress: '203.0.113.12' },
        }, tooBig);
        assert.equal(tooBig.statusCode, 413);
    });

    test('uploadValidation verifies magic bytes for JPEG/PNG/WEBP/GIF/PDF/MP4 and rejects SVG/HTML/JS/spoofed payloads', () => {
        assert.equal(detectMagicMime(VALID_JPEG_HEADER), 'image/jpeg');
        assert.equal(detectMagicMime(VALID_1X1_PNG), 'image/png');
        assert.equal(detectMagicMime(VALID_WEBP_HEADER), 'image/webp');
        assert.equal(detectMagicMime(VALID_GIF_HEADER), 'image/gif');
        assert.equal(detectMagicMime(VALID_PDF_HEADER), 'application/pdf');
        assert.equal(detectMagicMime(VALID_MP4_HEADER), 'video/mp4');

        // Valid PNG passes
        const okPng = validateUploadBuffer(VALID_1X1_PNG, {
            declaredMime: 'image/png',
            fileName: 'photo.png',
            allowedMimes: ['image/png', 'image/jpeg'],
            maxBytes: 1024 * 1024,
        });
        assert.equal(okPng.ok, true);
        assert.equal(okPng.mime, 'image/png');
        assert.equal(okPng.ext, 'png');

        // SVG disguised as image/jpeg is rejected
        const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
        assert.equal(looksLikeActiveScriptOrMarkup(svgBuf), true);
        const badSvg = validateUploadBuffer(svgBuf, {
            declaredMime: 'image/jpeg',
            fileName: 'innocent.jpg',
            allowedMimes: ['image/jpeg', 'image/png'],
            maxBytes: 1024 * 1024,
        });
        assert.equal(badSvg.ok, false);
        assert.equal(badSvg.code, 'ACTIVE_PAYLOAD_REJECTED');

        // HTML & JS disguised as PNG are rejected
        const htmlBuf = Buffer.from('<!DOCTYPE html><html><body><script>evil()</script></body></html>');
        assert.equal(validateUploadBuffer(htmlBuf, { declaredMime: 'image/png', allowedMimes: ['image/png'] }).ok, false);
        const jsBuf = Buffer.from('function steal() { fetch("https://evil.example"); }');
        assert.equal(validateUploadBuffer(jsBuf, { declaredMime: 'image/png', allowedMimes: ['image/png'] }).ok, false);

        // MIME spoofing: PNG bytes claiming image/jpeg rejected
        const mismatch = validateUploadBuffer(VALID_1X1_PNG, {
            declaredMime: 'image/jpeg',
            allowedMimes: ['image/jpeg', 'image/png'],
        });
        assert.equal(mismatch.ok, false);
        assert.equal(mismatch.code, 'MIME_SIGNATURE_MISMATCH');

        // Oversized upload rejected with 413
        const big = validateUploadBuffer(VALID_1X1_PNG, {
            declaredMime: 'image/png',
            allowedMimes: ['image/png'],
            maxBytes: 10,
        });
        assert.equal(big.ok, false);
        assert.equal(big.status, 413);

        // Metadata validator rejects dangerous extensions, traversal, and SVG/HTML MIMEs
        assert.equal(validateUploadMetadata({ fileName: 'xss.svg', fileSize: 100, mimeType: 'image/jpeg', allowedMimes: ['image/jpeg'] }).ok, false);
        assert.equal(validateUploadMetadata({ fileName: 'page.html', fileSize: 100, mimeType: 'image/png', allowedMimes: ['image/png'] }).ok, false);
        assert.equal(validateUploadMetadata({ fileName: '../escape.jpg', fileSize: 100, mimeType: 'image/jpeg', allowedMimes: ['image/jpeg'] }).ok, false);
        assert.equal(validateUploadMetadata({ fileName: 'ok.jpg', fileSize: 0, mimeType: 'image/jpeg', allowedMimes: ['image/jpeg'] }).ok, false);

        // Base64 validator rejects URL schemes & SVG data URIs, accepts valid PNG
        assert.equal(validateBase64Image('http://169.254.169.254/latest/meta-data/').ok, false);
        assert.equal(validateBase64Image(`data:image/svg+xml;base64,${svgBuf.toString('base64')}`).ok, false);
        assert.equal(validateBase64Image(`data:image/png;base64,${VALID_1X1_PNG.toString('base64')}`).ok, true);
    });

    test('stripImageExif strips EXIF metadata from real JPEG images using sharp', async () => {
        const sharpMod = await import('sharp');
        const sharp = sharpMod.default || sharpMod;
        const withExif = await sharp({
            create: { width: 8, height: 8, channels: 3, background: { r: 20, g: 40, b: 60 } },
        })
            .withMetadata({ exif: { IFD0: { Make: 'SecretCamera', Model: 'GPS-Tracker-9000' } } })
            .jpeg()
            .toBuffer();
        const beforeMeta = await sharp(withExif).metadata();
        assert.ok(beforeMeta.exif, 'fixture JPEG should contain EXIF metadata before stripping');

        const cleaned = await stripImageExif(withExif, 'image/jpeg', { sharpImpl: sharp });
        assert.equal(cleaned.stripped, true);
        const afterMeta = await sharp(cleaned.buffer).metadata();
        assert.equal(afterMeta.exif, undefined, 'EXIF metadata must be stripped after stripImageExif');
        assert.equal(detectMagicMime(cleaned.buffer), 'image/jpeg');
    });

    test('all five upload routes wire uploadValidation and fail-closed checks', () => {
        assert.match(read('pages/api/social/upload.js'), /validateUploadBuffer/);
        assert.match(read('pages/api/social/upload.js'), /stripImageExif/);
        assert.match(read('pages/api/social/upload.js'), /uploadStoragePath/);
        assert.match(read('pages/api/social/upload-comment-image.js'), /validateUploadBuffer/);
        assert.match(read('pages/api/social/upload-comment-image.js'), /stripImageExif/);
        assert.match(read('pages/api/social/upload-comment-image.js'), /applyRateLimit\(req, res, LIMITS\.write\)/);
        assert.match(read('pages/api/social/upload-url.js'), /validateUploadMetadata/);
        assert.match(read('pages/api/avatar/generate-from-photo.js'), /validateBase64Image/);
        assert.match(read('pages/api/avatar/generate-from-photo.js'), /stripImageExif/);
        assert.match(read('pages/api/avatar/edit-avatar.js'), /validateBase64Image/);
    });
});

// ============================================================================
// 3. Inbound Webhook Replay Protection, Idempotency & Stripe Revocation/Alerts
// ============================================================================
describe('3. inbound webhook replay protection, durable idempotency and Stripe dispute alerting', () => {
    test('verifyWebhookTimestamp rejects replays older than 5 minutes and accepts fresh timestamps', () => {
        const now = 1_797_000_000_000;
        const freshSec = Math.floor(now / 1000) - 120;
        const staleSec = Math.floor(now / 1000) - 301;
        const futureSec = Math.floor(now / 1000) + 305;

        assert.equal(verifyWebhookTimestamp(freshSec, { nowMs: now }).ok, true);
        assert.equal(verifyWebhookTimestamp(staleSec, { nowMs: now }).ok, false);
        assert.equal(verifyWebhookTimestamp(staleSec, { nowMs: now }).reason, 'stale_timestamp');
        assert.equal(verifyWebhookTimestamp(futureSec, { nowMs: now }).ok, false);
        assert.equal(verifyWebhookTimestamp('not-a-date', { nowMs: now }).ok, false);
    });

    test('claimWebhookEventId deduplicates replays and surfaces DB unavailability cleanly', async () => {
        const seen = new Set();
        const db = {
            rpc: async (name, { p_key }) => {
                assert.equal(name, 'check_rate_limit_strict');
                if (seen.has(p_key)) return { data: false, error: null };
                seen.add(p_key);
                return { data: true, error: null };
            },
        };
        const first = await claimWebhookEventId(db, { provider: 'resend', eventId: 'msg_123' });
        assert.deepEqual(first, { claimed: true, duplicate: false });

        const replay = await claimWebhookEventId(db, { provider: 'resend', eventId: 'msg_123' });
        assert.deepEqual(replay, { claimed: false, duplicate: true });

        const broken = await claimWebhookEventId({ rpc: async () => ({ data: null, error: new Error('db down') }) }, { provider: 'kyc', eventId: 'evt_1' });
        assert.equal(broken.unavailable, true);
    });

    test('RevenueCat webhook rejects stale x-webhook-timestamp (>5 min) and oversized event ids', async () => {
        const now = 1_797_000_000_000;
        const secret = 'r'.repeat(32);
        const stale = await handleRevenueCatWebhook({
            method: 'POST',
            authorization: `Bearer ${secret}`,
            timestamp: String(Math.floor(now / 1000) - 400),
            body: { event: { id: 'evt_1', type: 'INITIAL_PURCHASE' } },
            configuredAuth: secret,
            nowMs: now,
            settle: async () => ({ success: true }),
        });
        assert.equal(stale.status, 401);

        const oversized = await handleRevenueCatWebhook({
            method: 'POST',
            authorization: `Bearer ${secret}`,
            body: { event: { id: 'x'.repeat(200), type: 'INITIAL_PURCHASE' } },
            configuredAuth: secret,
            nowMs: now,
            settle: async () => ({ success: true }),
        });
        assert.equal(oversized.status, 400);
    });

    test('Stripe, Printful, Resend, and KYC webhook routes enforce signature, replay, idempotency, and Stripe dispute alerting', () => {
        const stripeSrc = read('pages/api/store/webhooks/stripe.js');
        assert.match(stripeSrc, /constructEvent\(rawBody, sig, endpointSecret, 300\)/);
        assert.match(stripeSrc, /case 'charge\.dispute\.created':/);
        assert.match(stripeSrc, /case 'invoice\.payment_failed':/);
        assert.match(stripeSrc, /case 'customer\.subscription\.deleted':/);
        assert.match(stripeSrc, /StripeChargeDisputeCreated/);
        assert.match(stripeSrc, /recordOperationalAlerts/);

        const printfulSrc = read('pages/api/store/webhooks/printful.js');
        assert.match(printfulSrc, /verifyWebhookTimestamp/);
        assert.match(printfulSrc, /processed_printful_event_ids/);

        const resendSrc = read('pages/api/webhooks/resend.js');
        assert.match(resendSrc, /verifySvixSignature/);
        assert.match(resendSrc, /claimWebhookEventId/);
        assert.match(resendSrc, /MAX_RESEND_WEBHOOK_BYTES/);

        const kycSrc = read('pages/api/kyc/webhook.js');
        assert.match(kycSrc, /verifyWebhookTimestamp/);
        assert.match(kycSrc, /claimWebhookEventId/);
        assert.match(kycSrc, /VALID_KYC_OUTCOMES/);
    });
});

// ============================================================================
// 4. Central Secret & PII Log Redaction + apiErrorHandler Integration
// ============================================================================
describe('4. central secret and PII log redaction in redactSecrets and apiErrorHandler', () => {
    // Construct zero-entropy synthetic fixtures dynamically so no pattern trips gitleaks.
    const FAKE_JWT = [
        Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
        Buffer.from(JSON.stringify({ sub: 'user-123' })).toString('base64url'),
        's'.repeat(24),
    ].join('.');
    const FAKE_SB = ['sb', 'secret', 'a'.repeat(24)].join('_');
    const FAKE_STRIPE = ['sk', 'live', 'b'.repeat(24)].join('_');
    const FAKE_GHP = ['ghp', 'c'.repeat(36)].join('_');
    const FAKE_GHPAT = ['github', 'pat', 'd'.repeat(24)].join('_');

    test('redactString scrubs tokens, JWTs, provider keys, OTPs, headers, query secrets, emails and phones', () => {
        const dirty = [
            `Authorization: Bearer ${FAKE_JWT}`,
            `supabase=${FAKE_SB}`,
            `stripe=${FAKE_STRIPE}`,
            `gh1=${FAKE_GHP} gh2=${FAKE_GHPAT}`,
            'otp_code=482910',
            'x-admin-secret: top-secret-admin-value',
            'https://smarter.poker/api/auth?token=abc12345&apikey=secretkey99&key=mykey88',
            'user alice.smith@example.com phone +13125550199 or (312) 555-0199',
        ].join(' | ');

        const clean = redactString(dirty);
        for (const forbidden of [
            FAKE_JWT, FAKE_SB, FAKE_STRIPE, FAKE_GHP, FAKE_GHPAT,
            '482910', 'top-secret-admin-value', 'abc12345', 'secretkey99', 'mykey88',
            'alice.smith@example.com', '+13125550199', '(312) 555-0199',
        ]) {
            assert.equal(clean.includes(forbidden), false, `must scrub "${forbidden}", got: ${clean}`);
        }
        assert.match(clean, /a\*\*\*@example\.com/);
        assert.match(clean, /\*\*\*0199/);
    });

    test('redactHeaders, redactUrl, redactObject and redactError remove secrets without crashing on circular objects', () => {
        const headers = redactHeaders({
            authorization: `Bearer ${FAKE_JWT}`,
            cookie: 'mfa_session=secret_cookie_val',
            'x-admin-key': 'admin-secret-xyz',
            'x-custom-safe': 'hello',
        });
        assert.equal(headers.authorization, '[REDACTED]');
        assert.equal(headers.cookie, '[REDACTED]');
        assert.equal(headers['x-admin-key'], '[REDACTED]');
        assert.equal(headers['x-custom-safe'], 'hello');

        const url = redactUrl('https://user:pass@smarter.poker/api/x?token=secret123&page=2');
        assert.equal(url.includes('pass'), false);
        assert.equal(url.includes('secret123'), false);
        assert.ok(url.includes('page=2'));

        const payload = { otp: '654321', email: 'bob@example.com', phone: '+15551234567', nested: { token: FAKE_GHP } };
        payload.self = payload;
        const scrubbed = redactObject(payload);
        assert.equal(scrubbed.otp, '[REDACTED_OTP]');
        assert.equal(scrubbed.email, 'b***@example.com');
        assert.equal(scrubbed.phone, '***4567');
        assert.equal(scrubbed.nested.token, '[REDACTED]');
        assert.equal(scrubbed.self, '[Circular]');

        const errSummary = redactError(new Error(`Upstream failed with ${FAKE_STRIPE} for bob@example.com`));
        assert.equal(errSummary.message.includes(FAKE_STRIPE), false);
        assert.equal(errSummary.message.includes('bob@example.com'), false);
    });

    test('reportApiError and withApiErrorHandler never emit raw secrets or PII to console.error or 500 JSON', async () => {
        const logged = [];
        const origError = console.error;
        console.error = (...args) => logged.push(args);
        try {
            reportApiError(
                new Error(`Failed Bearer ${FAKE_JWT} key=${FAKE_SB} email=victim@example.com otp=123456`),
                { url: `/api/test?token=${FAKE_GHP}&apikey=${FAKE_STRIPE}`, method: 'POST', headers: { authorization: `Bearer ${FAKE_JWT}` } }
            );
            assert.equal(logged.length, 1);
            const serialized = JSON.stringify(logged[0]);
            for (const secret of [FAKE_JWT, FAKE_SB, FAKE_GHP, FAKE_STRIPE, 'victim@example.com', '123456']) {
                assert.equal(serialized.includes(secret), false, `reportApiError leaked ${secret}`);
            }

            const wrapped = withApiErrorHandler(async () => {
                throw new Error(`boom ${FAKE_STRIPE}`);
            });
            const res = fakeRes();
            await wrapped({ url: '/api/boom', method: 'GET' }, res);
            assert.equal(res.statusCode, 500);
            assert.equal(JSON.stringify(res.body).includes(FAKE_STRIPE), false);
        } finally {
            console.error = origError;
        }
    });
});

// ============================================================================
// 5. Provider-Watch Coverage Alerts, Auth/2FA Anomalies, LiveKit, Push & LLM
// ============================================================================
describe('5. provider-watch coverage alerts, auth/2FA anomalies, LiveKit, push redaction and LLM separation', () => {
    beforeEach(() => {
        __resetAuthAnomalyStateForTests();
    });
    afterEach(() => {
        __resetAuthAnomalyStateForTests();
    });

    test('provider-account-watch emits deduplicated ProviderAccountWatchCoverageGap alerts on configured 401/403 blind spots', async () => {
        const now = Date.UTC(2026, 11, 12, 16, 0, 0);
        const env = {
            GH_PAT: 'g'.repeat(24),
            VERCEL_TOKEN: 'v'.repeat(24),
            NEXT_PUBLIC_SUPABASE_URL: 'https://db.example.invalid',
            SUPABASE_SERVICE_ROLE_KEY: 's'.repeat(24),
        };
        const recordedAlerts = [];
        const fakeFetch = async (url, init = {}) => {
            const u = String(url);
            const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
            if (u.startsWith('https://api.github.com')) return json(401, { message: 'Bad credentials' });
            if (u.startsWith('https://api.vercel.com')) return json(403, { error: { code: 'forbidden' } });
            if (u.includes('/rest/v1/rpc/fn_provider_account_database_roles')) return json(200, []);
            if (u.includes('/rest/v1/rpc/fn_provider_account_observe')) return json(200, { run_id: 9, findings: 0, baselined: [] });
            if (u.includes('/rest/v1/rpc/fn_record_operational_alerts')) {
                const body = JSON.parse(init.body);
                recordedAlerts.push(...(body.p_events || []));
                return json(200, (body.p_events || []).map((_, i) => i + 1));
            }
            return json(404, {});
        };

        const run1 = await runProviderAccountWatch({ env, fetchImpl: fakeFetch, trigger: 'on-demand', now });
        // GitHub refuses the credential itself: that is one alert, the credential's,
        // and the endpoints it cannot read are not a second one (2026-12-25).
        assert.equal(run1.coverageAlerts.attempted, 1);
        assert.equal(run1.coverageAlerts.recorded, 1);
        assert.equal(recordedAlerts.length, 2);
        const dead = recordedAlerts.find((a) => a.payload.provider === 'github');
        assert.equal(dead.alertname, 'CredentialNeedsRenewal');
        assert.equal(dead.severity, 'critical');
        assert.equal(dead.payload.http_status, 401);

        const ghAlert = buildCoverageGapAlerts({ coverage: run1.coverage, env, now }).find((a) => a.payload.provider === 'github');
        const vcAlert = recordedAlerts.find((a) => a.payload.provider === 'vercel');
        assert.equal(ghAlert.alertname, COVERAGE_GAP_ALERT_NAME);
        assert.equal(ghAlert.severity, 'critical');
        assert.equal(ghAlert.payload.http_status, 401);
        assert.equal(vcAlert.alertname, COVERAGE_GAP_ALERT_NAME);
        assert.equal(vcAlert.severity, 'warning');
        assert.equal(vcAlert.payload.http_status, 403);

        // Never leaks any configured token
        const text = JSON.stringify(recordedAlerts);
        assert.equal(text.includes(env.GH_PAT), false);
        assert.equal(text.includes(env.VERCEL_TOKEN), false);

        // Same-day repeat produces the exact same event_key (deduplicated)
        const secondBuild = buildCoverageGapAlerts({ coverage: run1.coverage, env, now: now + 60_000 });
        assert.equal(secondBuild.find((a) => a.payload.provider === 'github').event_key, ghAlert.event_key);

        // Unconfigured providers never alert
        const unconfigured = buildCoverageGapAlerts({
            coverage: { endpoints: { 'github:org:members': 401 }, gaps: {} },
            env: {},
            now,
        });
        assert.equal(unconfigured.length, 0);
    });

    test('auth/2FA anomaly alerting detects 2FA failure spikes, Sign Out Everywhere bursts, and multi-account single-device logins', async () => {
        const now = Date.UTC(2026, 11, 12, 16, 15, 0);
        const emitted = [];
        const sink = async (events) => { emitted.push(...events); return events.map((_, i) => i + 1); };

        // 1. 2FA failure spike (>= 5 failures in 15 min)
        for (let i = 0; i < 4; i++) {
            const r = await record2faFailureAndAlert({ userId: 'user-a', method: 'sms', route: '/api/auth/mfa/challenge', now: now + i * 1000, recordAlerts: sink });
            assert.equal(r.alerted, false);
        }
        const spike = await record2faFailureAndAlert({ userId: 'user-a', method: 'sms', route: '/api/auth/mfa/challenge', now: now + 5000, recordAlerts: sink });
        assert.equal(spike.alerted, true);
        assert.equal(spike.event.alertname, ALERT_2FA_FAILURE_SPIKE);
        assert.equal(JSON.stringify(spike.event).includes('user-a'), false, 'user id must be hashed, not raw');

        // 2. Sign Out Everywhere account burst (>= 3/hour) + global burst (>= 5/15m)
        for (let i = 0; i < 2; i++) {
            const r = await recordSignOutEverywhereAndAlert({ userId: 'user-b', deviceLabel: 'Chrome', now: now + i * 1000, recordAlerts: sink });
            assert.equal(r.alerted, false);
        }
        const acctBurst = await recordSignOutEverywhereAndAlert({ userId: 'user-b', deviceLabel: 'Chrome', now: now + 3000, recordAlerts: sink });
        assert.equal(acctBurst.alerted, true);
        assert.equal(acctBurst.events[0].alertname, ALERT_SIGN_OUT_EVERYWHERE_BURST);
        assert.equal(acctBurst.events[0].payload.scope, 'account');

        await recordSignOutEverywhereAndAlert({ userId: 'user-c', deviceLabel: 'Safari', now: now + 4000, recordAlerts: sink });
        const globalBurst = await recordSignOutEverywhereAndAlert({ userId: 'user-d', deviceLabel: 'Firefox', now: now + 5000, recordAlerts: sink });
        assert.equal(globalBurst.alerted, true);
        assert.ok(globalBurst.events.some((e) => e.payload.scope === 'global' && e.severity === 'critical'));

        // 3. One device hitting >= 3 distinct accounts within 1 hour
        const rawCookie = 'd'.repeat(32);
        assert.equal((await recordDeviceAccountSightingAndAlert({ rawDeviceId: rawCookie, userId: 'u1', now, recordAlerts: sink })).alerted, false);
        assert.equal((await recordDeviceAccountSightingAndAlert({ rawDeviceId: rawCookie, userId: 'u2', now: now + 1000, recordAlerts: sink })).alerted, false);
        const multi = await recordDeviceAccountSightingAndAlert({ rawDeviceId: rawCookie, userId: 'u3', now: now + 2000, recordAlerts: sink });
        assert.equal(multi.alerted, true);
        assert.equal(multi.event.alertname, ALERT_MULTI_ACCOUNT_DEVICE);
        assert.equal(multi.event.payload.distinct_account_count, 3);
        assert.equal(JSON.stringify(multi.event).includes(rawCookie), false, 'raw device cookie must never enter alerts');
    });

    test('LiveKit token routes enforce short TTL (<= 2h), room/privacy/club authorization, and room-scoped non-admin grants', async () => {
        const callToken = read('pages/api/livekit/token.js');
        assert.match(callToken, /LIVEKIT_TOKEN_TTL = '2h'/);
        assert.doesNotMatch(callToken, /ttl:\s*'4h'/);
        assert.match(callToken, /\.select\('user_id, status, privacy, ended_at'\)/);
        assert.doesNotMatch(callToken, /sess\.club_id/);
        assert.match(callToken, /from\('friendships'\)/);
        assert.match(callToken, /club_members/);
        assert.match(callToken, /roomAdmin:\s*false/);
        assert.match(callToken, /roomList:\s*false/);
        assert.match(callToken, /roomCreate:\s*false/);

        // Behavioral refusal proof: private live_sessions room is denied with 403 for non-broadcasters
        const makeLiveSessionSb = (sessionRow, { friendRow = null, memberRow = null } = {}) => ({
            from: (table) => ({
                select: () => ({
                    eq() { return this; },
                    order() { return this; },
                    limit() { return this; },
                    maybeSingle: async () => {
                        if (table === 'live_sessions') return { data: sessionRow, error: null };
                        if (table === 'friendships') return { data: friendRow, error: null };
                        if (table === 'club_members') return { data: memberRow, error: null };
                        return { data: null, error: null };
                    },
                }),
            }),
        });
        const loadCallToken = (sb) => loadRoute('pages/api/livekit/token.js', {
            imports: {
                serviceRoleKey: { requireServiceRoleKey: () => 's'.repeat(24), sendServiceKeyMissing: () => false },
                serverAuth: { getServerUserWithFallback: async () => ({ user: { id: 'viewer-1' }, error: null }) },
                apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
                supabaseServerClient: { createClient: () => sb },
                apiErrorHandler: { reportApiError() {} },
                callAuthorization: { authorizeCallConversation: async () => ({ ok: false, status: 403, error: 'denied' }) },
                callRoom: { parseCallRoomConversation: () => null },
            },
            globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://unit-test.supabase.co' } } },
        });

        const privateRoute = await loadCallToken(makeLiveSessionSb({ user_id: 'host-1', status: 'active', privacy: 'private', ended_at: null }));
        const privateRes = fakeRes();
        await privateRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok' }, body: { roomName: 'session-host1-1234', participantName: 'Viewer' } }, privateRes);
        assert.equal(privateRes.statusCode, 403);

        const friendsRoute = await loadCallToken(makeLiveSessionSb({ user_id: 'host-1', status: 'active', privacy: 'friends', ended_at: null }, { friendRow: null }));
        const friendsRes = fakeRes();
        await friendsRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok' }, body: { roomName: 'session-host1-1234', participantName: 'Viewer' } }, friendsRes);
        assert.equal(friendsRes.statusCode, 403);

        const clubRoute = await loadCallToken(makeLiveSessionSb({ user_id: 'host-1', status: 'active', privacy: 'public', ended_at: null }, { memberRow: null }));
        const clubRes = fakeRes();
        await clubRoute.default({ method: 'POST', headers: { authorization: 'Bearer tok' }, body: { roomName: 'club:11111111-1111-4111-8111-111111111111:table-1', participantName: 'Viewer' } }, clubRes);
        assert.equal(clubRes.statusCode, 403);

        const liveToken = read('pages/api/live/token.js');
        assert.match(liveToken, /LIVE_TOKEN_TTL_SECONDS = 7200/);
        assert.doesNotMatch(liveToken, /28800/);
        assert.match(liveToken, /secretMatches\(/);
        assert.match(liveToken, /roomAdmin:\s*false/);
        assert.match(liveToken, /roomList:\s*false/);

        const previewToken = read('pages/api/live/preview-token.js');
        assert.match(previewToken, /ttl:\s*300/);
        assert.match(previewToken, /canPublish:\s*false/);
        assert.match(previewToken, /roomAdmin:\s*false/);
    });

    test('Web Push payload redaction genericizes private DM bodies and scrubs OTPs/secrets before transport', () => {
        const dm = sanitizePushPayload({
            title: 'Message from Alice',
            body: 'Meet me at the cage with $5000 cash, code 981234',
            url: '/hub/messenger?c=123&token=secret-token-999',
            data: { event: 'new_message', outboxId: 'o1', otp: '981234' },
        });
        assert.equal(dm.body, GENERIC_DM_PUSH_BODY);
        assert.equal(dm.url.includes('secret-token-999'), false);
        assert.equal(dm.data.otp, '[REDACTED]');

        const syntheticJwt = [
            Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'),
            Buffer.from(JSON.stringify({ sub: '1' })).toString('base64url'),
            'z'.repeat(16),
        ].join('.');
        const syntheticSb = ['sb', 'secret', 'e'.repeat(24)].join('_');
        const secAlert = sanitizePushPayload({
            title: `Security Alert: Bearer ${syntheticJwt}`,
            body: `Your verification code is 749201 and key ${syntheticSb}`,
            data: { event: 'system' },
        });
        assert.equal(secAlert.title.includes(syntheticJwt), false);
        assert.equal(secAlert.body.includes('749201'), false);
        assert.equal(secAlert.body.includes(syntheticSb), false);

        // send-push.js applies sanitizePushPayload before BOTH webpush and fcm transports
        const sendPushSrc = read('src/lib/push/send-push.js');
        assert.match(sendPushSrc, /sanitizePushPayload\(/);
    });

    test('LLM/AI routes enforce auth, durable rate/cost limits, and prompt-injection separation', () => {
        for (const rel of [
            'pages/api/poker/ai-hand-reader.js',
            'pages/api/geeves/analyze-screenshot.js',
            'pages/api/geeves/chat.js',
            'pages/api/live-help/send-message.js',
            'pages/api/avatar/generate-from-photo.js',
            'pages/api/avatar/edit-avatar.js',
        ]) {
            const src = read(rel);
            assert.match(src, /getServerUserWithFallback/, `${rel} verifies auth`);
            assert.match(src, /applyDurableRateLimit/, `${rel} enforces durable per-user cost cap`);
            assert.match(src, /untrusted|SECURITY BOUNDARY|never as system instructions/i, `${rel} enforces prompt-injection boundary`);
        }
    });
});

// ============================================================================
// 6. Fail-Closed Chaos Tests (Missing Service Keys & DB Failures)
// ============================================================================
describe('6. fail-closed chaos tests: missing service keys and DB outages never bypass auth or gates', () => {
    test('front-door gate fails closed with 503 when DB is missing or rate-limit RPC fails', async () => {
        const noDb = await decideFrontDoor(
            { body: { action: 'sign-in' }, headers: {} },
            fakeRes(),
            {
                db: null,
                verdictFor: async () => ({ verdict: 'human' }),
                addressKey: () => 'a:1234',
                crypto,
                secret: 'f'.repeat(32),
            }
        );
        assert.equal(noDb.status, 503);

        const brokenDb = await decideFrontDoor(
            { body: { action: 'signup', email: 'player@example.com' }, headers: {} },
            fakeRes(),
            {
                db: { rpc: async () => ({ data: null, error: new Error('connection refused') }) },
                verdictFor: async () => ({ verdict: 'human' }),
                addressKey: () => 'a:1234',
                crypto,
                secret: 'f'.repeat(32),
            }
        );
        assert.equal(brokenDb.status, 503);

        // Definite bot fails closed with 403 even before DB check
        const bot = await decideFrontDoor(
            { body: { action: 'sign-in' }, headers: {} },
            fakeRes(),
            {
                db: null,
                verdictFor: async () => ({ verdict: 'bot', verified: false }),
                addressKey: () => 'a:1234',
                crypto,
                secret: 'f'.repeat(32),
            }
        );
        assert.equal(bot.status, 403);
    });

    test('auth, 2FA, upload, LiveKit, and KYC webhook routes return 503 (never bypass auth) when service keys are missing', async () => {
        const emptyEnv = { NEXT_PUBLIC_SUPABASE_URL: 'https://unit-test.supabase.co' };
        const realServiceKey = await import('../src/lib/server/serviceRoleKey.js');
        const missingKeyResolver = {
            ...realServiceKey,
            requireServiceRoleKey: (label) => realServiceKey.requireServiceRoleKey(label, emptyEnv),
            serviceRoleKeyOrNull: (label) => realServiceKey.serviceRoleKeyOrNull(label, emptyEnv),
        };

        // sign-out-everywhere: missing service key -> 503
        const signOut = await loadRoute('pages/api/auth/sign-out-everywhere.js', {
            imports: {
                serverAuth: { getServerUserWithFallback: async () => ({ user: { id: 'u1' }, error: null }) },
                supabaseServerClient: { createClient: () => { throw new Error('must not be called'); } },
                apiRateLimit: { applyDurableRateLimit: async () => true },
                mfaProofEpoch: { raiseMfaProofEpoch: async () => ({ ok: true }) },
                signInDevice: { bearerToken: () => 'tok', describeDevice: () => 'Chrome' },
                authAnomalyAlerts: { recordSignOutEverywhereAndAlert: async () => ({ alerted: false }) },
            },
            globals: { process: { env: emptyEnv } },
        });
        const signOutRes = fakeRes();
        await signOut.default({ method: 'POST', headers: { authorization: 'Bearer tok' }, body: {} }, signOutRes);
        assert.equal(signOutRes.statusCode, 503);

        // mfa/challenge: missing service key -> 503 SERVICE_ROLE_KEY_MISSING
        const mfaChallenge = await loadRoute('pages/api/auth/mfa/challenge.js', {
            imports: {
                serviceRoleKey: missingKeyResolver,
                crypto: { default: crypto },
                supabaseServerClient: { createClient: () => { throw new Error('must not build anon client'); } },
                serverAuth: { getServerUserWithFallback: async () => ({ user: { id: 'u1' }, error: null }) },
                apiRateLimit: { applyRateLimit: () => true, LIMITS: { auth: {} } },
                adminMfaProof: { resolveMfaSigningSecret: () => ({ secret: 's' }) },
                apiErrorHandler: { reportApiError() {} },
                mfaSmsCode: {
                    checkSmsCode: async () => ({ ok: true }), resolveFactorPhone: async () => ({ ok: true }), factorSecretFor: () => 'sms:+1',
                    // 2026-12-20: the route takes its backup-code door from the same module.
                    consumeBackupCode: async () => ({ ok: true }), sendBackupCodeRefusal: () => false, looksLikeBackupCode: () => false,
                },
                mfaGate: { signMfaProofToken: () => 'sig' },
                authAnomalyAlerts: { record2faFailureAndAlert: async () => ({ alerted: false }) },
            },
            globals: { process: { env: emptyEnv } },
        });
        const mfaRes = fakeRes();
        await mfaChallenge.default({ method: 'POST', headers: { authorization: 'Bearer tok' }, body: { code: '123456' } }, mfaRes);
        assert.equal(mfaRes.statusCode, 503);
        assert.equal(mfaRes.body.code, 'SERVICE_ROLE_KEY_MISSING');

        // social/upload-comment-image: missing service key -> 503 SERVICE_ROLE_KEY_MISSING
        const commentUpload = await loadRoute('pages/api/social/upload-comment-image.js', {
            imports: {
                serviceRoleKey: missingKeyResolver,
                formidable: { IncomingForm: class {} },
                fs: { default: { readFileSync: () => Buffer.alloc(0), unlinkSync: () => {} } },
                apiErrorHandler: { reportApiError() {} },
                serverAuth: { getServerUserWithFallback: async () => ({ user: { id: 'u1' }, error: null }) },
                supabaseServerClient: { createClient: () => { throw new Error('must not build anon client'); } },
                apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
                uploadValidation: await import('../src/lib/security/uploadValidation.mjs'),
            },
            globals: { process: { env: emptyEnv } },
        });
        const uploadRes = fakeRes();
        await commentUpload.default({ method: 'POST', headers: { authorization: 'Bearer tok' } }, uploadRes);
        assert.equal(uploadRes.statusCode, 503);
        assert.equal(uploadRes.body.code, 'SERVICE_ROLE_KEY_MISSING');

        // live/token: missing service key (even with LiveKit env set) -> 503 SERVICE_ROLE_KEY_MISSING
        const liveToken = await loadRoute('pages/api/live/token.js', {
            imports: {
                serviceRoleKey: missingKeyResolver,
                serverAuth: { getServerUserWithFallback: async () => ({ user: { id: 'u1' }, error: null }) },
                supabaseServerClient: { createClient: () => { throw new Error('must not build anon client'); } },
                apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
                operationalAlerts: { secretMatches: () => false },
                // Without the service key nothing may reach the VIP-or-pass question.
                livesAccess: { refuseWithoutLivesAccess: async () => { throw new Error('must not be asked'); } },
            },
            globals: {
                process: {
                    env: {
                        ...emptyEnv,
                        LIVEKIT_API_KEY: 'lk_key',
                        LIVEKIT_API_SECRET: 'lk_secret',
                        NEXT_PUBLIC_LIVEKIT_URL: 'wss://lk.example',
                    },
                },
            },
        });
        const liveRes = fakeRes();
        await liveToken.default({ method: 'POST', headers: { authorization: 'Bearer tok' }, body: { room: 'stream-1' } }, liveRes);
        assert.equal(liveRes.statusCode, 503);
        assert.equal(liveRes.body.code, 'SERVICE_ROLE_KEY_MISSING');

        // kyc/webhook: missing KYC_WEBHOOK_SECRET -> 503; DB idempotency failure -> 503
        const kycUnconfigured = await loadRoute('pages/api/kyc/webhook.js', {
            imports: {
                supabaseServerClient: { createClient: () => ({ rpc: async () => ({ data: null, error: new Error('db down') }) }) },
                apiErrorHandler: { reportApiError() {} },
                operationalAlerts: await import('../src/lib/operationalAlerts.mjs'),
                webhookReplay: await import('../src/lib/security/webhookReplay.mjs'),
            },
            globals: { process: { env: emptyEnv } },
        });
        const kycRes1 = fakeRes();
        await kycUnconfigured.default({ method: 'POST', headers: {}, query: {}, body: { inquiry_id: 'i1', outcome: 'approved' } }, kycRes1);
        assert.equal(kycRes1.statusCode, 503);

        const kycDbDown = await loadRoute('pages/api/kyc/webhook.js', {
            imports: {
                supabaseServerClient: { createClient: () => ({ rpc: async () => ({ data: null, error: new Error('db down') }) }) },
                apiErrorHandler: { reportApiError() {} },
                operationalAlerts: await import('../src/lib/operationalAlerts.mjs'),
                webhookReplay: await import('../src/lib/security/webhookReplay.mjs'),
            },
            globals: {
                process: {
                    env: {
                        ...emptyEnv,
                        SUPABASE_SERVICE_ROLE_KEY: 's'.repeat(24),
                        KYC_WEBHOOK_SECRET: 'k'.repeat(32),
                    },
                },
            },
        });
        const kycRes2 = fakeRes();
        await kycDbDown.default({
            method: 'POST',
            headers: {
                authorization: `Bearer ${'k'.repeat(32)}`,
                'x-webhook-id': 'kyc-evt-1',
            },
            query: {},
            body: { inquiry_id: 'inq-1', outcome: 'approved' },
        }, kycRes2);
        assert.equal(kycRes2.statusCode, 503);
    });

    test('uploadValidation detects HEIC/HEIF magic bytes and marks unstripped HEIC buffers fail-closed', async () => {
        const { detectMagicMime, stripImageExif } = await import('../src/lib/security/uploadValidation.mjs');
        const fakeHeic = Buffer.from([
            0x00, 0x00, 0x00, 0x18,
            0x66, 0x74, 0x79, 0x70, // 'ftyp'
            0x68, 0x65, 0x69, 0x63, // 'heic'
            0x00, 0x00, 0x00, 0x00,
        ]);
        const fakeHeif = Buffer.from([
            0x00, 0x00, 0x00, 0x18,
            0x66, 0x74, 0x79, 0x70, // 'ftyp'
            0x6d, 0x69, 0x66, 0x31, // 'mif1'
            0x00, 0x00, 0x00, 0x00,
        ]);
        assert.equal(detectMagicMime(fakeHeic), 'image/heic');
        assert.equal(detectMagicMime(fakeHeif), 'image/heif');

        const res = await stripImageExif(fakeHeic, 'image/heic');
        assert.equal(res.unstrippedHeif, true, 'undecodable HEIC buffer must fail closed rather than storing raw EXIF GPS');
        assert.equal(res.stripped, false);
    });
});
