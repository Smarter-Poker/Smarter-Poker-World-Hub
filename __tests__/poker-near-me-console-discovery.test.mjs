import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import * as venueCount from '../src/lib/venueCount.mjs';
import * as locationUtils from '../src/lib/home-games/locationUtils.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

// Exercise the real page, replacing only unrelated chrome and external reads.
// A render-time wall clock makes cached HTML disagree with a later first paint.
const require = createRequire(import.meta.url);
function dailyHydrationFixture() {
  const React = require('react');
  const ts = require('typescript');
  const path = 'pages/hub/daily-tournaments.js';
  const source = process.env.PNM_DAILY_HYDRATION_REV
    ? execFileSync('git', ['show', `${process.env.PNM_DAILY_HYDRATION_REV}:${path}`], { encoding: 'utf8' }) : read(path);
  const keys = [];
  const chrome = () => null;
  const dependencies = {
    '../../src/components/poker-near-me/useOriginPicker': { __esModule: true, default: () => ({manual:false, picker:null, open:assert.fail}) },
    '../../src/lib/poker-near-me/calendarSchedule.mjs': require('../src/lib/poker-near-me/calendarSchedule.mjs'),
    '../../src/lib/poker-near-me/manualOrigin.mjs': require('../src/lib/poker-near-me/manualOrigin.mjs'),
    'next/link': ({ children, ...props }) => React.createElement('a', props, children),
    'next/router': { useRouter: () => ({ pathname: '/hub/daily-tournaments', query: {} }) },
    'swr': (key) => { keys.push(key); return { isLoading: true, mutate() {} }; },
    'lucide-react': { Calendar: chrome, X: chrome, ChevronLeft: chrome, ChevronRight: chrome },
    '../../src/lib/poker-near-me/scheduleTemporal.mjs': { sourceVerificationTime: () => null },
    '../../src/lib/poker-near-me/scheduleIntelligence.mjs': { detectHolidayScheduleWarning: () => null },
    '../../src/lib/poker-near-me/offlineCache': { isBrowserOffline: () => false, getSavedOfflineState: () => null, listSavedOfflineStates: () => [], etagFetchJson: async () => null },
    '../../src/lib/poker-near-me/tournamentValue.mjs': { describeLateRegWindow: () => null, gradeTournamentStructure: () => null },
    '../../src/hooks/useDistanceUnit': () => 'mi',
    '../../src/lib/poker-near-me/constants.mjs': { formatRadiusOption: (m) => `${m} Mi` },
    '../../src/lib/poker-near-me/smartSearch.mjs': { parseSmartDiscoveryQuery: () => null },
    '../../src/lib/poker-near-me/tournamentIntelligence.mjs': { formatRoomTimezoneAbbr: () => '', buildBankrollSessionHandoffUrl: () => '/hub/bankroll-manager?view=log-session' },
    '../../src/lib/venueCount.mjs': venueCount,
    '../../src/lib/home-games/locationUtils': locationUtils,
    '../../src/hooks/useVenueRealtime': () => {},
    '../../src/config/hamburgerMenus': { getMenuConfig: () => ({}) },
    '../../src/lib/home-games/urls': { homeGameUrl: () => '#' },
    '../../src/lib/poker-near-me/structuredData': { buildDailyTournamentSchema: () => null, serializePokerJsonLd: () => 'null' },
    '../../src/lib/seo/hubPageSchema': { datasetSchema: () => [], faqSchema: () => [], breadcrumbSchema: () => null },
    '../../src/components/seo/SEOHead': { __esModule: true, default: chrome, normalizeJsonLdGraph: (graph) => graph },
    '../../src/components/poker-near-me/PokerNearMeConsole': { PokerNearMeConsoleIcon: chrome },
  };
  const code = ts.transpileModule(source, { compilerOptions: { esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((name) => {
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    if (name === '../../src/lib/poker-near-me/localDiscovery.mjs') return require('../src/lib/poker-near-me/localDiscovery.mjs');
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    if (name.startsWith('../../src/components/')) return chrome;
    throw new Error(`Unexpected daily dependency ${name}`);
  }, module, module.exports);
  return { React, Page: module.exports.default, keys };
}
function withDailyClock(instant, callback) {
  const OriginalDate = globalThis.Date;
  globalThis.Date = class extends OriginalDate {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return OriginalDate.parse(instant); }
  };
  try { return callback(); } finally { globalThis.Date = OriginalDate; }
}
test('actual cached daily page and first browser paint agree across a day and year rollover', () => {
  const { React, Page } = dailyHydrationFixture();
  const { renderToString } = require('react-dom/server');
  const first = withDailyClock('2026-12-31T12:00:00Z', () => renderToString(React.createElement(Page)));
  const later = withDailyClock('2027-01-01T12:00:00Z', () => renderToString(React.createElement(Page)));
  assert.equal(later, first, 'Cached markup must not select a build-time day or mark it Today');
});
test('actual daily initial markup agrees when the viewer and build use different local weekdays', () => {
  const { React, Page } = dailyHydrationFixture();
  const { renderToString } = require('react-dom/server');
  const originalZone = process.env.TZ;
  try {
    process.env.TZ = 'UTC';
    const server = withDailyClock('2026-10-12T03:00:00Z', () => renderToString(React.createElement(Page)));
    process.env.TZ = 'America/Los_Angeles';
    const browser = withDailyClock('2026-10-12T03:00:00Z', () => renderToString(React.createElement(Page)));
    assert.equal(browser, server, 'A local Sunday must not disagree with the build Monday');
  } finally { if (originalZone === undefined) delete process.env.TZ; else process.env.TZ = originalZone; }
});
test('actual daily page initializes browser-local schedule and keeps explicit weekday choice', async () => {
  const { React, Page, keys } = dailyHydrationFixture();
  const renderer = require('react-test-renderer');
  const OriginalDate = globalThis.Date;
  let instant = '2026-10-12T12:00:00Z';
  globalThis.Date = class extends OriginalDate {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return OriginalDate.parse(instant); }
  };
  let tree;
  try {
    await renderer.act(async () => { tree = renderer.create(React.createElement(Page)); });
    const tabs = tree.root.findAll(node => node.type === 'button' && node.props.className?.startsWith('day-tab'));
    assert.equal(tabs.filter(node => node.props['aria-pressed']).length, 1);
    assert.equal(tabs[1].props['aria-pressed'], true, 'Monday is independently known for 2026-10-12');
    assert.match(keys.at(-1), /day=Monday/);
    instant = '2026-10-13T12:00:00Z';
    await renderer.act(async () => tabs[5].props.onClick());
    assert.match(keys.at(-1), /day=Friday/);
    assert.equal(tabs[2].findAll(node => node.props.className === 'day-today-dot').length, 1, 'date interaction after midnight refreshes Today without changing the selected Friday');
    const calendar = tree.root.findAll(node => node.type === 'button').find(node => node.props['aria-label'] === 'Browse by calendar date');
    assert.ok(calendar); assert.equal(calendar.props.disabled, false);
    await renderer.act(async () => calendar.props.onClick());
    const date = tree.root.findAll(node => node.type === 'button').find(node => node.props['aria-label'] === 'October 13, 2026 (today)');
    assert.ok(date); await renderer.act(async () => date.props.onClick());
    assert.match(keys.at(-1), /day=Tuesday/); assert.match(keys.at(-1), /exact_date=2026-10-13/);
  } finally { await renderer.act(async () => tree?.unmount()); globalThis.Date = OriginalDate; }
});

const surfaces = read('src/styles/worlds/poker-near-me-console-surfaces.css');
const dialogs = read('src/styles/worlds/poker-near-me-console-dialogs.css');
const nav = read('src/styles/worlds/poker-near-me-console-nav.css');
const navComponent = read('src/components/poker-near-me/PokerNearMeFamilyNav.jsx');
const eventsCalendar = read('pages/hub/events-calendar.js');
const dailyTournamentsPage = read('pages/hub/daily-tournaments.js');
const tourDetail = read('pages/hub/tours/[code].js');
const pnmTab = read('pages/hub/poker-near-me/[pnmTab].js');

test('discovery orders the requested route section first and retains explicit section navigation and filter controls', () => {
  const page = process.env.PNM_MAP_FIRST_BASE
    ? execFileSync('git', ['show', `${process.env.PNM_MAP_FIRST_BASE}:pages/hub/poker-near-me/[pnmTab].js`], { encoding: 'utf8' }) : pnmTab;
  assert.match(page, /const landingSection = initialRouteSlug === 'map' \? 'map' : null;/);
  assert.match(page, /orderedPrimarySections\(entrySlug\)\.map\(\(tab\) => \(\s*<React\.Fragment key=\{tab\.key\}>\{stackedSections\[tab\.key\]\}<\/React\.Fragment>/);
  assert.match(page, /<details className="pnm-discovery-controls">[\s\S]*?<summary>Search Filters And Sections<\/summary>[\s\S]*?className="pnm-top-tabs"[\s\S]*?className="pnm-filter-bar"[\s\S]*?<\/details>/);
  assert.match(page, /const navigateActiveTab = \(val\) => \{[\s\S]*?scrollToSurface\(val\)/);
  assert.ok(page.indexOf('className="pnm-ssr-directory"') > page.indexOf('orderedPrimarySections(entrySlug)'), 'the eight crawlable venue cards must follow, not bury, the leading route section');
});
const favorites = read('src/components/poker-near-me/FavoritesTabPanel.jsx');
const liveGames = read('src/components/poker-near-me/LiveGamesFeed.jsx');
const dailyTab = read('src/components/poker-near-me/DailyTournamentsTabPanel.jsx');
const appShell = read('pages/_app.js');
const podCss = read('src/styles/worlds/poker-near-me-console-pods.css');
const lobbyPods = [
  'src/components/poker-near-me/lobby/PodVenueSearchEngine.jsx',
  'src/components/poker-near-me/lobby/PodHomeGames.jsx',
  'src/components/poker-near-me/lobby/PodTours.jsx',
  'src/components/poker-near-me/lobby/PodSeries.jsx',
].map(read);

/* ------------------------------------------------------------------ *
 * 1. Generic form controls sit on painted art, not on flat CSS boxes.
 * ------------------------------------------------------------------ */

test('every discovery filter control is seated on approved painted art', () => {
  // The older discovery finish paints `.pnm-page :is(input, select, textarea)`
  // with a flat fill, a 1px seam and an inset shadow at specificity 0,3,1.
  // Each control below has to outrank that frame, or the filters go back to
  // being flat boxes on the five routes this restoration is about.
  for (const control of [
    '.ec-filter-select.ec-filter-select',
    '.daily-filter-input.daily-filter-input',
    '.sort-select.sort-select',
    '.pnm-filter-select.pnm-filter-select',
    '.sort-results-select.sort-results-select',
    '.tc-input.tc-input',
  ]) {
    assert.ok(
      surfaces.includes(`body.world-poker-near-me ${control}`),
      `${control} must be re-seated above the legacy generic input frame`,
    );
  }

  const wellBlock = surfaces.slice(surfaces.indexOf('.ec-filter-select.ec-filter-select'));
  assert.match(wellBlock, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(wellBlock, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(wellBlock, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
});

test('the painted control layer draws no chrome of its own', () => {
  const block = surfaces.slice(surfaces.indexOf('Painted discovery form controls'));
  assert.doesNotMatch(block, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(block, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(block, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(block, /:hover/i, 'phones do not hover');
  assert.doesNotMatch(block, /backdrop-filter:(?!\s*none)/i, 'no glassmorphism');
  assert.doesNotMatch(block, /background-size:\s*100% 100%/i, 'painted art is never stretched');
});

test('a native select or date field keeps a 44px target and cannot zoom iOS', () => {
  const block = surfaces.slice(surfaces.indexOf('Painted discovery form controls'));
  assert.match(block, /min-height:\s*44px\s*!important/);
  assert.match(block, /font-size:\s*clamp\(16px, 1\.05vw, 18px\)\s*!important/, 'a 16px floor keeps iOS from zooming');
  assert.doesNotMatch(block, /font-size:[^;]*cqw/, 'these controls have no container ancestor, so cqw would resolve against the viewport');
  assert.match(block, /appearance:\s*auto/, 'a native select keeps its own affordance');
  assert.match(block, /:focus-visible/, 'keyboard focus is deliberate');
  assert.match(block, /:disabled/, 'the disabled state is deliberate');
});

/* ------------------------------------------------------------------ *
 * 2. Flat call-to-action buttons became painted plates.
 * ------------------------------------------------------------------ */

test('the saved tab empty and loading states are painted panels, not flat cards', () => {
  assert.match(favorites, /PokerNearMePanelShell/);
  assert.match(favorites, /PokerNearMeConsoleIcon name="saved"/);
  assert.match(favorites, /className="pnm-console-cta pnm-console-cta--primary"/);
  assert.match(favorites, /aria-busy="true"/);
  assert.match(favorites, /role="status"/);
  assert.match(favorites, /aria-live="polite"/);
  assert.doesNotMatch(favorites, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(favorites, /boxShadow/, 'no CSS-built depth in the saved states');
  assert.doesNotMatch(favorites, /radial-gradient/, 'no gradients behind a painted panel');
  assert.doesNotMatch(favorites, /<svg/i, 'no flat vector icon families');
  assert.match(favorites, /setActiveTab\('venues'\)/, 'the explore handler is preserved');
});

test('the live games feed controls print on plates and keep their handlers', () => {
  assert.match(liveGames, /className="lgf-search-input"/);
  assert.match(liveGames, /className="lgf-search-clear"/);
  assert.match(liveGames, /className="pnm-console-cta pnm-console-cta--primary"/);
  const ctas = liveGames.match(/className="pnm-console-cta"/g) || [];
  assert.ok(ctas.length >= 4, `expected the flat feed buttons on plates, found ${ctas.length}`);
  assert.match(liveGames, /onClick=\{\(\) => fetchGlobalLiveData\(true\)\}/);
  assert.match(liveGames, /onClick=\{event => \{ event\.stopPropagation\(\); toggleBreakdown\(venueSlug\); \}\}/);
  assert.match(liveGames, /onClick=\{\(\) => setLiveVisibleCount\(\(n\) => n \+ PAGE_SIZE_LIVE\)\}/);
  assert.match(liveGames, /aria-busy=\{isRefreshing\}/);
  assert.match(liveGames, /onChange=\{\(e\) => handleSearchInput\(e\.target\.value\)\}/);
  assert.match(liveGames, /onClick=\{handleClearSearch\}/);
  assert.match(liveGames, /aria-label="Search Live Venues"/);
  assert.match(liveGames, /aria-label="Clear Search"/);
});

test('the daily tournaments card action is a painted plate', () => {
  assert.match(dailyTab, /className="action-btn primary pnm-console-cta pnm-console-cta--primary"/);
  assert.match(dailyTab, /\^https\?:\\\/\\\/\/i\.test\(String\(t\.pokerAtlasUrl\)\.trim\(\)\)/, 'outbound link enforces http/https scheme');
  assert.match(dailyTab, /href=\{String\(t\.pokerAtlasUrl\)\.trim\(\)\}/, 'the outbound link is preserved');
  assert.match(dailyTab, /rel="noopener noreferrer"/);
});

test('every reachable lobby pod inherits the shared painted pod system', () => {
  const podImport = "import '../src/styles/worlds/poker-near-me-console-pods.css';";
  assert.ok(appShell.includes(podImport), 'the shared pod finish must load globally');
  assert.ok(
    appShell.indexOf(podImport) < appShell.indexOf("import '../src/styles/worlds/poker-near-me-console-menu.css';"),
    'the command drawer remains the final shared Poker Near Me cascade layer',
  );
  assert.match(podCss, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(podCss, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(podCss, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  for (const source of lobbyPods) {
    assert.match(source, /LobbyPodConsole/);
    assert.doesNotMatch(source, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  }
});

/* ------------------------------------------------------------------ *
 * 3. The Discovery Deck.
 * ------------------------------------------------------------------ */

test('the family nav keeps all sixteen routes, aria-current and a 44px plate', () => {
  const links = navComponent.match(/\{ label: '/g) || [];
  assert.equal(links.length, 16);
  const destinations = [...navComponent.matchAll(/label: '[^']+', href: '([^']+)'/g)].map(m=>m[1]);
  assert.equal(new Set(destinations).size,16);
  const groups = navComponent.split('const sections = [')[1].split('];')[0];
  const indices = [...groups.matchAll(/\[(\d+),\d+\]/g)].map(m=>Number(m[1]));
  assert.deepEqual(indices.sort((a,b)=>a-b),Array.from({length:16},(_,i)=>i));
  assert.match(navComponent,/showModal\(\)/);
  assert.match(navComponent,/aria-label="Close Explore Poker"/);
  assert.match(navComponent, /aria-current=\{active \? 'page' : undefined\}/);
  assert.match(navComponent, /aria-label="Poker Near Me"/);
  assert.match(
    navComponent,
    /<Link[\s\S]{0,300}?href=\{item\.href\}[\s\S]{0,300}?prefetch=\{false\}/,
    'the discovery deck must not compete with the active page by prefetching every inactive route on visibility',
  );
  assert.match(nav, /min-height:\s*44px/);
  // #SMARTERDESIGN (2026-11-27): ten chrome tabs, five to a row on a phone
  // and all ten in one row from 760px, so no route hides off the edge.
  assert.match(nav, /\.pnm-console-family-nav__rail \{[^}]*display: grid;[^}]*grid-template-columns: repeat\(5, minmax\(0, 1fr\)\);/);
  assert.match(nav, /@media \(min-width: 960px\)[\s\S]*?grid-template-columns: repeat\(10, minmax\(0, 1fr\)\);/);
  assert.match(nav, /\.pnm-console-family-nav \{[^}]*position: relative;/, 'the deck is in document flow, never covering results');
});

test('all ten routes are visible at once without an orphan or off-document overflow', () => {
  assert.match(nav, /max-width: 100%;/);
  assert.doesNotMatch(nav, /overflow-x: auto;/);
  assert.doesNotMatch(surfaces, /last-child:nth-child\(3n \+ 1\)/);
});

test('the deck stops covering the results it sits above', () => {
  const phoneBlock = surfaces.slice(surfaces.indexOf('cannot spend 200px of itself on a sticky deck'));
  assert.match(phoneBlock, /\.pnm-console-family-nav,[\s\S]*?position: relative;/);
});

/* ------------------------------------------------------------------ *
 * 4. Short landscape.
 * ------------------------------------------------------------------ */

test('a short landscape viewport returns the bottom navigation to document flow', () => {
  const block = surfaces.slice(surfaces.indexOf('A fixed footer consumes a third of a short landscape viewport'));
  assert.match(block, /\[data-global-bottom-nav='true'\][\s\S]*?position: relative !important/);
  assert.match(block, /\[data-bottom-nav-clearance='true'\][\s\S]*?display: none !important/);
});

test('nothing sticky is left pinned over the discovery canvas in short landscape', () => {
  assert.match(
    surfaces,
    /@media \(orientation: landscape\) and \(max-height: 520px\)[\s\S]*?\.pnm-top-tabs,[\s\S]*?position: relative !important/,
  );
});

/* ------------------------------------------------------------------ *
 * 5. Tab plates fill their grid cell so labels stay on the painted face.
 * ------------------------------------------------------------------ */

test('a tab plate fills its grid cell and never wraps its label off the face', () => {
  assert.match(
    surfaces,
    /body\.world-poker-near-me \.pnm-top-tab\.pnm-top-tab,\s*body\.world-poker-near-me \.pnm-sub-tab\.pnm-sub-tab \{\s*width: 100%;[\s\S]*?white-space: nowrap !important;/,
  );
  assert.match(surfaces, /\.pnm-top-tab\.pnm-top-tab,\s*body\.world-poker-near-me \.pnm-sub-tab\.pnm-sub-tab \{\s*min-width: 44px !important;/);
});

/* ------------------------------------------------------------------ *
 * 6. Dialogs.
 * ------------------------------------------------------------------ */

test('the dialog scrim is opaque and dialog fields cannot zoom iOS', () => {
  assert.match(dialogs, /\.pnm-console-dialog-overlay \{[\s\S]*?background: #000308;/, 'page text cannot ghost through the scrim');
  assert.doesNotMatch(dialogs, /background: rgb\(0 3 8 \/ 88%\)/);
  assert.match(dialogs, /font-size: max\(16px, 3\.4cqw\);/);
});

test('the dialog layer draws no frame of its own', () => {
  assert.doesNotMatch(dialogs, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(dialogs, /:hover/i);
  assert.doesNotMatch(dialogs, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(dialogs, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
});

test('every discovery dialog keeps the whole modal contract', () => {
  const DIALOGS = [
    'src/components/poker-near-me/CasinoActionDialog.jsx',
    'src/components/poker-near-me/modals/LocationEnablePopup.js',
    'src/components/poker-near-me/modals/LoginPromptModal.js',
    'src/components/poker-near-me/modals/ManualLocationModal.js',
  ];
  for (const path of DIALOGS) {
    const source = read(path);
    assert.match(source, /role="dialog"/, `${path} declares a dialog`);
    assert.match(source, /aria-modal="true"/, `${path} is modal`);
    assert.match(source, /aria-labelledby=/, `${path} names its own title`);
    assert.match(source, /'Escape'/, `${path} closes on Escape`);
    assert.match(source, /'Tab'/, `${path} traps Tab`);
    assert.match(source, /acquireScrollLock\(/, `${path} locks the page behind it`);
    assert.match(source, /focus\?\.\(\)/, `${path} returns focus`);
    assert.match(source, /onMouseDown=/, `${path} dismisses on the backdrop`);
    assert.ok(source.includes('pnm-console-dialog-overlay'), `${path} uses the painted overlay`);
    assert.match(source, /PokerNearMeConsole/, `${path} prints on the painted chassis`);
    assert.doesNotMatch(source, /<svg/i, `${path} draws no vector control`);
    assert.doesNotMatch(source, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  }
});

test('the confirm dialog paints two plates and a busy state', () => {
  const dialog = read('src/components/poker-near-me/CasinoActionDialog.jsx');
  assert.match(dialog, /plates=\{\{/);
  assert.match(dialog, /secondary: \{/);
  assert.match(dialog, /primary: \{/);
  assert.match(dialog, /aria-busy=\{busy\}/);
  assert.match(dialog, /disabled: busy \|\| confirmDisabled/);
  assert.match(dialog, /label: busy \? 'Working\.\.\.' : confirmLabel/);
});

/* ------------------------------------------------------------------ *
 * 7. Events Calendar hygiene.
 * ------------------------------------------------------------------ */

test('the malformed inline select arrow data uri is gone for good', () => {
  assert.doesNotMatch(eventsCalendar, /&quot;data:image\/svg/);
  assert.doesNotMatch(eventsCalendar, /data:image\/svg\+xml/);
  assert.doesNotMatch(dailyTournamentsPage, /&quot;data:image\/svg/);
});

test('the Events Calendar location dialog uses the shared accessible lifecycle', () => {
  assert.match(eventsCalendar, /useAccessibleDialog/);
  assert.match(eventsCalendar, /open: isOpen/);
  assert.match(eventsCalendar, /surfaceRef=\{dialogRef\}/);
  assert.match(eventsCalendar, /ref=\{initialFocusRef\}/);
  assert.match(eventsCalendar, /role="dialog"/);
  assert.match(eventsCalendar, /aria-modal="true"/);
});

test('tour section controls and stop cards keep complete keyboard semantics', () => {
  assert.doesNotMatch(tourDetail, /role="tablist"|role="tab"/, 'incomplete APG tab semantics must not ship');
  assert.match(tourDetail, /aria-pressed=\{activeTab === tab\.id\}/, 'section buttons expose their selected state');
  assert.equal(
    (tourDetail.match(/event\.key === 'Enter' \|\| event\.key === ' '/g) || []).length,
    3,
    'each clickable stop opens with Enter or Space',
  );
  assert.ok(
    (tourDetail.match(/event\.preventDefault\(\);[\s\S]{0,100}setSelectedStop\(/g) || []).length >= 3,
    'Space activation never scrolls the page underneath the stop card',
  );
});

/* ------------------------------------------------------------------ *
 * 8. Routes, redirects and indexing.
 * ------------------------------------------------------------------ */

test('every legacy discovery slug still redirects and keeps its query string', () => {
  // An unknown slug is a 404 (2026-11-30), not a permanent redirect to /venues.
  assert.match(pnmTab, /const canonicalSlug = normalizeRouteSlug\(requestedSlug\);\s*if \(!canonicalSlug\) return \{ notFound: true \};/);
  assert.match(pnmTab, /if \(requestedSlug !== canonicalSlug\)/);
  assert.match(pnmTab, /const search = new URLSearchParams\(\)/);
  assert.match(pnmTab, /permanent: true/);
  assert.match(pnmTab, /noindex=\{!isPokerDiscoveryRouteIndexable\(canonicalSlug\)\}/);
  assert.match(pnmTab, /HubPageSummary/);

  const sections = read('src/components/poker-near-me/pnmSections.js');
  for (const [slug, key] of [
    ['live', 'live'],
    ['live-games', 'live'],
    ['daily', 'daily'],
    ['daily-tournaments', 'daily'],
    ['calendar', 'calendar'],
    ['events-calendar', 'calendar'],
    ['saved', 'saved'],
    ['alerts', 'alerts'],
  ]) {
    assert.match(
      sections,
      new RegExp(`'?${slug}'?:\\s*'${key}'`),
      `${slug} still resolves to the ${key} section`,
    );
  }
});

test('phone discovery keeps the active page title once, secondary headings and reachable controls on standalone pages', () => {
  const page = read('pages/hub/poker-near-me/[pnmTab].js');
  for (const key of ['live','map','venues','saved','events','more']) {
    assert.ok(page.includes("leadingPrimary === '" + key + "' ? 'pnm-route-announcer' : undefined"));
    assert.ok(page.includes('id="pnm-section-' + key + '-title"'));
  }
  const styles = read('src/styles/worlds/poker-near-me-smarterdesign.css');
  assert.ok(styles.includes('body:is(.world-poker-near-me,:has(.pnm-explore)) nav.pnm-explore'));
  assert.match(styles, /\.pnm-content > \.sd-alert-bar button \{width:100%/);
  const calendar = read('pages/hub/events-calendar.js');
  assert.ok(calendar.includes('Events Within ${distance} Mi'));
  assert.doesNotMatch(calendar, /Events Across The Country/);
});
