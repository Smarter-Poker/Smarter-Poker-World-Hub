import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const COMPONENTS = Object.freeze([
  'SeasonalCalendar.jsx',
  'RoadTripPlanner.jsx',
  'SocialLayer.jsx',
  'TournamentAlerts.jsx',
  'NearMeNowFeed.jsx',
  'TripCostCalculator.jsx',
  'PeakActivityHeatmap.jsx',
]);

const sources = Object.fromEntries(
  COMPONENTS.map((name) => [name, read(`src/components/poker-near-me/${name}`)]),
);

test('all secondary discovery tools use the reusable painted panel and icon system', () => {
  for (const [name, source] of Object.entries(sources)) {
    assert.match(source, /PokerNearMePanelShell/, `${name} must use the painted panel shell`);
    assert.match(source, /PokerNearMeConsoleIcon/, `${name} must use painted icon holders`);
    assert.match(source, /className="[^"]*pnm-console-tool/, `${name} must opt into the shared tools layer`);
    assert.doesNotMatch(source, /<svg\b/i, `${name} cannot draw generic vector controls`);
    assert.doesNotMatch(source, /<style\b/i, `${name} cannot carry a private CSS-built visual system`);
    assert.doesNotMatch(source, /(?:linear|radial|conic)-gradient\(/i, `${name} cannot fake painted materials`);
  }
});

test('the only remaining JSX colors are live calendar, identity and heatmap data marks', () => {
  for (const name of ['RoadTripPlanner.jsx', 'TournamentAlerts.jsx', 'NearMeNowFeed.jsx', 'TripCostCalculator.jsx']) {
    assert.doesNotMatch(sources[name], /style=\{\{/, `${name} must not draw fixed surfaces inline`);
  }

  const calendarStyles = [...sources['SeasonalCalendar.jsx'].matchAll(/style=\{\{([^}]*)\}\}/g)].map((match) => match[1]);
  assert.equal(calendarStyles.length, 4);
  for (const style of calendarStyles) {
    assert.match(style, /colors?\.bg/, 'calendar inline color must come from event-category data');
    assert.doesNotMatch(style, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  }

  const socialStyles = [...sources['SocialLayer.jsx'].matchAll(/style=\{\{([^}]*)\}\}/g)].map((match) => match[1]);
  assert.deepEqual(socialStyles, [], 'SocialLayer uses Shadow Ninja avatar image styled via CSS without inline styles');

  const heatmapStyles = [...sources['PeakActivityHeatmap.jsx'].matchAll(/style=\{\{([^}]*)\}\}/g)].map((match) => match[1]);
  assert.equal(heatmapStyles.length, 2);
  for (const style of heatmapStyles) assert.match(style, /^ backgroundColor: intensityColor\(/);
});

test('painted conversion preserves each tool data and interaction contract', () => {
  const calendar = sources['SeasonalCalendar.jsx'];
  assert.match(calendar, /aria-pressed=\{filterType === t\}/);
  assert.match(calendar, /role=\{hasEvents \? 'button' : undefined\}/);
  assert.match(calendar, /e\.key === 'Enter' \|\| e\.key === ' '/);
  assert.match(calendar, /className="sc-dot" style=\{\{ background: color\.bg \}\}/);

  const roadTrip = sources['RoadTripPlanner.jsx'];
  assert.match(roadTrip, /const calculateRoute = useCallback/);
  assert.match(roadTrip, /openMultiStopRoute\(routeResult\.stops\)/);
  assert.match(roadTrip, /<MapSurfaceFrame/);
  assert.match(roadTrip, /hidden=\{!mapExpanded\}/);
  assert.match(roadTrip, /localStorage\.setItem\('pnm_saved_trips'/);

  const social = sources['SocialLayer.jsx'];
  assert.match(social, /getFreshAccessToken\(\)/);
  assert.match(social, /fetch\('\/api\/friends\?action=list'/);
  assert.match(social, /fetch\(`\/api\/poker\/checkins\?friend_ids=/, "one batched friends read (2026-11-28)");
  assert.match(social, /useModalHistory\(!!inviteModal, closeInvite\)/);
  assert.match(social, /useScrimDismiss\(closeInvite\)/);
  assert.match(social, /role="dialog"/);
  assert.match(social, /aria-modal="true"/);
  assert.match(social, /navigator\.clipboard\.writeText/);

  const alerts = sources['TournamentAlerts.jsx'];
  assert.match(alerts, /fetch\('\/api\/poker\/tournament-alerts'/);
  assert.match(alerts, /Notification\.requestPermission/);
  assert.match(alerts, /aria-pressed=\{!!prefs\.enabled\}/);
  assert.match(alerts, /\{prefs\.enabled \? 'On' : 'Off'\}/);
  assert.match(alerts, /aria-expanded=\{showSetup\}/);

  const feed = sources['NearMeNowFeed.jsx'];
  for (const endpoint of ['live-games', 'checkins', 'daily-tournaments', 'promotions']) {
    assert.match(feed, new RegExp(`/api/poker/${endpoint}`), `Near Me Now keeps ${endpoint} wiring`);
  }
  assert.match(feed, /onNavigateVenue\(item\.venue\.id\)/);
  assert.match(feed, /onSwitchTab\('daily'\)/);
  assert.match(feed, /role="button"/);
  assert.match(feed, /onKeyDown=\{\(e\) =>/);

  const tripCost = sources['TripCostCalculator.jsx'];
  assert.match(tripCost, /haversineMiles\(/);
  assert.match(tripCost, /role="radiogroup"/);
  assert.match(tripCost, /aria-checked=\{!isPremium\}/);
  assert.match(tripCost, /disabled=\{!selectedVenue\}/);

  const heatmap = sources['PeakActivityHeatmap.jsx'];
  assert.match(heatmap, /fetch\(url, \{ signal: controller\.signal \}\)/);
  assert.match(heatmap, /eventBus\.on\(EventType\.DATA_MUTATED/);
  assert.match(heatmap, /role="grid"/);
  assert.match(heatmap, /role="gridcell"/);
  assert.match(heatmap, /data-allow-small-target="true"/);
  assert.match(heatmap, /event\.key === 'Enter' \|\| event\.key === ' '/);
});

test('the tools stylesheet uses complete painted controls without CSS-built chrome', () => {
  const css = read('src/styles/worlds/poker-near-me-console-tools.css');
  const consoleCss = read('src/styles/worlds/poker-near-me-console.css');

  assert.match(consoleCss, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(consoleCss, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(consoleCss, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(css, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(css, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(css, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /@media \(max-width: 600px\)/);
  assert.match(css, /@media \(max-height: 500px\) and \(orientation: landscape\)/);
  assert.match(css, /\.peak-activity-heatmap \.pah-grid-row[\s\S]*?grid-template-columns: repeat\(24, minmax\(0, 1fr\)\)/);

  assert.doesNotMatch(css, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(css, /:hover/i);
  assert.doesNotMatch(css, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(css, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(css, /backdrop-filter\s*:/i);
});

test('global cascade wires the tools layer after the base painted console', () => {
  const app = read('pages/_app.js');
  const baseAt = app.indexOf("import '../src/styles/worlds/poker-near-me-console.css';");
  const toolsAt = app.indexOf("import '../src/styles/worlds/poker-near-me-console-tools.css';");
  assert.ok(baseAt >= 0, 'base painted console stylesheet must be global');
  assert.ok(toolsAt > baseAt, 'secondary tools layer must load after the base painted console');
});

test('calendar fits seven weekdays or switches to labelled, tappable event rows', () => {
  const css = read('src/styles/worlds/poker-near-me-console-tools.css');
  assert.match(css, /\.sc-month-body\s*\{[^}]*container-type: inline-size/);
  assert.match(css, /\.sc-day-grid\)\s*\{[^}]*repeat\(7, minmax\(0, 1fr\)\)/);
  assert.match(css, /@container \(width < 320px\)[\s\S]*?\.sc-day-grid:has\(\.has-events\)\s*\{\s*grid-template-columns: minmax\(0, 1fr\)/);
  assert.ok(sources['SeasonalCalendar.jsx'].includes('DAY_HEADERS[(mo.firstDay + di) % 7]'));
});

test('Home Games uses the selected radius for the first search and each replacement request', async () => {
  const { homeGameRadius } = await import('../src/lib/poker-near-me/localDiscovery.mjs');
  assert.equal(homeGameRadius(null, {radius:10}), 10);
  assert.equal(homeGameRadius('150', {radius:10}), 150);
  assert.equal(homeGameRadius('501', {radius:10}), 10);
  assert.equal(homeGameRadius('500', null), 500);
  assert.equal(homeGameRadius(null, null), 50);
  assert.ok(read('pages/hub/home-games.js').includes('/hub/home-games/near-me?radius='));
  const src = read('pages/hub/home-games/near-me.js');
  assert.ok(src.includes('setRadius(initialRadius)') && src.includes('radiusMiles: initialRadius'));
  assert.match(src, /setRadius\(miles\);\s*search\(\{[^}]+radiusMiles: miles/);
});

test('empty months render one weekday header and only event days carry agenda labels', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const ts = require('typescript');
  const { outputText } = ts.transpileModule(sources['SeasonalCalendar.jsx'], {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(id => id === './PokerNearMeConsole'
    ? { PokerNearMePanelShell: ({children}) => children, PokerNearMeConsoleIcon: () => null }
    : require(id), exports);
  const render = series => renderToStaticMarkup(React.createElement(exports.default, { series }));
  const empty = render([]);
  // Nothing at all says so; twelve blank months used to read as "no poker anywhere" (2027-01-02).
  assert.match(empty, /data-testid="calendar-empty"/);
  assert.doesNotMatch(empty, /class="sc-dh"/);
  assert.doesNotMatch(empty, /sc-agenda-label/);
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const date = [first.getFullYear(), String(first.getMonth() + 1).padStart(2, '0'), '01'].join('-');
  const populated = render([{start_date:date}]);
  const day = first.toLocaleDateString('en-US', {weekday:'short'});
  assert.ok(populated.includes(`class="sc-agenda-label">${day}</span>`));
  assert.equal(populated.match(/class="sc-agenda-label"/g)?.length, 2);
  assert.equal(populated.match(/class="sc-dh"/g)?.length, 7);
});
