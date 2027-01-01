/**
 * POKER NEAR ME: ROUTE-FIRST SECTION ORDERING AND TOP LANDING (2026-11-28).
 *
 * Every discovery route (/hub/poker-near-me/<slug>) puts its own primary
 * section (and subsection/tool) first in document order while keeping every
 * other section stacked beneath it (always-displayed mobile standard).
 *
 * Only /hub/poker-near-me/map auto-scrolls on mount to anchor #pnm-section-map
 * under --sp-header-height; every other route lands cleanly at scrollY = 0 so
 * PokerNearMeFamilyNav, PnmImageHeader, DiscoveryStatusRail, and the route's
 * own tool appear immediately at the top without a blank placeholder band.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { describe, it } from 'node:test';

import {
  EVENT_SECTIONS,
  MORE_SECTIONS,
  MORE_TOOL_SECTIONS,
  PRIMARY_SECTIONS,
  eventSectionForSlug,
  moreSectionForSlug,
  orderedEventSections,
  orderedMoreSections,
  orderedPrimarySections,
  primarySectionForSlug,
  sectionId,
} from '../src/components/poker-near-me/pnmSections.js';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const keys = (list) => list.map((item) => item.key);

function compileMoreTabPanel() {
  const lazySource = read('src/components/poker-near-me/LazyPanel.jsx');
  const moreSource = read('src/components/poker-near-me/MoreTabPanel.jsx');

  const transpile = (src) =>
    ts.transpileModule(src, {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;

  const lazyMod = { exports: {} };
  vm.runInNewContext(transpile(lazySource), {
    require: (name) => (name === 'react' ? React : require(name)),
    module: lazyMod,
    exports: lazyMod.exports,
  });
  const LazyPanel = lazyMod.exports.default;

  const stub = (label) => () => React.createElement('div', { 'data-stub-tool': label }, label);
  const dynamicStub = (loader) => {
    const src = String(loader);
    const match = src.match(/\.\/([A-Za-z0-9_]+)/);
    return stub(match ? match[1] : 'DynamicTool');
  };

  const pnmSectionsModule = {
    MORE_SECTIONS,
    MORE_TOOL_SECTIONS,
    moreSectionForSlug,
    orderedMoreSections,
    sectionId,
  };

  const consoleModule = {
    PokerNearMeConsoleIcon: ({ name }) => React.createElement('span', { 'data-icon': name }),
    PokerNearMePanelShell: ({ as: Tag = 'div', children, className, bodyClassName, ...rest }) =>
      React.createElement(Tag, { className, ...rest }, React.createElement('div', { className: bodyClassName }, children)),
  };

  const moreMod = { exports: {} };
  vm.runInNewContext(transpile(moreSource), {
    require: (name) => {
      if (name === 'react') return React;
      if (name === 'next/dynamic') return dynamicStub;
      if (name === './LazyPanel') return { __esModule: true, default: LazyPanel };
      if (name === './pnmSections') return pnmSectionsModule;
      if (name === './PokerNearMeConsole') return consoleModule;
      throw new Error(`Unexpected MoreTabPanel dependency: ${name}`);
    },
    module: moreMod,
    exports: moreMod.exports,
  });
  return moreMod.exports.default;
}

const MoreTabPanel = compileMoreTabPanel();

describe('orderedPrimarySections puts every route slug primary section first', () => {
  const cases = [
    ['map', 'map'],
    ['venues', 'venues'],
    ['live-games', 'live'],
    ['live', 'live'],
    ['saved', 'saved'],
    ['events', 'events'],
    ['daily-tournaments', 'events'],
    ['daily', 'events'],
    ['tours', 'events'],
    ['series', 'events'],
    ['events-calendar', 'events'],
    ['calendar', 'events'],
    ['more', 'more'],
    ['roadtrip', 'more'],
    ['alerts', 'more'],
    ['social', 'more'],
    ['nearmenow', 'more'],
    ['tripcost', 'more'],
  ];

  for (const [slug, expectedFirst] of cases) {
    it(`places ${expectedFirst} first for route slug "${slug}" and keeps all ${PRIMARY_SECTIONS.length} sections`, () => {
      assert.equal(primarySectionForSlug(slug), expectedFirst);
      const ordered = orderedPrimarySections(slug);
      assert.equal(ordered[0].key, expectedFirst);
      assert.equal(ordered.length, PRIMARY_SECTIONS.length);
      assert.deepEqual(
        keys(ordered).slice(1),
        keys(PRIMARY_SECTIONS).filter((k) => k !== expectedFirst),
      );
    });
  }

  it('falls back cleanly to canonical order for empty or unknown slugs', () => {
    assert.equal(primarySectionForSlug(null), null);
    assert.equal(primarySectionForSlug('unknown-route'), null);
    assert.deepEqual(keys(orderedPrimarySections(null)), keys(PRIMARY_SECTIONS));
    assert.deepEqual(keys(orderedPrimarySections('unknown-route')), keys(PRIMARY_SECTIONS));
  });

  it('handles array router.query values identically to strings', () => {
    assert.deepEqual(keys(orderedPrimarySections(['roadtrip'])), keys(orderedPrimarySections('roadtrip')));
    assert.deepEqual(keys(orderedPrimarySections(['MAP'])), keys(orderedPrimarySections('map')));
  });
});

describe('orderedEventSections puts the requested event subsection first', () => {
  const cases = [
    ['daily', 'daily'],
    ['daily-tournaments', 'daily'],
    ['tours', 'tours'],
    ['series', 'series'],
    ['calendar', 'calendar'],
    ['events-calendar', 'calendar'],
  ];

  for (const [slug, expectedFirst] of cases) {
    it(`places ${expectedFirst} first for "${slug}" and keeps all 4 event subsections`, () => {
      assert.equal(eventSectionForSlug(slug), expectedFirst);
      const ordered = orderedEventSections(slug);
      assert.equal(ordered[0].key, expectedFirst);
      assert.deepEqual(
        keys(ordered).slice(1),
        keys(EVENT_SECTIONS).filter((k) => k !== expectedFirst),
      );
    });
  }

  it('keeps canonical order for non-subsection slugs like events, venues, and roadtrip', () => {
    for (const slug of ['events', 'venues', 'map', 'roadtrip', null]) {
      assert.equal(eventSectionForSlug(slug), null);
      assert.deepEqual(keys(orderedEventSections(slug)), keys(EVENT_SECTIONS));
    }
  });
});

describe('orderedMoreSections puts the requested discovery tool first', () => {
  for (const tool of ['roadtrip', 'alerts', 'social', 'nearmenow', 'tripcost', 'besttime']) {
    it(`places ${tool} first for "${tool}" and keeps all 6 tools`, () => {
      assert.equal(moreSectionForSlug(tool), tool);
      const ordered = orderedMoreSections(tool);
      assert.equal(ordered[0].key, tool);
      assert.equal(ordered.length, 6);
      assert.deepEqual(
        keys(ordered).slice(1),
        keys(MORE_TOOL_SECTIONS).filter((k) => k !== tool),
      );
    });
  }

  it('keeps canonical order (besttime..tripcost) for "more" and non-tool slugs', () => {
    for (const slug of ['more', 'venues', 'map', 'series', null]) {
      assert.equal(moreSectionForSlug(slug), null);
      assert.deepEqual(keys(orderedMoreSections(slug)), ['besttime', 'roadtrip', 'social', 'alerts', 'nearmenow', 'tripcost']);
    }
  });
});

describe('MoreTabPanel renders the leading tool first and keeps all 6 tools stacked', () => {
  const baseProps = {
    activeMoreTab: 'overview',
    setActiveMoreTab: () => {},
    allVenuesForMap: [],
    venues: [],
    userLocation: null,
    userId: null,
    user: null,
    dailyTournaments: [],
    series: [],
    gpsLocationLabel: '',
    geofenceStatus: 'idle',
    pushPermission: 'denied',
    requestPushPermission: () => {},
    setPushPermission: () => {},
    guardAction: () => true,
    requestGpsLocation: () => {},
    setActiveTab: () => {},
    router: { push: () => {} },
    openVenueModal: () => {},
    requireOnline: () => true,
  };

  const sectionOrder = (html) => [...html.matchAll(/id="pnm-section-([a-z]+)"/g)].map((m) => m[1]);

  it('renders roadtrip first and eager on /roadtrip, with overview and all 5 other tools lazy beneath it', () => {
    const html = renderToStaticMarkup(React.createElement(MoreTabPanel, { ...baseProps, entrySlug: 'roadtrip' }));
    assert.deepEqual(sectionOrder(html), ['roadtrip', 'besttime', 'social', 'alerts', 'nearmenow', 'tripcost']);
    assert.ok(html.indexOf('id="pnm-section-roadtrip"') < html.indexOf('class="more-tools-overview"'));
    assert.ok(html.indexOf('class="more-tools-overview"') < html.indexOf('id="pnm-section-besttime"'));
    const roadtripSlice = html.slice(html.indexOf('id="pnm-section-roadtrip"'), html.indexOf('class="more-tools-overview"'));
    assert.match(roadtripSlice, /data-mounted="true"/);
    assert.match(roadtripSlice, /data-stub-tool="RoadTripPlanner"/);
    const trailingSlice = html.slice(html.indexOf('id="pnm-section-besttime"'));
    assert.equal((trailingSlice.match(/data-mounted="false"/g) || []).length, 5);
  });

  it('renders alerts first and eager on /alerts, with overview and all 5 other tools lazy beneath it', () => {
    const html = renderToStaticMarkup(React.createElement(MoreTabPanel, { ...baseProps, entrySlug: 'alerts' }));
    assert.deepEqual(sectionOrder(html), ['alerts', 'besttime', 'roadtrip', 'social', 'nearmenow', 'tripcost']);
    assert.ok(html.indexOf('id="pnm-section-alerts"') < html.indexOf('class="more-tools-overview"'));
    const alertsSlice = html.slice(html.indexOf('id="pnm-section-alerts"'), html.indexOf('class="more-tools-overview"'));
    assert.match(alertsSlice, /data-mounted="true"/);
    assert.match(alertsSlice, /data-stub-tool="TournamentAlerts"/);
    const trailingSlice = html.slice(html.indexOf('id="pnm-section-besttime"'));
    assert.equal((trailingSlice.match(/data-mounted="false"/g) || []).length, 5);
  });

  it('renders overview first and all 6 tools in canonical order on /more', () => {
    const html = renderToStaticMarkup(React.createElement(MoreTabPanel, { ...baseProps, entrySlug: 'more' }));
    assert.deepEqual(sectionOrder(html), ['besttime', 'roadtrip', 'social', 'alerts', 'nearmenow', 'tripcost']);
    assert.ok(html.indexOf('class="more-tools-overview"') < html.indexOf('id="pnm-section-besttime"'));
    assert.equal((html.match(/data-mounted="false"/g) || []).length, 6);
  });
});

describe('[pnmTab].js route-first entry and lazy mounting contract', () => {
  const page = read('pages/hub/poker-near-me/[pnmTab].js');

  it('only auto-scrolls to map on the /map route; all other routes land cleanly at scrollY = 0', () => {
    assert.match(page, /const landingSection = initialRouteSlug === 'map' \? 'map' : null;/);
    assert.doesNotMatch(page, /const landingSection = 'map';/);
  });

  it('keeps entrySlug tied to requestedCanonicalSlug so in-page anchor clicks never reshuffle sections', () => {
    assert.match(page, /const \[entrySlug, setEntrySlug\] = useState\(requestedCanonicalSlug \|\| 'venues'\);/);
    assert.match(page, /orderedPrimarySections\(entrySlug\)\.filter\(\(tab\) => tab\.key === leadingPrimary \|\| openedSections\[tab\.key\]\)\.map\(/);
    assert.match(page, /orderedEventSections\(entrySlug\)\.map\(/);
    assert.match(page, /<MoreTabPanel[\s\S]*?entrySlug=\{entrySlug\}/);
  });

  it('keeps non-leading venues and saved panels lazy behind matching placeholders', () => {
    assert.match(page, /<LazyPanel\s+eager=\{leadingPrimary === 'venues'\}\s+placeholder=\{<CardSkeletons count=\{VENUE_SKELETON_CARDS\} \/>\}/);
    assert.match(page, /<LazyPanel eager=\{leadingPrimary === 'saved'\} minHeight=\{260\}>/);
    assert.match(page, /<LazyPanel eager=\{leadingPrimary === 'map'\} minHeight=\{360\}>/);
    assert.match(page, /<LazyPanel eager=\{leadingPrimary === 'live'\} minHeight=\{320\}>/);
  });
});
