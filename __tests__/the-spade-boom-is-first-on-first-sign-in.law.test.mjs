// THE SPADE BOOM IS FIRST (Dan, 2026-12-25, BINDING; CLAUDE.md 10.73).
// "the first thing any player see's when they sign in for the first time is the
// smarter poker 'spade boom animation' ... BEFORE ANYTHING ELSE APPEARS."
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
import * as opening from '../src/lib/firstSignInOpening.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const renderer = require('react-test-renderer');
const ts = require('typescript');

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const store = (seed = {}) => {
    const map = new Map(Object.entries(seed));
    return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map };
};
const USER = '11111111-2222-4333-8444-555555555555';

test('the opening is due for an account that has never been shown it', () => {
    assert.equal(opening.firstSignInOpeningDue({ userId: USER, local: store(), session: store() }), true);
    assert.equal(opening.firstSignInOpeningDue({ userId: '', local: store(), session: store() }), false);
    assert.equal(opening.firstSignInOpeningDue({ userId: null }), false);
});

test('one record of it is enough: the account marker, the sign-in flag, or an opening moments ago in this document', () => {
    const marked = store({ [opening.firstOpeningMarkerKey(USER)]: '1' });
    assert.equal(opening.firstSignInOpeningDue({ userId: USER, local: marked, session: store() }), false);
    const flagged = store({ [opening.SIGN_IN_OPENING_FLAG]: 'true' });
    assert.equal(opening.firstSignInOpeningDue({ userId: USER, local: store(), session: flagged }), false);
    const now = 1_800_000_000_000;
    assert.equal(opening.firstSignInOpeningDue({ userId: USER, local: store(), session: store(), now, lastOpeningAt: now - 5_000 }), false);
    assert.equal(opening.firstSignInOpeningDue({ userId: USER, local: store(), session: store(), now, lastOpeningAt: now - opening.SAME_DOCUMENT_OPENING_MS }), true);
    assert.equal(opening.firstSignInOpeningDue({ userId: USER, local: store(), session: store(), now, lastOpeningAt: now + 60_000 }), true);
});

test('an email signup is never hidden by a stale sign-in flag, and another account never borrows a marker', () => {
    const flagged = store({ [opening.SIGN_IN_OPENING_FLAG]: 'true' });
    assert.equal(opening.firstSignInOpeningDue({ userId: USER, local: store(), session: flagged, honorSignInFlag: false }), true);
    const other = store({ [opening.firstOpeningMarkerKey('someone-else')]: '1' });
    assert.equal(opening.firstSignInOpeningDue({ userId: USER, local: other, session: store() }), true);
});

test('recording it writes both records, and broken storage never throws', () => {
    const local = store(), session = store();
    opening.recordFirstSignInOpening({ userId: USER, local, session });
    assert.equal(local.getItem(opening.firstOpeningMarkerKey(USER)), '1');
    assert.equal(session.getItem(opening.SIGN_IN_OPENING_FLAG), 'true');
    assert.equal(opening.firstSignInOpeningDue({ userId: USER, local, session: store() }), false);
    const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    assert.doesNotThrow(() => opening.recordFirstSignInOpening({ userId: USER, local: broken, session: broken }));
    assert.equal(opening.firstSignInOpeningDue({ userId: USER, local: broken, session: broken }), true);
});

function mountGate(t, { local = store(), session = store(), lastOpeningAt = 0 } = {}) {
    // Node has no window. One test may mount several gates, so the cleanup
    // always removes it; it never restores an earlier fake.
    globalThis.window = { localStorage: local, sessionStorage: session };
    t.after(() => { delete globalThis.window; });
    let finishOpening = null;
    const Boom = ({ onComplete }) => { finishOpening = onComplete; return React.createElement('boom'); };
    const source = read('../src/world/components/FirstSignInOpening.tsx');
    const compiled = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } });
    const module = { exports: {} };
    const imports = {
        './CinematicIntro': { CinematicIntro: Boom, OPENING_Z_INDEX: 2147483000, lastOpeningFinishedAt: () => lastOpeningAt },
        '../../lib/firstSignInOpening.mjs': opening,
    };
    vm.runInNewContext(compiled.outputText, { window: globalThis.window, require: (id) => imports[id] || require(id), module, exports: module.exports });
    const { useFirstSignInOpening } = module.exports;
    // The page under the gate: a loading state while checking, then the gift.
    const seen = [];
    function Page(props) {
        const { openingSettled, OpeningComponent } = useFirstSignInOpening({ ready: true, ...props });
        const checking = !props.userId || props.profileChecked === false || !openingSettled;
        return React.createElement(React.Fragment, null, OpeningComponent, React.createElement(checking ? 'loading' : 'gift'));
    }
    let tree;
    const paint = () => { const json = tree.toJSON(); const list = (Array.isArray(json) ? json : [json]).map((node) => (node.props?.['data-testid'] === 'first-sign-in-cover' ? 'cover' : node.type)); seen.push(list.join('+')); return list; };
    t.after(async () => { await renderer.act(async () => tree?.unmount()); });
    return {
        local, session, seen,
        async render(props) {
            await renderer.act(async () => { if (tree) tree.update(React.createElement(Page, props)); else tree = renderer.create(React.createElement(Page, props)); });
            return paint();
        },
        async boomEnds() { await renderer.act(async () => finishOpening()); return paint(); },
    };
}

test('on a welcome visit the gift is never painted before the opening: loading, then boom, then gift', async (t) => {
    const gate = mountGate(t);
    assert.deepEqual(await gate.render({ ready: false, enabled: false, userId: null }), ['cover', 'loading']);
    assert.deepEqual(await gate.render({ enabled: true, userId: null }), ['cover', 'loading']);
    assert.deepEqual(await gate.render({ enabled: true, userId: USER }), ['boom', 'loading']);
    assert.deepEqual(await gate.boomEnds(), ['gift']);
    assert.deepEqual(gate.seen, ['cover+loading', 'cover+loading', 'boom+loading', 'gift']);
    assert.equal(gate.local.getItem(opening.firstOpeningMarkerKey(USER)), '1');
    assert.equal(gate.session.getItem(opening.SIGN_IN_OPENING_FLAG), 'true');
});

test('a static page learns welcome=1 after its first render: the gate still decides before the gift', async (t) => {
    const gate = mountGate(t);
    // First render: the address is not read yet, and the account and profile are
    // already known. Without `ready` this painted the offer for 27 ms (2026-12-25).
    assert.ok((await gate.render({ ready: false, enabled: false, userId: USER, profileChecked: true })).includes('cover'));
    assert.ok(!gate.seen.at(-1).includes('gift'));
    assert.deepEqual(await gate.render({ enabled: true, userId: USER, profileChecked: false }), ['boom', 'loading']);
    // The profile read lands while the opening is still playing: still no gift.
    assert.deepEqual(await gate.render({ enabled: true, userId: USER, profileChecked: true }), ['boom', 'loading']);
    assert.deepEqual(await gate.boomEnds(), ['gift']);
    assert.ok(!gate.seen.slice(0, -1).some((paint) => paint.includes('gift')));
});

test('it plays once: signup, the sign-in button or the World Hub already showed it', async (t) => {
    const afterSignup = mountGate(t, { local: store({ [opening.firstOpeningMarkerKey(USER)]: '1' }) });
    assert.deepEqual(await afterSignup.render({ enabled: true, userId: USER }), ['gift']);
    const afterButton = mountGate(t, { session: store({ [opening.SIGN_IN_OPENING_FLAG]: 'true' }) });
    assert.deepEqual(await afterButton.render({ enabled: true, userId: USER }), ['gift']);
    assert.equal(afterButton.local.getItem(opening.firstOpeningMarkerKey(USER)), '1');
    const afterHub = mountGate(t, { lastOpeningAt: Date.now() - 2_000 });
    assert.deepEqual(await afterHub.render({ enabled: true, userId: USER }), ['gift']);
});

test('an ordinary visit to the page (no welcome) is not held and plays nothing', async (t) => {
    const gate = mountGate(t);
    assert.deepEqual(await gate.render({ enabled: false, userId: USER }), ['gift']);
    assert.equal(gate.local.getItem(opening.firstOpeningMarkerKey(USER)), null);
});

test('the welcome gift page holds everything behind the gate', () => {
    const page = read('../pages/hub/verify-phone.js');
    assert.match(page, /useFirstSignInOpening\(\{\s*ready: router\.isReady,\s*enabled: isWelcome,\s*userId: user\?\.id \|\| null,\s*\}\)/);
    assert.match(page, /const checking = authChecking \|\| !user\?\.id \|\| !profileChecked \|\| !openingSettled;/);
    assert.match(page, /<>\s*\{OpeningComponent\}/);
    // The gift is drawn only when the page is no longer checking.
    assert.match(page, /stage === 'choose' && !checking && !alreadyVerified \? \(\s*<VerifyWelcomeChoice/);
    // One owner: the page plays no opening of its own and clears no opening record.
    assert.doesNotMatch(page, /CinematicIntro/);
    assert.doesNotMatch(page, /removeItem\('signin_opening_played'\)/);
});

test('signup plays the opening before every first screen it can show', () => {
    const page = read('../pages/auth/signup.js');
    assert.match(page, /if \(browserFirstSignInOpeningDue\(userId, \{ honorSignInFlag \}\)\) await beginOpening\(\);\s*browserRecordFirstSignInOpening\(userId\);/);
    // Email signup, auto-confirmed and by six-digit code: started at sign-in, awaited before the first screen.
    assert.match(page, /const session = authData\.session;[\s\S]{0,200}const firstOpening = playFirstSignInOpening\(authData\?\.user\?\.id\);/);
    assert.match(page, /console\.log\('Email verified:', data\);[\s\S]{0,200}const firstOpening = playFirstSignInOpening\(data\?\.user\?\.id\);/);
    assert.equal(page.match(/await firstOpening;\s*setSignupClubPath\(next\);\s*setStep\('success'\);/g)?.length, 2);
    // Google and Facebook signup: both completion paths ask before a card or a redirect.
    assert.match(page, /if \(enrollment\.completed\) \{[\s\S]{0,260}await playFirstSignInOpening\(account\.id, \{ honorSignInFlag: true \}\);/);
    assert.match(page, /await playFirstSignInOpening\(socialUserId, \{ honorSignInFlag: true \}\);\s*if \(clubReferral\) \{\s*setClubCompletion\(/);
    // Every club welcome card and every hand-off to the gift comes after an opening call in its function.
    const firstScreens = [...page.matchAll(/setClubCompletion\(\{|setClubCompletion\(buildClubVerifyCompletion|: firstScreenAfterSignup\(next, clubNext/g)];
    assert.ok(firstScreens.length >= 6, `expected the known first screens, found ${firstScreens.length}`);
    for (const screen of firstScreens) {
        const before = page.slice(0, screen.index);
        const call = Math.max(before.lastIndexOf('await firstOpening;'), before.lastIndexOf('await playFirstSignInOpening('));
        const boundary = Math.max(before.lastIndexOf('\n  const handle'), before.lastIndexOf('\n  useEffect('));
        assert.ok(call > boundary, `a first screen at offset ${screen.index} is shown with no opening before it`);
    }
    assert.doesNotMatch(page, /removeItem\('signin_opening_played'\)/);
});

test('the opening and its cover are above the site header, and signup draws nothing of its own once signed in', () => {
    const intro = read('../src/world/components/CinematicIntro.tsx');
    const z = Number(intro.match(/export const OPENING_Z_INDEX = (\d+);/)?.[1]);
    const layers = [...read('../src/components/ui/UniversalHeader.js').matchAll(/z-index: (\d+);/g)].map((match) => Number(match[1]));
    assert.ok(layers.length > 0 && layers.every((layer) => z > layer));
    assert.match(intro, /zIndex: OPENING_Z_INDEX,/);
    const signup = read('../pages/auth/signup.js');
    assert.match(signup, /setHandingOff\(true\);\s*if \(browserFirstSignInOpeningDue/);
    assert.match(signup, /if \(\(handingOff \|\| findingAccount\) && !clubCompletion && !socialCompletion\) \{\s*return \(/);
    assert.equal(signup.match(/setHandingOff\(false\);/g)?.length, 4, 'every failed signup brings the form back, and Step 2 opens after the opening');
});

test('every opening that finishes stamps the document clock the gate reads', () => {
    const intro = read('../src/world/components/CinematicIntro.tsx');
    assert.match(intro, /export const lastOpeningFinishedAt = \(\) => openingFinishedAt;/);
    assert.match(intro, /done = true;\s*openingFinishedAt = Date\.now\(\);/);
    assert.match(intro, /if \(reduced\(\)\) \{\s*openingFinishedAt = Date\.now\(\);\s*complete\.current\(\);/);
});

test('the Hub consumes a login gesture without losing its proof before a welcome remount', async (t) => {
    const local = store(), session = store({ just_authenticated: 'true', signin_opening_played: 'true' });
    globalThis.window = { localStorage: local, sessionStorage: session };
    t.after(() => { delete globalThis.window; });
    const hub = read('../src/world/WorldHub.tsx');
    const gate = hub.slice(hub.indexOf('const [shouldShowCinematic]'), hub.indexOf('// Return burst'));
    const sentToFirstScreen = { current: false };
    const renderHub = () => {
        const { useState, useLayoutEffect } = React;
        const useCinematicIntro = enabled => ({ introComplete: !enabled });
        return vm.runInNewContext('(() => { ' + gate + ';return shouldShowCinematic; })()', {
            ...opening, window, sessionStorage: session, getAuthUserId: () => USER, sentToFirstScreen,
            useState, useLayoutEffect, useCinematicIntro,
        }) ? React.createElement('boom') : null;
    };
    for (let i = 0; i < 2; i++) {
        let tree;
        await renderer.act(async () => { tree = renderer.create(React.createElement(renderHub)); });
        assert.equal(tree.toJSON(), null);
        await renderer.act(async () => tree.unmount());
    }
    assert.equal(session.getItem('just_authenticated'), null);
    assert.equal(session.getItem(opening.SIGN_IN_OPENING_FLAG), null);
    session.setItem('just_authenticated', 'true');
    sentToFirstScreen.current = true;
    let late;
    await renderer.act(async () => { late = renderer.create(React.createElement(renderHub)); });
    assert.equal(late.toJSON(), null, 'a late Hub mount cannot restart the film during navigation');
    await renderer.act(async () => late.unmount());
    const welcome = mountGate(t, { local, session });
    assert.deepEqual(await welcome.render({ enabled: true, userId: USER }), ['gift']);
});

test('a welcome redirect waits for its own Hub film, including cleanup, and never blocks another player', async () => {
    const finish = opening.beginHubOpening(USER);
    let moved = false;
    const redirect = opening.waitForHubOpening(USER).then(() => { moved = true; });
    await opening.waitForHubOpening('other');
    assert.equal(moved, false);
    finish();
    await redirect;
    assert.equal(moved, true);
    const page = read('../pages/hub/index.js');
    assert.match(page, /await waitForHubOpening\(authUser.id\);[\s\S]{0,500}if \(cancelled \|\| request !== generation\) return;/);
});
