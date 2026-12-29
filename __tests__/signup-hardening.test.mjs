/**
 * SIGNUP HARDENING — STATIC GUARD TESTS
 * ─────────────────────────────────────────────────────────────────────────
 * Catches regressions in the 2026-05-03 signup-failure investigation.
 * Run via the same `node --test` invocation in build-safety-gate.yml.
 *
 *   1. /auth/* and /api/auth/* MUST be reachable from every region:
 *      either present in geo-blocks.json allow_paths OR in middleware.ts
 *      AUTH_ALWAYS_ALLOW. Both is best.
 *   2. /api/health/signup must exist and query signup_health_view.
 *   3. /api/cron/signup-probe must exist and exercise full signup flow
 *      (one throwaway user per day, always deleted).
 *   4. login.js handleSignup must call validatePassword OR redirect to
 *      /auth/signup OR be removed entirely.
 *   5. signup.js handleOAuthSignIn must address www→apex PKCE-verifier
 *      scope, or comment why not.
 *
 * If any check fails, signup is at risk of regressing into the
 * silent-failure mode that bricked it from 2026-04-24 to 2026-05-03.
 */
import * as signupAlias from '../src/lib/signupAlias.mjs';
// 2026-12-21: paced routes and their pages read one budget file (src/lib/requestPace/pacedRouteBudget.mjs).
import * as pacedRouteBudget from '../src/lib/requestPace/pacedRouteBudget.mjs';
// PROMO-CHECK-LOCKOUT-1: the promo check holds a refusal in one small module the page imports.
import * as promoCheckLockout from '../src/lib/promo/promoCheckLockout.mjs';
// These tests type a new alias and wait 430 ms for its check. Since 2026-12-21 a
// second check within 600 ms of the last one waits for that gap, so here the timer
// keeps only the page's own delay; the gap itself is proven against the real
// limiter in timed-callers-use-a-budgeted-route.law.test.mjs.
const signupPace = { ...pacedRouteBudget, pacedTimeout: (_budget, callback, ownDelayMs) => setTimeout(callback, ownDelayMs) };
import * as kingsClubAdOffers from '../src/lib/acquisition/kingsClubAdOffers.mjs';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

test('geo-block JSON OR middleware.ts allow /auth/ and /api/auth/', () => {
    const json = JSON.parse(read('config/geo-blocks.json'));
    const mw = read('middleware.ts');
    const inJson = (p) => (json.allow_paths || []).some((a) => a === p || a.startsWith(p));
    const inMw = (p) => mw.includes(`'${p}'`) || mw.includes(`"${p}"`);
    for (const p of ['/auth/', '/api/auth/']) {
        assert.ok(
            inJson(p) || inMw(p),
            `${p} is missing from BOTH geo-blocks.json allow_paths AND middleware.ts AUTH_ALWAYS_ALLOW. ` +
            `Users in restricted regions will be redirected to /jurisdiction-blocked before they can sign up.`,
        );
    }
});

test('/api/health/signup endpoint exists and is non-trivial', () => {
    const p = path.join(REPO_ROOT, 'pages/api/health/signup.js');
    assert.ok(fs.existsSync(p), '/api/health/signup is missing — the probe has nothing to talk to.');
    assert.ok(fs.statSync(p).size > 500, '/api/health/signup is suspiciously small — likely truncated.');
    const src = fs.readFileSync(p, 'utf8');
    assert.match(src, /signup_health_view/, 'health endpoint must query signup_health_view');
});

test('/api/cron/signup-probe exercises a throwaway signup once a day and always deletes it', () => {
    const p = path.join(REPO_ROOT, 'pages/api/cron/signup-probe.js');
    assert.ok(fs.existsSync(p), '/api/cron/signup-probe is missing — the synthetic probe is the early-warning system.');
    const src = fs.readFileSync(p, 'utf8');

    // Strip comments before any negative assertion: this file documents the
    // behaviour it deliberately removed, and a naive doesNotMatch would fail
    // on the very comment explaining why it is correct. The (^|[^:]) guard
    // keeps `https://` in string literals intact, and stripping only from `//`
    // onward (rather than the whole line) preserves code with a trailing comment.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

    // History: 2026-05-03 the probe signed up a throwaway user every 5-15 min;
    // 2026-05-18 that was replaced by a permanent fixture account because the
    // cadence manufactured ~2,880 synthetic MAU/month. The fixture was later
    // deleted, so every check failed every day (Phase 4, 2026-10-31). The probe
    // now creates ONE throwaway user per run, once a day, and deletes it in the
    // same run. These assertions pin the cost bound instead of the fixture.
    assert.match(src, /profiles/, 'probe must verify the handle_new_user profiles row');
    assert.match(src, /wallets/, 'probe must verify the wallets row');
    assert.match(src, /user_diamonds/, 'probe must verify the user_diamonds row');
    assert.match(code, /admin\.auth\.admin\.createUser\s*\(/, 'probe must create its own throwaway user');
    assert.match(code, /example\.invalid/, 'throwaway users must use the RFC 2606 .invalid domain, never a deliverable address');
    assert.match(code, /finally\s*\{[\s\S]*?deleteThrowaway\(/, 'the throwaway user must be deleted in a finally block');
    assert.match(code, /admin\.auth\.admin\.deleteUser\s*\(/, 'probe must delete the throwaway user');
    assert.doesNotMatch(code, /PROBE_SIGNUP_USER_ID/, 'the deleted permanent fixture must not come back');
    assert.doesNotMatch(
        code, /auth\.signUp\s*\(|signInWithPassword\s*\(|signInWithOtp\s*\(/,
        'MAU-safety: signup-probe must never sign the throwaway user up or in (no session, no refresh token).',
    );
    const crons = JSON.parse(read('vercel.json')).crons || [];
    const entries = crons.filter((c) => c.path === '/api/cron/signup-probe');
    assert.equal(entries.length, 1, 'signup-probe must be scheduled exactly once');
    assert.match(
        entries[0].schedule, /^\d+ \d+ \* \* \*$/,
        'MAU-safety: signup-probe creates a user per run, so it must stay at once a day (fixed minute and hour).',
    );
});

test('login.js handleSignup is hardened (validatePassword OR redirect to /auth/signup)', () => {
    const src = read('pages/auth/login.js');
    const m = src.match(/const handleSignup = async[^{]*\{([\s\S]*?)^\s{4}\};/m);
    if (!m) return; // handler removed — acceptable
    const body = m[1];
    const hasValidate = /validatePassword/.test(body);
    const redirectsToCanonical = /router\.push\(['"]\/auth\/signup['"]/.test(body);
    assert.ok(
        hasValidate || redirectsToCanonical,
        'login.js handleSignup must either call validatePassword (parity with /auth/signup) or router.push(/auth/signup). ' +
        'The bare signUp({email,password}) path creates accounts without metadata that crash downstream.',
    );
});

test('signup.js handleOAuthSignIn handles www → apex pre-flight', () => {
    const src = read('pages/auth/signup.js');
    const m = src.match(/handleOAuthSignIn[\s\S]*?(?=\n\s{4}\/\/|^\s{4}const )/m);
    assert.ok(m, 'handleOAuthSignIn not found');
    const handler = m[0];
    const handlesWww = /www\./.test(handler) && /location\.(replace|href|hostname)/.test(handler);
    const documented = /apex|PKCE|verifier/i.test(handler);
    assert.ok(
        handlesWww || documented,
        'handleOAuthSignIn must address www→apex PKCE-verifier scope, or comment why not.',
    );
});

// Production provider and UI agree on exactly six digits.
const { isEmailVerificationCode, installPromptDelay, defaultSignupNext, firstTouchIsPaidTraining } = await import('../src/lib/signupExperience.mjs');
const firstStops = await import('../src/lib/firstStops.mjs');
const passwordStrength = await import('../src/lib/passwordStrength.js');
test('email verification allows exactly six digits and refuses eight', () => {
    for (const code of ['123456', '000000']) assert.equal(isEmailVerificationCode(code), true);
    for (const code of ['', '1234', '12345', '1234567', '12623502', '00000000', '123456789', '1234ab56']) assert.equal(isEmailVerificationCode(code), false);
    const signup = read('pages/auth/signup.js');
    assert.match(signup, /slice\(0, 6\)/);
    assert.match(signup, /maxLength=\{6\}/);
    assert.match(signup, /pattern="\[0-9\]\{6\}"/);
    assert.match(signup, /token: verificationCode/);
    assert.match(signup, /isEmailVerificationCode\(verificationCode\)/);
    assert.doesNotMatch(signup, /slice\(0, 8\)|maxLength=\{8\}/);
});

test('install prompt waits three minutes after account creation, across routes and reloads', () => {
    const created = Date.parse('2026-10-16T14:00:00Z');
    const user = { id: 'test-player', created_at: new Date(created).toISOString() };
    assert.equal(installPromptDelay(null, '/hub', created + 999999), null);
    assert.equal(installPromptDelay({ id: 'missing-date' }, '/hub', created), null);
    for (const route of ['/auth/signup', '/auth/callback', '/auth/login', '/i/abc', '/hub/training/arena/[gameId]', '/hub/training/arena/mtt-001/']) {
        assert.equal(installPromptDelay(user, route, created + 999999), null);
    }
    assert.equal(installPromptDelay(user, '/hub', created), 180000);
    assert.equal(installPromptDelay(user, '/hub', created + 25000), 155000);
    assert.equal(installPromptDelay(user, '/hub', created + 179999), 1);
    assert.equal(installPromptDelay(user, '/hub', created + 180000), 0);
    assert.equal(installPromptDelay(user, '/hub', created + 360000), 0);
    const prompt = read('src/components/ui/PWAInstallPrompt.jsx');
    assert.match(prompt, /onAuthStateChange/);
    assert.match(prompt, /subscribeInstallState\(evaluate\)/);
    assert.match(prompt, /installPromptDelay\(authUser, pathname\)/);
    assert.ok(prompt.indexOf('const delay = installPromptDelay') < prompt.indexOf('if (isInstallable())'));
    assert.match(prompt, /Your Seat\.\.\.<\/span><span[^>]*>Always Within Reach\./);
});

test('club invite uses club artwork only and has no yellow fallback', () => {
    const invite = read('pages/i/[code].js');
    assert.doesNotMatch(invite, /logoLetter|C\.gold|245,197,66|#f5c542/);
    assert.match(invite, /club\.logoUrl \? \(/);
});

test('install availability events cannot bypass account-age gating in the mounted component', async () => {
    const { createRequire } = await import('node:module');
    const { default: vm } = await import('node:vm');
    const require = createRequire(import.meta.url);
    const ts = require('typescript');
    const React = require('react');
    const { create, act } = require('react-test-renderer');
    let now = Date.parse('2026-10-16T14:00:00Z');
    let route = '/auth/signup';
    let authChange;
    let installChange;
    let cancelled = 0;
    const timers = new Map();
    let nextTimer = 0;
    const storage = new Map();
    const module = { exports: {} };
    const compiled = ts.transpileModule(read('src/components/ui/PWAInstallPrompt.jsx'), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: 'PWAInstallPrompt.jsx',
    }).outputText;
    vm.runInNewContext(compiled, {
        exports: module.exports, module, console,
        localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
        setTimeout: (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, at: now + delay }); return id; },
        clearTimeout: id => timers.delete(id),
        fetch: async () => ({}),
        require: name => {
                if (name.endsWith('/pacedRouteBudget.mjs')) return signupPace; if (name.endsWith('/promoCheckLockout.mjs')) return promoCheckLockout;
            if (name === 'react' || name === 'react/jsx-runtime') return require(name);
            if (name === 'next/router') return { useRouter: () => ({ pathname: route }) };
            if (name.endsWith('/supabase')) return { supabase: { auth: {
                getSession: async () => ({ data: { session: null } }),
                onAuthStateChange: fn => { authChange = fn; return { data: { subscription: { unsubscribe: () => cancelled++ } } }; },
            } } };
            if (name.endsWith('/firstTouch.mjs')) return { firstTouchMetadata: () => ({}), beginOAuthAttribution: () => null, withAttributionNonce: (url) => url };
            if (name.endsWith('/signupExperience.mjs')) return { installPromptDelay: (user, path) => installPromptDelay(user, path, now) };
            if (name.endsWith('/pwaInstall')) return {
                isRunningAsApp: () => false, isKnownInstalled: () => false,
                isInstallable: () => true, canPromptInstall: () => false, isIos: () => true,
                subscribeInstallState: fn => { installChange = fn; return () => {}; }, PWA_INSTALLED_KEY: 'installed',
            };
            if (name.endsWith('/promptMaterials')) return {};
            if (name.endsWith('/InstallAppSheet')) return { default: () => null };
            throw new Error(`Unexpected Import: ${name}`);
        },
    });
    const Component = module.exports.default;
    let tree;
    await act(async () => { tree = create(React.createElement(Component)); });
    assert.equal(tree.toJSON(), null);
    await act(async () => { installChange(); });
    assert.equal(tree.toJSON(), null, 'signed-out availability event must stay hidden');
    const user = { id: 'test-player', created_at: new Date(now).toISOString() };
    await act(async () => { authChange('SIGNED_IN', { user }); });
    assert.equal(tree.toJSON(), null, 'registration must stay hidden even with a session');
    route = '/hub';
    await act(async () => { tree.update(React.createElement(Component)); });
    now += 25000;
    await act(async () => { installChange(); });
    assert.equal(tree.toJSON(), null, 'the previous 25-second bypass must stay hidden');
    now += 154999;
    await act(async () => { installChange(); });
    assert.equal(tree.toJSON(), null, '179999 milliseconds is still too early');
    now += 1;
    await act(async () => {
        for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.fn(); }
    });
    assert.equal(tree.root.findByProps({ 'data-startup-prompt': 'install' }).type, 'div');
    route = '/hub/training/arena/[gameId]';
    await act(async () => { tree.update(React.createElement(Component)); installChange(); });
    assert.equal(tree.toJSON(), null, 'the install prompt must leave the drill and its verdict unobstructed');
    route = '/hub/training';
    await act(async () => { tree.update(React.createElement(Component)); });
    assert.equal(tree.root.findByProps({ 'data-startup-prompt': 'install' }).type, 'div');
    route = '/auth/signup';
    await act(async () => { tree.update(React.createElement(Component)); });
    assert.equal(tree.toJSON(), null, 'route transition must immediately hide the prompt');
    route = '/hub';
    await act(async () => { tree.update(React.createElement(Component)); authChange('SIGNED_OUT', null); });
    assert.equal(tree.toJSON(), null, 'sign-out must hide the prompt');
    await act(async () => { tree.unmount(); });
    assert.equal(timers.size, 0);
    assert.equal(cancelled, 1);
});

test('the verification screen passes the fresh six digits to Auth and renders rejection then success', async () => {
    const { createRequire } = await import('node:module');
    const { default: vm } = await import('node:vm');
    const require = createRequire(import.meta.url);
    const ts = require('typescript');
    const React = require('react');
    const { create, act } = require('react-test-renderer');
    const signupIntent = await import('../src/lib/home-games/signupIntent.mjs');
    const referralEntry = await import('../src/lib/signupReferralEntry.mjs');
    const query = {};
    const submitted = [];
    const redirects = [];
    const invitedClub = '/hub/club-arena/invite/shark-club?ref=1&i=ZG9YGMZ';
    let reject = true;
    const module = { exports: {} };
    const compiled = ts.transpileModule(read('pages/auth/signup.js'), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: 'signup.jsx',
    }).outputText;
    vm.runInNewContext(compiled, {
        module, exports: module.exports, console: { log() {}, warn() {} },
        window: { location: { replace: path => redirects.push(path) } },
        require: name => {
                if (name.endsWith('/pacedRouteBudget.mjs')) return signupPace; if (name.endsWith('/promoCheckLockout.mjs')) return promoCheckLockout;
            if (name === 'react') return { ...React, useEffect: () => {}, useState: initial => React.useState(
                initial === 'info' ? 'email_pending' : initial?.firstName === '' ? { ...initial, email: ' Signup@Example.Invalid ', pokerAlias: 'Test Player' } : initial
            ) };
            if (name === 'react/jsx-runtime' || name === 'lucide-react') return require(name);
            if (name.endsWith('/useSignupReferral')) return { default: () => ({ hasInput: false, field: null, clearDraft() {} }) };
            if (name === 'next/router') return { useRouter: () => ({ query }) };
            if (name.endsWith('/signupIntent.mjs')) return signupIntent;
            if (name.endsWith('/signupReferralEntry.mjs')) return referralEntry;
            if (name.endsWith('/CinematicIntro')) return { useSignInOpening: () => ({ beginOpening: () => Promise.resolve(), cancelOpening() {}, OpeningComponent: null }) };
            if (name.endsWith('/SEOHead') || name.endsWith('/ExistingAccountDialog') || name.endsWith('/AuthEntryChoices')) return { default: () => null };
            if (name.endsWith('/firstTouch.mjs')) return { firstTouchMetadata: () => ({}), beginOAuthAttribution: () => null, withAttributionNonce: (url) => url };
            if (name.endsWith('/redditWelcome.mjs')) return { isRedditOfferToken: () => false, redditOfferApplies: () => false, redditWelcomeMetadata: () => ({}) };
            if (name.endsWith('/arenaReferral.mjs')) return { arenaInviteFromQuery: () => null, isArenaInviteCode: () => false, readArenaInvite: () => null, rememberArenaInvite: () => null };
            if (name.endsWith('/redeemGrowthOffers.mjs')) return { redeemGrowthOffers: async () => ({}) };
            if (name.endsWith('/RedditWelcomeBanner') || name.endsWith('/ArenaInviteBanner')) return { default: () => null };
            if (name.endsWith('/signupAlias.mjs')) return signupAlias;
            if (name.endsWith('/kingsClubAdOffers.mjs')) return kingsClubAdOffers;
            if (name.endsWith('/firstStops.mjs')) return firstStops;
            if (name.endsWith('/signupExperience.mjs')) return { isEmailVerificationCode, defaultSignupNext, firstTouchIsPaidTraining, suggestSignupAlias: () => '' };
            if (name.endsWith('/passwordStrength')) return passwordStrength;
            if (name.endsWith('/clubInvite')) return { resolveSignupClubPath: async () => invitedClub };
            if (name.endsWith('/BridgeAuthShell')) return { default: ({ title, children }) => React.createElement('main', null, React.createElement('h1', null, title), children) };
            if (name.endsWith('/SignupWelcome')) return { default: () => React.createElement('p', null, 'Email Verified') };
            if (name.endsWith('/supabase')) return { supabase: { auth: { verifyOtp: async payload => {
                submitted.push(payload);
                return reject ? { error: new Error('Invalid Verification Code') } : { data: {} };
            } } } };
            return {};
        },
    });
    let tree;
    await act(async () => { tree = create(React.createElement(module.exports.default)); });
    const input = () => tree.root.findByProps({ id: 'signup-email-code' });
    assert.equal(tree.root.findByType('h1').children[0], 'Verify Your Email');
    assert.equal(input().props.maxLength, 6);
    await act(async () => { input().props.onChange({ target: { value: '126 235' } }); });
    assert.equal(input().props.value, '126235');
    assert.equal(tree.root.findByProps({ type: 'submit' }).props.disabled, false);
    const submit = () => tree.root.findByType('form').props.onSubmit({ preventDefault() {} });
    await act(async () => { await submit(); });
    assert.equal(submitted[0].token, '126235');
    assert.equal(submitted[0].email, 'signup@example.invalid');
    assert.equal(tree.root.findByProps({ role: 'alert' }).children[0], 'Invalid Verification Code');
    reject = false;
    await act(async () => { await submit(); });
    assert.equal(tree.root.findAllByProps({ id: 'signup-email-code' }).length, 0);
    assert.equal(tree.root.findByType('h1').children[0], 'Welcome To Smarter.Poker!');
    assert.ok(JSON.stringify(tree.toJSON()).includes('Email Verified'));
    assert.equal(redirects.length, 1);
    const destination = new URL(redirects[0], 'https://example.invalid');
    assert.equal(destination.pathname, '/hub/verify-phone', 'a referral must not skip the phone welcome offer');
    assert.equal(destination.searchParams.get('welcome'), '1');
    assert.equal(destination.searchParams.get('next'), invitedClub);
    await act(async () => { tree.unmount(); });

    // Same stored club, but only a fresh link may override the game return.
    query.redirect = signupIntent.HOME_GAME_HOST;
    for (const invite of [null, 'ZG9YGMZ']) {
        query.invite = invite;
        await act(async () => { tree = create(React.createElement(module.exports.default)); });
        await act(async () => { input().props.onChange({ target: { value: '126235' } }); });
        await act(async () => { await submit(); });
        const next = new URL(redirects.at(-1), 'https://example.invalid');
        assert.equal(next.pathname, '/hub/verify-phone');
        assert.equal(next.searchParams.get('next'), invite ? invitedClub : query.redirect);
        await act(async () => { tree.unmount(); });
    }
    assert.equal(redirects.length, 3);
});

test('Auth duplicate responses are recovered without treating unrelated database errors as an existing account', async () => {
    const { isExistingSignup } = await import('../src/lib/signupOutcome.mjs');
    for (const code of ['user_already_exists', 'email_exists', 'identity_already_exists']) assert.equal(isExistingSignup(null, { code }), true);
    assert.equal(isExistingSignup(null, { message: 'User already registered' }), true);
    assert.equal(isExistingSignup({ user: { identities: [] }, session: null }, null), true);
    assert.equal(isExistingSignup({ user: { identities: [{ provider: 'email' }] }, session: null }, null), false);
    assert.equal(isExistingSignup({ user: { identities: [] }, session: { access_token: 'local-test' } }, null), false);
    for (const error of [{ message: 'duplicate key value violates player_number constraint' }, { code: 'over_email_send_rate_limit' }, { message: 'Network Error' }]) assert.equal(isExistingSignup(null, error), false);
});

test('signup shows existing-account recovery for both Auth response shapes, keeps new signups on OTP, and preserves referral when signing in', async () => {
    const { createRequire } = await import('node:module');
    const { default: vm } = await import('node:vm');
    const signupOutcome = await import('../src/lib/signupOutcome.mjs');
    const { isExistingSignup } = signupOutcome;
    const { isEmailVerificationCode, defaultSignupNext: signupNext, suggestSignupAlias } = await import('../src/lib/signupExperience.mjs');
    const signupProfile = await import('../src/lib/signupProfileDetails.mjs');
    const { authSwitchHref } = await import('../src/lib/clubInvite.js');
    const pendingSignupCodes = await import('../src/lib/pendingSignupCodes.mjs');
    const authErrors = await import('../src/lib/authErrors.js');
    const firstTouch = await import('../src/lib/acquisition/firstTouch.mjs');
    const redditWelcome = await import('../src/lib/growth/redditWelcome.mjs');
    const require = createRequire(import.meta.url), ts = require('typescript'), React = require('react');
    const { create, act } = require('react-test-renderer');
    // A visitor who landed from a tagged LinkedIn link earlier (first touch).
    const touchStore = new Map();
    const touchWin = { location: { search: '?utm_source=linkedin&utm_medium=social&utm_campaign=freerolls', pathname: '/freerolls' }, localStorage: { getItem: k => touchStore.get(k) ?? null, setItem: (k, v) => touchStore.set(k, v) } };
    firstTouch.recordFirstTouch(touchWin);
    touchWin.location = { search: '', pathname: '/auth/signup' };
    for (const result of [
        { data: { user: { identities: [] }, session: null }, error: null },
        { data: { user: null, session: null }, error: { code: 'user_already_exists', message: 'User already registered' } },
        { data: { user: { id: 'local-new-user', identities: [{ provider: 'email' }] }, session: null }, error: null },
    ]) {
        const mod = { exports: {} }, routes = [], stored = new Map(), writes = [], reported = [], signUpCalls = [], frontDoorCalls = [];
        let releaseOldLookup, retryWorking = false;
        vm.runInNewContext(ts.transpileModule(read('pages/auth/signup.js'), {
            compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        }).outputText, {
            module: mod, exports: mod.exports, console: { log() {}, warn() {} },
            window: { location: { origin: 'https://example.invalid' } },
            sessionStorage: { setItem: (k, v) => stored.set(k, v) },
            localStorage: { setItem: (...args) => writes.push(args) },
            AbortController, setTimeout, clearTimeout,
            fetch: async (path, { body }) => {
                assert.equal(path, '/api/profile/signup-alias');
                const { pokerAlias } = JSON.parse(body);
                if (pokerAlias === 'SlowLookup') await new Promise(resolve => { releaseOldLookup = resolve; });
                if (pokerAlias === 'RetryLookup' && !retryWorking) return { ok: false };
                return { ok: true, json: async () => ({ available: pokerAlias !== 'TakenName' }) };
            },
            require: name => {
                if (name.endsWith('/pacedRouteBudget.mjs')) return signupPace; if (name.endsWith('/promoCheckLockout.mjs')) return promoCheckLockout;
                if (name === 'react') return { ...React,
                    useEffect: (effect, deps) => React.useEffect(effect.name === 'checkAliasAfterEdit' ? effect : () => {}, deps),
                    useState: initial => React.useState(initial?.firstName === '' ? {
                    ...initial, firstName: 'Signup', lastName: 'Test', email: 'PLAYER@example.invalid', password: 'Local-Only-Test-Password', pokerAlias: 'SignupTest', birthMonth: '03', birthYear: '1990', city: 'Chicago', state: 'IL',
                } : initial) };
                if (name === 'react/jsx-runtime' || name === 'lucide-react') return require(name);
                if (name === 'next/router') return { useRouter: () => ({ query: { ref: '1253', invite: 'ABC2345', redirect: '/hub/club-arena/invite/shark-club' }, push: href => routes.push(href) }) };
                if (name.endsWith('/useSignupReferral')) return { default: () => ({ hasInput: true, field: null, clearDraft() {}, verify: async () => ({ code: '1253', kind: 'player', playerNumber: '1253' }) }) };
                if (name.endsWith('/BridgeAuthShell')) return { default: ({ title, children }) => React.createElement('main', null, React.createElement('h1', null, title), children) };
                if (name.endsWith('/ExistingAccountDialog')) return { default: ({ open, onSignIn, onClose }) => open ? React.createElement('div', { role: 'alertdialog' }, React.createElement('h2', null, 'You Already Have An Account'), React.createElement('button', { onClick: onSignIn }, 'Sign In'), React.createElement('button', { onClick: onClose }, 'Use A Different Email')) : null };
                if (name.endsWith('/CinematicIntro')) return { useSignInOpening: () => ({ beginOpening: () => Promise.resolve(), cancelOpening() {}, OpeningComponent: null }) };
            if (name.endsWith('/SEOHead') || name.endsWith('/AuthEntryChoices')) return { default: () => null };
                if (name.endsWith('/signupOutcome.mjs')) return signupOutcome;
                if (name.endsWith('/firstTouch.mjs')) return { firstTouchMetadata: () => firstTouch.firstTouchMetadata(touchWin), beginOAuthAttribution: () => null, withAttributionNonce: (url) => url };
                if (name.endsWith('/emailValidation.mjs')) return { validateSignupEmail: (raw) => ({ valid: /^[^\s@]+@[^\s@]+\.[a-z]{2,24}$/i.test(String(raw || '').trim()), email: String(raw || '').trim().toLowerCase(), suggestion: null, error: null }) };
                if (name.endsWith('/redditWelcome.mjs')) return redditWelcome;
                if (name.endsWith('/arenaReferral.mjs')) return { arenaInviteFromQuery: () => null, isArenaInviteCode: () => false, readArenaInvite: () => null, rememberArenaInvite: () => null };
                if (name.endsWith('/redeemGrowthOffers.mjs')) return { redeemGrowthOffers: async () => ({}) };
                if (name.endsWith('/RedditWelcomeBanner') || name.endsWith('/ArenaInviteBanner')) return { default: () => null };
                if (name.endsWith('/signupAlias.mjs')) return signupAlias;
                if (name.endsWith('/kingsClubAdOffers.mjs')) return kingsClubAdOffers;
                if (name.endsWith('/firstStops.mjs')) return firstStops;
                if (name.endsWith('/signupExperience.mjs')) return { isEmailVerificationCode, defaultSignupNext: signupNext, firstTouchIsPaidTraining, suggestSignupAlias };
                if (name.endsWith('/signupProfileDetails.mjs')) return signupProfile;
                if (name.endsWith('/clubInvite')) return { authSwitchHref, readPendingInvite: () => null, safeClubArenaPath: () => null };
                if (name.endsWith('/passwordStrength')) return { ...passwordStrength, validatePassword: async () => ({ ok: true }) };
                if (name.endsWith('/pendingSignupCodes.mjs')) return pendingSignupCodes;
                if (name.endsWith('/authErrors')) return { ...authErrors, reportAuthError: (...args) => reported.push(args) };
                if (name.endsWith('/supabase')) return { supabase: { auth: { signUp: async args => { signUpCalls.push(args); return result; } } } };
                // The front door (2026-12-11) admits this person; its own refusals are
                // driven in front-door-bot-and-abuse-blocking.test.mjs.
                if (name.endsWith('/frontDoorClient')) return { passFrontDoor: async (action) => { frontDoorCalls.push(action); return { ok: true }; }, FrontDoorRefusal: class extends Error {} };
                if (name.endsWith('/frontDoor.mjs')) return { isFrontDoorHookRefusal: () => false };
                return {};
            },
        });
        let tree;
        await act(async () => { tree = create(React.createElement(mod.exports.default)); });
        const submitForm = async () => tree.root.findByType('form').props.onSubmit({ preventDefault() {} });
        assert.equal(tree.root.findByType('h1').children[0], 'Create Free Account');
        assert.equal(tree.root.findAllByProps({ name: 'birthMonth' }).length, 0);
        await act(async () => { await submitForm(); });
        assert.equal(signUpCalls.length, 0, 'Step 1 must not create an account');
        assert.equal(tree.root.findByType('h1').children[0], 'Profile Details');
        assert.equal(tree.root.findByProps({ name: 'birthMonth' }).props.value, '03');
        assert.equal(tree.root.findByProps({ id: 'signup-alias-status' }).props['data-status'], 'checking');
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 450)); });
        assert.equal(tree.root.findByProps({ id: 'signup-alias-status' }).props['data-status'], 'available');
        assert.equal(tree.root.findAllByProps({ name: 'birthDay' }).length, 0);
        await act(async () => { tree.root.findByProps({ id: 'signup-terms' }).props.onChange({ target: { checked: true } }); });
        if (result.data?.user?.identities?.length === 0) {
            const status = () => tree.root.findByProps({ id: 'signup-alias-status' }).props['data-status'];
            const disabled = () => tree.root.findByProps({ type: 'submit' }).props.disabled;
            const waitForCheck = async () => act(async () => { await new Promise(resolve => setTimeout(resolve, 430)); });
            const typeAlias = async value => act(async () => {
                tree.root.findByProps({ id: 'signup-alias' }).props.onChange({ target: { value } });
            });
            await typeAlias('SlowLookup');
            assert.equal(status(), 'checking');
            assert.equal(disabled(), true);
            await waitForCheck();
            await typeAlias('TakenName');
            await waitForCheck();
            assert.equal(status(), 'taken');
            await act(async () => { releaseOldLookup(); });
            assert.equal(status(), 'taken', 'an obsolete success cannot override the newer negative result');
            assert.equal(disabled(), true);
            await typeAlias('RetryLookup');
            await waitForCheck();
            assert.equal(status(), 'error');
            assert.equal(disabled(), true, 'lookup outages must never look available');
            retryWorking = true;
            const retry = tree.root.findByProps({ id: 'signup-alias-status' }).findByType('button');
            await act(async () => { retry.props.onClick(); });
            await waitForCheck();
            assert.equal(status(), 'available');
            await typeAlias('SignupTest');
            await waitForCheck();
            assert.equal(disabled(), false);
        }
        await act(async () => { await tree.root.findAllByType('form')[0].props.onSubmit({ preventDefault() {} }); });
        const duplicate = isExistingSignup(result.data, result.error);
        assert.deepEqual(reported, [], 'a signup submit must not report an auth error');
        // Email sign-up hands the stored first touch to signUp as account metadata.
        assert.equal(signUpCalls.length, 1);
        assert.deepEqual(frontDoorCalls, ['signup'], 'the front door is asked once, before Auth');
        const sent = signUpCalls[0].options.data;
        assert.equal(sent.poker_alias, 'SignupTest');
        assert.equal(sent.signup_exact_alias, true);
        assert.equal(sent.birth_month, 3);
        assert.equal(sent.birth_year, 1990);
        assert.equal(sent.age_18_confirmed, true);
        assert.equal('birthday' in sent, false);
        assert.equal(sent.acquisition_utm_source, 'linkedin');
        assert.equal(sent.acquisition_utm_medium, 'social');
        assert.equal(sent.acquisition_utm_campaign, 'freerolls');
        assert.equal(sent.acquisition_landing_path, '/freerolls');
        assert.equal(tree.root.findAllByProps({ role: 'alertdialog' }).length, duplicate ? 1 : 0);
        assert.equal(tree.root.findAllByProps({ id: 'signup-email-code' }).length, duplicate ? 0 : 1);
        if (duplicate) {
            assert.equal(writes.length, 0, 'duplicate response must not save a new signup redemption');
            const dialog = tree.root.findByProps({ role: 'alertdialog' });
            await act(async () => { dialog.findAllByType('button')[0].props.onClick(); });
            assert.equal(stored.get('login_email_prefill'), 'player@example.invalid');
            assert.match(routes[0], /\/auth\/login\?redirect=/);
            assert.match(routes[0], /invite=ABC2345&ref=1253/);
            await act(async () => { dialog.findAllByType('button')[1].props.onClick(); });
            assert.equal(tree.root.findAllByProps({ role: 'alertdialog' }).length, 0);
        }
        await act(async () => { tree.unmount(); });
    }
});

test('new Google/Facebook signups and unfinished registrations visit Profile Details with their saved destination', async () => {
    const { isNewSocialSignup } = await import('../src/lib/signupProfileDetails.mjs');
    const { default: vm } = await import('node:vm');
    const callback = read('pages/auth/callback.js');
    const start = callback.indexOf("const pendingSignup = user.app_metadata?.signup_profile_details_pending");
    const end = callback.indexOf('} catch (err)', start);
    assert.ok(start >= 0 && end > start);
    const now = Date.parse('2026-12-06T12:00:00Z');
    const first = new Date(now - 30_000).toISOString();
    const tomorrow = new Date(now + 86_400_000).toISOString();
    const dest = '/hub/verify-phone?welcome=1&next=%2Fhub%2Fclub-arena%2Finvite%2Fking';
    for (const [provider, marked, signedIn, completed, shouldPrompt, pending] of [
        ['google', '1', first, false, true], ['facebook', '1', first, false, true],
        ['google', undefined, first, false, false], ['google', '1', tomorrow, false, false],
        ['email', '1', first, false, false], ['facebook', '1', first, true, false],
        ['google', undefined, tomorrow, false, true, true],
    ]) {
        const redirects = [];
        await vm.runInNewContext(`(async () => {${callback.slice(start, end)}})()`, {
            router: { query: { signup_profile: marked }, replace: path => redirects.push(path) }, dest,
            user: { created_at: first, last_sign_in_at: signedIn, app_metadata: { provider, signup_profile_details_completed: completed, signup_profile_details_pending: pending, signup_profile_next: '/hub/training' } },
            isNewSocialSignup: user => isNewSocialSignup(user, now), URLSearchParams, safeClubArenaPath: () => false,
            isSafeRelativePath: path => typeof path === 'string' && path.startsWith('/'),
            fetch: async () => ({ ok: true }), session: { access_token: 'local' },
        });
        assert.equal(redirects.length, 1);
        const target = new URL(redirects[0], 'https://example.invalid');
        if (shouldPrompt) {
            assert.equal(target.pathname, '/auth/signup');
            assert.equal(target.searchParams.get('profile'), 'social');
            assert.equal(target.searchParams.get('next'), pending ? '/hub/training' : dest);
        } else assert.equal(redirects[0], dest);
    }
});

test('social Profile Details only persists an authenticated caller’s validated city, region, birth month and confirmation', async () => {
    const { createRequire } = await import('node:module');
    const { default: vm } = await import('node:vm');
    const require = createRequire(import.meta.url);
    const ts = require('typescript');
    const helpers = await import('../src/lib/signupProfileDetails.mjs');
    const referralAccount = await import('../src/lib/signupReferralAccount.mjs');
    const id = 'new-social-player';
    const account = { id, created_at: new Date().toISOString(), last_sign_in_at: new Date().toISOString(), app_metadata: { provider: 'facebook' } };
    const writes = [];
    const reads = [];
    let responseBody;
    const profileColumns = ['city', 'state', 'country', 'birth_year', 'username'];
    let authenticated = true;
    let profileExists = true;
    let profile = null;
    let failMetadataOnce = false;
    let authStatus = null;
    const db = {
        auth: { admin: { getUserById: async lookupId => {
            assert.equal(lookupId, id);
            reads.push('account');
            return { data: { user: account } };
        }, updateUserById: async (id, patch) => {
            writes.push({ id, patch });
            if (failMetadataOnce) { failMetadataOnce = false; return { error: 'Temporary Failure' }; }
            Object.assign(account.app_metadata, patch.app_metadata);
            return {};
        } } },
        rpc: async name => ({ data: name === 'check_username_available' }),
        from: table => ({
            update: value => ({ eq: (key, ownerId) => ({ is: (field, empty) => ({ select: columns => ({ maybeSingle: async () => {
                assert.equal(table, 'profiles');
                assert.equal(key, 'id');
                assert.equal(ownerId, id);
                assert.equal(columns, 'id');
                assert.equal(field, 'birth_year'); assert.equal(empty, null);
                writes.push({ table, value, key, id });
                if (!profileExists || profile) return { data: null };
                profile = { ...value };
                return { data: { id } };
            } }) }) }) }),
            select: columns => ({ eq: (key, ownerId) => ({ maybeSingle: async () => {
                assert.equal(table, 'profiles');
                assert.equal(key, 'id');
                assert.equal(ownerId, id);
                assert.deepEqual(columns.split(','), profileColumns);
                reads.push('own profile');
                const projected = profile
                    ? Object.fromEntries(columns.split(',').filter(c => c in profile).map(c => [c, profile[c]]))
                    : null;
                return { data: projected };
            } }) }),
        }),
    };
    const module = { exports: {} };
    vm.runInNewContext(ts.transpileModule(read('pages/api/profile/signup-details.js'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText, { module, exports: module.exports, require: name => {
                if (name.endsWith('/pacedRouteBudget.mjs')) return signupPace; if (name.endsWith('/promoCheckLockout.mjs')) return promoCheckLockout;
        if (name.endsWith('/supabaseAdmin')) return { getSupabaseAdmin: () => db };
        if (name.endsWith('/apiRateLimit')) return { applyRateLimit: () => true, LIMITS: {} };
        if (name.endsWith('/serverAuth')) return { getServerUserWithFallback: async () => ({ user: authenticated ? { id } : null, status: authStatus }) };
        if (name.endsWith('/clubInvite')) return { isSafeRelativePath: path => path?.startsWith('/') && !path.startsWith('//') };
        if (name.endsWith('/signupReferralBinding')) return { readSignupReferralBinding: () => null, clearSignupReferralBinding() {} };
        if (name.endsWith('/signupReferralAccount.mjs')) return referralAccount;
        if (name.endsWith('/growthServer.mjs')) return {};
        if (name.endsWith('/signupProfileDetails.mjs')) return helpers;
        if (name.endsWith('/signupAlias.mjs')) return signupAlias;
        throw new Error(`Unexpected Import ${name}`);
    } });
    const body = { accountId: id, pokerAlias: 'RiverNorth', birthMonth: '02', birthYear: '1990', ageConfirmed: true, outsideUs: true, country: 'Canada', state: 'NY', city: ' Toronto ' };
    async function post(fields) {
        const res = {
            setHeader(key, value) { assert.equal(key, 'Cache-Control'); assert.equal(value, 'no-store'); },
            status(code) { this.code = code; return this; },
            json(data) { responseBody = data; },
        };
        await module.exports.default({ method: 'POST', body: { ...body, ...fields } }, res);
        return res.code;
    }
    authenticated = false;
    assert.equal(await post({}), 401);
    authenticated = true;
    assert.equal(await post({ accountId: 'different-player' }), 401);
    assert.deepEqual(reads, [], 'unauthenticated or mismatched callers must never look up any account or profile');
    assert.deepEqual(Object.keys(responseBody), ['error']);
    assert.equal(await post({ ageConfirmed: false }), 400);
    assert.equal(await post({ birthYear: String(new Date().getFullYear() - 12) }), 400);
    assert.equal(await post({ country: 'Invalid' }), 400);
    assert.equal(await post({ city: '   ' }), 400);
    assert.equal(writes.length, 0);
    authStatus = 503;
    assert.equal(await post({}), 503);
    authStatus = null;
    assert.equal(await post({ action: 'begin', next: '/hub/verify-phone?welcome=1' }), 200);
    assert.equal(account.app_metadata.signup_profile_details_pending, true);
    assert.equal(account.app_metadata.signup_profile_next, '/hub/verify-phone?welcome=1');
    // The first sign-in has long passed. The server-owned pending marker still admits a retry.
    account.created_at = '2025-01-02T12:00:00Z';
    profileExists = false;
    assert.equal(await post({}), 503);
    assert.equal(account.app_metadata.signup_profile_details_completed, undefined);
    profileExists = true;
    failMetadataOnce = true;
    assert.equal(await post({}), 503);
    assert.equal(await post({ birthYear: '1991' }), 409);
    assert.deepEqual(Object.keys(responseBody.prior).sort(), [...profileColumns].sort());
    assert.deepEqual(Object.keys(responseBody).sort(), ['error', 'prior']);
    assert.equal(profile.birth_year, 1990, 'competing submit must respect the first saved values');
    assert.equal(await post({}), 200);
    assert.equal(profile.city, 'Toronto');
    assert.equal(profile.username, 'rivernorth');
    assert.equal(profile.state, null);
    assert.equal(profile.country, 'Canada');
    const final = writes.at(-1).patch;
    assert.equal(final.user_metadata.birth_month, 2);
    assert.equal(final.user_metadata.birth_year, 1990);
    assert.equal(final.user_metadata.birthday, undefined);
    assert.equal(final.app_metadata.signup_profile_details_completed, true);
    const priorWrites = writes.length;
    assert.equal(await post({}), 200);
    assert.equal(writes.length, priorWrites, 'completed retries do not rewrite a profile');
});

test('profile edits respect poker aliases that differ from the public username', async () => {
    const db = {
        rpc: async (name, { p_username }) => {
            assert.equal(p_username, 'DonkeyFish');
            // A pure username lookup would find no collision.
            assert.ok(['is_reserved_username', 'check_username_available'].includes(name));
            return { data: true, error: null };
        },
    };
    assert.equal(await signupAlias.signupAliasAvailable(db, 'DonkeyFish'), false);
    const editor = read('pages/hub/profile-edit.js');
    assert.match(editor, /\/rpc\/check_username_available/);
    assert.doesNotMatch(editor, /profiles\?username=ilike/);
    assert.match(editor, /usernameCheckRef\.current !== check/);
    const save = read('src/components/profile-edit/profileHandlers.js');
    assert.match(save, /handleChanged \? \{ username: handle, alias: handle \}/);
    assert.match(save, /handleChanged \? \{ poker_alias: handle \}/);
    assert.match(read('pages/api/auth/ensure-profile.js'), /fallbackReserved = new Set\(\[[^\]]*'donkeyfish'/);
});
