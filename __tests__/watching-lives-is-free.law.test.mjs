/**
 * WATCHING LIVES IS FREE
 *
 * Owner ruling, 2026-12-22: watching a stream is free for everyone. Going live
 * and live chat stay behind VIP or a pass.
 *
 * WHY THIS LAW EXISTS
 * -------------------
 * The gate map (src/config/vip-feature-matrix.js) listed "Watch live streams"
 * under VIP with nothing free and called the whole of Lives a 25-diamond day
 * pass, and pages/hub/lives.js put one `useFeatureGate('lives')` guard in
 * front of like, chat and share alike. Meanwhile the two actions that were
 * meant to be paid were not enforced anywhere on the server: /api/live/comment
 * and the broadcaster branch of /api/live/token asked nothing about VIP, so
 * the paywall existed only as a popup. The gate was on the page instead of on
 * the actions, which made it both too wide (watching) and too thin (no server).
 *
 * This test fails if watching is ever gated again, and if either paid action
 * stops being enforced by the server.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const code = (rel) => read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

/** The text of one `const name = ...` function, up to the marker that follows it. */
function fnBody(src, name, endMarker) {
    const start = src.indexOf(`const ${name} = `);
    assert.ok(start >= 0, `${name} not found`);
    const end = src.indexOf(endMarker, start + 1);
    assert.ok(end > start, `"${endMarker}" not found after ${name}`);
    const body = src.slice(start, end);
    assert.ok(body.length > 80, `${name} body is unexpectedly short`);
    return body;
}

const GATE_CALL = /refuseWithoutLivesAccess\s*\(|checkServerFeatureAccess\s*\(|checkFeatureAccess\s*\(|useFeatureGate\s*\(|useVIPGate\s*\(|guardAction|guardLiveChat|is_vip|isVip/;

// ─────────────────────────────────────────────────────────────────────────────
// The page
// ─────────────────────────────────────────────────────────────────────────────

test('the Lives page gates live chat and nothing else', () => {
    const src = code('pages/hub/lives.js');
    assert.match(src, /const \{ guardAction: guardLiveChat, UpgradePopup \} = useFeatureGate\('lives'\);/,
        'the page takes the chat guard and the popup from the gate, and nothing that could hide the player');
    assert.doesNotMatch(src, /\bguardAction\s*\(/, 'no general-purpose guard on the Lives page');
    assert.doesNotMatch(src, /\bhasAccess\b|useVIPGate|useVIP\b|<FeatureGate\b|\bisVip\b/,
        'the Lives page must not read an access flag: there is nothing on it to hide');
    const uses = [...src.matchAll(/guardLiveChat\(/g)].length;
    assert.equal(uses, 1, 'the chat guard is used once, by the chat button');
    assert.match(src, /const handleLiveChat = \(\) => \{ guardLiveChat\(openLiveChat\); \};/);
});

test('liking and sharing a stream are free', () => {
    const src = code('pages/hub/lives.js');
    assert.doesNotMatch(fnBody(src, 'handleLivelike', 'const handleLiveChat = '), GATE_CALL, 'liking is not gated');
    assert.doesNotMatch(fnBody(src, 'handleLiveShare', 'useEffect(() => {'), GATE_CALL, 'sharing is not gated');
});

test('the stream list and the player load without asking the gate', () => {
    const src = code('pages/hub/lives.js');
    assert.doesNotMatch(fnBody(src, 'fetchStreams', 'const currentStream = '), GATE_CALL, 'the stream list is not gated');
});

// ─────────────────────────────────────────────────────────────────────────────
// The viewer and the service
// ─────────────────────────────────────────────────────────────────────────────

test('the stream viewer gates sending a chat line and nothing else', () => {
    const src = code('src/components/social/LiveStreamViewer.jsx');
    const refs = [...src.matchAll(/liveChatGate\.(\w+)/g)].map((m) => m[1]).sort();
    assert.deepEqual(refs, ['UpgradePopup', 'guardAction', 'hasAccess'],
        'the viewer may use the gate for the chat send and its popup only');
    const send = fnBody(src, 'handleSendComment', 'const handleLeave = ');
    assert.match(send, /if \(!liveChatGate\.hasAccess\) \{\s*liveChatGate\.guardAction\(\);\s*return;\s*\}/);
    assert.equal([...src.matchAll(/useFeatureGate\(/g)].length, 1);
});

test('joining a stream as a viewer never asks the gate; starting a broadcast does', () => {
    const src = code('src/services/LiveStreamService.js');
    const calls = [...src.matchAll(/checkFeatureAccess\(/g)];
    assert.equal(calls.length, 1, 'the service asks the gate once');
    const at = calls[0].index;
    const start = src.indexOf('async startBroadcast(');
    const nextMethod = src.indexOf('async joinAsGuest(');
    assert.ok(at > start && at < nextMethod, 'and only inside startBroadcast');
    const join = src.slice(src.indexOf('async joinStream('), src.indexOf('async leaveStream('));
    assert.doesNotMatch(join, GATE_CALL, 'joinStream (watching) is never gated');
});

test('the go-live dialog asks the gate before the countdown, and not for an invited co-host', () => {
    const src = code('src/components/social/GoLiveModal.jsx');
    assert.match(src, /const livesGate = useFeatureGate\('lives', \{ enabled: Boolean\(isOpen\) && !guestMode \}\);/);
    assert.match(src, /onClick=\{guestMode \? handleGoLive : \(\) => livesGate\.guardAction\(handleGoLive\)\}/);
});

// ─────────────────────────────────────────────────────────────────────────────
// The server
// ─────────────────────────────────────────────────────────────────────────────

test('only the two paid actions call the Lives gate on the server', () => {
    const dirs = ['pages/api/live', 'pages/api/livekit'];
    const callers = [];
    for (const dir of dirs) {
        for (const name of fs.readdirSync(path.join(ROOT, dir))) {
            const rel = `${dir}/${name}`;
            if (/refuseWithoutLivesAccess\s*\(/.test(code(rel))) callers.push(rel);
        }
    }
    assert.deepEqual(callers.sort(), [
        'pages/api/live/comment.js',      // live chat
        'pages/api/live/start-stream.js', // going live
        'pages/api/live/token.js',        // going live: the broadcast token
    ], 'a viewer route must never call the Lives gate, and a paid route must not stop calling it');
});

test('watching needs no entitlement: viewer token routes never read VIP or a pass', () => {
    for (const rel of ['pages/api/live/preview-token.js', 'pages/api/live/heartbeat.js', 'pages/api/live/leave-stream.js']) {
        assert.doesNotMatch(code(rel), /refuseWithoutLivesAccess|checkServerFeatureAccess|premium_feature_access|is_vip/,
            `${rel} serves viewers and must not check entitlement`);
    }
    const token = code('pages/api/live/token.js');
    const calls = [...token.matchAll(/refuseWithoutLivesAccess\(/g)];
    assert.equal(calls.length, 1, 'the token route asks the gate once');
    const open = token.indexOf('if (clientClaimsBroadcaster) {');
    const close = token.indexOf('} else if (guestInviteCode) {');
    assert.ok(open > 0 && close > open);
    assert.ok(calls[0].index > open && calls[0].index < close,
        'and only inside the broadcaster branch: viewer and anonymous tokens are never asked');
    assert.match(token.slice(open, close),
        /if \(!isVerifiedBroadcaster\) \{[\s\S]*?\}\s*if \(await refuseWithoutLivesAccess\(res, supabase, user\.id, 'broadcast'\)\) return;/);
    assert.doesNotMatch(token, /premium_feature_access|is_vip/, 'the token route reads entitlement through the gate only');
});

test('live chat and going live are refused on the server without VIP or a pass', () => {
    const comment = code('pages/api/live/comment.js');
    assert.match(comment, /if \(await refuseWithoutLivesAccess\(res, supabase, user\.id, 'chat'\)\) return;/);
    assert.ok(comment.indexOf('refuseWithoutLivesAccess(res') < comment.indexOf(".from('live_comments')"),
        'the chat gate runs before anything is written');
    const start = code('pages/api/live/start-stream.js');
    assert.match(start, /if \(await refuseWithoutLivesAccess\(res, supabase, user\.id, 'broadcast'\)\) return;/);
    assert.ok(start.indexOf('refuseWithoutLivesAccess(res') < start.indexOf('.insert('),
        'the broadcast gate runs before the stream row is written');
});

async function loadLivesAccess() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lives-law-'));
    fs.writeFileSync(path.join(dir, 'serverFeatureGate.mjs'), read('src/lib/gates/serverFeatureGate.js'));
    fs.writeFileSync(path.join(dir, 'livesAccess.mjs'),
        read('src/lib/gates/livesAccess.js').replace("from './serverFeatureGate'", "from './serverFeatureGate.mjs'"));
    return import(pathToFileURL(path.join(dir, 'livesAccess.mjs')).href);
}

/** A database that answers the one entitlement question and the single-feature pass read. */
function fakeDb({ state = 'none', endsAt = null, stateError = null, passes = {}, passError = null }) {
    const asked = [];
    return {
        asked,
        async rpc(fn, args) {
            asked.push(`${fn}:${args.p_user_id}`);
            return { data: stateError ? null : state && { state, ends_at: endsAt }, error: stateError };
        },
        from(table) {
            assert.equal(table, 'premium_feature_access', 'the gate reads no other table');
            const filters = {};
            const api = {
                select() { return api; },
                eq(col, val) { filters[col] = val; return api; },
                gt() { return api; },
                order() { return api; },
                limit() { return api; },
                async maybeSingle() {
                    asked.push(`pass:${filters.feature_key}`);
                    if (passError) return { data: null, error: passError };
                    const expires_at = passes[filters.feature_key];
                    return { data: expires_at ? { expires_at } : null, error: null };
                },
            };
            return api;
        },
    };
}

function fakeRes() {
    const res = { statusCode: null, body: null };
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => { res.body = b; return res; };
    return res;
}

test('refuseWithoutLivesAccess: VIP and passes go through, everyone else is told why, a database failure is Try Again', async () => {
    const lives = await loadLivesAccess();
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const silence = console.warn;
    console.warn = () => {};
    try {
        let res = fakeRes();
        assert.equal(await lives.refuseWithoutLivesAccess(res, fakeDb({ state: 'vip', endsAt: future }), 'u', 'broadcast'), false);
        assert.equal(res.statusCode, null, 'a VIP is not refused');

        res = fakeRes();
        assert.equal(await lives.refuseWithoutLivesAccess(res, fakeDb({ passes: { lives: future } }), 'u', 'chat'), false);
        res = fakeRes();
        assert.equal(await lives.refuseWithoutLivesAccess(res, fakeDb({ state: 'pass', endsAt: future }), 'u', 'chat'), false);

        res = fakeRes();
        assert.equal(await lives.refuseWithoutLivesAccess(res, fakeDb({}), 'u', 'chat'), true);
        assert.equal(res.statusCode, 403);
        assert.equal(res.body.code, lives.LIVES_ACCESS_REQUIRED);
        assert.match(res.body.error, /Watching Is Always Free/);

        res = fakeRes();
        assert.equal(await lives.refuseWithoutLivesAccess(res, fakeDb({ stateError: { message: 'timeout' } }), 'u', 'broadcast'), true);
        assert.equal(res.statusCode, 503, 'a database failure is not a paywall');
        assert.equal(res.body.code, lives.LIVES_ACCESS_UNKNOWN);
    } finally {
        console.warn = silence;
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// The gate map and the pass
// ─────────────────────────────────────────────────────────────────────────────

test('the gate map says watching is free and the pass covers going live and chat only', () => {
    const matrix = read('src/config/vip-feature-matrix.js');
    const start = matrix.indexOf("'lives': {");
    const entry = matrix.slice(start, matrix.indexOf('},', start));
    const list = (key) => (entry.match(new RegExp(`${key}: \\[([^\\]]*)\\]`)) || [])[1] || '';
    assert.match(list('free'), /Watch live streams/, 'watching is listed as free');
    assert.doesNotMatch(list('vip'), /watch/i, 'watching is not listed as a VIP feature');
    assert.match(list('vip'), /Go live/);
    assert.match(list('vip'), /Live chat/);
    assert.doesNotMatch(entry, /gate: 'DIAMOND'|gate: 'VIP'/, 'Lives as a whole is not behind a pass');
    assert.match(entry, /currentState: 'Watching is free\./);

    const gate = read('vendor/commander-shared/src/lib/gates/premiumFeatureGate.js');
    assert.match(gate, /lives: \{ label: 'Go Live And Live Chat', durationHours: 24 \}/,
        'the pass is named for what it covers, at its price');
});
