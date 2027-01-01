/**
 * PERMANENT REGRESSION LAW SUITE - Phase 8 Lane D World Hub 5-Locale Parity & Discovery SEO
 * (`P8-15` .. `P8-16`)
 *
 * Covers:
 *   1. Route Budget Law: `+0` new files under `pages/` (preserving Vercel route ceiling).
 *   2. P8-15 [100% 5-Locale Player App Parity]:
 *      - All 5 locales (`en`, `es`, `vi`, `zh`, `ko`) in `playerLocaleCatalog.js` share 100%
 *        key parity (`0` missing keys in any locale), zero empty values, and zero `U+2013`/`U+2014` dashes.
 *      - Local `src/lib/commander/playerLocaleCatalog.js` and vendored
 *        `vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js` resolve identically.
 *      - Every single `/hub/commander/**` page (`40/40` pages, including all 13 Phase 8 pages)
 *        imports and calls `usePlayerLocale`, transpiles cleanly, and preserves SSR `'en'` defaults
 *        while translating across `'es'`, `'vi'`, `'zh'`, and `'ko'`.
 *   3. P8-16 [Dynamic Discovery OpenGraph, Canonical Links, XSS-Safe JSON-LD & Visibility Hygiene]:
 *      - `src/components/commander/CommanderDiscoverySeoHead.jsx` emits `<title>` (or suppresses
 *        duplicate `<title>` when `omitTitle={true}`), `<meta name="description">`,
 *        `<link rel="canonical">` anchored to `https://smarter.poker/...`, OpenGraph
 *        (`og:title`, `og:description`, `og:url`, `og:type`, `og:site_name`, `og:image`),
 *        Twitter Card (`twitter:card`, `twitter:title`, `twitter:description`), and
 *        XSS-escaped (`\u003c`, `\u003e`, `\u0026`) `<script type="application/ld+json">`.
 *      - Supports `schemaType: 'venue' | 'tournament' | 'league' | 'home_game' | 'collection'`
 *        (`EntertainmentBusiness`, `SportsEvent`, `CollectionPage`), never leaks raw `</script>`
 *        breakout payloads, and never leaks private home-game street addresses/ZIPs/coordinates.
 *      - Mounted across all 7 public discovery pages without conflicting duplicate `<title>` tags.
 *      - `pages/club-commander/demo.js` skips `setInterval` ticks when
 *        `document.visibilityState === 'hidden'`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  SUPPORTED_PLAYER_LOCALES,
  PLAYER_LOCALE_OPTIONS,
  tPlayer,
  getPlayerLocaleCatalog,
} from '../src/lib/commander/playerLocaleCatalog.js';
import {
  SUPPORTED_PLAYER_LOCALES as VENDOR_LOCALES,
  getPlayerLocaleCatalog as getVendorCatalog,
} from '../vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const renderer = require('react-test-renderer');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walkFiles(relDir) {
  const absDir = path.join(ROOT, relDir);
  const out = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const childRel = path.posix.join(relDir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(childRel));
    } else if (entry.isFile()) {
      out.push(childRel);
    }
  }
  return out.sort();
}

function transpileCommonJs(relPath) {
  const src = read(relPath);
  const result = ts.transpileModule(src, {
    fileName: relPath,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const errors = (result.diagnostics || []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error
  );
  assert.equal(
    errors.length,
    0,
    `${relPath} failed TypeScript/JSX parse: ${errors.map((e) => e.messageText).join('; ')}`
  );
  return result.outputText;
}

function evalTranspiledModule(relPath, customMocks = {}, globals = {}) {
  const code = transpileCommonJs(relPath);
  const mod = { exports: {} };
  const stubIcon = (props) => React.createElement('span', props);
  const iconProxy = new Proxy({}, { get: () => stubIcon });

  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    URLSearchParams,
    URL,
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    ...globals,
    require(spec) {
      if (spec in customMocks) return customMocks[spec];
      if (spec === 'react' || spec === 'react/jsx-runtime') return require(spec);
      if (spec === 'lucide-react') return iconProxy;
      if (spec === 'next/head') {
        return {
          __esModule: true,
          default: ({ children }) => React.createElement('div', { 'data-testid': 'next-head-mock' }, children),
        };
      }
      if (spec === 'next/link') {
        return {
          __esModule: true,
          default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
        };
      }
      if (spec.endsWith('/SEOHead') || spec.endsWith('/NextStepSessionChain')) {
        return { __esModule: true, default: () => null };
      }
      if (spec.endsWith('/edgeCacheHeaders.mjs')) {
        return { setPublicSeoHtmlCache: () => {} };
      }
      if (spec.endsWith('/UniversalHeader')) {
        return { __esModule: true, default: () => null };
      }
      if (spec.endsWith('/commanderPlans.mjs')) return require('../src/lib/commanderPlans.mjs');
      if (spec.endsWith('/structureSheetImporter.mjs')) return require('../src/lib/growth/structureSheetImporter.mjs');
      if (/\/(?:ClubCommanderSeoFooterKit|CommanderDemo(?:Callout|Form)|CommanderRoomQuotes|ClubCommanderLiveDemoClient)$/.test(spec)) {
        return { __esModule: true, default: () => null };
      }
      return require(spec);
    },
  });
  return mod.exports;
}

const PHASE8_13_LOCALE_PAGES = [
  ['pages/hub/commander/home-games/index.js', ['hg_hub_title', 'hg_tab_my_games', 'hg_tab_discover', 'hg_tab_calendar']],
  ['pages/hub/commander/home-games/create.js', ['hg_create_title', 'hg_create_checklist_title', 'hg_create_name_heading']],
  ['pages/hub/commander/home-games/join.js', ['hg_join_joining_title', 'hg_join_go_to_game', 'hg_join_could_not_join']],
  ['pages/hub/commander/home-games/[id].js', ['hg_detail_title', 'hg_detail_loading', 'hg_detail_not_found']],
  ['pages/hub/commander/home-games/[id]/manage.js', ['hg_manage_title', 'hg_manage_loading', 'hg_manage_schedule_btn']],
  ['pages/hub/commander/home-games/[id]/roster.js', ['hg_roster_title', 'hg_roster_announce', 'hg_roster_empty']],
  ['pages/hub/commander/responsible-gaming/index.js', ['rg_title', 'rg_spending_limits', 'rg_save_limits', 'rg_self_exclusion']],
  ['pages/hub/commander/tournament/[id]/clock.js', ['trn_clock_tab_clock', 'trn_clock_next_level', 'trn_clock_prize_pool']],
  ['pages/hub/commander/tournament/[id]/register.js', ['trn_reg_title', 'trn_reg_register_now', 'trn_reg_blind_structure']],
  ['pages/hub/commander/tournaments/index.js', ['trn_hub_title', 'trn_filter_all', 'trn_card_register_now', 'trn_empty_title']],
  ['pages/hub/commander/rate-table.js', ['rate_table_title', 'rate_table_thanks', 'rate_table_submit']],
  ['pages/hub/commander/profile/achievements.js', ['ach_title', 'ach_progress', 'ach_empty']],
  ['pages/hub/commander/faq.js', ['faq_title', 'faq_search_placeholder', 'faq_still_questions', 'faq_contact_btn']],
];

const PHASE8_7_DISCOVERY_PAGES = [
  'pages/hub/commander/venues/[id].js',
  'pages/hub/commander/venue/[id].js',
  'pages/hub/commander/tournament-hub.js',
  'pages/hub/commander/leagues/index.js',
  'pages/hub/commander/leagues/[id].js',
  'pages/hub/commander/home-games/index.js',
  'pages/hub/commander/home-games/[id].js',
];

const BANNED_BABY_BLUE_HEX = /#(?:1981EC|00D4FF|38BDF8|60A5FA|3B82F6)(?![0-9A-Fa-f])/i;

// ── 1. Vercel Route Ceiling Law (`+0` New `pages/` Files) ────────────────────

test('Route Budget Law: Phase 8 adds +0 new files under pages/', () => {
  const statusPages = execFileSync('git', ['status', '--porcelain', 'pages/'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const addedPages = statusPages
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('??') || line.startsWith('A ') || line.startsWith(' A'));
  assert.deepEqual(
    addedPages,
    [],
    `ZERO (+0) new files allowed under pages/, found: ${addedPages.join(', ')}`
  );
});

// ── 2. P8-15: 100% 5-Locale Key Parity & 100% `/hub/commander/**` Coverage ───

test('P8-15a: playerLocaleCatalog.js maintains 100% key parity (0 missing keys) across EN, ES, VI, ZH, and KO with zero en/em-dashes', () => {
  assert.deepEqual([...SUPPORTED_PLAYER_LOCALES], ['en', 'es', 'vi', 'zh', 'ko']);
  assert.deepEqual([...VENDOR_LOCALES], ['en', 'es', 'vi', 'zh', 'ko']);
  assert.equal(PLAYER_LOCALE_OPTIONS.length, 5);

  const enDict = getPlayerLocaleCatalog('en');
  const enKeys = Object.keys(enDict).sort();
  assert.ok(enKeys.length >= 260, `Expected comprehensive catalog (>=260 keys), found ${enKeys.length}`);

  for (const locale of SUPPORTED_PLAYER_LOCALES) {
    const dict = getPlayerLocaleCatalog(locale);
    const vendorDict = getVendorCatalog(locale);
    assert.deepEqual(dict, vendorDict, `src/lib and vendor catalogs must match for ${locale}`);

    const keys = Object.keys(dict).sort();
    const missingInLocale = enKeys.filter((k) => !(k in dict));
    const extraInLocale = keys.filter((k) => !(k in enDict));
    assert.deepEqual(
      missingInLocale,
      [],
      `Locale '${locale}' is missing ${missingInLocale.length} key(s): ${missingInLocale.join(', ')}`
    );
    assert.deepEqual(
      extraInLocale,
      [],
      `Locale '${locale}' has unexpected extra key(s): ${extraInLocale.join(', ')}`
    );

    for (const [key, val] of Object.entries(dict)) {
      assert.equal(typeof val, 'string', `${locale}.${key} must be a string`);
      assert.ok(val.trim().length > 0, `${locale}.${key} must be non-empty`);
      assert.doesNotMatch(
        val,
        /[\u2013\u2014]/,
        `${locale}.${key} must not contain U+2013/U+2014 dashes`
      );
      if (locale !== 'en') {
        assert.notEqual(val, key, `${locale}.${key} must resolve translated copy, not raw key`);
      }
    }
  }
});

test('P8-15b: 100% of /hub/commander/** player pages (all 40/40 routes, including all 13 Phase 8 pages) wire usePlayerLocale and parse cleanly', () => {
  assert.equal(PHASE8_13_LOCALE_PAGES.length, 13);

  const allCommanderPages = walkFiles('pages/hub/commander').filter((f) => f.endsWith('.js'));
  assert.ok(
    allCommanderPages.length >= 27,
    `Expected all /hub/commander/** pages, found ${allCommanderPages.length}`
  );

  for (const pageRel of allCommanderPages) {
    transpileCommonJs(pageRel);
    const src = read(pageRel);
    const usesLocale = /usePlayerLocale\s*\(/.test(src);
    const isPureRedirect = !usesLocale && /\bredirect\s*:/.test(src) && !/<CommanderPageShell/.test(src);
    assert.ok(
      usesLocale || isPureRedirect,
      `${pageRel} must wire usePlayerLocale() (100% /hub/commander/** player-page coverage)`
    );
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${pageRel} must contain zero U+2013/U+2014 dashes`);
  }

  for (const [pageRel, requiredKeys] of PHASE8_13_LOCALE_PAGES) {
    const src = read(pageRel);
    assert.match(src, /usePlayerLocale\s*\(/, `${pageRel} must call usePlayerLocale()`);
    assert.match(src, /<PlayerLocaleSwitcher\b/, `${pageRel} must mount <PlayerLocaleSwitcher />`);
    for (const key of requiredKeys) {
      assert.ok(src.includes(key), `${pageRel} must wire localized catalog key '${key}'`);
      for (const locale of SUPPORTED_PLAYER_LOCALES) {
        const rendered = tPlayer(key, locale, { unlocked: 3, total: 10, count: 5, num: 7 });
        assert.ok(rendered && rendered !== key, `${locale}.${key} must render translated text`);
      }
    }
  }
});

// ── 3. P8-16: CommanderDiscoverySeoHead OpenGraph, Canonical & XSS-Safe JSON-LD

test('P8-16a: CommanderDiscoverySeoHead emits canonical, OpenGraph, Twitter Card, and XSS-escaped JSON-LD across all 5 schemaTypes while shielding home-game street addresses', () => {
  const seoHeadSrc = read('src/components/commander/CommanderDiscoverySeoHead.jsx');
  assert.doesNotMatch(seoHeadSrc, /[\u2013\u2014]/, 'CommanderDiscoverySeoHead must contain zero en/em-dashes');
  assert.doesNotMatch(seoHeadSrc, BANNED_BABY_BLUE_HEX, 'CommanderDiscoverySeoHead must contain zero banned baby-blue hexes');

  const seoMod = evalTranspiledModule('src/components/commander/CommanderDiscoverySeoHead.jsx');

  // 1. Canonical URL normalization
  assert.equal(
    seoMod.buildCommanderCanonicalUrl('/hub/venues/1828/?utm_source=x#top'),
    'https://smarter.poker/hub/venues/1828'
  );
  assert.equal(
    seoMod.buildCommanderCanonicalUrl('/hub/commander/tournament-hub?id=trn-77&utm_medium=share'),
    'https://smarter.poker/hub/commander/tournament-hub?id=trn-77'
  );
  assert.equal(
    seoMod.buildCommanderCanonicalUrl('/hub/commander/venues/[id]', '/hub/commander/venues'),
    'https://smarter.poker/hub/commander/venues'
  );

  // 2. XSS breakout payload test (<script>, </script>, <!--, &)
  const xssAttemptName = 'Lodge </script><script>alert("xss")</script> & Poker <!-- Club';
  let tree;
  renderer.act(() => {
    tree = renderer.create(
      React.createElement(seoMod.default, {
        schemaType: 'venue',
        title: 'Lodge Card Club Poker Room',
        description: 'Live Cash Waitlists And Daily Poker Tournaments In Round Rock, TX.',
        canonical: '/hub/venues/1828',
        ogImage: '/images/og-club-commander.jpg',
        entity: {
          id: 1828,
          name: xssAttemptName,
          address: '100 Main St',
          city: 'Round Rock',
          state: 'TX',
        },
      })
    );
  });

  const titleEl = tree.root.findByType('title');
  assert.equal(titleEl.children.join(''), 'Lodge Card Club Poker Room | Smarter.Poker');

  const canonEl = tree.root.findByProps({ rel: 'canonical' });
  assert.equal(canonEl.props.href, 'https://smarter.poker/hub/venues/1828');

  assert.equal(
    tree.root.findByProps({ property: 'og:title' }).props.content,
    'Lodge Card Club Poker Room'
  );
  assert.equal(
    tree.root.findByProps({ property: 'og:description' }).props.content,
    'Live Cash Waitlists And Daily Poker Tournaments In Round Rock, TX.'
  );
  assert.equal(
    tree.root.findByProps({ property: 'og:url' }).props.content,
    'https://smarter.poker/hub/venues/1828'
  );
  assert.equal(tree.root.findByProps({ property: 'og:type' }).props.content, 'website');
  assert.equal(tree.root.findByProps({ property: 'og:site_name' }).props.content, 'Smarter.Poker');
  assert.equal(
    tree.root.findByProps({ property: 'og:image' }).props.content,
    'https://smarter.poker/images/og-club-commander.jpg'
  );
  assert.equal(
    tree.root.findByProps({ name: 'twitter:card' }).props.content,
    'summary_large_image'
  );
  assert.equal(
    tree.root.findByProps({ name: 'twitter:title' }).props.content,
    'Lodge Card Club Poker Room'
  );
  assert.equal(
    tree.root.findByProps({ name: 'twitter:description' }).props.content,
    'Live Cash Waitlists And Daily Poker Tournaments In Round Rock, TX.'
  );

  const scriptEl = tree.root.findByProps({ type: 'application/ld+json' });
  const rawJsonLd = scriptEl.props.dangerouslySetInnerHTML.__html;
  assert.ok(rawJsonLd.includes('\\u003c/script\\u003e'), 'must escape </script> with \\u003c/\\u003e');
  assert.ok(rawJsonLd.includes('\\u0026'), 'must escape & with \\u0026');
  assert.equal(rawJsonLd.includes('</script>'), false, 'must NEVER emit raw </script>');
  assert.equal(rawJsonLd.includes('<script>'), false, 'must NEVER emit raw <script>');
  assert.equal(rawJsonLd.includes('<!--'), false, 'must NEVER emit raw <!--');

  const parsedVenueDoc = JSON.parse(rawJsonLd);
  assert.equal(parsedVenueDoc['@context'], 'https://schema.org');
  assert.equal(parsedVenueDoc['@type'], 'EntertainmentBusiness');
  assert.equal(parsedVenueDoc.name, xssAttemptName);
  assert.equal(parsedVenueDoc.address.addressLocality, 'Round Rock');
  assert.equal(parsedVenueDoc.address.addressRegion, 'TX');
  renderer.act(() => tree.unmount());

  // 3. omitTitle={true} suppresses duplicate <title> when paired alongside <SEOHead>
  let companionTree;
  renderer.act(() => {
    companionTree = renderer.create(
      React.createElement(seoMod.default, {
        omitTitle: true,
        schemaType: 'collection',
        title: 'Poker Leagues',
        description: 'Season Long Poker Leagues.',
        canonical: '/hub/commander/leagues',
      })
    );
  });
  assert.equal(companionTree.root.findAllByType('title').length, 0);
  const parsedCollection = JSON.parse(
    companionTree.root.findByProps({ type: 'application/ld+json' }).props.dangerouslySetInnerHTML.__html
  );
  assert.equal(parsedCollection['@type'], 'CollectionPage');
  renderer.act(() => companionTree.unmount());

  // 4. Tournament & League -> SportsEvent
  const tournSchema = seoMod.buildCommanderDiscoverySchema({
    schemaType: 'tournament',
    title: '$500 Deepstack Championship',
    canonicalUrl: 'https://smarter.poker/hub/commander/tournament-hub?id=trn-9',
    entity: {
      name: '$500 Deepstack Championship',
      scheduled_start: '2026-12-30T19:00:00Z',
      status: 'registration',
      venue_name: 'Champions Club Houston',
      city: 'Houston',
      state: 'TX',
    },
  });
  assert.equal(tournSchema['@context'], 'https://schema.org');
  assert.equal(tournSchema['@type'], 'SportsEvent');
  assert.equal(tournSchema.startDate, '2026-12-30T19:00:00Z');
  assert.equal(tournSchema.eventStatus, 'https://schema.org/EventScheduled');
  assert.equal(tournSchema.location.name, 'Champions Club Houston');

  const leagueSchema = seoMod.buildCommanderDiscoverySchema({
    schemaType: 'league',
    title: 'Austin Winter League',
    canonicalUrl: 'https://smarter.poker/hub/commander/leagues/lg-1',
    entity: {
      name: 'Austin Winter League',
      start_date: '2027-01-05',
      status: 'active',
      venue_name: 'Texas Card House Austin',
    },
  });
  assert.equal(leagueSchema['@type'], 'SportsEvent');
  assert.equal(leagueSchema.name, 'Austin Winter League');

  // 5. Home Game Privacy Shield: NEVER leaks private street address, ZIP, coords, or invite code
  const homeGameSchema = seoMod.buildCommanderDiscoverySchema({
    schemaType: 'home_game',
    title: 'Austin Friday Night PLO',
    canonicalUrl: 'https://smarter.poker/hub/commander/home-games/hg-42',
    entity: {
      name: 'Austin Friday Night PLO',
      address: '742 Evergreen Terrace Apt 4B',
      street_address: '742 Evergreen Terrace',
      zip_code: '78701',
      approximate_lat: 30.2672,
      approximate_lng: -97.7431,
      invite_code: 'SECRET99',
      contact_phone: '512-555-0199',
      city: 'Austin',
      state: 'TX',
      next_game_date: '2027-01-02',
    },
  });
  const serializedHg = seoMod.serializeDiscoveryJsonLd(homeGameSchema);
  assert.equal(homeGameSchema['@type'], 'SportsEvent');
  assert.equal(homeGameSchema.location.address.addressLocality, 'Austin');
  assert.equal(homeGameSchema.location.address.addressRegion, 'TX');
  assert.equal('streetAddress' in (homeGameSchema.location.address || {}), false);
  assert.equal('postalCode' in (homeGameSchema.location.address || {}), false);
  for (const forbiddenSecret of ['742 Evergreen', '78701', '30.2672', 'SECRET99', '512-555-0199']) {
    assert.equal(
      serializedHg.includes(forbiddenSecret),
      false,
      `Home-game JSON-LD must NEVER leak private field: ${forbiddenSecret}`
    );
  }
});

test('P8-16b: CommanderDiscoverySeoHead is wired across all 7 public discovery pages with zero conflicting duplicate <title> tags', () => {
  assert.equal(PHASE8_7_DISCOVERY_PAGES.length, 7);

  for (const pageRel of PHASE8_7_DISCOVERY_PAGES) {
    transpileCommonJs(pageRel);
    const src = read(pageRel);
    assert.match(
      src,
      /import CommanderDiscoverySeoHead from '[^']+CommanderDiscoverySeoHead'/,
      `${pageRel} must import CommanderDiscoverySeoHead`
    );
    assert.match(
      src,
      /<CommanderDiscoverySeoHead\b/,
      `${pageRel} must render <CommanderDiscoverySeoHead />`
    );

    // If a page renders both <SEOHead and <CommanderDiscoverySeoHead in the same render block,
    // CommanderDiscoverySeoHead must pass omitTitle={true} so conflicting <title> tags never occur.
    if (
      pageRel === 'pages/hub/commander/leagues/index.js'
      || pageRel === 'pages/hub/commander/home-games/index.js'
      || pageRel === 'pages/hub/commander/home-games/[id].js'
    ) {
      assert.match(
        src,
        /<CommanderDiscoverySeoHead[\s\S]{0,120}?omitTitle=\{true\}/,
        `${pageRel} must pass omitTitle={true} alongside <SEOHead> to prevent duplicate <title> tags`
      );
    }
  }
});

// ── 4. P8-16c: Visibility-Aware Polling Hygiene on `pages/club-commander/demo.js`

test('P8-16c: pages/club-commander/demo.js checks document.visibilityState inside setInterval and pauses ticks when hidden', async (t) => {
  const demoSrc = read('pages/club-commander/demo.js');
  assert.match(
    demoSrc,
    /setInterval\(\(\)\s*=>\s*\{\s*if\s*\(typeof document !== 'undefined' && document\.visibilityState === 'hidden'\)\s*return;/,
    'demo.js setInterval must skip ticks when document.visibilityState === "hidden"'
  );

  let intervalTick = null;
  const fakeDocument = { visibilityState: 'visible' };

  const demoMod = evalTranspiledModule(
    'pages/club-commander/demo.js',
    {},
    {
      document: fakeDocument,
      setInterval: (fn) => {
        intervalTick = fn;
        return 77;
      },
      clearInterval: () => {
        intervalTick = null;
      },
    }
  );

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(demoMod.default));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  // Start the demo tournament clock (initial 1185s -> 19:45)
  const startBtn = tree.root.findAllByType('button').find((b) =>
    JSON.stringify(b.children).includes('Start Clock')
  );
  assert.ok(startBtn, 'Start Clock button must exist on demo.js');
  await renderer.act(async () => {
    startBtn.props.onClick();
  });
  assert.equal(typeof intervalTick, 'function', 'setInterval must be registered when clock starts');

  // Tick once while visible -> advances 19:45 -> 19:44
  await renderer.act(async () => {
    intervalTick();
  });
  assert.match(JSON.stringify(tree.toJSON()), /19","\:","44"|19:44/);

  // Hide document -> tick must be skipped (stays 19:44)
  fakeDocument.visibilityState = 'hidden';
  await renderer.act(async () => {
    intervalTick();
    intervalTick();
  });
  assert.match(JSON.stringify(tree.toJSON()), /19","\:","44"|19:44/);

  // Restore visibility -> tick resumes (19:44 -> 19:43)
  fakeDocument.visibilityState = 'visible';
  await renderer.act(async () => {
    intervalTick();
  });
  assert.match(JSON.stringify(tree.toJSON()), /19","\:","43"|19:43/);
});

test('HomeListing read-only mount check never locks SettingsTab Group Settings via onDirty', () => {
  const src = read('src/components/home-games/HomeListing.jsx');
  assert.match(
    src,
    /onDirty\?\.\(\s*saving\s*\|\|\s*changed\s*\|\|\s*!!pending\.current\s*\)/,
    'HomeListing must report onDirty only for write operations (saving) or unsaved edits, never read-only run(null) loads'
  );
  assert.doesNotMatch(
    src,
    /onDirty\?\.\(\s*busy\s*\|\|/,
    'HomeListing must not lock Group Settings fieldset during read-only mount busy state'
  );
});
