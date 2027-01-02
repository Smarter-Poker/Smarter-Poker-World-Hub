// NO REFERRAL CODE (Dan, 2026-12-25): "THEY GO STRAIGHT TO THE TUTORIAL, AND
// AFTER THE TUTORIAL IS WATCHED (OR SKIPPED) DO THEY GET THERE WELCOME OFFER
// ... WHEN THAT IS COMPLETED, OR SKIPPED, THEY SHOULD GET THIS 2ND POP UP".
// A player WITH a referral code sees the tutorial after they choose their offer.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
import * as december from '../src/lib/decemberSignupChips.mjs';
import * as stops from '../src/lib/firstStops.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const renderer = require('react-test-renderer');
const ts = require('typescript');
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function load(path) {
    const compiled = ts.transpileModule(read(path), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } });
    const module = { exports: {} };
    const styles = new Proxy({}, { get: (_, key) => String(key) });
    vm.runInNewContext(compiled.outputText, {
        module, exports: module.exports,
        require: (id) => {
            if (id.endsWith('firstStops.mjs')) return stops;
            if (id.endsWith('.module.css')) return { __esModule: true, default: styles };
            if (id.endsWith('decemberSignupChips.mjs')) return december;
            if (id.endsWith('/PlainStopsCard')) return load('src/components/gates/PlainStopsCard.jsx');
            if (id.endsWith('/useCardArt')) return { useCardArtMissing: () => artMissing, useCardDialog: () => {} };
            return require(id);
        },
    });
    return module.exports;
}
let artMissing = false;
const press = (tree, id) => tree.root.find((node) => node.type === 'button' && node.props['data-welcome'] === id).props.onClick();

test('the three stops, their order, words and destinations are the artwork', () => {
    assert.deepEqual(stops.FIRST_STOPS.map((s) => [s.id, s.title, s.line, s.href]), [
        ['kings-club', 'Join Kings Club', 'Play Live Games And Tournaments In The Private Club Arena', '/hub/club-arena/?join=25450'],
        ['training', 'Play & Train For Free', '100+ Poker Training Games', '/hub/training'],
        ['poker-near-me', 'Poker Near Me', 'Find Tournaments, Cash Games And Venues Around The Country', '/hub/poker-near-me/lobby'],
    ]);
    assert.equal(stops.WELCOME_ABOARD_COPY.claim, 'Claim 500 Free Diamonds');
    assert.equal(stops.WELCOME_ABOARD_COPY.skip, 'Skip And Explore On My Own');
    assert.equal(stops.FIRST_STOP_COPY.skip, 'Skip And Explore On Your Own');
});

test('Claim goes to phone verification and comes back for the second card, verified or skipped', () => {
    const claim = new URL(stops.claimDiamondsPath(), 'https://smarter.poker');
    assert.equal(claim.pathname, '/hub/verify-phone');
    assert.equal(claim.searchParams.get('choice'), 'phone');
    assert.equal(claim.searchParams.get('next'), '/hub/welcome?step=first-stop');
    assert.equal(stops.welcomeStepFromQuery('first-stop'), 'first-stop');
    assert.equal(stops.welcomeStepFromQuery(['first-stop']), 'first-stop');
    assert.equal(stops.welcomeStepFromQuery(undefined), 'welcome');
    assert.equal(stops.welcomeStepFromQuery('anything-else'), 'welcome');
    const page = read('pages/hub/verify-phone.js');
    // The return to the second card outranks the wheel, the chips landing and the hub.
    const back = '/hub/welcome?step=first-stop';
    assert.equal(stops.stopAfterVerify({ nextPath: back, emailOffer: { playUrl: '/hub/club-arena/', adOffer: { offerType: 'chips25' } }, wheelPath: '/wheel', promoChips: 25 }), back);
    const goHub = page.slice(page.indexOf('const goHub = useCallback'), page.indexOf('const adOfferResult'));
    assert.match(goHub, /else if \(nextStop\) window\.location\.replace\(nextStop\);/);
    assert.match(page, /const nextStop = .*stopAfterVerify\(\{/s);
});

test('the Welcome Aboard card is the artwork with one real button over every drawn control', async () => {
    const { default: Card, WELCOME_ABOARD_ART } = load('src/components/gates/WelcomeAboardCard.jsx');
    assert.ok(existsSync(new URL(`../public${WELCOME_ABOARD_ART}`, import.meta.url)));
    const fired = [];
    let tree;
    await renderer.act(async () => {
        tree = renderer.create(React.createElement(Card, {
            onClaim: () => fired.push('claim'), onStop: (stop) => fired.push(stop.id), onSkip: () => fired.push('skip'), onClose: () => fired.push('close'),
        }));
    });
    const buttons = tree.root.findAllByType('button');
    assert.deepEqual(buttons.map((b) => b.props['data-welcome']), ['close', 'claim', 'kings-club', 'training', 'poker-near-me', 'skip']);
    for (const id of ['claim', 'kings-club', 'training', 'poker-near-me', 'skip', 'close']) press(tree, id);
    assert.deepEqual(fired, ['claim', 'kings-club', 'training', 'poker-near-me', 'skip', 'close']);
    // The shimmer is live on the gold button, and only there.
    assert.deepEqual(buttons.filter((b) => /shimmer/.test(b.props.className)).map((b) => b.props['data-welcome']), ['claim']);
    assert.equal(tree.root.findByType('img').props.src, WELCOME_ABOARD_ART);
    await renderer.act(async () => tree.unmount());
});

test('the Choose Your First Stop card has the three stops, Skip and X, and no claim', async () => {
    const { default: Card, FIRST_STOP_ART } = load('src/components/gates/ChooseFirstStopCard.jsx');
    assert.ok(existsSync(new URL(`../public${FIRST_STOP_ART}`, import.meta.url)));
    const fired = [];
    let tree;
    await renderer.act(async () => {
        tree = renderer.create(React.createElement(Card, { onStop: (stop) => fired.push(stop.href), onSkip: () => fired.push('skip'), onClose: () => fired.push('close') }));
    });
    assert.deepEqual(tree.root.findAllByType('button').map((b) => b.props['data-welcome']), ['close', 'kings-club', 'training', 'poker-near-me', 'skip']);
    for (const id of ['kings-club', 'training', 'poker-near-me', 'skip', 'close']) press(tree, id);
    assert.deepEqual(fired, ['/hub/club-arena/?join=25450', '/hub/training', '/hub/poker-near-me/lobby', 'skip', 'close']);
    await renderer.act(async () => tree.unmount());
});

test('the shimmer and the glow run in production and stop for reduced motion', () => {
    const css = read('src/components/gates/FirstStopCards.module.css');
    assert.match(css, /\.shimmer::after \{[^}]*linear-gradient\(115deg, transparent 20%, rgba\(255, 255, 255, 0\.3\) 48%, rgba\(247, 224, 139, 0\.38\) 52%, transparent 80%\)[^}]*animation: shimmerSweep 3\.2s ease-in-out infinite;[^}]*pointer-events: none;[^}]*will-change: transform;/);
    assert.match(css, /@keyframes shimmerSweep \{\s*0% \{ transform: translateX\(-150%\); \}[^}]*100% \{ transform: translateX\(150%\); \}/);
    assert.match(css, /animation: auraPulse 4s ease-in-out infinite;/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.shimmer::after, \.aura, \.rim \{ animation: none; \}/);
    // The owner's palette rule: no purple, pink or yellow text anywhere.
    assert.doesNotMatch(css, /purple|violet|magenta|pink|#(?:a855f7|8b5cf6|ec4899)/i);
});

test('the welcome page runs the opening, then the tutorial, then the card', () => {
    const page = read('pages/hub/welcome.js');
    assert.match(page, /useFirstSignInOpening\(\{ ready: router\.isReady, enabled: step === 'welcome', userId \}\)/);
    // The tutorial waits for the opening; the card waits for both.
    assert.match(page, /if \(!firstCard \|\| !userId \|\| !openingSettled \|\| tutorialDone\) return undefined;/);
    assert.match(page, /playTutorialOnce\(\{[\s\S]*?\}\)\.then\(\(\) => \{ if \(current\) setTutorialDone\(true\); \}\);/);
    assert.match(page, /const showWelcome = ready && step === 'welcome' && openingSettled && tutorialDone;/);
    assert.match(page, /<WelcomeAboardCard signedUpAt=\{user\?\.created_at\} onClaim=\{claim\} onStop=\{goStop\} onSkip=\{leave\} onClose=\{leave\}/);
});

test('one rule decides the first screen of a new player, for every door', () => {
    const screen = stops.newPlayerFirstScreen;
    assert.equal(screen(), '/hub/welcome');
    assert.equal(screen({ destination: '/hub' }), '/hub/welcome');
    assert.equal(screen({ destination: '/hub/training/academy?welcome=signup' }), '/hub/welcome');
    assert.equal(screen({ destination: '/hub/training/academy?welcome=signup', paidTraining: true }), '/hub/welcome?next=%2Fhub%2Ftraining%2Facademy%3Fwelcome%3Dsignup');
    assert.equal(screen({ destination: '/hub/series/1' }), '/hub/welcome?next=%2Fhub%2Fseries%2F1');
    assert.equal(screen({ referral: true, destination: '/hub/series/1' }), null);
    for (const invited of ['/hub/club-arena/invite/shark-club?ref=1', '/hub/club-arena/?join=25450', '/club-invite/abc', '/i/ZG9YGMZ', '/hub?ref=1001']) assert.equal(screen({ destination: invited }), null, invited);
    for (const kept of ['/commander/dashboard', '/auth/mfa', '/hub/verify-phone?next=%2Fhub']) assert.equal(screen({ destination: kept }), null, kept);
    // Never an open redirect, and never a loop back to these screens.
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/hub/welcome?next=x', '/auth/login']) assert.equal(stops.welcomeNextFromQuery(bad), null, bad);
    assert.equal(stops.claimDiamondsPath('/hub/help'), `/hub/verify-phone?choice=phone&next=${encodeURIComponent('/hub/welcome?step=first-stop&next=%2Fhub%2Fhelp')}`);
    // A plain Club Arena address is where they were headed, not a referral.
    assert.equal(stops.playerHasReferral({ metadata: { club_join_path: '/hub/club-arena/' } }), false);
    assert.equal(stops.playerHasReferral({ metadata: { club_join_path: '/hub/club-arena/invite/x?ref=1' } }), true);
    assert.equal(stops.playerHasReferral({ metadata: { referral_player_number: '1001' } }), true);
    for (const [door, use] of [
        ['pages/auth/signup.js', /newPlayerFirstScreen\(\{/],
        ['pages/auth/callback.js', /\? newPlayerFirstScreen\(\{/],
        ['src/lib/seo/googleOneTapPostAuth.js', /\? newPlayerFirstScreen\(\{/],
        ['pages/hub/index.js', /await hubFirstScreen\(\{\s*user: authUser,/],
    ]) assert.match(read(door), use, door);
    assert.equal(read('pages/auth/signup.js').match(/: firstScreenAfterSignup\(next, clubNext, (?:authData|data)\?\.user\?\.user_metadata\)\);/g)?.length, 2);
});

test('the World Hub sends only a new, unreferred account that has not seen the cards', () => {
    const map = new Map();
    const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
    const user = { id: 'u1', created_at: '2026-12-26T00:00:00Z', user_metadata: {}, app_metadata: {} };
    assert.equal(stops.welcomeCardsDue(user, storage), true);
    assert.equal(stops.welcomeCardsDue({ ...user, created_at: '2026-11-01T00:00:00Z' }, storage), false);
    assert.equal(stops.welcomeCardsDue({ ...user, app_metadata: { signup_referral: { code: 'X' } } }, storage), false);
    stops.recordWelcomeCards('u1', storage);
    assert.equal(stops.welcomeCardsDue(user, storage), false);
    assert.equal(stops.welcomeCardsDue(null, storage), false);
});

test('a referral code added at Step 2 of a Google or Facebook signup moves the player to the offer', async () => {
    const { referralDestination } = await import('../src/lib/signupReferralAccount.mjs');
    const offer = (path) => new URL(path, 'https://smarter.poker');
    const player = offer(referralDestination('/hub/welcome?next=%2Fhub%2Fhelp', { kind: 'player', playerNumber: 1001 }));
    assert.equal(player.pathname, '/hub/verify-phone');
    assert.equal(player.searchParams.get('welcome'), '1');
    assert.equal(player.searchParams.get('next'), '/hub/help');
    const club = offer(referralDestination('/hub/welcome', { kind: 'club', joinPath: '/hub/club-arena/invite/x?ref=1' }));
    assert.equal(club.searchParams.get('next'), '/hub/club-arena/invite/x?ref=1');
    assert.equal(referralDestination('/hub/welcome', null), '/hub/welcome');
});

test('the welcome page is a full-screen takeover: no header, dock, footer, banner or prompt', () => {
    const app = read('pages/_app.js');
    assert.match(app, /const isFirstRunScreen = router\.pathname === '\/hub\/welcome' \|\| router\.pathname === '\/hub\/take-a-seat';\s*const hideGlobalChrome = isEmbedded \|\| isEmbedRoute \|\| isFirstRunScreen;/);
    assert.match(app, /!isFirstRunScreen && bottomNavConfig/);
    assert.match(app, /\{!isFirstRunScreen && hubPageNeedsHeader && <UniversalHeader \/>\}/);
    for (const prompt of ['Notification Prompt', 'Proactive Help']) assert.match(app, new RegExp(`!isFirstRunScreen[^\\n]*\\(\\s*<HubErrorBoundary name="${prompt}"`), prompt);
    assert.match(app, /!isFirstRunScreen[^\n]*\(\s*<>\{automaticPlayerWrites && <PWAInstallPrompt/);
});

test('the browser proof of these screens runs on every change that can reach a page', () => {
    assert.match(read('.github/workflows/global-footer-e2e.yml'), /npx playwright test e2e\/041-first-sign-in-flow\.spec\.ts --project=chromium --no-deps/);
});

const tutorial = () => {
    const observers = [];
    class MutationObserver { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} disconnect() { this.off = true; } }
    const source = read('src/tutorials/whenTutorialEnds.mjs').replace(/^export /gm, '');
    const api = vm.runInNewContext(`${source}; ({ whenTutorialEnds, playTutorialOnce })`, { MutationObserver, Promise, setTimeout, clearTimeout });
    return { ...api, observers };
};

test('the tutorial watcher resolves when the tutorial closes, and at once when none is open', async () => {
    const { whenTutorialEnds, observers } = tutorial();
    await whenTutorialEnds({ querySelector: () => null }, null);
    const host = { dataset: { tutorialOpen: 'true' }, isConnected: true };
    let ended = false;
    const waiting = whenTutorialEnds({ querySelector: () => host, body: {} }, null).then(() => { ended = true; });
    await Promise.resolve();
    assert.equal(ended, false);
    delete host.dataset.tutorialOpen;
    observers[0].fn();
    await waiting;
    assert.equal(ended, true);
    assert.equal(observers[0].off, true);
});

test('a tutorial that is off, broken or hangs never holds the card back; a hidden tab waits', async () => {
    const { playTutorialOnce } = tutorial();
    const doc = { hidden: false, querySelector: () => null };
    await playTutorialOnce({ start: async () => false, doc });
    await playTutorialOnce({ start: () => { throw new Error('no host'); }, doc });
    await playTutorialOnce({ start: () => new Promise(() => {}), doc, limitMs: 20 });
    let look;
    let started = false;
    let done = false;
    const tab = { hidden: true, querySelector: () => null, addEventListener: (_, fn) => { look = fn; } };
    const waiting = playTutorialOnce({ start: async () => { started = true; return false; }, doc: tab }).then(() => { done = true; });
    await new Promise((resolve) => { setTimeout(resolve, 10); });
    assert.deepEqual([started, done], [false, false]);
    tab.hidden = false;
    look();
    await waiting;
    assert.deepEqual([started, done], [true, true]);
});

test('the cards are shown once per account, and this player never gets the referral offer from the Hub', async () => {
    const memory = () => { const kept = new Map(); return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }; };
    const user = { id: 'u1', created_at: '2026-12-26T00:00:00Z', app_metadata: {}, user_metadata: {} };
    const ask = (over) => stops.hubFirstScreen({ user, storage: memory(), readSteps: async () => [], ...over });
    assert.equal(await ask({}), '/hub/welcome');
    // The account answers for every other device.
    const storage = memory();
    assert.equal(await ask({ storage, readSteps: async () => ['opening', 'welcome_card'] }), null);
    // ...and the device then remembers, without asking again.
    assert.equal(await ask({ storage, readSteps: async () => assert.fail('asked twice') }), null);
    // Not readable: the player still gets their welcome.
    assert.equal(await ask({ readSteps: async () => null }), '/hub/welcome');
    // Left during the tutorial, before any card: still owed the card.
    assert.equal(await ask({ readSteps: async () => ['opening', 'tutorial'] }), '/hub/welcome');
    const offer = '/hub/verify-phone?welcome=1';
    assert.equal(await ask({ user: { ...user, app_metadata: { signup_referral: { code: 'X' } } } }), offer);
    assert.equal(await ask({ user: { ...user, created_at: '2026-11-01T00:00:00Z' } }), offer);
});

test('the account record: only known steps, a session is required, a slow or failed read is "unknown"', async () => {
    const { WELCOME_STEPS, readWelcomeSteps, recordWelcomeStep } = await import('../src/lib/welcomeProgress.mjs');
    const sent = [];
    const fetchImpl = async (url, init) => { sent.push([url, init.method || 'GET', init.body, init.keepalive]); return { ok: true, json: async () => ({ steps: ['opening'] }) }; };
    recordWelcomeStep('claim', { token: 't', fetchImpl });
    recordWelcomeStep('claim', { token: null, fetchImpl });
    recordWelcomeStep('balance', { token: 't', fetchImpl });
    assert.deepEqual(sent, [['/api/hub/welcome-progress', 'POST', '{"step":"claim"}', true]]);
    assert.deepEqual(await readWelcomeSteps({ token: 't', fetchImpl }), ['opening']);
    assert.equal(await readWelcomeSteps({ token: 't', fetchImpl: async () => ({ ok: false }) }), null);
    assert.equal(await readWelcomeSteps({ token: 't', limitMs: 5, fetchImpl: () => new Promise(() => {}) }), null);
    assert.doesNotThrow(() => recordWelcomeStep('claim', { token: 't', fetchImpl: () => { throw new Error('offline'); } }));
    // The database accepts exactly this list.
    const table = read('supabase/migrations/20261225220717_welcome_flow_steps.sql');
    assert.deepEqual([...table.match(/step IN \(([^)]*)\)/)[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]), [...WELCOME_STEPS]);
    // Every choice a card offers has a step of its own.
    for (const stop of stops.FIRST_STOPS) assert.ok(WELCOME_STEPS.includes(stop.id.replace(/-/g, '_')), stop.id);
    const api = read('pages/api/hub/welcome-progress.js');
    assert.match(api, /user_id: session\.user\.id, step/, 'the account is the session, never the request');
    assert.doesNotMatch(api, /req\.(?:body|query)\??\.user/);
});

test('a card never depends on its picture: the words exist without it, and the reward line is true', () => {
    for (const name of ['WelcomeAboardCard', 'ChooseFirstStopCard']) {
        const card = read(`src/components/gates/${name}.jsx`);
        assert.match(card, /const plain = useCardArtMissing\([A-Z_]+\);/);
        assert.match(card, /<PlainStopsCard testId=/);
    }
    const welcome = read('src/components/gates/WelcomeAboardCard.jsx');
    assert.match(welcome, /isDecemberSignup\(signedUpAt\) \? words\.claimNoteDecember : words\.claimNote/);
    assert.match(stops.WELCOME_ABOARD_COPY.claimNoteDecember, /25 Free Chips When You Verify Your Phone/);
    assert.match(stops.WELCOME_ABOARD_COPY.claimNote, /When You Verify Your Phone/);
    assert.doesNotMatch(JSON.stringify(stops.WELCOME_ABOARD_COPY), /instant/i);
    const page = read('pages/hub/welcome.js');
    assert.match(page, /rel="preload" as="image"/);
    assert.match(page, /signedUpAt=\{user\?\.created_at\}/);
});

test('the published screens are checked every four hours without a new schedule or a real account', () => {
    const flow = read('.github/workflows/hub-live-check.yml');
    assert.equal(flow.match(/- cron:/g).length, 1);
    const job = flow.slice(flow.indexOf('\n  first-sign-in:'));
    assert.match(job, /playwright\.first-sign-in-live\.config\.ts/);
    assert.match(job, /--label first-sign-in-live/);
    assert.doesNotMatch(job, /SUPABASE_SERVICE_ROLE_KEY|secrets\./, 'it needs no credential');
    assert.match(read('playwright.first-sign-in-live.config.ts'), /baseURL: 'https:\/\/smarter\.poker'/);
});

test('without the art both cards draw the same buttons, in the same order, with their words', async () => {
    artMissing = true;
    try {
        for (const [path, ids, props] of [
            ['src/components/gates/WelcomeAboardCard.jsx', ['close', 'claim', 'kings-club', 'training', 'poker-near-me', 'skip'], { signedUpAt: '2026-12-26T00:00:00Z' }],
            ['src/components/gates/ChooseFirstStopCard.jsx', ['close', 'kings-club', 'training', 'poker-near-me', 'skip'], {}],
        ]) {
            const fired = [];
            let tree;
            await renderer.act(async () => {
                tree = renderer.create(React.createElement(load(path).default, { ...props,
                    onClaim: () => fired.push('claim'), onStop: (stop) => fired.push(stop.id), onSkip: () => fired.push('skip'), onClose: () => fired.push('close') }));
            });
            assert.deepEqual(tree.root.findAllByType('button').map((b) => b.props['data-welcome']), ids);
            for (const id of ids) press(tree, id);
            assert.deepEqual(fired, ids);
            assert.equal(tree.root.findAllByType('img').length, 0);
            if (props.signedUpAt) assert.match(JSON.stringify(tree.toJSON()), /25 Free Chips When You Verify Your Phone/);
            await renderer.act(async () => tree.unmount());
        }
    } finally { artMissing = false; }
});

test('the World Hub marks the welcome as shown only when it sends the player there', () => {
    const hub = read('pages/hub/index.js');
    const check = hub.slice(hub.indexOf('const checkPhoneWelcome'), hub.indexOf('void checkPhoneWelcome()'));
    const marks = [...check.matchAll(/setItem\('phone_prompt_shown'/g)];
    assert.equal(marks.length, 1);
    const mark = marks[0].index;
    assert.ok(check.lastIndexOf('await ') < mark, 'nothing is awaited between the mark and the move');
    assert.ok(check.indexOf('if (cancelled || request !== generation) return;', check.indexOf('hubFirstScreen(')) < mark);
    assert.ok(mark < check.indexOf('router.replace(firstScreen)'));
});
