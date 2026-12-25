// NO REFERRAL CODE (Dan, 2026-12-25): "THEY GO STRAIGHT TO THE TUTORIAL, AND
// AFTER THE TUTORIAL IS WATCHED (OR SKIPPED) DO THEY GET THERE WELCOME OFFER
// ... WHEN THAT IS COMPLETED, OR SKIPPED, THEY SHOULD GET THIS 2ND POP UP".
// A player WITH a referral code sees the tutorial after they choose their offer.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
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
        require: (id) => (id.endsWith('firstStops.mjs') ? stops : id.endsWith('.module.css') ? { __esModule: true, default: styles } : require(id)),
    });
    return module.exports;
}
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
    const goHub = page.slice(page.indexOf('const goHub = useCallback'), page.indexOf('const adOfferResult'));
    assert.ok(goHub.indexOf('nextPath.startsWith(WELCOME_PAGE_PATH)') > 0);
    assert.ok(goHub.indexOf('nextPath.startsWith(WELCOME_PAGE_PATH)') < goHub.indexOf('emailOfferUnlocked?.playUrl'));
    assert.ok(goHub.indexOf('nextPath.startsWith(WELCOME_PAGE_PATH)') < goHub.indexOf('wheelPath) window'));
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
    assert.match(page, /<WelcomeAboardCard onClaim=\{\(\) => go\(claimDiamondsPath\(next\)\)\} onStop=\{goStop\} onSkip=\{leave\} onClose=\{leave\}/);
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
        ['pages/hub/index.js', /welcomeCardsDue\(authUser, window\.localStorage\) \? WELCOME_PAGE_PATH/],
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
    assert.match(app, /const isFirstRunScreen = router\.pathname === '\/hub\/welcome';\s*const hideGlobalChrome = isEmbedded \|\| isEmbedRoute \|\| isFirstRunScreen;/);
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
