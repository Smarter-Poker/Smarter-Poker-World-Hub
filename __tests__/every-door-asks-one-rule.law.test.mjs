// EVERY DOOR ASKS ONE RULE (CLAUDE.md 10.73). On 2026-12-25 the opening, the
// referral and the lane were each right on the email form and wrong on a door
// that decided for itself: Google One Tap, the Reddit page, a second sign-in, a
// password sign-in to Club Arena, a promo code carried through Google.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isBonusClaimPath, newPlayerFirstScreen, prepareSignInFirstScreen } from '../src/lib/firstStops.mjs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import * as firstStops from '../src/lib/firstStops.mjs';
import { renderStartSignupDocument } from '../src/lib/redditStart/document.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
// The real One Tap code; only its analytics and the club-link store are stand-ins.
const ts = createRequire(import.meta.url)('typescript');
function loadOneTap() {
    const { outputText } = ts.transpileModule(read('src/lib/seo/googleOneTapPostAuth.js'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    const exports = {};
    vm.runInNewContext(outputText, {
        exports, window: globalThis.window, fetch: (...args) => globalThis.fetch(...args), URLSearchParams, URL,
        require: (name) => {
            if (name.endsWith('/firstStops.mjs')) return firstStops;
            if (name.endsWith('/pendingSignupCodes.mjs')) return { PENDING_PROMO_KEY: 'promo', PENDING_REFERRAL_KEY: 'referral', redeemPendingSignupCodes: async () => null };
            if (name.endsWith('/completeRegistration')) return { isFreshSignup: () => true, reportSignupConversion: async () => null };
            if (name.endsWith('/clubInvite')) return { readPendingInvite: () => null };
            return {};
        },
    });
    return exports;
}
const store = (seed = {}) => ({ getItem: (key) => seed[key] ?? null, setItem: (key, value) => { seed[key] = value; }, removeItem: (key) => { delete seed[key]; } });
const player = (extra = {}) => ({ id: 'p1', created_at: '2026-12-25T18:00:00Z', app_metadata: {}, user_metadata: {}, ...extra });
const ask = async (user, destination, steps = [], seed = {}) => (await prepareSignInFirstScreen({ user, storage: store(seed), readSteps: async () => steps }))(destination);

test('a player who comes back before the cards gets the cards, not the referral offer', async () => {
    assert.equal(await ask(player(), '/hub'), '/hub/welcome');
    assert.equal(await ask(player(), '/hub/club-arena/'), '/hub/welcome?next=%2Fhub%2Fclub-arena%2F');
    assert.equal(await ask(player(), '/hub/club-arena/', ['welcome_card']), '/hub/club-arena/', 'once per account');
    assert.equal(await ask(player({ user_metadata: { referral_player_number: '7' } }), '/hub/club-arena/'), '/hub/verify-phone?welcome=1&next=%2Fhub%2Fclub-arena%2F');
    assert.equal(await ask(player({ created_at: '2026-11-01T00:00:00Z' }), '/hub'), '/hub/verify-phone?welcome=1');
    const invite = '/hub/club-arena/invite/shark?ref=1';
    assert.equal(await ask(player(), invite), `/hub/verify-phone?welcome=1&next=${encodeURIComponent(invite)}`);
    for (const outside of ['//evil.example', 'https://evil.example/']) assert.doesNotMatch(await ask(player(), outside, []), /evil/);
});

test('nothing stands between a Reddit player and the page that pays the bonus', async () => {
    const claim = '/start/signup?claim=1';
    assert.equal(isBonusClaimPath(claim), true);
    assert.equal(isBonusClaimPath('/started'), false);
    assert.equal(newPlayerFirstScreen({ destination: claim }), null);
    assert.equal(await ask(player(), claim), claim);
    const boot = read('public/start/boot.mjs');
    assert.match(boot, /const opening = playFirstOpening\([\s\S]{0,400}await opening;\s*renderBonusConfirmation/);
    assert.match(boot, /playFirstOpening\(existingSession\.user\?\.id, \{ honorSignInFlag: true \}\)\s*\.then\(\(\) => paid\)/);
    assert.match(renderStartSignupDocument({ claiming: true }), /<body class="browser page-signup opening">/);
    assert.match(renderStartSignupDocument({}), /<body class="browser page-signup">/);
    assert.match(read('src/lib/redditStart/edge.mjs'), /claiming: request\.nextUrl\.searchParams\?\.get\('claim'\) === '1',/);
    // Same length and film as the opening every other door plays.
    assert.match(read('public/start/lib/opening.mjs'), /LENGTH_MS = 3200;/);
    assert.match(read('src/world/components/CinematicIntro.tsx'), /const durationMs = 3200;/);
    assert.match(read('pages/api/reddit/claim-welcome-bonus.js'), /bonus\?\.granted[\s\S]{0,200}phone_prompt_dismissed_at/);
});

test('Google One Tap asks the server who referred the player', async () => {
    const realFetch = globalThis.fetch, realWindow = globalThis.window;
    const asked = [];
    let referral = { code: 'FRIEND88', kind: 'arena' };
    try {
        globalThis.window = { localStorage: store(), sessionStorage: store() };
        globalThis.fetch = async (url, options = {}) => {
            const body = options.body ? JSON.parse(options.body) : {};
            asked.push([String(url), body.action]);
            return new Response(JSON.stringify({ success: true, referral }), { status: 200 });
        };
        const { runGoogleOneTapPostAuth } = loadOneTap();
        const run = () => runGoogleOneTapPostAuth({
            user: { id: 'p1', created_at: new Date().toISOString(), last_sign_in_at: new Date().toISOString(), app_metadata: { provider: 'google' }, user_metadata: {} },
            accessToken: 't', returnPath: '/hub/training', ensureSucceeded: true, needsPhoneVerify: true, dismissedPhone: false,
            buildRedirectUrl: (path) => `/hub/verify-phone?welcome=1&next=${encodeURIComponent(path)}`, buildNextPath: (path) => path,
        });
        const referred = new URL((await run()).targetUrl, 'https://smarter.poker');
        assert.equal(referred.pathname, '/auth/signup');
        assert.equal(referred.searchParams.get('signup_referral'), 'FRIEND88');
        assert.deepEqual(asked.filter(([url]) => url.endsWith('/signup-details')).map(([, action]) => action), ['referral', 'begin']);
        referral = null;
        asked.length = 0;
        assert.equal((await run()).targetUrl, '/hub/welcome?next=%2Fhub%2Ftraining');
        assert.ok(!asked.some(([, action]) => action === 'begin'), 'a player nobody referred never starts Step 2 from here');
    } finally {
        globalThis.fetch = realFetch;
        if (realWindow === undefined) delete globalThis.window; else globalThis.window = realWindow;
    }
});

test('Step 2 plays the opening before it draws, and a referral mismatch is not a dead end', () => {
    const signup = read('pages/auth/signup.js');
    assert.match(signup, /await playFirstSignInOpening\(account\.id, \{ honorSignInFlag: true \}\);\s*if \(!current\) return;\s*setSocialUserId\(account\.id\);\s*setHandingOff\(false\);/);
    assert.match(signup, /if \(started\.status === 409\) started = await begin\(null\);/);
});

test('a slow profile never costs a new player the opening and the offer', () => {
    const callback = read('pages/auth/callback.js');
    assert.equal(callback.match(/newPlayerNeedsPhone = isBrandNewAccount\(user\) && !user\.user_metadata\?\.phone_prompt_dismissed_at;/g)?.length, 2);
});

test('the sign-in page is given the address as it is now, not as it was on the first render', () => {
    const auth = read('src/lib/authUtils.js');
    assert.match(auth, /returnTo\.current = redirectPath \|\| router\.asPath;/);
    assert.match(auth, /encodeURIComponent\(returnTo\.current\)/);
});

test('the Hub decides the move before anything of its own can start, and always takes the flag down', () => {
    const hub = read('pages/hub/index.js');
    assert.match(hub, /setRedirectingToWelcome\(willAsk\);\s*setPhonePromptEligible\(eligible\);/);
    assert.match(hub, /if \(!cancelled && request === generation\) setRedirectingToWelcome\(false\);/);
    // Sent once: a check that runs while the next page loads changes nothing.
    assert.match(hub, /const checkPhoneWelcome = async \(\) => \{\s*if \(sentToFirstScreen\.current\) return;/);
    assert.match(hub, /sentToFirstScreen\.current = true;\s*Promise\.resolve\(router\.replace\(firstScreen\)\)/);
});

test('a live check that hangs fails, because a cancelled job raises no alert', () => {
    const jobs = read('.github/workflows/hub-live-check.yml').split(/\n  (?=[a-z-]+:\n    name:)/).slice(1);
    assert.equal(jobs.length, 6);
    for (const job of jobs) {
        const limit = Number(job.match(/^ {4}timeout-minutes: (\d+)/m)[1]);
        const step = Number(job.match(/^ {8}timeout-minutes: (\d+)\n {8}run: (?:npx playwright test|node scripts\/(?:ci|qualification)\/[\w-]+\.mjs)/m)?.[1]);
        assert.ok(step > 0 && step <= limit - 5, 'the checking step ends with time left to raise the alert');
    }
});
