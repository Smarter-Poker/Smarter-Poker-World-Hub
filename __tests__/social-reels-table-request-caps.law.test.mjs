// LAW (2026-12-20): a page is never built to call a route more often than
// the route accepts. Normal use of Reels, the post composer, messenger
// attachments and the poker table can never be answered "Too many requests",
// and a status poll always ends.
//
// What happened, each pinned below by driving the real route or hook:
//   1. Reels sends two delivery reports per reel; the route took the generic
//      30-a-minute write cap, so quick swiping lost its measurements.
//   2. A post may carry 10 videos and each asks /api/social/upload-url for up
//      to three addresses; the route took the generic 10-a-minute upload cap,
//      shared with messenger attachments, wallpapers and Stories.
//   3. Table chat shared one 20-a-minute counter with the 10-second
//      heartbeat, and a refused chat line was never shown to its author.
//      Four open tables sent 24 heartbeats a minute against that cap.
//   4. Four busy tables re-read their state more often than the 120-a-minute
//      state cap.
//   5. Every video card polled its processing status every 5 seconds without
//      end: a 404 was never counted, and the route's 'completed'/'failed'
//      never matched the hook's 'complete'/'error'.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { applyRateLimit, LIMITS, verifiedAccountId } from '../src/lib/apiRateLimit.js';
import * as pacedRouteBudget from '../src/lib/requestPace/pacedRouteBudget.mjs';
import * as reelsContract from '../src/lib/reelsDeliveryContract.mjs';
import * as productionRuntime from '../src/lib/isProductionRuntime.mjs';
import { createReelsPlaybackMeasurement, recordReelsDeliveryMetric } from '../src/lib/reelsDeliveryMetrics.js';
import * as uploadBudget from '../src/lib/social/uploadUrlBudget.mjs';
import * as tableBudget from '../src/lib/poker-engine/tableRequestBudget.mjs';
import * as transcodePolling from '../src/lib/video/transcodePolling.mjs';
// 2026-12-21: ceilings use the shared closed-window count (window / gap + 1), not Math.ceil.
import { mostCallsInWindow } from '../src/lib/requestPace/windowCeiling.mjs';

const {
    REELS_MOBILE_BUDGETS, REELS_TELEMETRY_EVENTS_PER_REEL, REELS_TELEMETRY_LIMIT, REELS_TELEMETRY_CAPS,
} = reelsContract;
const {
    MAX_MEDIA_PER_POST, UPLOAD_URL_CALLS_PER_VIDEO, POST_UPLOAD_CEILING, SINGLE_UPLOAD_ALLOWANCE, UPLOAD_URL_LIMIT,
} = uploadBudget;
const {
    TABLE_HEARTBEAT_MS, MAX_OPEN_TABLES, HEARTBEAT_CEILING, PRESENCE_EVENTS_PER_TABLE, TABLE_CHAT_PER_WINDOW,
    MIN_ACTION_GAP_MS, STATE_READS_PER_ACTION, STATE_READ_CEILING, TABLE_ENDPOINT_LIMITS, TABLE_REQUEST_WINDOW_MS,
    connectLimitKey,
} = tableBudget;
const {
    TRANSCODE_MAX_POLLS, TRANSCODE_POLL_INTERVAL_MS, TRANSCODE_JOB, createTranscodePoller, shouldWatchTranscode,
} = transcodePolling;

const nodeRequire = createRequire(import.meta.url);
const pokerLimiter = nodeRequire('../src/lib/poker-engine/RateLimiter.js');
const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

let callers = 0;
// A fresh signed-in caller: its own session token and its own network address.
const caller = (url, { signedIn = true } = {}) => {
    const n = ++callers;
    const headers = { 'x-real-ip': `203.0.113.${n}` };
    if (signedIn) headers.authorization = `Bearer ${'h'.repeat(40)}.caps-law-${String(n).padStart(22, '0')}`;
    return { url, headers };
};
const response = () => ({
    statusCode: 200, headers: {}, headersSent: false,
    setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
    status(v) { this.statusCode = v; return this; },
    json(v) { this.body = v; this.headersSent = true; return this; },
    end() { this.headersSent = true; return this; },
});

/** Run a real source file with named doubles for its imports. */
function load(path, { requires = {}, globals = {} } = {}) {
    const code = ts.transpileModule(read(path), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const mod = { exports: {} };
    const scope = { process: { env: {} }, console: { warn() {}, log() {}, debug() {}, error() {} }, ...globals };
    const names = Object.keys(scope);
    const requireDouble = specifier => {
        const name = specifier.split('/').pop().replace(/\.m?js$/, '');
        if (!Object.hasOwn(requires, name)) throw new Error(`Unexpected import in ${path}: ${specifier}`);
        return requires[name];
    };
    new Function('require', 'module', 'exports', ...names, code)(requireDouble, mod, mod.exports, ...names.map(n => scope[n]));
    return mod.exports;
}

// ── 1. Reels delivery reports ───────────────────────────────────────────────
function metricsRoute() {
    const rows = [];
    const route = load('pages/api/reels/delivery-metrics.js', {
        requires: {
            supabaseServerClient: { createClient: () => ({ from: () => ({ insert: async row => { rows.push(row); return { error: null }; } }) }) },
            apiRateLimit: { applyRateLimit, LIMITS, verifiedAccountId },
            reelsDeliveryContract: reelsContract,
            pacedRouteBudget,
            isProductionRuntime: productionRuntime,
        },
        // Only the production site stores a delivery report (isProductionRuntime).
        globals: { process: { env: { SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'local-fixture', VERCEL_ENV: 'production' } } },
    });
    return { handler: route.default, rows };
}

test('reels: one reel sends exactly the number of reports the cap was computed from', () => {
    const sent = [];
    const measurement = createReelsPlaybackMeasurement({ now: () => 0, onMetric: metric => sent.push(metric.kind) });
    for (let reel = 0; reel < 5; reel++) {
        measurement.select({ reelId: `r${reel}`, playbackType: 'native', transition: reel > 0 });
        measurement.playing(`r${reel}`);
        measurement.waiting(`r${reel}`);
        measurement.playing(`r${reel}`);
        measurement.finish(`r${reel}`);
    }
    assert.equal(sent.length, 5 * REELS_TELEMETRY_EVENTS_PER_REEL);
    assert.equal(REELS_TELEMETRY_LIMIT.max, REELS_MOBILE_BUDGETS.maxTelemetryEventsPerSession,
        'the server accepts in one window exactly what one page may send in its lifetime');
    assert.ok(REELS_TELEMETRY_LIMIT.max > LIMITS.write.max, 'the generic write cap is below what swiping sends by design');
});

test('reels: the real route accepts every report a page sends while swiping as fast as it can, then holds its cap', async () => {
    const { handler, rows } = metricsRoute();
    // The page sends these without a session token, so the address is the caller.
    const viewer = caller('/api/reels/delivery-metrics', { signedIn: false });
    const answers = [];
    const pending = [];
    const saved = { window: globalThis.window, fetch: globalThis.fetch };
    globalThis.window = { innerWidth: 390 };
    globalThis.fetch = (url, options) => {
        assert.equal(url, '/api/reels/delivery-metrics');
        const res = response();
        const body = JSON.parse(options.body);
        const done = handler({ ...viewer, method: 'POST', body, headers: { ...viewer.headers, 'content-length': String(options.body.length) } }, res)
            .then(() => { answers.push(res.statusCode); });
        pending.push(done);
        return done.then(() => ({ ok: res.statusCode < 400, status: res.statusCode }));
    };
    try {
        // More reels than the page's own ceiling allows reports for, all inside one window.
        const reels = REELS_MOBILE_BUDGETS.maxTelemetryEventsPerSession;
        const measurement = createReelsPlaybackMeasurement({
            now: () => 0,
            onMetric: metric => { void recordReelsDeliveryMetric({ ...metric, surface: 'standalone', feedMode: 'for-you' }); },
        });
        for (let reel = 0; reel < reels; reel++) {
            measurement.select({ reelId: `r${reel}`, playbackType: 'native', transition: reel > 0 });
            measurement.playing(`r${reel}`);
            measurement.finish(`r${reel}`);
        }
        await Promise.all(pending);
    } finally {
        globalThis.window = saved.window;
        globalThis.fetch = saved.fetch;
    }
    assert.equal(answers.length, REELS_MOBILE_BUDGETS.maxTelemetryEventsPerSession, 'the page stops itself at its session ceiling');
    assert.deepEqual(answers.filter(code => code !== 202), [], 'no report from a real page is refused');
    assert.equal(rows.length, answers.length);
    // 2026-12-21: a signed-out viewer is counted by address at the room cap
    // (sharedAddressRoom.mjs), so the rest of the room's pages still fit; the
    // cap is still a cap: one report past the whole room's allowance is refused.
    const extra = REELS_TELEMETRY_CAPS.roomLimit.max - REELS_TELEMETRY_LIMIT.max;
    const body = { surface: 'standalone', feed_mode: 'for-you', viewport_width: 390 };
    for (let i = 0; i < extra; i++) {
        const fits = response();
        await handler({ ...viewer, method: 'POST', body }, fits);
        assert.equal(fits.statusCode, 202, `report ${i + 1} of the rest of the room was refused`);
    }
    const over = response();
    await handler({ ...viewer, method: 'POST', body }, over);
    assert.equal(over.statusCode, 429);
    assert.equal(over.body.error, 'Too many requests');
});

test('reels: the route does not fall back to a generic cap', () => {
    const route = read('pages/api/reels/delivery-metrics.js');
    assert.match(route, /countedCaller\(req, REELS_TELEMETRY_CAPS, verifiedAccountId\(req\)\)/);
    assert.match(route, /applyRateLimit\(caller\.request, res, caller\.limit\)/);
    assert.doesNotMatch(route, /LIMITS\./);
});

// ── 2. Signed upload addresses ──────────────────────────────────────────────
function uploadUrlRoute() {
    let authChecks = 0;
    const route = load('pages/api/social/upload-url.js', {
        requires: {
            serviceRoleKey: { requireServiceRoleKey: () => 'local-fixture', sendServiceKeyMissing: () => false },
            supabaseServerClient: { createClient: () => ({}) },
            // Past the limiter the request is answered 401 here: this law is
            // about how many requests get that far, not about storage.
            'auth-middleware': { requireAuth: async (_req, res) => { authChecks += 1; res.status(401).json({ success: false }); return null; } },
            apiErrorHandler: { reportApiError() {} },
            apiRateLimit: { applyRateLimit, LIMITS },
            uploadUrlBudget: uploadBudget,
            privateMessengerMedia: { MESSENGER_MEDIA_BUCKET: 'messenger_media', messengerMediaObjectPath: () => '', messengerMediaStoredUrl: () => '' },
            uploadValidation: { validateUploadMetadata: () => ({ ok: true }) },
        },
        globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } } },
    });
    return { handler: route.default, authChecks: () => authChecks };
}

test('uploads: the cap is computed from the composer limits and covers a full post plus single uploads', () => {
    assert.equal(POST_UPLOAD_CEILING, MAX_MEDIA_PER_POST * UPLOAD_URL_CALLS_PER_VIDEO);
    assert.equal(UPLOAD_URL_LIMIT.max, POST_UPLOAD_CEILING + SINGLE_UPLOAD_ALLOWANCE);
    assert.ok(POST_UPLOAD_CEILING > LIMITS.upload.max, 'the generic upload cap is below one full post by design');
});

test('uploads: the real route hands out every address a ten-video post and a run of messenger photos ask for', async () => {
    const { handler, authChecks } = uploadUrlRoute();
    const person = caller('/api/social/upload-url');
    const ask = async body => { const res = response(); await handler({ ...person, method: 'POST', body }, res); return res.statusCode; };
    const refused = [];
    for (let item = 0; item < MAX_MEDIA_PER_POST; item++) {
        for (const folder of ['videos', 'thumbnails', 'video-covers'].slice(0, UPLOAD_URL_CALLS_PER_VIDEO)) {
            if (await ask({ folder }) === 429) refused.push(`post item ${item + 1} ${folder}`);
        }
    }
    for (let photo = 0; photo < SINGLE_UPLOAD_ALLOWANCE; photo++) {
        if (await ask({ bucket: 'messenger_media' }) === 429) refused.push(`messenger photo ${photo + 1}`);
    }
    assert.deepEqual(refused, []);
    assert.equal(authChecks(), UPLOAD_URL_LIMIT.max);
    // The cap is still a cap.
    const over = response();
    await handler({ ...person, method: 'POST', body: {} }, over);
    assert.equal(over.statusCode, 429);
    assert.equal(over.body.error, 'Too many requests');
    assert.equal(authChecks(), UPLOAD_URL_LIMIT.max, 'a refused request does no further work');
});

test('uploads: every caller still matches the numbers the cap was computed from', () => {
    const route = read('pages/api/social/upload-url.js');
    assert.match(route, /applyRateLimit\(req, res, UPLOAD_URL_LIMIT\)/);
    assert.doesNotMatch(route, /LIMITS\./);
    // The composer's limit is the budget's limit, not a second number.
    assert.match(read('src/lib/socialHelpers.js'), /export \{ MAX_MEDIA_PER_POST as MAX_MEDIA \} from '\.\/social\/uploadUrlBudget\.mjs';/);
    assert.doesNotMatch(read('src/lib/socialHelpers.js'), /MAX_MEDIA\s*=\s*\d/);
    // Addresses one video asks for: one request site per uploader, and the
    // composer calls each uploader once per staged video.
    const asks = file => (read(file).match(/fetch\('\/api\/social\/upload-url'/g) || []).length;
    assert.equal(asks('src/lib/backgroundVideoUpload.js'), 1);
    assert.equal(asks('src/lib/thumbnailUploader.js'), 1);
    const creator = read('src/components/social/SharedPostCreator.jsx');
    const perVideo = [/uploadVideoCover\(/g, /uploadThumbnail\(/g, /bgUpload\s*\.start\(/g]
        .map(call => [String(call), (creator.match(call) || []).length]);
    assert.deepEqual(perVideo.filter(([, uses]) => uses !== 1), [],
        'a new upload call per video means UPLOAD_URL_CALLS_PER_VIDEO must change with it');
    assert.equal(perVideo.length, UPLOAD_URL_CALLS_PER_VIDEO);
});

// ── 3. Table heartbeat and chat ─────────────────────────────────────────────
function connectRoute() {
    const seen = { heartbeat: 0, chat: 0 };
    const controller = {
        async ensureTable() {},
        async handleHeartbeat() { seen.heartbeat += 1; },
        async sendChat() { seen.chat += 1; return { success: true }; },
        async handleDisconnect() {},
        getStats: () => ({}),
    };
    const route = load('pages/api/poker/engine/connect.js', {
        requires: {
            GameController: { getController: async () => controller },
            RateLimiter: pokerLimiter,
            tableRequestBudget: tableBudget,
            supabaseServerClient: { createClient: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }) },
            cors: { applyCors: () => true },
            apiErrorHandler: { reportApiError() {} },
            authMiddleware: { authenticatePlayer: async () => ({ playerId: 'player-1' }) },
        },
    });
    return { handler: route.default, seen };
}

test('table: the caps are computed from the heartbeat interval, the table limit and the engine\'s action floor', () => {
    const beatsPerTable = mostCallsInWindow(TABLE_HEARTBEAT_MS, TABLE_REQUEST_WINDOW_MS);
    assert.equal(HEARTBEAT_CEILING, MAX_OPEN_TABLES * beatsPerTable);
    assert.equal(TABLE_ENDPOINT_LIMITS['poker/engine/connect'], HEARTBEAT_CEILING + MAX_OPEN_TABLES * PRESENCE_EVENTS_PER_TABLE);
    assert.equal(TABLE_ENDPOINT_LIMITS['poker/engine/chat'], TABLE_CHAT_PER_WINDOW);
    assert.equal(STATE_READ_CEILING, MAX_OPEN_TABLES * mostCallsInWindow(MIN_ACTION_GAP_MS, TABLE_REQUEST_WINDOW_MS) * STATE_READS_PER_ACTION);
    assert.equal(TABLE_ENDPOINT_LIMITS['poker/engine/state'], STATE_READ_CEILING);
    for (const [key, max] of Object.entries(TABLE_ENDPOINT_LIMITS)) {
        assert.equal(pokerLimiter.ENDPOINT_LIMITS[key], max, `${key} is enforced at the computed cap`);
    }
    assert.equal(connectLimitKey('POST', 'chat'), 'poker/engine/chat');
    for (const [method, type] of [['POST', 'heartbeat'], ['POST', 'disconnect'], ['POST', undefined], ['GET', 'chat']]) {
        assert.equal(connectLimitKey(method, type), 'poker/engine/connect');
    }
});

test('table: the real route accepts a minute of heartbeats from every open table and a minute of chat, on separate counters', async () => {
    const { handler, seen } = connectRoute();
    const player = caller('/api/poker/engine/connect');
    const send = async body => { const res = response(); await handler({ ...player, method: 'POST', body }, res); return res; };
    const refused = [];
    const beatsPerTable = mostCallsInWindow(TABLE_HEARTBEAT_MS, TABLE_REQUEST_WINDOW_MS);
    // Interleaved the way the page sends them: every table beats, and the
    // person chats in between.
    let lines = 0;
    for (let beat = 0; beat < beatsPerTable; beat++) {
        for (let table = 0; table < MAX_OPEN_TABLES; table++) {
            const res = await send({ tableId: `t${table}`, type: 'heartbeat' });
            if (res.statusCode !== 200) refused.push(`heartbeat ${beat + 1} table ${table + 1}: ${res.statusCode}`);
        }
        // spread the minute's chat over the beats (7 beats since 2026-12-21, so not an even split)
        for (let n = 0; lines < TABLE_CHAT_PER_WINDOW && n < Math.ceil(TABLE_CHAT_PER_WINDOW / beatsPerTable); n++) {
            const res = await send({ tableId: 't0', type: 'chat', message: `line ${++lines}` });
            if (res.statusCode !== 200) refused.push(`chat ${lines}: ${res.statusCode}`);
        }
    }
    assert.deepEqual(refused, []);
    assert.equal(seen.heartbeat, HEARTBEAT_CEILING);
    assert.equal(seen.chat, TABLE_CHAT_PER_WINDOW);

    // Chat's cap is still a cap, and the refusal says so in words the client can show.
    const overChat = await send({ tableId: 't0', type: 'chat', message: 'one too many' });
    assert.equal(overChat.statusCode, 429);
    assert.equal(overChat.body.error, 'Too many requests');
    assert.ok(overChat.body.retryAfter > 0);
    assert.equal(seen.chat, TABLE_CHAT_PER_WINDOW, 'a refused line is not broadcast');

    // A person at the chat cap has not touched presence: the heartbeat goes on.
    const wake = MAX_OPEN_TABLES * PRESENCE_EVENTS_PER_TABLE;
    for (let n = 0; n < wake; n++) assert.equal((await send({ tableId: 't0', type: 'heartbeat' })).statusCode, 200, `presence call ${n + 1} after the chat cap`);
    // And presence has its own cap.
    assert.equal((await send({ tableId: 't0', type: 'heartbeat' })).statusCode, 429);
});

test('table: a chat line the server refuses is shown to the person who typed it', async () => {
    const shown = [];
    const react = {
        useState: initial => [initial, value => { if (typeof value === 'string') shown.push(value); }],
        useRef: initial => ({ current: initial }),
        useCallback: fn => fn,
        useEffect: () => {},
    };
    const replies = [];
    const hook = load('src/hooks/useTableConnection.js', {
        requires: {
            react,
            deviceFingerprint: { getDeviceFingerprint: async () => null, getGPSLocation: async () => null },
            EventBus: { busEmit: {}, eventBus: {} },
            tableRequestBudget: tableBudget,
        },
        globals: {
            fetch: async () => ({ json: async () => replies.shift() }),
            setTimeout: () => 0,
            crypto: { randomUUID: () => 'fixture' },
        },
    });
    const table = hook.useTableConnection({ supabase: null, tableId: 't0', userId: 'player-1' });

    replies.push({ success: true });
    await table.send('send_chat', { message: 'hello' });
    assert.deepEqual(shown, [], 'an accepted line shows nothing');

    replies.push({ success: false, error: 'Too many requests', retryAfter: 12 });
    const refused = await table.send('send_chat', { message: 'hello again' });
    assert.equal(refused.success, false);
    assert.equal(shown.length, 1, 'the refusal reaches the table\'s error banner');
    assert.match(shown[0], /^Chat Not Sent - Too Many Messages\. Try Again In 12 Seconds$/);

    replies.push({ success: false, error: 'Chat is disabled at this table' });
    await table.send('send_chat', { message: 'anyone?' });
    assert.equal(shown[1], 'Chat Not Sent - Chat is disabled at this table');
});

test('table: the client and the engine still use the numbers the caps were computed from', () => {
    const hook = read('src/hooks/useTableConnection.js');
    assert.match(hook, /import \{ TABLE_HEARTBEAT_MS as HEARTBEAT_MS \} from '\.\.\/lib\/poker-engine\/tableRequestBudget\.mjs';/);
    assert.doesNotMatch(hook, /HEARTBEAT_MS\s*=\s*\d/);
    assert.match(hook, /setInterval\(sendHeartbeatOnce, HEARTBEAT_MS\)/);
    const multi = read('src/hooks/useMultiTable.js');
    assert.match(multi, /import \{ MAX_OPEN_TABLES as MAX_TABLES \} from '\.\.\/lib\/poker-engine\/tableRequestBudget\.mjs';/);
    assert.doesNotMatch(multi, /MAX_TABLES\s*=\s*\d/);
    // Engine files are not edited by this law; their constants must equal the budget's.
    const serverBeat = read('src/lib/poker-engine/RealtimeSync.js').match(/const HEARTBEAT_INTERVAL_MS = (\d+);/);
    assert.equal(Number(serverBeat?.[1]), TABLE_HEARTBEAT_MS);
    for (const file of ['src/lib/poker-engine/brain/router.js', 'src/lib/poker-engine/brain/core.js']) {
        const floors = [...read(file).matchAll(/Math\.round\(Math\.max\((\d+), Math\.min\(\d+, (?:delayMs|finalDelay)\)\)\)/g)].map(m => Number(m[1]));
        assert.ok(floors.length >= 1, `${file}: the think-time floor was not found; update this law with its new form`);
        for (const floor of floors) assert.ok(floor >= MIN_ACTION_GAP_MS, `${file}: a seat may now act every ${floor} ms, faster than the state cap allows for`);
    }
    const connect = read('pages/api/poker/engine/connect.js');
    assert.match(connect, /applyRateLimit\(req, res, connectLimitKey\(req\.method, req\.body\?\.type\)\)/);
    assert.match(read('pages/api/poker/engine/state.js'), /applyRateLimit\(req, res, 'poker\/engine\/state'\)/);
    const limiter = read('src/lib/poker-engine/RateLimiter.js');
    assert.doesNotMatch(limiter, /'poker\/engine\/(?:connect|chat|state)':\s*\d/, 'no typed-in cap for a route the table calls on its own pacing');
});

// ── 4. Table state reads ────────────────────────────────────────────────────
test('table: four tables re-reading state after every action at the engine\'s fastest pace are all answered', () => {
    const player = caller('/api/poker/engine/state');
    const refused = [];
    const actionsPerTable = mostCallsInWindow(MIN_ACTION_GAP_MS, TABLE_REQUEST_WINDOW_MS);
    for (let action = 0; action < actionsPerTable; action++) {
        for (let table = 0; table < MAX_OPEN_TABLES; table++) {
            for (let readNo = 0; readNo < STATE_READS_PER_ACTION; readNo++) {
                const res = response();
                if (!pokerLimiter.applyRateLimit(player, res, 'poker/engine/state')) refused.push(`action ${action + 1} table ${table + 1}`);
            }
        }
    }
    assert.deepEqual(refused, []);
    const over = response();
    assert.equal(pokerLimiter.applyRateLimit(player, over, 'poker/engine/state'), false, 'the state cap is still a cap');
    assert.equal(over.statusCode, 429);
});

// ── 5. Video processing status poll ─────────────────────────────────────────
const POST = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const AUTHOR = '00000000-0000-4000-8000-0000000000aa';

/** The real status route, answering for a post row the test supplies. */
async function statusRoute() {
    const fixture = { row: null, error: null, requests: 0 };
    const key = `__capsLawStatus${++callers}`;
    globalThis[key] = fixture;
    const source = read('pages/api/video/transcode-status.js')
        .replace(/import \{ callerSupabase \}[^;]+;/, `const callerSupabase = () => ({ from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: globalThis.${key}.row, error: globalThis.${key}.error }) }) });`)
        .replace(/import \{ requireAuth \}[^;]+;/, `const requireAuth = async () => ({ id: '${AUTHOR}' });`);
    const { default: handler } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
    const fetch = async () => {
        fixture.requests += 1;
        const res = response();
        await handler({ method: 'GET', query: { postId: POST }, headers: {} }, res);
        return { ok: res.statusCode < 400, status: res.statusCode, json: async () => res.body };
    };
    return { fixture, fetch };
}

/** The real hook, on a clock the test turns. */
function mountStatusHook(fetch, { token = 'session' } = {}) {
    const state = [];
    let slot = 0;
    const timers = new Map();
    let nextTimer = 0;
    let cleanup = null;
    const react = {
        useState: initial => { const index = slot++; state[index] = initial; return [initial, value => { state[index] = value; }]; },
        useRef: initial => ({ current: initial }),
        useEffect: effect => { cleanup = effect(); },
    };
    const hook = load('src/hooks/useTranscodeStatus.js', {
        requires: { react, authUtils: { getAccessToken: () => token }, transcodePolling },
        globals: {
            fetch,
            document: { hidden: false, addEventListener() {}, removeEventListener() {} },
            setInterval: (fn, ms) => { const id = ++nextTimer; timers.set(id, { fn, ms }); return id; },
            clearInterval: id => { timers.delete(id); },
        },
    });
    hook.useTranscodeStatus(POST, true);
    const settle = () => new Promise(resolve => setImmediate(resolve));
    return {
        state,
        timers,
        async run(ticks) {
            await settle();
            for (let n = 0; n < ticks; n++) {
                for (const timer of [...timers.values()]) timer.fn();
                await settle();
            }
        },
        unmount: () => cleanup?.(),
    };
}

const A_LONG_TIME = TRANSCODE_MAX_POLLS * 3; // interval ticks: fifteen minutes

test('status poll: a card for someone else\'s video asks once and stops (the route answers 404)', async () => {
    const { fixture, fetch } = await statusRoute();
    fixture.row = null; // not the viewer's post
    const card = mountStatusHook(fetch);
    await card.run(A_LONG_TIME);
    assert.equal(fixture.requests, 1);
    assert.equal(card.timers.size, 0, 'the interval is cleared');
});

test('status poll: a finished or failed video stops the poll, in the route\'s own words', async () => {
    for (const [native, word] of [['done', TRANSCODE_JOB.completed], ['failed', TRANSCODE_JOB.failed]]) {
        const { fixture, fetch } = await statusRoute();
        fixture.row = { id: POST, transcode_status: native, media_urls: ['https://cdn.invalid/v.mp4'] };
        const card = mountStatusHook(fetch);
        await card.run(A_LONG_TIME);
        assert.equal(fixture.requests, 1, `${native}: one request`);
        assert.equal(card.timers.size, 0, `${native}: the interval is cleared`);
        assert.equal(card.state[0], word, `${native}: the card holds the route's word for it`);
        if (native === 'done') assert.equal(card.state[2], 'https://cdn.invalid/v.mp4', 'the finished address reaches the card');
    }
});

test('status poll: a video that needs no processing stops the poll', async () => {
    const { fixture, fetch } = await statusRoute();
    fixture.row = { id: POST, transcode_status: null };
    const card = mountStatusHook(fetch);
    await card.run(A_LONG_TIME);
    assert.equal(fixture.requests, 1);
    assert.equal(card.timers.size, 0);
});

test('status poll: a video still being processed is asked about until the limit, then never again', async () => {
    const { fixture, fetch } = await statusRoute();
    fixture.row = { id: POST, transcode_status: 'running' };
    const card = mountStatusHook(fetch);
    await card.run(3);
    assert.equal(fixture.requests, 4, 'the first poll and one per interval');
    assert.equal(card.state[0], TRANSCODE_JOB.processing);
    await card.run(A_LONG_TIME);
    assert.equal(fixture.requests, TRANSCODE_MAX_POLLS);
    assert.equal(card.timers.size, 0);
});

test('status poll: a server that keeps failing, or a viewer with no session, cannot keep the poll alive past the limit', async () => {
    const { fixture, fetch } = await statusRoute();
    fixture.error = { code: 'XX000' }; // the route answers 503
    const failing = mountStatusHook(fetch);
    await failing.run(A_LONG_TIME);
    assert.equal(fixture.requests, TRANSCODE_MAX_POLLS);
    assert.equal(failing.timers.size, 0);

    let asked = 0;
    const signedOut = mountStatusHook(async () => { asked += 1; throw new Error('must not be reached'); }, { token: null });
    await signedOut.run(A_LONG_TIME);
    assert.equal(asked, 0);
    assert.equal(signedOut.timers.size, 0, 'the timer ends at the limit even though nothing could be sent');

    let thrown = 0;
    const offline = mountStatusHook(async () => { thrown += 1; throw new Error('offline'); });
    await offline.run(A_LONG_TIME);
    assert.equal(thrown, TRANSCODE_MAX_POLLS);
    assert.equal(offline.timers.size, 0);
});

test('status poll: every ending is decided by the poller, including a word it has never seen', async () => {
    const endings = [
        [{ httpStatus: 404, body: {} }, 1], [{ httpStatus: 403, body: {} }, 1], [{ httpStatus: 401, body: {} }, 1],
        [{ httpStatus: 400, body: {} }, 1],
        [{ httpStatus: 200, body: { success: true, job: { status: 'archived' } } }, 1],
        [{ httpStatus: 200, body: { success: true, job: null } }, 1],
        [{ httpStatus: 429, body: {} }, TRANSCODE_MAX_POLLS], [{ httpStatus: 500, body: {} }, TRANSCODE_MAX_POLLS],
        [{ httpStatus: 200, body: { success: true, job: { status: TRANSCODE_JOB.queued } } }, TRANSCODE_MAX_POLLS],
    ];
    for (const [reply, expected] of endings) {
        const poller = createTranscodePoller({ load: async () => reply });
        let guard = 0;
        while (await poller.poll()) assert.ok(++guard < TRANSCODE_MAX_POLLS * 2, 'the poll never ends');
        assert.equal(poller.sent, expected, JSON.stringify(reply));
        assert.equal(await poller.poll(), false);
        assert.equal(poller.sent, expected, 'a finished session sends nothing more');
    }
    assert.equal(TRANSCODE_MAX_POLLS * TRANSCODE_POLL_INTERVAL_MS, 5 * 60_000);
});

test('status poll: a card whose viewer is known not to be the author never asks at all', () => {
    assert.equal(shouldWatchTranscode({ postId: POST, isVideo: true, viewerIsAuthor: false }), false);
    assert.equal(shouldWatchTranscode({ postId: POST, isVideo: true, viewerIsAuthor: true }), true);
    assert.equal(shouldWatchTranscode({ postId: POST, isVideo: true }), true, 'unknown viewer: ask once, the answer settles it');
    assert.equal(shouldWatchTranscode({ postId: POST, isVideo: false, viewerIsAuthor: true }), false);
    const badge = read('src/components/social/TranscodeStatusBadge.jsx');
    assert.match(badge, /useTranscodeStatus\(postId, watch\)/);
    assert.match(badge, /const watch = shouldWatchTranscode\(\{ postId, isVideo: mediaType === 'video', viewerIsAuthor \}\);/);
    assert.match(read('src/components/social/SmarterPokerStyleCard.jsx'), /<TranscodeStatusBadge[\s\S]{0,200}viewerIsAuthor=\{/);
    const hook = read('src/hooks/useTranscodeStatus.js');
    assert.doesNotMatch(hook, /=== '(?:complete|error|completed|failed)'/, 'the hook does not decide endings by its own words');
});
