/**
 * LAW: THE PHONE LOBBY (Dan, 2026-12-22).
 *
 * Dan, on the World Hub lobby on mobile:
 *   - "put the search bar below the global header, this is the only place a
 *     search bar should be directly under the global header is on the world
 *     hub page" and "make the back and hub pill buttons the larger and
 *     centered to the 4 icons to the right"
 *   - "the two separate views should exist in the hamburger menu, not on the
 *     main page. remove it and put it there"
 *   - "the Poker arena is the main card, the other two cards that 'aren't in
 *     the middle' should be 'angled so you can fully see them' and snap to
 *     center when you slide the page left or right"
 *   - "the arrow left and right with the 1/3 needs to be removed"
 *   - "'explore all features' button should be added to the bottom, under the
 *     recently visited"
 *
 * Dan, 2026-12-30, replacing the search and Explore placement above:
 *   - the three cards are "the dynamic center piece", with Poker Arena small
 *     enough that "you can actually see the two cards next to it"
 *   - "only have the search bar", half height, at the absolute bottom, with
 *     the icon and the words centred inside its frame
 *   - the space goes to the four bottom cards
 *
 * These are phone rules (under 768px wide). Wider screens keep their search
 * row, arrows and three flat entrances. The rendered result is measured in a
 * real browser by scripts/qualification/worldHubLayoutBrowser.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PORTAL_PERSPECTIVE, PORTAL_PHONE_WIDTH, portalDeck, portalPose } from '../src/world/portalDeck.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const phoneRules = css => [...css.matchAll(/@(?:media|container) \(max-width: 767px\)[^{]*\{((?:[^{}]|\{[^{}]*\})*)\}/g)].map(match => match[0]).join('\n');

// Where a card's left and right edges land on screen, as a browser draws them.
function screenEdges(deck, offset, width) {
    const pose = portalPose(deck, offset, width);
    const half = deck.card * pose.scale / 2;
    return [-1, 1].map(edge => {
        const x = pose.x + edge * half * Math.cos(pose.angle);
        const z = -edge * half * Math.sin(pose.angle);
        return x * PORTAL_PERSPECTIVE / (PORTAL_PERSPECTIVE - z);
    }).sort((a, b) => a - b);
}

test('both neighbours are turned toward Arena, completely on screen, and never under it', () => {
    for (const [width, height] of [[320, 280], [360, 400], [375, 329], [375, 496], [390, 446], [402, 520], [430, 560], [767, 500], [375, 140]]) {
        const deck = portalDeck(width, height);
        const [arenaLeft, arenaRight] = screenEdges(deck, 0, width);
        assert.ok(Math.abs(arenaLeft + arenaRight) < 0.001, 'Arena is centred');
        assert.equal(portalPose(deck, 0, width).angle, 0, 'Arena faces the player');
        assert.ok(deck.card * 1.5 <= height - 8 + 0.001, `the whole centre card fits a ${height}px stage`);
        for (const side of [-1, 1]) {
            const [left, right] = screenEdges(deck, side, width);
            const pose = portalPose(deck, side, width);
            assert.ok(left >= -width / 2 && right <= width / 2, `${width}x${height}: the ${side < 0 ? 'left' : 'right'} card is fully on screen`);
            assert.ok(side < 0 ? right <= arenaLeft : left >= arenaRight, `${width}x${height}: a neighbour never sits under Arena`);
            assert.ok(Math.abs(pose.angle) >= 0.5 && Math.abs(pose.angle) <= 1.06, 'a neighbour is turned, and never edge-on');
            assert.equal(Math.sign(pose.angle), -side, 'each neighbour faces the centre');
            assert.ok(pose.scale < 1 && pose.scale >= 0.5, 'a neighbour is smaller than Arena but still readable');
        }
    }
});

test('Arena is the centrepiece and its neighbours keep room to be seen', () => {
    // Real phone stages: a Home Screen iPhone at 320, 393 and 430 wide.
    for (const [width, height] of [[320, 329], [393, 429], [430, 495]]) {
        const deck = portalDeck(width, height);
        assert.ok(deck.card / width >= 0.5 && deck.card / width <= 0.57, 'Arena takes about half the width');
        const [left, right] = screenEdges(deck, 1, width);
        assert.ok((right - left) / width >= 0.19, 'a neighbour shows a fifth of the width');
    }
});

test('a slide passes through every pose in between and a card that leaves goes off screen', () => {
    const width = 375;
    const deck = portalDeck(width, 400);
    let last = portalPose(deck, 0, width);
    for (let offset = 0.05; offset <= 1.0001; offset += 0.05) {
        const pose = portalPose(deck, offset, width);
        assert.ok(pose.x > last.x && pose.scale < last.scale && pose.angle < last.angle, 'a slide moves, turns and shrinks smoothly');
        last = pose;
    }
    const [left] = screenEdges(deck, 1.5, width);
    assert.ok(left > width / 2, 'a card wrapping round the circle is off screen while it wraps');
});

test('both carousel renderers place phone cards from the same numbers', () => {
    assert.equal(PORTAL_PHONE_WIDTH, 768);
    const dom = read('src/world/HubCardNavigation.jsx');
    assert.match(dom, /width < PORTAL_PHONE_WIDTH \? \{ \.\.\.portalDeck\(width, height\), width \} : null/);
    assert.match(dom, /portalPose\(deck, offset, deck\.width\)/);
    assert.match(dom, /perspective: PORTAL_PERSPECTIVE \+ 'px'/);
    const spatial = read('src/world/carousel/CarouselEngine.tsx');
    assert.match(spatial, /portalLayout && isMobile \? portalDeck\(size\.width, size\.height\) : null/);
    assert.match(spatial, /portalPose\(deck, offset, size\.width\)/);
    assert.match(read('src/world/WorldHub.tsx'), /window\.innerWidth < 768/);
});

test('phones have no arrows and no counter', () => {
    const carousel = phoneRules(read('src/world/HubCardNavigation.module.css'));
    assert.match(carousel, /\.controls\s*\{\s*display: none;/);
});

test('the search bar is the last thing on a phone and Explore All Features is gone', () => {
    const layout = phoneRules(read('src/world/WorldHubLayout.module.css'));
    assert.match(layout, /--hub-tools-space: 0px;/, 'no row is held under the header');
    assert.match(layout, /--hub-recent-bottom: calc\(var\(--hub-search-height\) \+ 6px\);/, 'the recent row sits on the search bar');
    assert.match(layout, /--hub-recent-card-width: min\(110px, 14dvh, calc\(\(100vw - 25px\) \/ 4\)\);/, 'four cards run edge to edge');
    assert.match(layout, /\[data-explaining=true\] \{ --hub-tools-space: 56px; \}/, "What's This? gets its row back while open");
    const tools = phoneRules(read('src/world/HubTools.module.css'));
    assert.match(tools, /\.tools\s*\{\s*top: auto;\s*right: 0;\s*bottom: 0;\s*left: 0;/, 'locked to the bottom edge');
    assert.match(tools, /\.views,\s*\.placed\s*\{\s*display: none;/, 'the views are in the menu and Explore is not repeated');
    assert.match(tools, /min-height: 0 !important;/, 'the 44px control minimum cannot push the bar off the screen');
    assert.match(phoneRules(read('src/world/HubCardGrid.module.css')), /\.grid \{ bottom: var\(--hub-search-height\); \}/, 'the list ends above the bar');
    for (const file of ['src/components/ui/ApprovedHeaderSurface.jsx', 'src/components/ui/approvedHeaderSkin.js', 'src/components/ui/UniversalHeader.js']) {
        assert.doesNotMatch(read(file), /sp-header-search|onSearch/, file + ' holds no search control');
    }
});

test('the page reaches the bottom of the screen under either kind of Home Screen icon', () => {
    // Under an old icon iOS reports a dynamic height one status bar short (an
    // empty band below the page); under a new one the large height is too tall.
    assert.match(read('src/world/WorldHubLayout.module.css'),
        /\(display-mode: standalone\) \{\s*\.shell \{ height: min\(100lvh, calc\(100dvh \+ env\(safe-area-inset-top, 0px\)\)\) !important; \}/);
});

test('on a phone Back and Hub are larger and sit level with the icons beside them', () => {
    // Dan, 2026-12-22: "make the back and hub pill buttons the larger and
    // centered to the 4 icons to the right."
    const skin = phoneRules(read('src/components/ui/approvedHeaderSkin.js').replace(/@media \(max-width: 599px\)/g, '@media (max-width: 767px)'));
    assert.match(skin, /\.sp-header-frame\[data-header-theme='cobalt'\] \{ grid-template-columns: minmax\(0, 13fr\) 0 minmax\(0, 12fr\); \}/, 'the hidden wordmark gives its room to the left group');
    assert.match(skin, /\.sp-header-left \{ grid-template-columns: \.52fr 1fr 1\.075fr;/);
    for (const [name, ratio] of [['back', '398'], ['hub', '428']]) {
        assert.match(skin, new RegExp(`nav-art--${name} \\{ max-width: min\\(100%, calc\\(\\(var\\(--sp-header-surface-height\\) - 16px\\) \\* ${ratio} / 223\\)\\); \\}`));
    }
    // No button holds room for words, so all the art shares one centre line.
    assert.doesNotMatch(skin, /\.sp-header-button \{[^}]*padding-bottom/);
});

test('the glass and the words are centred together in the search bar', () => {
    // Dan, 2026-12-30: "center the search icon and 'search smarter.poker'
    // inside its frame".
    const tools = read('src/world/HubTools.module.css');
    assert.match(tools, /\.search \{\s*position: relative;\s*display: flex;\s*align-items: center;\s*justify-content: center;/);
    const phone = phoneRules(tools);
    assert.match(phone, /gap: 8px;\s*padding: 0 8px;/, 'equal room on both sides');
    assert.match(phone, /\.search svg\s*\{\s*position: static;/, 'the glass sits beside the words');
    assert.doesNotMatch(tools, /chrome-active/);
});

test('the view choice is in the lobby menu and nowhere else that reuses that menu', () => {
    const menus = read('src/config/hamburgerMenus.js');
    const block = menus.slice(menus.indexOf("createMenuItem.section('Hub View')"), menus.indexOf("createMenuItem.action('Customize My Hub'"));
    assert.match(block, /action\('Carousel View', \(\) => handlers\.setHubView\('carousel'\), MenuIcons\.carousel, state\.hubView === 'carousel'/);
    assert.match(block, /action\('Grid View', \(\) => handlers\.setHubView\('grid'\), MenuIcons\.grid, state\.hubView !== 'carousel'/);
    assert.match(menus, /\.\.\.\(state\?\.hubView && typeof handlers\?\.setHubView === 'function'/);
    const page = read('pages/hub/index.js');
    assert.match(page, /setHubView: saveHubView/);
    assert.match(page, /phoneUnverified: phonePromptEligible === true, hubView: isOn\('views'\) && hubView \}/);
});

test('switching off the views or What\'s This? removes its menu row and leaves the other', async () => {
    const page = read('pages/hub/index.js');
    assert.match(page, /hubView: isOn\('views'\) && hubView \}/);
    assert.match(page, /explainHub: isOn\('whats-this'\) && /);
    const menus = read('src/config/hamburgerMenus.js');
    const start = menus.indexOf('...(state?.hubView && typeof handlers?.setHubView');
    const block = menus.slice(start, menus.indexOf("createMenuItem.action('Customize My Hub'"));
    const rows = new Function('state', 'handlers', 'createMenuItem', 'MenuIcons', 'return [' + block + '];');
    const item = kind => (label, action, icon, active, enabled, extra) => extra?.id ?? kind;
    const shown = (hubView, explainHub) => rows({ hubView }, { setHubView() {}, explainHub }, { action: item('action'), section: item('section'), divider: item('divider') }, {});
    const views = ['section', 'hub-view-carousel', 'hub-view-grid'];
    assert.deepEqual(shown('grid', () => {}), [...views, 'hub-whats-this', 'divider']);
    assert.deepEqual(shown(false, () => {}), ['hub-whats-this', 'divider']);
    assert.deepEqual(shown('grid', false), [...views, 'divider']);
    assert.deepEqual(shown(false, false), []);
    assert.deepEqual(shown(undefined, undefined), [], 'other pages that reuse this menu are unchanged');
});
