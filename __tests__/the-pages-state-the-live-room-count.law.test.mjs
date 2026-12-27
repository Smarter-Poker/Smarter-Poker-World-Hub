// LAW (2026-11-28): the feature, tool, research and press pages and the
// route-served AI surfaces state the room count the database holds, the same
// figure /api/ai/facts serves, and never more than it.
//
// PR #3243 made the room count live (src/lib/server/venueStats.mjs: five
// minute cache, five second timeout, the src/lib/venueCount.mjs snapshot when
// the database cannot answer). PR #3270 made the AI corpus state it. About
// forty pages with a getServerSideProps or getStaticProps, and a dozen routes
// (the knowledge graph, the research feed, the citation export, /feed.xml, the
// badge and OG cards, the MCP server, the GeoJSON directory, the dataset
// catalog, the backlink and outreach payloads) still typed the snapshot.
//
// Now:
//   - a wired page's data function returns `venueStats` (getVenueStatsProps),
//     its default export is withPageVenueStats(Page), and the page and every
//     shared component inside it read that one prop through
//     src/lib/venueStatsContext.mjs, so the server HTML and the hydrated page
//     state the same read. getStaticProps pages re-read it hourly (ISR).
//   - a route renders inside one live read (renderWithLiveVenueStats /
//     withVenueStats) or, for the async MCP server, carries it explicitly.
//   - /api/ai/geo-directory.geojson states listed and verified counts under
//     their real names; totalVerifiedVenuesInCorpus, which never counted
//     verified rooms, stays only as a deprecated alias of the listed floor.
//
// This law pins all of it, and fails a new page or route that types the
// snapshot count again.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { SNAPSHOT_VENUE_STATS, LISTED_VENUES_BY_STATE } from '../src/lib/venueCount.mjs';
import { currentVenueStats, venueStatsOr } from '../src/lib/venueClaims.mjs';
import { VenueStatsProvider, useRoomLabel, useVenueStats, withPageVenueStats } from '../src/lib/venueStatsContext.mjs';
import {
  VENUE_STATS_REVALIDATE_S,
  computeVenueStats,
  getVenueStatsProps,
  resetVenueStatsCache,
  setVenueStatsClientForTests,
} from '../src/lib/server/venueStats.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// Each test hands the stand-in database back when it ends. A root-level
// after() here would attach to every file imported into the same process.
function test(name, fn) {
  return nodeTest(name, async (t) => {
    try {
      await fn(t);
    } finally {
      setVenueStatsClientForTests(null);
      resetVenueStatsCache();
    }
  });
}

/** A chainable PostgREST stand-in that pages `rows` (or fails). */
function mockClient(rows, { error = null } = {}) {
  return {
    from() {
      let range = [0, rows.length - 1];
      const b = {
        select: () => b,
        eq: () => b,
        neq: () => b,
        is: () => b,
        not: () => b,
        or: () => b,
        in: () => b,
        order: () => b,
        range: (from, to) => { range = [from, to]; return b; },
        then: (resolve, reject) => Promise.resolve(
          error ? { data: null, error } : { data: rows.slice(range[0], range[1] + 1), error: null },
        ).then(resolve, reject),
      };
      return b;
    },
  };
}

// A live directory unlike the snapshot in every figure: twice as many rooms in
// every state plus one, some with a verification date, one more state.
const LIVE_ROWS = (() => {
  const rows = [];
  let id = 0;
  for (const [st, n] of Object.entries(LISTED_VENUES_BY_STATE)) {
    for (let i = 0; i < n * 2 + 1; i += 1) {
      rows.push({
        id: ++id, name: `Room ${id}`, city: 'City', state: st, games_offered: ['NLH', 'PLO'],
        last_verified_at: i === 0 ? '2026-11-01' : null, poker_tables: 1,
      });
    }
  }
  for (let i = 0; i < 3; i += 1) rows.push({ id: ++id, name: `Room ${id}`, city: 'City', state: 'UT', games_offered: ['NLH'], last_verified_at: null, poker_tables: 1 });
  return rows;
})();
const LIVE = computeVenueStats(LIVE_ROWS);
const SNAP = SNAPSHOT_VENUE_STATS;
const hasLabel = (body, label) => new RegExp(`(?<![\\d.])${label.replace('+', '\\+')}`).test(String(body));
const liveDb = () => setVenueStatsClientForTests(mockClient(LIVE_ROWS));
const downDb = () => setVenueStatsClientForTests(mockClient([], { error: { message: 'database down' } }));

test('the fixture differs from the snapshot in every figure a surface states', () => {
  assert.equal(LIVE.label, String(LIVE.listed));
  assert.equal(SNAP.label, String(SNAP.listed));
  assert.notEqual(LIVE.listed, SNAP.listed);
  assert.notEqual(LIVE.listed, SNAP.listed);
  assert.notEqual(LIVE.verified, SNAP.verified);
  assert.notEqual(LIVE.stateCount, SNAP.stateCount);
  assert.ok(LIVE.floor <= LIVE.listed, 'a label never exceeds the read');
});

test('a wrapped page renders its venueStats prop; an unwrapped tree renders the snapshot', () => {
  function Probe() {
    const s = useVenueStats();
    return React.createElement('p', null, `${useRoomLabel()}|${s.stateCount}|${s.verified}`);
  }
  const Page = withPageVenueStats(Probe);
  const props = JSON.parse(JSON.stringify(LIVE)); // what Next serialises into __NEXT_DATA__
  assert.equal(renderToStaticMarkup(React.createElement(Page, { venueStats: props })), `<p>${LIVE.label}|${LIVE.stateCount}|${LIVE.verified}</p>`);
  assert.equal(renderToStaticMarkup(React.createElement(Page, {})), `<p>${SNAP.label}|${SNAP.stateCount}|${SNAP.verified}</p>`);
  assert.equal(renderToStaticMarkup(React.createElement(Probe)), `<p>${SNAP.label}|${SNAP.stateCount}|${SNAP.verified}</p>`);
  for (const bad of [null, {}, { listed: 0, label: '0' }, { label: '9000+' }]) {
    assert.equal(renderToStaticMarkup(React.createElement(VenueStatsProvider, { stats: bad }, React.createElement(Probe))), `<p>${SNAP.label}|${SNAP.stateCount}|${SNAP.verified}</p>`, 'only a whole read replaces the snapshot');
  }
  // Statics on the page component survive the wrapper.
  function WithLayout() { return null; }
  WithLayout.getLayout = (p) => p;
  assert.equal(withPageVenueStats(WithLayout).getLayout, WithLayout.getLayout);
});

test('getVenueStatsProps is the live read as plain JSON, and the snapshot in an outage', async () => {
  try {
    liveDb();
    const live = await getVenueStatsProps();
    assert.equal(live.label, LIVE.label);
    assert.equal(live.source, 'live');
    assert.deepEqual(JSON.parse(JSON.stringify(live)), live, 'props are plain JSON');
    downDb();
    const down = await getVenueStatsProps();
    assert.equal(down.label, SNAP.label);
    assert.equal(down.source, 'snapshot');
  } finally {
    setVenueStatsClientForTests(null);
  }
  assert.equal(venueStatsOr(null), currentVenueStats());
  assert.equal(venueStatsOr(LIVE), LIVE);
});

function walk(dir, out = []) {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel, out);
    else if (/\.(?:js|jsx|mjs|ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
}

// A count the snapshot module exports. A page or route that imports one types
// the snapshot into its output.
const SNAPSHOT_COUNT_IMPORT = /import\s*\{([^}]*)\}\s*from\s*'[^']*\/venueCount\.mjs'/g;
const COUNT_NAMES = /\b(?:VENUE_COUNT_LABEL|VENUE_COUNT|VENUE_STATE_COUNT|VERIFIED_VENUE_COUNT|VERIFIED_LISTED_VENUES|PLO_VENUE_LABEL|NLH_VENUE_LABEL|MIXED_VENUE_LABEL|LIMIT_MIXED_VENUE_LABEL|VENUE_FLOOR_BY_GAME_SLUG|LISTED_VENUES_BY_STATE|listedVenueLabel|listedVenueCount)\b/;
const importsSnapshotCount = (src) => [...src.matchAll(SNAPSHOT_COUNT_IMPORT)].some((m) => COUNT_NAMES.test(m[1]));
const hasDataFunction = (src) => /export\s+(?:async\s+)?function\s+(?:getServerSideProps|getStaticProps)\b|export\s+const\s+(?:getServerSideProps|getStaticProps)\b/.test(src);

// The pages this change wired. Each states the live read.
const WIRED_PAGES = [
  'pages/about.js', 'pages/authors/index.js', 'pages/compare/[slug].js', 'pages/compare/index.js',
  'pages/facts.js', 'pages/hub/article.js', 'pages/hub/poker-near-me/in/[state]/index.js',
  'pages/hub/poker-near-me/in/index.js', 'pages/hub/tournaments/this-weekend.js',
  'pages/poker-rooms/guides/[city].js', 'pages/research/[slug].js',
  'pages/research/annual-state-of-poker-2026.js', 'pages/research/index.js', 'pages/rules/[slug].js',
  'pages/verification-methodology.js',
  ...['bankroll-tax-tracker', 'club-commander', 'home-poker-games', 'index', 'interactive-video-coaching',
    'poker-ai-coach', 'poker-dealer-toke-tracker', 'poker-equity-calculators', 'poker-messenger-video-calls',
    'poker-near-me', 'poker-reels-social-feed', 'poker-training-games', 'poker-trivia', 'preflop-charts-matrix',
    'private-poker-clubs', 'virtual-poker-sandbox'].map((f) => `pages/features/${f}.js`),
  ...['embeds', 'format-quiz', 'index', 'poker-trip-planner', 'promo-ev-calculator', 'rake-calculator',
    'straddle-calculator', 'table-selection-calculator', 'who-wins-calculator'].map((f) => `pages/tools/${f}.js`),
];

// Pages PR #3243 already made live by passing their own figures as props
// (a venueCountLabel prop, or the stats getStateRooms returns). They may keep
// the snapshot import as the default of that prop.
const LIVE_BY_OWN_PROP = new Map([
  ['pages/poker-rooms/index.js', /venueCountLabel: stats\.label/],
  ['pages/poker-rooms/states/[state].js', /getStateRooms\(/],
  ['pages/poker-rooms/states/index.js', /getVenueStats\(/],
  ['pages/poker-rooms/by-game/[game].js', /getVenueStats\(/],
]);

test('every wired page reads the live stats in its data function and renders them through the page read', () => {
  assert.ok(WIRED_PAGES.length >= 40, `expected the wired pages, listed ${WIRED_PAGES.length}`);
  for (const rel of WIRED_PAGES) {
    const src = read(rel);
    assert.ok(hasDataFunction(src), `${rel} has a data function`);
    assert.ok(!importsSnapshotCount(src), `${rel} imports a snapshot count from venueCount.mjs; read it from the page read`);
    assert.doesNotMatch(src, /\$?\{(?:VENUE_COUNT_LABEL|VENUE_STATE_COUNT|VERIFIED_VENUE_COUNT)\}/, `${rel} interpolates a snapshot constant`);
    assert.match(src, /venueStats: (?:await getVenueStatsProps\(\)|venueStatsProps\()/, `${rel} returns venueStats from its data function`);
    assert.match(src, /^export default withPageVenueStats\(\w+\);$/m, `${rel} hands its venueStats prop to the page read`);
    if (/export async function getStaticProps/.test(src)) {
      assert.match(src, /revalidate: VENUE_STATS_REVALIDATE_S/, `${rel} re-reads the count on an ISR window`);
    }
    assert.doesNotMatch(src, /export async function getStaticProps[\s\S]*revalidate: false/, `${rel} must not freeze the count at build`);
  }
  assert.equal(VENUE_STATS_REVALIDATE_S, 3600);
});

test('no page with a data function types the snapshot count, and the shared components read the page read', () => {
  const pages = walk('pages').filter((f) => !f.startsWith(path.join('pages', 'api')));
  assert.ok(pages.length > 300, `expected the whole pages/ tree, found ${pages.length}`);
  const offenders = [];
  let withData = 0;
  for (const rel of pages) {
    const src = read(rel);
    if (!hasDataFunction(src)) continue;
    withData += 1;
    if (!importsSnapshotCount(src)) continue;
    const own = LIVE_BY_OWN_PROP.get(rel);
    if (own && own.test(src)) continue;
    offenders.push(rel);
  }
  assert.ok(withData > 100, `expected the pages with data functions, found ${withData}`);
  assert.deepEqual(offenders, [], `these pages can read live stats but state the snapshot:\n  ${offenders.join('\n  ')}`);

  for (const rel of [
    'src/components/seo/SmarterConversionCta.jsx',
    'src/components/features/FeatureLanderLayout.js',
    'src/components/seo/HubPageSummary.js',
  ]) {
    const src = read(rel);
    assert.ok(!importsSnapshotCount(src), `${rel} imports a snapshot count; read the page read (venueStatsContext)`);
    assert.match(src, /useRoomLabel\(\)|useWithVenueStats\(\)/, `${rel} reads the page read`);
  }
  // The app shell keeps the snapshot (its static-module ceiling forbids the
  // provider there) and the shell's guest bars are client-only.
  assert.doesNotMatch(read('pages/_app.js'), /venueStatsContext/);
});

/** A minimal Next.js API response. */
function mockRes() {
  const res = { statusCode: 200, headers: {}, body: '' };
  res.setHeader = (k, v) => { res.headers[String(k).toLowerCase()] = v; return res; };
  res.getHeader = (k) => res.headers[String(k).toLowerCase()];
  res.status = (c) => { res.statusCode = c; return res; };
  res.send = (b) => { res.body = typeof b === 'string' ? b : JSON.stringify(b); return res; };
  res.json = (o) => { res.body = JSON.stringify(o); return res; };
  res.write = (b) => { res.body += String(b); return true; };
  res.end = (b) => { if (b) res.body += String(b); return res; };
  return res;
}

async function call(handler, req) {
  const res = mockRes();
  await handler({ method: 'GET', query: {}, headers: {}, url: '/', ...req }, res);
  return res;
}

const ROUTES = async () => {
  const imp = async (rel) => (await import(`../${rel}`)).default;
  const feed = await import('../pages/feed.xml.js');
  const mcp = await imp('pages/api/mcp/index.js');
  const rpc = (body) => ({ method: 'POST', body, headers: { 'content-type': 'application/json' } });
  return [
    ['/api/ai/knowledge-graph', async () => call(await imp('pages/api/ai/knowledge-graph.js'), {})],
    ['/api/feeds/research', async () => call(await imp('pages/api/feeds/research.js'), {})],
    ['/api/datasets/citation', async () => call(await imp('pages/api/datasets/citation.js'), { query: { format: 'json' } })],
    ['/api/datasets/catalog (zenodo)', async () => call(await imp('pages/api/datasets/catalog.js'), { query: { format: 'zenodo' } })],
    ['/api/seo/badge (og)', async () => call(await imp('pages/api/seo/badge.js'), { query: { mode: 'og' } })],
    ['/api/og/tool', async () => call(await imp('pages/api/og/tool.js'), { query: {} })],
    ['/api/ai/backlink-opportunities', async () => call(await imp('pages/api/ai/backlink-opportunities.js'), {})],
    ['/api/mcp?format=a2a', async () => call(mcp, { query: { format: 'a2a' } })],
    ['/api/mcp resources/read poker://press-kit', async () => call(mcp, rpc({ jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri: 'poker://press-kit' } }))],
    ['/api/mcp tools/call get_platform_feature_specs', async () => call(mcp, rpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_platform_feature_specs', arguments: {} } }))],
    ['/feed.xml', async () => {
      const res = mockRes();
      await feed.getServerSideProps({ req: { headers: {}, method: 'GET', url: '/feed.xml' }, res });
      return res;
    }],
  ];
};

test('the route-served AI surfaces state the live read end to end, and the snapshot in an outage', async () => {
  const routes = await ROUTES();
  assert.ok(routes.length >= 11);
  try {
    liveDb();
    for (const [name, run] of routes) {
      const res = await run();
      assert.equal(res.statusCode, 200, `${name} answers`);
      assert.ok(hasLabel(res.body, LIVE.label) || res.body.includes(String(LIVE.listed)) || res.body.includes(String(LIVE.stateCount)), `${name} states the live read`);
      if (/"listedVenuesCount"\s*:/.test(res.body)) {
        assert.match(res.body, new RegExp(`"listedVenuesCount"\\s*:\\s*${LIVE.listed}`), `${name} still states the snapshot listed count`);
      }
    }
    downDb();
    for (const [name, run] of routes) {
      const res = await run();
      assert.equal(res.statusCode, 200, `${name} still answers in an outage`);
      assert.ok(hasLabel(res.body, SNAP.label) || res.body.includes(String(SNAP.listed)) || res.body.includes(String(SNAP.stateCount)), `${name} states the snapshot when the database cannot answer`);
      if (/"listedVenuesCount"\s*:/.test(res.body)) {
        assert.doesNotMatch(res.body, new RegExp(`"listedVenuesCount"\\s*:\\s*${LIVE.listed}`), `${name} must not keep a stale live listed count after a failed read`);
      }
    }
  } finally {
    setVenueStatsClientForTests(null);
    resetVenueStatsCache();
  }
});

test('/api/ai/geo-directory.geojson names its counts truthfully and keeps the old field as a deprecated alias', async () => {
  const handler = (await import('../pages/api/ai/geo-directory.geojson.js')).default;
  try {
    liveDb();
    const live = JSON.parse((await call(handler, {})).body).metadata;
    assert.equal(live.listedVenuesCount, LIVE.listed);
    assert.equal(live.listedVenuesLabel, LIVE.label);
    assert.equal(live.venuesWithRecordedVerificationCount, LIVE.verified);
    assert.equal(live.venueCountsSource, 'live');
    // The old name never counted verified rooms: it is the listed floor.
    assert.equal(live.totalVerifiedVenuesInCorpus, LIVE.floor);
    assert.notEqual(live.totalVerifiedVenuesInCorpus, LIVE.verified);
    assert.ok(live.deprecations.some((d) => d.field === 'totalVerifiedVenuesInCorpus' && /not a verified count/.test(d.note)));
    downDb();
    const down = JSON.parse((await call(handler, {})).body).metadata;
    assert.equal(down.listedVenuesCount, SNAP.listed);
    assert.equal(down.venuesWithRecordedVerificationCount, SNAP.verified);
    assert.equal(down.venueCountsSource, 'snapshot');
  } finally {
    setVenueStatsClientForTests(null);
    resetVenueStatsCache();
  }
});

test('no route or route-served catalog types a snapshot count', () => {
  const files = [
    ...walk(path.join('pages', 'api')),
    'pages/feed.xml.js',
    'src/lib/mcp/mcpServer.mjs',
    'src/lib/seo/datasetCatalog.mjs',
    'src/lib/seo/backlinkCatalog.mjs',
    'src/lib/seo/outreachEngine.mjs',
  ];
  assert.ok(files.length > 300, `expected the whole pages/api tree, found ${files.length}`);
  const offenders = files.filter((rel) => importsSnapshotCount(read(rel)));
  assert.deepEqual(offenders, [], `these routes state the snapshot count; read venueStats (renderWithLiveVenueStats / currentRoomLabel):\n  ${offenders.join('\n  ')}`);
});
