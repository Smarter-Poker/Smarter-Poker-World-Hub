/* THE FRONT DOOR (security swarm, 2026-12-11).
   Bot and fake-account blocking on signup, sign-in, magic link, password
   reset and the phone/email code routes: Vercel BotID (invisible), durable
   per-address and per-device caps, and a signup pass for the database's
   before-user-created hook. Also the durable CSP violation sample and its
   Production Alerts spike. Every branch below failed on main (the modules did
   not exist).  */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const frontDoor = await import('../src/lib/security/frontDoor.mjs');
const { botVerdictFor } = await import('../src/lib/security/botGate.mjs');
const gate = await import('../src/lib/security/frontDoorGate.mjs');
const { passFrontDoor } = await import('../src/lib/security/frontDoorClient.js');
const csp = await import('../src/lib/security/cspReports.mjs');

const SECRET = 'x'.repeat(32);

function fakeRes() {
    const headers = {};
    return {
        headers,
        setHeader(k, v) { headers[k.toLowerCase()] = v; },
        getHeader(k) { return headers[k.toLowerCase()]; },
    };
}

function fakeDb({ cap = () => true, capError = false, passError = false } = {}) {
    const calls = [];
    return {
        calls,
        async rpc(name, args) {
            calls.push({ name, args });
            if (name === 'check_rate_limit_strict') {
                if (capError) return { data: null, error: { message: 'down' } };
                return { data: cap(args), error: null };
            }
            if (name === 'fn_front_door_pass_issue') {
                return passError ? { data: null, error: { message: 'refused' } } : { data: { ok: true }, error: null };
            }
            return { data: null, error: { message: `unexpected ${name}` } };
        },
    };
}

const deps = (db, verdict = 'human') => ({
    db,
    verdictFor: async () => ({ verdict }),
    addressKey: () => 'a:' + 'b'.repeat(32),
    crypto,
    secret: SECRET,
});
const req = (body, headers = {}) => ({ body, headers: { 'x-real-ip': '203.0.113.9', ...headers } });

// ---------------------------------------------------------------- BotID ----

test('BotID verdicts: bot and verified bot refuse, human and dev bypass pass, a failure is "unavailable"', async () => {
    assert.equal((await botVerdictFor(req({}), { check: async () => ({ isBot: true, isHuman: false }) })).verdict, 'bot');
    assert.equal((await botVerdictFor(req({}), { check: async () => ({ isBot: false, isVerifiedBot: true }) })).verdict, 'bot');
    assert.equal((await botVerdictFor(req({}), { check: async () => ({ isBot: false, isHuman: true }) })).verdict, 'human');
    assert.equal((await botVerdictFor(req({}), { check: async () => ({ isHuman: true, isBot: false, bypassed: true }) })).verdict, 'bypassed');
    assert.equal((await botVerdictFor(req({}), { check: async () => { throw new Error('OIDC token missing'); } })).verdict, 'unavailable');
    assert.equal((await botVerdictFor(req({}), { check: async () => null })).verdict, 'unavailable');
});

test('BotID receives the request headers, and a forced dev verdict never applies in production', async () => {
    let seen;
    const check = async (o) => { seen = o; return { isHuman: true, isBot: false }; };
    const prior = { env: process.env.NODE_ENV, bypass: process.env.SP_BOTID_DEV_BYPASS };
    try {
        process.env.SP_BOTID_DEV_BYPASS = 'BAD-BOT';
        process.env.NODE_ENV = 'test';
        await botVerdictFor(req({}, { 'x-test': '1' }), { check });
        assert.equal(seen.advancedOptions.headers['x-test'], '1');
        assert.deepEqual(seen.developmentOptions, { bypass: 'BAD-BOT' });
        process.env.NODE_ENV = 'production';
        await botVerdictFor(req({}), { check });
        assert.equal(seen.developmentOptions, undefined, 'no forced verdict in production');
    } finally {
        process.env.NODE_ENV = prior.env;
        if (prior.bypass === undefined) delete process.env.SP_BOTID_DEV_BYPASS; else process.env.SP_BOTID_DEV_BYPASS = prior.bypass;
    }
});

// ------------------------------------------------------- the gate itself ---

test('an unknown action or a signup without a usable email is refused before anything is counted', async () => {
    const db = fakeDb();
    assert.equal((await gate.decideFrontDoor(req({ action: 'drop-tables' }), fakeRes(), deps(db))).status, 400);
    assert.equal((await gate.decideFrontDoor(req({ action: 'signup', email: 'not-an-email' }), fakeRes(), deps(db))).status, 400);
    assert.equal(db.calls.length, 0);
});

test('a definite bot is refused 403 in the site error style, with nothing counted and no pass', async () => {
    const db = fakeDb();
    const out = await gate.decideFrontDoor(req({ action: 'signup', email: 'a@b.co' }), fakeRes(), deps(db, 'bot'));
    assert.equal(out.status, 403);
    assert.equal(out.body.error, frontDoor.FRONT_DOOR_MESSAGES.bot);
    assert.equal(db.calls.length, 0);
});

test('a person passes: both durable caps are counted, and a signup records its pass', async () => {
    const db = fakeDb();
    const res = fakeRes();
    const out = await gate.decideFrontDoor(req({ action: 'signup', email: ' Player@Example.COM ' }), res, deps(db));
    assert.equal(out.status, 200);
    const caps = db.calls.filter((c) => c.name === 'check_rate_limit_strict');
    assert.equal(caps.length, 2, 'per address and per device');
    assert.ok(caps.some((c) => c.args.p_key.startsWith('fd:signup:a:')), 'address cap');
    assert.ok(caps.some((c) => c.args.p_key.startsWith('fd:signup:d:')), 'device cap');
    for (const c of caps) assert.doesNotMatch(c.args.p_key, /203\.0\.113\.9/, 'no raw address in a key');
    assert.deepEqual(caps.map((c) => c.args.p_limit).sort(), [
        frontDoor.FRONT_DOOR_ACTIONS.signup.address.max, frontDoor.FRONT_DOOR_ACTIONS.signup.device.max].sort());
    const pass = db.calls.find((c) => c.name === 'fn_front_door_pass_issue');
    assert.deepEqual(pass.args, { p_email: 'player@example.com', p_action: 'signup', p_reporter: 'a:' + 'b'.repeat(32) });
    const cookie = String(res.headers['set-cookie']);
    assert.match(cookie, /^sp_fd_device=[0-9a-f]{64}; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Lax$/);
});

test('sign-in records no pass, and an existing device cookie is reused rather than replaced', async () => {
    const db = fakeDb();
    const res = fakeRes();
    const id = 'c'.repeat(64);
    const out = await gate.decideFrontDoor(req({ action: 'sign-in' }, { cookie: `a=1; sp_fd_device=${id}` }), res, deps(db));
    assert.equal(out.status, 200);
    assert.equal(res.headers['set-cookie'], undefined);
    assert.ok(!db.calls.some((c) => c.name === 'fn_front_door_pass_issue'));
});

test('over either cap is 429 with Retry-After, and no pass is recorded', async () => {
    for (const which of ['a:', 'd:']) {
        const db = fakeDb({ cap: (a) => !a.p_key.includes(`:${which}`) });
        const out = await gate.decideFrontDoor(req({ action: 'signup', email: 'a@b.co' }), fakeRes(), deps(db));
        assert.equal(out.status, 429, which);
        assert.equal(out.body.error, frontDoor.FRONT_DOOR_MESSAGES.limited);
        assert.match(out.headers['Retry-After'], /^\d+$/);
        assert.ok(!db.calls.some((c) => c.name === 'fn_front_door_pass_issue'));
    }
});

test('BotID unavailable is admitted ONLY behind a durable cap that was actually counted', async () => {
    const counted = await gate.decideFrontDoor(req({ action: 'password-reset' }), fakeRes(), deps(fakeDb(), 'unavailable'));
    assert.equal(counted.status, 200, 'provider outage + working cap: fail open');
    const uncounted = await gate.decideFrontDoor(req({ action: 'password-reset' }), fakeRes(), deps(fakeDb({ capError: true }), 'unavailable'));
    assert.equal(uncounted.status, 503, 'provider outage + no cap: refused');
    const noSecret = await gate.decideFrontDoor(req({ action: 'sign-in' }), fakeRes(), { ...deps(fakeDb()), secret: '' });
    assert.equal(noSecret.status, 503, 'no device cap without a secret: refused');
});

test('a pass that cannot be recorded is 503, never a silent 200', async () => {
    const out = await gate.decideFrontDoor(req({ action: 'signup', email: 'a@b.co' }), fakeRes(), deps(fakeDb({ passError: true })));
    assert.equal(out.status, 503);
});

// ------------------------------------------------------------- browser ----

test('the browser half: 403/429 stop the page with the message, our own outage never locks a person out', async () => {
    const respond = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });
    assert.deepEqual(await passFrontDoor('sign-in', null, { fetchImpl: respond(200, { ok: true }) }), { ok: true });
    const bot = await passFrontDoor('sign-in', null, { fetchImpl: respond(403, { error: frontDoor.FRONT_DOOR_MESSAGES.bot }) });
    assert.equal(bot.ok, false);
    assert.equal(bot.message, frontDoor.FRONT_DOOR_MESSAGES.bot);
    const limited = await passFrontDoor('signup', 'a@b.co', { fetchImpl: respond(429, {}) });
    assert.equal(limited.message, frontDoor.FRONT_DOOR_MESSAGES.limited);
    assert.equal((await passFrontDoor('sign-in', null, { fetchImpl: respond(503, {}) })).ok, true);
    assert.equal((await passFrontDoor('sign-in', null, { fetchImpl: async () => { throw new TypeError('offline'); } })).ok, true);
    let sent;
    await passFrontDoor('signup', 'a@b.co', { fetchImpl: async (url, init) => { sent = { url, init }; return { ok: true, status: 200 }; } });
    assert.equal(sent.url, frontDoor.FRONT_DOOR_PATH);
    assert.deepEqual(JSON.parse(sent.init.body), { action: 'signup', email: 'a@b.co' });
});

test('every refusal message is Title Case and the hook refusals are recognised', () => {
    for (const m of Object.values(frontDoor.FRONT_DOOR_MESSAGES)) {
        for (const word of m.replace(/[.,]/g, '').split(' ')) assert.match(word, /^[A-Z0-9]/, `${word} in "${m}"`);
    }
    assert.equal(frontDoor.isFrontDoorHookRefusal({ message: frontDoor.FRONT_DOOR_MESSAGES.hookNoPass }), true);
    assert.equal(frontDoor.isFrontDoorHookRefusal({ message: 'Invalid login credentials' }), false);
});

// --------------------------------------------------------------- wiring ----

const before = (src, a, b, label) => {
    const i = src.indexOf(a);
    const j = src.indexOf(b);
    assert.ok(i > 0 && j > 0 && i < j, label);
};

test('every sign-in page knocks before it talks to Supabase Auth', () => {
    const signup = read('pages/auth/signup.js');
    before(signup, "passFrontDoor('signup'", 'await signUpWithRecovery(supabase.auth', 'signup');
    before(signup, "passFrontDoor('email-code')", 'supabase.auth.resend(', 'signup code resend');
    assert.match(signup, /err\?\.frontDoor \|\| isFrontDoorHookRefusal\(err\)/, 'signup shows the refusal as written');
    const login = read('pages/auth/login.js');
    // Password sign-in asks the door alongside Auth (the opening effects need
    // Auth to start in the same tick) and nothing continues until it answers;
    // a refusal ends the new session on this device.
    before(login, "const doorCheck = passFrontDoor('sign-in')", 'supabase.auth.signInWithPassword(', 'password sign-in asks the door');
    before(login, 'const door = await doorCheck;', "console.log('✅ Login successful:'", 'nothing continues before the door answers');
    assert.match(login, /if \(!door\.ok\) \{\s*if \(!authError\) await supabase\.auth\.signOut\(\{ scope: 'local' \}\)/);
    before(login, "passFrontDoor('magic-link')", 'supabase.auth.signInWithOtp(', 'magic link');
    const reset = read('pages/auth/forgot-password.js');
    before(reset, "passFrontDoor('password-reset')", 'supabase.auth.resetPasswordForEmail(', 'password reset');
});

test('every BotID-protected route checks the verdict server-side and refuses a bot first', () => {
    const files = {
        '/api/auth/front-door': 'pages/api/auth/front-door.js',
        '/api/auth/quick-signup': 'pages/api/auth/quick-signup.js',
        '/api/sms/send-otp': 'pages/api/sms/send-otp.js',
        '/api/auth/mfa/send-code': 'pages/api/auth/mfa/send-code.js',
        '/api/email/send-verification': 'pages/api/email/send-verification.js',
    };
    assert.deepEqual(frontDoor.BOT_PROTECTED_ROUTES.map((r) => r.path).sort(), Object.keys(files).sort());
    for (const [route, file] of Object.entries(files)) {
        const src = read(file);
        assert.match(src, /botVerdictFor/, `${route} asks BotID`);
        if (!/decideFrontDoor/.test(src)) {
            assert.match(src, /\.verdict === 'bot'\)\s*\{\s*return res\.status\(403\)/, `${route} refuses a bot with 403`);
        }
    }
    before(read('pages/api/sms/send-otp.js'), ".verdict === 'bot'", 'await guardSmsSend(', 'send-otp: bot refused before any counter or provider');
    before(read('pages/api/auth/quick-signup.js'), 'decideFrontDoor(', '/auth/v1/signup', 'quick-signup: front door before Auth');
});

test('BotID is wired in: pinned package, client protection list, config wrapper, middleware pass-through', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.match(pkg.dependencies.botid, /^\d+\.\d+\.\d+$/, 'botid is pinned to an exact version');
    const client = read('instrumentation-client.js');
    assert.match(client, /initBotId\(\{ protect: BOT_PROTECTED_ROUTES/);
    assert.match(read('next.config.js'), /module\.exports = withBotId\(pwaConfig\);/);
    const mw = read('middleware.ts');
    before(mw, 'pathname.startsWith(BOTID_PATH_PREFIX)', "hostname.startsWith('www.')", 'BotID script is never redirected or geo-gated');
    assert.ok(mw.includes(`const BOTID_PATH_PREFIX = '${frontDoor.BOTID_PATH_PREFIX}';`), 'the edge names the same prefix');
    // The prefix is BotID's own constant, not a guess.
    assert.match(read('node_modules/botid/dist/next/config/index.mjs'), new RegExp(frontDoor.BOTID_PATH_PREFIX.slice(1, -1)));
});

// ----------------------------------------------------------- CSP sample ----

test('a CSP sample keeps the page path and blocked origin only', () => {
    assert.equal(csp.pagePath('https://smarter.poker/auth/reset?token=SECRET#x'), '/auth/reset');
    assert.equal(csp.pagePath('/hub/x?y=1'), '/hub/x');
    assert.equal(csp.blockedName('https://evil.test?x=1'), 'https://evil.test');
    const c = csp.compactReport({ disposition: 'enforce', directive: 'script-src-elem', blocked: 'https://evil.test', document: 'https://smarter.poker/hub?code=1' });
    assert.deepEqual(c, { disposition: 'enforce', directive: 'script-src-elem', blocked: 'https://evil.test', page: '/hub' });
});

test('CSP reports are stored only inside a counted per-address cap', async () => {
    const report = [{ disposition: 'enforce', directive: 'script-src-elem', blocked: 'https://evil.test', document: '/hub' }];
    const over = fakeDb({ cap: () => false });
    assert.equal((await csp.recordCspReports(report, { db: over, reporter: 'a:' + 'f'.repeat(32) })).skipped, 'over-cap');
    assert.ok(!over.calls.some((c) => c.name === 'fn_csp_report_record'));
    const down = fakeDb({ capError: true });
    assert.equal((await csp.recordCspReports(report, { db: down, reporter: 'a:' + 'f'.repeat(32) })).skipped, 'cap-unreadable');
    assert.equal((await csp.recordCspReports(report, { db: fakeDb(), reporter: null })).skipped, 'no-authority');
});

test('a spike becomes one Production Alerts row with a stable episode key', async () => {
    const alert = { shape_key: 'e'.repeat(32), directive: 'script-src-elem', blocked: 'https://evil.test', pages: ['/a', '/b', '/c'], page_count: 3, reporter_count: 5, window_count: 9, first_seen: '2026-12-11T20:00:00Z', new_source: true, episode: '2026-12-11T21' };
    const recorded = [];
    const db = {
        calls: [],
        async rpc(name, args) {
            this.calls.push({ name, args });
            if (name === 'check_rate_limit_strict') return { data: true, error: null };
            return { data: { recorded: 1, rejected: 0, alerts: [alert] }, error: null };
        },
    };
    const { alertEventKey } = await import('../src/lib/operationalAlerts.mjs');
    const out = await csp.recordCspReports([{ disposition: 'enforce', directive: 'script-src-elem', blocked: 'https://evil.test', document: '/a?x=1' }],
        { db, reporter: 'a:' + 'f'.repeat(32), recordAlerts: async (events) => { recorded.push(...events); return [1]; }, alertEventKey });
    assert.equal(out.alerts, 1);
    const sent = db.calls.find((c) => c.name === 'fn_csp_report_record').args;
    assert.deepEqual(sent.p_reports, [{ disposition: 'enforce', directive: 'script-src-elem', blocked: 'https://evil.test', page: '/a' }]);
    assert.equal(recorded.length, 1);
    assert.equal(recorded[0].alertname, 'CspViolationSpike');
    assert.equal(recorded[0].source, 'worldhub.csp-report');
    assert.equal(recorded[0].status, 'firing');
    assert.equal(recorded[0].event_key, csp.spikeAlertEvent(alert, alertEventKey).event_key, 'same episode, same key');
    assert.match(recorded[0].payload.summary, /New blocked source https:\/\/evil\.test/);
});
