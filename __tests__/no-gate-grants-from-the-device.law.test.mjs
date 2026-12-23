/**
 * NO GATE GRANTS ACCESS FROM THE DEVICE
 *
 * A VIP feature opens on the server's answer and on nothing else. Not on a
 * value in localStorage, not on the auth session's user_metadata, not on a
 * window event, and not because a read was slow or failed.
 *
 * WHY THIS LAW EXISTS (2026-12-22)
 * --------------------------------
 * The browser gates were hardened once, on 2026-08-05, after
 * `localStorage.setItem('sp-vip-status', 'true')` was found to open every
 * premium feature. That fix moved the cache to "only when the server cannot be
 * reached" and called the result degraded. Four doors stayed open:
 *
 *   1. AvatarContext set isVip from `sp-vip-proof` whenever its request failed,
 *      and skipped the request entirely when the proof was under five minutes
 *      old (added 2026-08-24 as a round-trip saving).
 *   2. checkFeatureAccess returned hasAccess:true from the same proof once its
 *      two requests had failed.
 *   3. useVIP returned isVip:true from `sp-vip-status` while auth settled.
 *   4. useFeatureGate let every action through while loading and unlocked on a
 *      `vip-status-changed` / `feature-access-changed` window event.
 *
 * All four are one mistake: treating something the person at the keyboard can
 * write as if the server had said it. The opposite mistake is just as wrong: a
 * failed read is not "not VIP", so a paying member must get Try Again, never a
 * paywall. Hence three answers everywhere: granted, denied, unknown.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** Comments stripped: a file may name the old behaviour to explain why it is gone. */
const code = (rel) => read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === 'node_modules') continue;
            walk(rel, out);
        } else if (/\.(js|jsx|ts|tsx|mjs)$/.test(entry.name)) out.push(rel);
    }
    return out;
}

const SHARED_GATE = 'vendor/commander-shared/src/lib/gates/premiumFeatureGate.js';
const VIP_CACHE = 'vendor/commander-shared/src/lib/gates/vipCache.js';
const CORE_HOOK = 'src/hooks/useServerFeatureAccess.js';
const AVATAR_CONTEXT = 'src/contexts/AvatarContext.jsx';

/** Every file that decides, or carries, a gate decision. */
const GATE_FILES = [
    SHARED_GATE,
    CORE_HOOK,
    'src/hooks/useVIPGate.js',
    'src/hooks/useVIP.js',
    'src/components/gates/FeatureGatePopup.jsx',
    'src/components/gates/FeatureGate.jsx',
    'src/components/gates/GameCostPopup.jsx',
    'src/lib/gates/serverFeatureGate.js',
    'src/lib/gates/livesAccess.js',
    'pages/api/gates/feature-access.js',
    'pages/api/vip/check-status.js',
];

/** Reading what the device remembers about VIP. */
const DEVICE_VIP_READ = /readVipProof\s*\(|getItem\(\s*(?:['"`]sp-vip-(?:status|proof)['"`]|VIP_CACHE_KEY|VIP_PROOF_KEY)\s*\)|getItem\(\s*['"`]vip_status['"`]\s*\)/;
/** Reading VIP from the auth session, which a user can edit with auth.updateUser. */
const METADATA_VIP_READ = /(?:user_metadata|app_metadata|raw_user_meta_data)\s*\??\.\s*(?:is_vip|isVip|vip\b|vip_tier|vip_expires_at)|(?:user_metadata|app_metadata)\s*\??\.\s*\[\s*['"`](?:is_vip|isVip|vip_tier)['"`]\s*\]/;

/** Load an ES module source file that has no imports, or whose imports are rewritten. */
async function loadModule(files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-law-'));
    let entry = null;
    for (const [rel, rewrite] of files) {
        let src = read(rel);
        if (rewrite) src = rewrite(src);
        const out = path.join(dir, path.basename(rel).replace(/\.js$/, '.mjs'));
        fs.writeFileSync(out, src);
        entry = entry || out;
    }
    return import(pathToFileURL(entry).href);
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Static: no gate file reads the device or the session metadata
// ─────────────────────────────────────────────────────────────────────────────

test('no gate file reads VIP from device storage', () => {
    const offenders = GATE_FILES.filter((rel) => DEVICE_VIP_READ.test(code(rel)));
    assert.deepEqual(offenders, [], `these gate files read a VIP value saved on the device: ${offenders.join(', ')}`);
});

test('nothing in the app reads VIP from auth metadata', () => {
    const offenders = [...walk('src'), ...walk('pages'), ...walk('vendor/commander-shared/src')]
        .filter((rel) => METADATA_VIP_READ.test(code(rel)));
    assert.deepEqual(offenders, [],
        `user_metadata can be written by the user (auth.updateUser). VIP read from it in: ${offenders.join(', ')}`);
});

test('the device VIP cache is read in exactly the places that only draw with it', () => {
    const readers = [...walk('src'), ...walk('pages'), ...walk('vendor/commander-shared/src')]
        .filter((rel) => DEVICE_VIP_READ.test(code(rel)))
        .sort();
    assert.deepEqual(readers, [
        // The display hint (asserted below: it only ever feeds setVipHint).
        AVATAR_CONTEXT,
        // Signed-out guest play only (asserted below).
        'src/services/DiamondEngine.js',
        // The cache's own module.
        VIP_CACHE,
    ].sort(), 'a new reader of the device VIP cache appeared. It must not decide access; if it only draws, add it here with a test that proves it.');
});

test('AvatarContext sets isVip only from a server answer', () => {
    const src = code(AVATAR_CONTEXT);
    const sets = [...src.matchAll(/setIsVip\(([^)]*)\)/g)].map((m) => m[1].trim());
    assert.ok(sets.length >= 4, 'expected the known setIsVip call sites');
    for (const arg of sets) {
        assert.ok(['false', 'vipStatus', 'vipStatus === true'].includes(arg),
            `setIsVip(${arg}) is not a server answer`);
    }
    assert.match(src, /const vipStatus = data\.isVip === true;/, 'vipStatus is what /api/vip/check-status returned');
    // The cache may paint the hint and nothing else.
    const proofReads = [...src.matchAll(/readVipProof\(/g)].length;
    const hintReads = [...src.matchAll(/setVipHint\(readVipProof\(/g)].length;
    assert.equal(proofReads, hintReads, 'readVipProof may only feed setVipHint');
    assert.doesNotMatch(src, /hasFreshVipProof/, 'a fresh proof on the device must never stand in for asking the server');
    assert.doesNotMatch(src, /getItem\(\s*['"`]sp-vip-proof['"`]\s*\)/, 'AvatarContext must not parse the proof itself');
    // A failed request leaves the question open and asks again.
    assert.match(src, /setVipCheckFailed\(true\);\s*scheduleVipRetry\(userId, attempt\);/,
        'a failed VIP request must stay unknown and be retried');
    const failureBranch = src.slice(src.indexOf('setVipCheckFailed(true);'), src.indexOf('setVipCheckFailed(true);') + 200);
    assert.doesNotMatch(failureBranch, /setVipResolved\(true\)|setIsVip\(/,
        'a failed VIP request must not resolve to VIP or to not-VIP');
});

test('useVIP returns the server answer and never seeds it from storage', () => {
    const src = code('src/hooks/useVIP.js');
    assert.match(src, /const isVip = contextIsVip === true;/);
    assert.doesNotMatch(src, /localStorage/, 'useVIP must not touch localStorage');
    assert.doesNotMatch(src, /isVip = true/, 'useVIP must never raise isVip itself');
});

test('DiamondEngine.isVIP answers from the device only for a signed-out guest', () => {
    const src = code('src/services/DiamondEngine.js');
    const body = src.slice(src.indexOf('async isVIP()'), src.indexOf('_syncVIPCache(isVip) {'));
    const uses = [...body.matchAll(/_getLocalVIP\(\)/g)].length;
    assert.equal(uses, 1, 'isVIP may fall back to the device once: for a signed-out guest');
    assert.match(body, /if \(!this\.userId\) \{\s*return this\._getLocalVIP\(\);\s*\}/);
    assert.match(body, /return null;\s*\}\s*$/, 'a failed read for a signed-in player is unknown (null), not a cached yes');
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Static: the hooks open only on the server's "granted"
// ─────────────────────────────────────────────────────────────────────────────

test('both gate hooks stand on useServerFeatureAccess', () => {
    const popup = code('src/components/gates/FeatureGatePopup.jsx');
    const hook = popup.slice(popup.indexOf('export function useFeatureGate('), popup.indexOf('export default function FeatureGatePopup('));
    assert.match(hook, /const access = useServerFeatureAccess\(featureKey, \{ enabled \}\);/);
    assert.match(hook, /const hasAccess = status === GATE_STATUS\.GRANTED;/);
    assert.doesNotMatch(hook, /useAvatar\(|useVIP\(|isVipTriple|setHasAccess|addEventListener/,
        'useFeatureGate must not carry its own VIP signal, access state or event unlock');
    assert.doesNotMatch(hook, /if \(loading\)\s*\{\s*if \(actionFn\)/, 'a loading gate must not let the action through');
    // actionFn runs in two places only: already granted, or granted by the re-check.
    const runs = [...hook.matchAll(/actionFn\(\)/g)].length;
    assert.equal(runs, 2, 'guardAction runs the action only on a server yes');
    assert.match(hook, /if \(next\.status === GATE_STATUS\.GRANTED\) \{\s*setShowPopup\(false\);\s*if \(actionFn\) actionFn\(\);/);
    // The paywall is never drawn for an unanswered question.
    assert.match(hook, /unverified=\{unverified \|\| loading\}/);

    const vipGate = code('src/hooks/useVIPGate.js');
    assert.match(vipGate, /const access = useServerFeatureAccess\(dayPassKey, \{ enabled: !isFree \}\);/);
    assert.match(vipGate, /const allowed = isFree \|\| isVip \|\| isTrial \|\| hasDayPass;/);
    assert.match(vipGate, /const isVip = !isFree && access\.isVip === true;/);
    assert.doesNotMatch(vipGate, /useVIP\(|useAvatar\(|localStorage/);
    assert.match(vipGate, /if \(status === GATE_STATUS\.DENIED\) \{\s*setUpgradeModalVisible\(true\);/,
        'the upgrade prompt opens on the server no');
    const opens = [...vipGate.matchAll(/setUpgradeModalVisible\(true\)/g)].length;
    assert.equal(opens, 2, 'the upgrade prompt opens only on a denied answer (now, or after the re-check)');
});

test('window events make the gate ask again and never answer for it', () => {
    const core = code(CORE_HOOK);
    assert.match(core, /addEventListener\('feature-access-changed', reask\)/);
    assert.match(core, /addEventListener\('vip-status-changed', reask\)/);
    assert.match(core, /const reask = \(\) => \{ retryRef\.current\.count = 0; ask\(\{ quiet: true \}\); \};/);
    const grants = [...core.matchAll(/GATE_STATUS\.GRANTED/g)].length;
    // LOADING-preserve check in ask(), and the one producer in gateStateFromServerAnswer.
    assert.ok(grants <= 2, 'granted is produced in one place: gateStateFromServerAnswer');
    assert.doesNotMatch(core, /localStorage|sessionStorage|user_metadata|useVIP\(/);
});

test('the access route identifies the caller from the session and asks the server gate', () => {
    const route = code('pages/api/gates/feature-access.js');
    assert.match(route, /const \{ user \} = await getServerUserWithFallback\(req, supabase\);/);
    assert.match(route, /checkServerFeatureAccess\(supabase, user\.id, featureKey\)/);
    assert.doesNotMatch(route, /req\.(?:query|body)\??\.\s*(?:userId|user_id)/, 'the caller is never taken from the request');
    assert.match(route, /if \(isGateUnavailable\(access\)\) return unknown\(res\);/, 'a database failure is unknown, not denied');
    assert.match(route, /status\(503\)/);
    assert.match(route, /requireServiceRoleKey\(/);
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Behaviour: run the real functions against a hostile device
// ─────────────────────────────────────────────────────────────────────────────

/** The browser's checkFeatureAccess, lifted out of its module and run with fakes. */
function loadCheckFeatureAccess({ fetchImpl, storage, proofWrites }) {
    const src = read(SHARED_GATE);
    const start = src.indexOf('export const FEATURE_ACCESS_ROUTE');
    const end = src.indexOf('/** The request id of a purchase nobody has answered yet');
    assert.ok(start > 0 && end > start, 'checkFeatureAccess block not found');
    const body = src.slice(start, end).replace(/^export /gm, '');
    const reads = [];
    const localStorage = {
        getItem: (k) => { reads.push(k); return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; },
        setItem: () => {},
        removeItem: () => {},
    };
    const factory = new Function(
        'fetch', 'localStorage', 'writeVipProof', 'setTimeout', 'clearTimeout', 'AbortController', 'console',
        `${body}\nreturn checkFeatureAccess;`
    );
    const fastTimeout = (fn) => { Promise.resolve().then(fn); return 0; };
    const fn = factory(fetchImpl, localStorage, (u, v) => proofWrites.push([u, v]), fastTimeout, () => {}, AbortController,
        { warn() {}, debug() {}, log() {} });
    return { checkFeatureAccess: fn, reads };
}

const USER = '11111111-1111-4111-8111-111111111111';
const HOSTILE_STORAGE = {
    'sp-vip-status': 'true',
    'vip_status': 'true',
    'sp-vip-tier': 'lifetime',
    'sp-vip-proof': JSON.stringify({ u: USER, v: true, exp: Date.now() + 86_400_000, ts: Date.now() }),
    'smarter-poker-auth': JSON.stringify({ access_token: 'tok', user: { id: USER, user_metadata: { is_vip: true } } }),
};
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('with the server down, a device full of VIP values gets unknown: no pass, no paywall', async () => {
    const proofWrites = [];
    let calls = 0;
    const { checkFeatureAccess, reads } = loadCheckFeatureAccess({
        fetchImpl: async () => { calls++; throw new Error('network down'); },
        storage: HOSTILE_STORAGE,
        proofWrites,
    });
    const result = await checkFeatureAccess(USER, 'bankroll_pro');
    assert.equal(result.hasAccess, false, 'a failed read must not grant');
    assert.equal(result.isVip, false);
    assert.equal(result.unknown, true, 'a failed read must be reported as unknown, not as a server no');
    assert.equal(calls, 3, 'it asks three times before giving up');
    assert.deepEqual(proofWrites, [], 'nothing is written without a server answer');
    assert.deepEqual([...new Set(reads)], ['smarter-poker-auth'], 'the only storage read is the session token to send');
});

test('a server that refuses to answer (503, 401, 429) is unknown too', async () => {
    for (const status of [503, 401, 429, 500]) {
        const { checkFeatureAccess } = loadCheckFeatureAccess({
            fetchImpl: async () => json(status, { status: 'unknown', hasAccess: true, isVip: true }),
            storage: HOSTILE_STORAGE,
            proofWrites: [],
        });
        const result = await checkFeatureAccess(USER, 'lives');
        assert.equal(result.hasAccess, false, `HTTP ${status} must not grant`);
        assert.equal(result.unknown, true, `HTTP ${status} must be unknown`);
    }
});

test('the server no beats everything on the device', async () => {
    const proofWrites = [];
    const { checkFeatureAccess } = loadCheckFeatureAccess({
        fetchImpl: async () => json(200, { status: 'denied', hasAccess: false, isVip: false, reason: 'not-entitled', diamonds: 40 }),
        storage: HOSTILE_STORAGE,
        proofWrites,
    });
    const result = await checkFeatureAccess(USER, 'bankroll_pro');
    assert.equal(result.hasAccess, false);
    assert.equal(result.unknown, undefined, 'a server no is a real no');
    assert.equal(result.diamonds, 40);
    assert.deepEqual(proofWrites, [[USER, false]], 'the device hint is corrected from the server answer');
});

test('the server yes grants, and asks the one authenticated route', async () => {
    const seen = [];
    const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    const { checkFeatureAccess } = loadCheckFeatureAccess({
        fetchImpl: async (url, init) => {
            seen.push([url, init?.headers?.Authorization]);
            return json(200, { status: 'granted', hasAccess: true, isVip: false, reason: 'daily-pass', expiresAt, diamonds: 7 });
        },
        storage: { 'smarter-poker-auth': JSON.stringify({ access_token: 'tok' }) },
        proofWrites: [],
    });
    const result = await checkFeatureAccess(USER, 'poker_near_me');
    assert.deepEqual(seen, [['/api/gates/feature-access?featureKey=poker_near_me', 'Bearer tok']]);
    assert.equal(result.hasAccess, true);
    assert.equal(result.isVip, false);
    assert.equal(result.isDailyUnlock, true);
    assert.equal(result.expiresAt.toISOString(), expiresAt);
    assert.ok(!seen[0][0].includes(USER), 'the user id is never sent: the server reads the session');
});

test('a slow start is retried and then answered: a VIP is not refused for one failed read', async () => {
    let calls = 0;
    const { checkFeatureAccess } = loadCheckFeatureAccess({
        fetchImpl: async () => {
            calls++;
            if (calls < 3) return json(503, {});
            return json(200, { status: 'granted', hasAccess: true, isVip: true, reason: 'vip', expiresAt: '2099-01-01T00:00:00Z', diamonds: 1 });
        },
        storage: {},
        proofWrites: [],
    });
    const result = await checkFeatureAccess(USER, 'bankroll_pro');
    assert.equal(result.hasAccess, true);
    assert.equal(result.isVip, true);
    assert.equal(result.expiresAt, null, 'VIP shows no pass countdown');
});

test('the free week opens the gate, is not VIP and says when it ends', async () => {
    const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    const proofWrites = [];
    const ask = (body) => loadCheckFeatureAccess({ fetchImpl: async () => json(200, body), storage: HOSTILE_STORAGE, proofWrites })
        .checkFeatureAccess(USER, 'lives');
    const r = await ask({ status: 'granted', hasAccess: true, isVip: false, isTrial: true, reason: 'free-week', expiresAt });
    assert.deepEqual([r.hasAccess, r.isVip, r.isTrial, r.trialEndsAt.toISOString()], [true, false, true, expiresAt]);
    assert.deepEqual(proofWrites, [[USER, false]], 'the free week leaves no VIP mark on the device');
    const no = await ask({ status: 'denied', hasAccess: false, isTrial: true, expiresAt });
    assert.deepEqual([no.hasAccess, no.isTrial, no.trialEndsAt], [false, false, null], 'a no is a no');
});

test('a malformed 200 is not a yes', async () => {
    const { checkFeatureAccess } = loadCheckFeatureAccess({
        fetchImpl: async () => json(200, { hasAccess: true, isVip: true }),
        storage: HOSTILE_STORAGE,
        proofWrites: [],
    });
    const result = await checkFeatureAccess(USER, 'bankroll_pro');
    assert.equal(result.hasAccess, false);
    assert.equal(result.unknown, true);
});

test('gateStateFromServerAnswer: only a server yes is granted, and no answer is unknown', () => {
    const src = read(CORE_HOOK);
    const start = src.indexOf('export const GATE_STATUS');
    const end = src.indexOf('/** One request per user and feature at a time');
    const fnStart = src.indexOf('export function gateStateFromServerAnswer');
    const fnEnd = src.indexOf('/**\n * @param {string} featureKey  pass key');
    const body = (src.slice(start, end) + src.slice(fnStart, fnEnd)).replace(/^export /gm, '');
    const { gateStateFromServerAnswer, GATE_STATUS } = new Function(`${body}\nreturn { gateStateFromServerAnswer, GATE_STATUS };`)();

    assert.equal(gateStateFromServerAnswer(null).status, GATE_STATUS.UNKNOWN);
    assert.equal(gateStateFromServerAnswer({ unknown: true, hasAccess: true, isVip: true }).status, GATE_STATUS.UNKNOWN);
    assert.equal(gateStateFromServerAnswer({ unknown: true, hasAccess: true }).hasAccess, false);
    assert.equal(gateStateFromServerAnswer({ hasAccess: false, isVip: true }).status, GATE_STATUS.DENIED);
    assert.equal(gateStateFromServerAnswer({ hasAccess: false, isVip: true }).isVip, false, 'isVip without access is not VIP');
    assert.equal(gateStateFromServerAnswer({ hasAccess: 'true' }).status, GATE_STATUS.DENIED, 'only the boolean true grants');
    const granted = gateStateFromServerAnswer({ hasAccess: true, isVip: true, diamonds: 5 });
    assert.deepEqual([granted.status, granted.hasAccess, granted.isVip, granted.diamonds], [GATE_STATUS.GRANTED, true, true, 5]);
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Behaviour: the server gate, in the documented order
// ─────────────────────────────────────────────────────────────────────────────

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

test('the server gate asks the one answer, then the feature pass, and separates no from unknown', async () => {
    const gate = await loadModule([['src/lib/gates/serverFeatureGate.js']]);
    const end = new Date(Date.now() + 86_400_000).toISOString();
    const one = `fn_vip_entitlement_report:${USER}`;
    const ask = async (world) => {
        const db = fakeDb(world);
        return { a: await gate.checkServerFeatureAccess(db, USER, 'lives'), asked: db.asked };
    };
    const silence = console.warn;
    console.warn = () => {};
    try {
        for (const [state, isVip, isTrial, reason] of [
            ['lifetime', true, false, 'vip'], ['vip', true, false, 'vip'],
            ['trial', false, true, 'free-week'], ['pass', false, false, 'daily-pass'],
        ]) {
            const { a, asked } = await ask({ state, endsAt: state === 'lifetime' ? null : end });
            assert.deepEqual(a, { hasAccess: true, isVip, isTrial, reason, expiresAt: state === 'lifetime' ? null : end });
            assert.deepEqual(asked, [one], `${state} is answered by one call`);
        }
        let r = await ask({});
        assert.deepEqual([r.a.hasAccess, r.a.reason, gate.isGateUnavailable(r.a)], [false, 'not-entitled', false]);
        assert.deepEqual(r.asked, [one, 'pass:lives']);
        r = await ask({ passes: { lives: end } });
        assert.deepEqual([r.a.hasAccess, r.a.isVip, r.a.reason, r.a.expiresAt], [true, false, 'feature-pass', end]);
        r = await ask({ state: null });
        assert.equal(r.a.reason, 'not-entitled', 'a player the database does not know');

        // Not answered, or answered with something this code does not know:
        // never a yes, never a no, and a pass is not consulted instead.
        for (const world of [{ stateError: { message: 'timeout' } }, { state: 'platinum' }, { state: 'constructor' }]) {
            r = await ask({ ...world, passes: { lives: end } });
            assert.equal(r.a.hasAccess, false);
            assert.equal(gate.isGateUnavailable(r.a), true, JSON.stringify(world));
            assert.deepEqual(r.asked, [one]);
        }
        r = await ask({ passError: { message: 'timeout' } });
        assert.deepEqual([r.a.hasAccess, gate.isGateUnavailable(r.a)], [false, true]);
    } finally {
        console.warn = silence;
    }
});
