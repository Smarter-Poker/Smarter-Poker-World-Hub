/**
 * Phase 19 World Hub Conversion Surfaces, Evidence Batch Approval UI,
 * Structure Flyer Importer, Charity Sponsor TV Rotation, Waitlist Warmup Bridge
 * & External Shadow-DOM Embed Widget Verification Suite
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  convertImportedLevelsToClockBlinds,
  estimateMetroActivePlayerDemand,
  parseTournamentStructureText,
} from '../src/lib/growth/structureSheetImporter.mjs';
import * as pokerLeadEngineMod from '../src/lib/growth/pokerLeadEngine.mjs';
import * as commanderPlansMod from '../src/lib/commanderPlans.mjs';
import * as commanderDemoRequestMod from '../src/lib/growth/commanderDemoRequest.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PHASE19_OWNED_FILES = [
  'src/lib/growth/structureSheetImporter.mjs',
  'src/components/growth/clients/AdminGrowthLeadsClient.jsx',
  'src/components/growth/clients/PokerRoomRoiCalculatorClient.jsx',
  'src/components/growth/clients/ClubCommanderLiveDemoClient.jsx',
  'src/components/growth/clients/TvSpectatorClient.jsx',
  'src/components/growth/clients/TableScanClient.jsx',
  'src/components/growth/clients/HomeGameStartClient.jsx',
  'src/components/growth/clients/CharityPokerStartClient.jsx',
  'src/components/growth/clients/BarLeagueStartClient.jsx',
  'src/components/growth/UnclaimedVenueB2BClaimCard.jsx',
  'src/components/commander/CommanderEmbedBuilder.jsx',
  'pages/club-commander/demo.js',
  'pages/tools/embeds.js',
  'public/embed/live-floor.js',
];

function loadTranspiledComponent(relPath, customMocks = {}) {
  const ts = require('typescript');
  const React = require('react');
  const src = read(relPath);
  const transpiled = ts.transpileModule(src, {
    fileName: relPath,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const errors = (transpiled.diagnostics || []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error
  );
  assert.equal(
    errors.length,
    0,
    `${relPath} failed TypeScript/JSX parse: ${errors.map((e) => e.messageText).join('; ')}`
  );

  const structureImporterMod = {
    parseTournamentStructureText,
    convertImportedLevelsToClockBlinds,
    estimateMetroActivePlayerDemand,
  };

  const mod = { exports: {} };
  vm.runInNewContext(transpiled.outputText, {
    module: mod,
    exports: mod.exports,
    Buffer,
    URL,
    URLSearchParams,
    AbortController,
    AbortSignal,
    Intl,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    console,
    process: customMocks.process || { env: {} },
    fetch: customMocks.fetch || (async () => ({ ok: true, status: 200, json: async () => ({}) })),
    require(spec) {
      if (spec === 'node:crypto' || spec === 'crypto') return crypto;
      if (spec === 'react' || spec === 'react/jsx-runtime') return require(spec);
      if (spec === 'next/link') {
        return {
          __esModule: true,
          default: ({ href, children, prefetch: _p, ...rest }) =>
            React.createElement('a', { href: String(href || ''), ...rest }, children),
        };
      }
      if (spec === 'next/head') {
        return {
          __esModule: true,
          default: ({ children }) => React.createElement(React.Fragment, null, children),
        };
      }
      if (spec === 'next/router') {
        return {
          useRouter: () =>
            customMocks.router || {
              isReady: true,
              pathname: '/',
              asPath: '/',
              query: {},
              replace: () => {},
              push: () => {},
            },
        };
      }
      if (spec.endsWith('structureSheetImporter.mjs')) return structureImporterMod;
      if (spec.endsWith('pokerLeadEngine.mjs')) return pokerLeadEngineMod;
      if (spec.endsWith('commanderPlans.mjs')) return commanderPlansMod;
      if (spec.endsWith('commanderDemoRequest.mjs')) return commanderDemoRequestMod;
      if (spec.includes('clubArenaNav')) {
        return {
          isClubArenaHref: (h) => String(h || '').startsWith('/hub/club-arena'),
        };
      }
      if (spec.includes('firstTouch')) {
        return { firstTouchMetadata: () => ({}) };
      }
      if (spec.includes('homeGameSolvers')) {
        return {
          settleHomeGameCashLedger: () => ({
            balanced: true,
            totalBuyIn: 600,
            totalCashOut: 600,
            discrepancy: 0,
            transfers: [],
          }),
        };
      }
      if (spec.includes('chop-calculator')) {
        return { solveChop: () => ({ players: [] }) };
      }
      if (spec.includes('blindClockAudio')) {
        return { announceBlindLevel: () => {}, playBlindClockChime: () => {} };
      }
      if (spec.includes('qrSvg')) {
        return { renderQrSvgString: () => '<svg></svg>' };
      }
      if (spec.includes('stateCharityGuides')) {
        return {
          CHARITY_COMPLIANCE_DISCLAIMER: 'Consult state regulator.',
          STATE_CHARITY_GUIDES: [
            {
              code: 'TX',
              name: 'Texas',
              slug: 'texas',
              agencyName: 'Texas AG',
              agencyUrl: 'https://www.texasattorneygeneral.gov',
              recommendedPrizeMode: 'prize_in_kind',
              summary: 'Texas charity poker summary.',
            },
          ],
          getStateCharityGuide: () => null,
        };
      }
      if (spec.includes('authUtils')) {
        return { getAccessToken: () => null, getAuthUserId: () => null };
      }
      if (spec.includes('adminClientFetch')) {
        return {
          adminFetch: async () => ({ response: null, redirected: false }),
          buildAdminMfaHref: () => '/admin/mfa',
          resolveFreshAccessToken: async () => null,
        };
      }
      if (spec.includes('supabase')) {
        return {
          supabase: {
            channel: () => ({ on() { return this; }, subscribe() { return this; }, send: async () => {} }),
            removeChannel: () => {},
          },
        };
      }
      if (spec.includes('edgeCacheHeaders')) {
        return { setPublicSeoHtmlCache: () => {} };
      }
      if (spec.endsWith('.css')) {
        return new Proxy({}, { get: (_t, prop) => String(prop) });
      }
      if (customMocks.modules && customMocks.modules[spec]) {
        return customMocks.modules[spec];
      }
      return {
        __esModule: true,
        default: ({ children }) => React.createElement('div', null, children || null),
      };
    },
  });

  return mod.exports;
}

test('1. structureSheetImporter deterministically parses tournament flyers, CSV rows, breaks, payouts, and partial lines', () => {
  const flyerText = [
    'Friday Night Deepstack - $150 Buy-In',
    '$25,000 Guaranteed Prize Pool',
    '30,000 Starting Chips',
    'Level 1: 100/200 (200) 20m',
    'Level 2: 200 / 400 - 15 min',
    '300/600 (600 BBA) 20 min',
    'Break 10 min',
    '4, 500, 1000, 1000, 20',
    'Level 5: 1k/2k (2k) 20m',
    'Payouts: 1st 50%, 2nd 30%, 3rd 20%',
  ].join('\n');

  const parsed = parseTournamentStructureText(flyerText);
  assert.equal(parsed.buyInDollars, 150);
  assert.equal(parsed.guaranteeDollars, 25000);
  assert.equal(parsed.startingChips, 30000);
  assert.deepEqual(parsed.payoutPercentages, [50, 30, 20]);
  assert.equal(parsed.defaultLevelMinutes, 20);
  assert.equal(parsed.parsedLevelCount, 5);
  assert.equal(parsed.levels.length, 6);

  assert.deepEqual(parsed.levels[0], {
    level: 1,
    smallBlind: 100,
    bigBlind: 200,
    bigBlindAnte: 200,
    durationMinutes: 20,
    isBreak: false,
  });
  assert.deepEqual(parsed.levels[1], {
    level: 2,
    smallBlind: 200,
    bigBlind: 400,
    bigBlindAnte: 0,
    durationMinutes: 15,
    isBreak: false,
  });
  assert.deepEqual(parsed.levels[3], {
    level: null,
    smallBlind: 0,
    bigBlind: 0,
    bigBlindAnte: 0,
    durationMinutes: 10,
    isBreak: true,
  });
  assert.deepEqual(parsed.levels[5], {
    level: 5,
    smallBlind: 1000,
    bigBlind: 2000,
    bigBlindAnte: 2000,
    durationMinutes: 20,
    isBreak: false,
  });
  assert.ok(parsed.summaryLabel.includes('5 Blind Levels'));
  assert.ok(parsed.summaryLabel.includes('$150 Buy-In'));
  assert.ok(parsed.summaryLabel.includes('$25,000 GTD'));

  const clockLevels = convertImportedLevelsToClockBlinds(parsed);
  assert.equal(clockLevels.length, 5);
  assert.equal(clockLevels[2].breakAfterMinutes, 10);
  assert.equal(clockLevels[4].ante, 2000);

  // Partial line fallback validation
  const partial = parseTournamentStructureText('100/200\nLevel 2: 200\nBreak');
  assert.equal(partial.parsedLevelCount, 2);
  assert.equal(partial.defaultLevelMinutes, 20);
  assert.equal(partial.levels[0].durationMinutes, 20);
  assert.equal(partial.levels[1].smallBlind, 200);
  assert.equal(partial.levels[1].bigBlind, 400);
  assert.equal(partial.levels[2].isBreak, true);
  assert.equal(partial.levels[2].durationMinutes, 10);

  const empty = parseTournamentStructureText('   ');
  assert.equal(empty.parsedLevelCount, 0);
  assert.deepEqual(empty.levels, []);
});

test('2. estimateMetroActivePlayerDemand computes deterministic, transparently framed 25-mile US metro reach', () => {
  const austin = estimateMetroActivePlayerDemand({ city: 'Austin', state: 'TX', tableCount: 18 });
  assert.equal(austin.cityLabel, 'Austin, TX');
  assert.ok(austin.activePlayers25Mi >= 2000);
  assert.ok(austin.monthlyRoomSearches25Mi > austin.activePlayers25Mi);
  assert.match(austin.demandHeadline, /^Estimated Local Poker Reach Within 25 Miles Of Austin, TX:/);

  const vegas = estimateMetroActivePlayerDemand({ city: 'Las Vegas', state: 'NV', tableCount: 30 });
  assert.ok(vegas.activePlayers25Mi > austin.activePlayers25Mi, 'Las Vegas outranks Austin');

  const repeatAustin = estimateMetroActivePlayerDemand({ city: 'austin', state: 'tx', tableCount: 18 });
  assert.deepEqual(repeatAustin, austin, 'estimator is 100% deterministic');
});

test('3. HomeGameStartClient, CharityPokerStartClient & BarLeagueStartClient wire 15-sec Flyer Importer cleanly', () => {
  const React = require('react');
  const ReactDOMServer = require('react-dom/server');

  for (const rel of [
    'src/components/growth/clients/HomeGameStartClient.jsx',
    'src/components/growth/clients/CharityPokerStartClient.jsx',
    'src/components/growth/clients/BarLeagueStartClient.jsx',
  ]) {
    const src = read(rel);
    assert.ok(
      src.includes('Paste Flyer Or Blind Sheet (15-Sec Auto-Setup)'),
      `${rel} missing 15-Sec Flyer Importer heading`
    );
    assert.ok(
      src.includes('parseTournamentStructureText'),
      `${rel} must wire parseTournamentStructureText`
    );
    assert.ok(
      src.includes('data-testid="structure-flyer-importer-panel"'),
      `${rel} missing structure-flyer-importer-panel testid`
    );

    const mod = loadTranspiledComponent(rel);
    const html = ReactDOMServer.renderToStaticMarkup(React.createElement(mod.default));
    assert.ok(
      html.includes('Paste Flyer Or Blind Sheet (15-Sec Auto-Setup)'),
      `${rel} SSR output missing flyer importer panel`
    );
  }
});

test('4. TvSpectatorClient renders 10s Table Sponsor Spotlight Rotation (up to 8) & Post-Event Fundraiser Recap sheets', () => {
  const tvSrc = read('src/components/growth/clients/TvSpectatorClient.jsx');
  assert.match(
    tvSrc,
    /setInterval\(\(\)\s*=>\s*\{\s*setSponsorIdx\(\(prev\)\s*=>\s*\(prev\s*\+\s*1\)\s*%\s*sponsorBanners\.length\);\s*\},\s*10000\)/,
    'TV sponsor ribbon must rotate every 10s purely in client UI without /api/ calls'
  );
  assert.ok(tvSrc.includes('Post-Event Fundraiser Recap & Next-Season Save-The-Date'));
  assert.ok(tvSrc.includes('Presenting Sponsor'));
  assert.ok(tvSrc.includes('Final Table Sponsor'));
  assert.ok(tvSrc.includes('Table Sponsor'));

  const tvMod = loadTranspiledComponent('src/components/growth/clients/TvSpectatorClient.jsx');
  assert.equal(tvMod.MAX_TV_SPONSORS, 8);

  const normPresenting = tvMod.normalizeTvSponsorItem({
    name: 'Lone Star Steakhouse',
    tier: 'Presenting Sponsor',
    tagline: 'Official Gala Dinner Partner',
  });
  assert.equal(normPresenting.name, 'Lone Star Steakhouse');
  assert.equal(normPresenting.tier, 'Presenting Sponsor');
  assert.equal(normPresenting.tagline, 'Official Gala Dinner Partner');

  const recap = tvMod.buildPostEventRecapMessages({
    eventTitle: 'Cards For Kids Gala',
    code: 'CH-GALA27',
    checkedInPlayers: 72,
    tablesActive: 8,
    levelsCompleted: 11,
    sponsors: [
      { name: 'Lone Star Steakhouse', tier: 'Presenting Sponsor', tagline: 'Dinner Sponsor' },
      { name: 'Austin Tech Partners', tier: 'Final Table Sponsor', tagline: 'Trophy Sponsor' },
    ],
    nextSeasonDate: 'October 16, 2027',
  });
  assert.ok(recap.playerReInviteText.includes('72 Players Checked In Across 8 Tables'));
  assert.ok(recap.playerReInviteText.includes('11 Blind Levels Completed'));
  assert.ok(recap.playerReInviteText.includes('https://smarter.poker/join/CH-GALA27'));
  assert.ok(recap.sponsorRenewalSheetText.includes('Lone Star Steakhouse [Presenting Sponsor]'));
  assert.ok(recap.sponsorRenewalSheetText.includes('October 16, 2027'));
});

test('5. TableScanClient renders Waitlist Warmup Bridge with hard <a href="/hub/club-arena/..."> and Player-To-Host Bounty', () => {
  const scanSrc = read('src/components/growth/clients/TableScanClient.jsx');
  assert.ok(scanSrc.includes('Waiting For Your Seat? Play Free Warmup Hands'));
  assert.ok(scanSrc.includes('Play In Another Weekly Game? Send Your Host Free 4K Clocks'));
  assert.ok(
    scanSrc.includes(
      'href={`/hub/club-arena/?warmup=1&return_clock=${encodeURIComponent(code)}&utm_source=waitlist_warmup`}'
    ),
    'must use exact warmup=1&return_clock=<code>&utm_source=waitlist_warmup link'
  );
  assert.doesNotMatch(
    scanSrc,
    /<Link[^>]*href=\{?[`'"]\/hub\/club-arena/,
    'must NEVER use Next.js <Link> for /hub/club-arena/'
  );

  const scanMod = loadTranspiledComponent('src/components/growth/clients/TableScanClient.jsx');
  assert.equal(
    scanMod.buildWaitlistWarmupArenaHref('atx-99'),
    '/hub/club-arena/?warmup=1&return_clock=ATX-99&utm_source=waitlist_warmup'
  );
  const bounty = scanMod.buildPlayerToHostBountyUrls('Chris M.');
  assert.equal(
    bounty.relativePath,
    '/start/home-game?ref_player=Chris_M.&utm_source=qr_checkin_bounty'
  );
  assert.equal(
    bounty.fullUrl,
    'https://smarter.poker/start/home-game?ref_player=Chris_M.&utm_source=qr_checkin_bounty'
  );

  const React = require('react');
  const ReactDOMServer = require('react-dom/server');
  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(scanMod.default, {
      initialCode: 'HG-WAIT01',
      initialTable: { tableCode: 'HG-WAIT01', title: 'Friday Night Game', checkedInPlayers: 9 },
    })
  );
  assert.ok(html.includes('/hub/club-arena/?warmup=1&amp;return_clock=HG-WAIT01&amp;utm_source=waitlist_warmup'));
  assert.ok(html.includes('/start/home-game?ref_player='));
});

test('6. AdminGrowthLeadsClient separates top KPIs, renders DOM Evidence approval cards, operator rollups, and non-email playbooks', () => {
  const adminSrc = read('src/components/growth/clients/AdminGrowthLeadsClient.jsx');
  assert.ok(adminSrc.includes('Inbound Funnel Leads'));
  assert.ok(adminSrc.includes('Scraped Venue Contacts'));
  assert.ok(adminSrc.includes('Attributed Active Trials &amp; Paid MRR'));
  assert.ok(adminSrc.includes("action: 'approve_outreach_lead'"));
  assert.ok(adminSrc.includes("action: 'batch_approve_tier_aplus'"));
  assert.ok(adminSrc.includes('Approve All Tier A+ Exact-Domain Leads'));
  assert.ok(adminSrc.includes('Multi-Venue Operator Rollups'));
  assert.ok(adminSrc.includes('Non-Email Venue Outreach Playbooks'));

  const adminMod = loadTranspiledComponent(
    'src/components/growth/clients/AdminGrowthLeadsClient.jsx'
  );

  const kpis = adminMod.normalizeTopSeparatedKpis({
    inboundHumanCount: 142,
    scrapedContactCount: 618,
    mrrAttribution: {
      attributedMrrCents: 149500,
      activeTrialsCount: 7,
      paidRoomsCount: 5,
    },
  });
  assert.equal(kpis.inboundHumanCount, 142);
  assert.equal(kpis.scrapedContactCount, 618);
  assert.equal(kpis.attributedMrrCents, 149500);
  assert.equal(kpis.attributedMrrFormatted, '$1,495/Mo');
  assert.equal(kpis.activeTrialsCount, 7);
  assert.equal(kpis.paidRoomsCount, 5);

  const longQuote = 'A'.repeat(210);
  const tierA = adminMod.normalizeDomEvidenceCard({
    id: 'q-1',
    outreach_status: 'queued',
    metadata: {
      domEvidence: {
        tier: 'Tier A+',
        sourceUrl: 'https://texascardhouse.com/contact',
        snippet: longQuote,
      },
      peakCrunchSignal: 'Fri 8 PM - 18 Tables Full',
      directoryHygiene: 'Stale Tournament Buy-In',
    },
  });
  assert.equal(tierA.tierLabel, 'Tier A+');
  assert.equal(tierA.tone, 'emerald');
  assert.equal(tierA.isTierAPlus, true);
  assert.equal(tierA.isApproved, false);
  assert.equal(tierA.sourceUrl, 'https://texascardhouse.com/contact');
  assert.equal(tierA.snippet.length, 160);
  assert.equal(tierA.peakCrunchLabel, 'Fri 8 PM - 18 Tables Full');
  assert.equal(tierA.directoryHygieneLabel, 'Stale Tournament Buy-In');

  const tierB = adminMod.normalizeDomEvidenceCard({
    id: 'q-2',
    approved_at: '2026-12-31T10:00:00Z',
    metadata: { domEvidence: { tier: 'Tier B' } },
  });
  assert.equal(tierB.tierLabel, 'Tier B');
  assert.equal(tierB.tone, 'cobalt');
  assert.equal(tierB.isApproved, true);

  const tierC = adminMod.normalizeDomEvidenceCard({
    id: 'q-3',
    metadata: { domEvidence: { tier: 'Tier C' } },
  });
  assert.equal(tierC.tierLabel, 'Tier C');
  assert.equal(tierC.tone, 'amber');

  const rollups = adminMod.normalizeOperatorRollups([], [
    { id: '1', organization_name: 'TCH Austin', prospect_email: 'gm@texascardhouse.com', city: 'Austin', state: 'TX', poker_tables: 18 },
    { id: '2', organization_name: 'TCH Dallas', prospect_email: 'dallas@texascardhouse.com', city: 'Dallas', state: 'TX', poker_tables: 28 },
  ]);
  assert.equal(rollups.length, 1);
  assert.equal(rollups[0].locationCount, 2);
  assert.equal(rollups[0].totalTables, 46);
  assert.ok(rollups[0].switchKitCopy.includes('1 Operator -> 2 Locations'));
  assert.ok(rollups[0].switchKitCopy.includes('$299/Mo'));

  const playbooks = adminMod.normalizeNonEmailVenuePlaybooks({
    phoneOnly: [{ id: 'p1', name: 'Alamo Social Club', city: 'San Antonio', state: 'TX', phone: '(210) 555-0144' }],
    facebookOnly: [{ id: 'f1', name: 'Bayou Poker Club', facebookUrl: 'https://facebook.com/bayoupoker' }],
    contactForm: [{ id: 'c1', name: 'harbor Room', contactFormUrl: 'https://harborroom.com/contact' }],
  });
  assert.equal(playbooks.length, 3);
  assert.deepEqual(
    [...playbooks.map((p) => p.channelLabel)],
    ['Phone-Only', 'Facebook-Only', 'Contact-Form']
  );
  assert.equal(playbooks[0].telHref, 'tel:2105550144');
});

test('7. Personalized /preview/:slug supports ?lang=es|pt, 25-mile demand proof, Whale Video Preview, and Unclaimed Venue dual CTAs', () => {
  const demoMod = loadTranspiledComponent('pages/club-commander/demo.js');
  const demoClientMod = loadTranspiledComponent(
    'src/components/growth/clients/ClubCommanderLiveDemoClient.jsx'
  );

  const esModel = demoMod.buildPersonalizedPreviewModel(
    { id: 1828, name: 'Texas Card House Austin', slug: 'tch-austin', city: 'Austin', state: 'TX', poker_tables: 18 },
    { preview: 'tch-austin', lang: 'es' }
  );
  assert.equal(esModel.lang, 'es');
  assert.ok(esModel.localDemand.activePlayers25Mi >= 2000);

  const esCopy = demoClientMod.resolveLocalizedPreviewCopy('es', esModel);
  assert.match(esCopy.heading, /^Espejo De Sala En Vivo Para Texas Card House Austin/);
  assert.equal(esCopy.primaryCta, 'Configurar Texas Card House Austin Ahora');

  const ptCopy = demoClientMod.resolveLocalizedPreviewCopy('pt', esModel);
  assert.match(ptCopy.heading, /^Espelho Ao Vivo Da Sala Para Texas Card House Austin/);
  assert.equal(ptCopy.primaryCta, 'Configurar Texas Card House Austin Agora');

  const React = require('react');
  const ReactDOMServer = require('react-dom/server');
  const esHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(demoClientMod.default, { previewVenue: esModel, initialLang: 'es' })
  );
  assert.ok(esHtml.includes('Espejo De Sala En Vivo Para Texas Card House Austin'));
  assert.ok(esHtml.includes('data-testid="whale-video-preview-card"'));
  assert.ok(esHtml.includes('data-testid="preview-hyperlocal-demand-callout"'));

  const claimMod = loadTranspiledComponent('src/components/growth/UnclaimedVenueB2BClaimCard.jsx');
  const claimHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(claimMod.default, {
      venueId: 1828,
      venueName: 'Texas Card House Austin',
      venueSlug: 'texas-card-house-austin',
      city: 'Austin',
      state: 'TX',
      pokerTables: 18,
    })
  );
  assert.ok(claimHtml.includes('Manage This Room? Preview Your Live Floor'));
  assert.ok(claimHtml.includes('/preview/texas-card-house-austin'));
  assert.ok(claimHtml.includes('Request Live Mobile Waitlists At This Room'));
  assert.ok(claimHtml.includes('Estimated Local Poker Reach Within 25 Miles Of Austin, TX'));
});

test('8. PokerRoomRoiCalculatorClient computes Remaining Legacy Contract Overlap (0-12 mo) & $1 First-Month Parallel Trial', () => {
  const roiMod = loadTranspiledComponent(
    'src/components/growth/clients/PokerRoomRoiCalculatorClient.jsx'
  );
  const { calculateRoiWithContractOverlap } = roiMod;

  // 14 tables * $85 + 2 * $35 + $180 = $1,440/mo ($17,280/yr)
  // Club tier: $1 month 1 + 11 * $299 = $3,290 Year-1 Commander spend
  const zeroOverlap = calculateRoiWithContractOverlap({
    tables: 14,
    dailyTournaments: 2,
    legacyPerTableFee: 85,
    legacyServerSupportMonthly: 180,
    tierMode: 'club',
    remainingContractMonths: 0,
  });
  assert.equal(zeroOverlap.commanderFirstMonthUsd, 1);
  assert.equal(zeroOverlap.commanderMonthly, 299);
  assert.equal(zeroOverlap.commanderYear1Spend, 3290);
  assert.equal(zeroOverlap.legacyAnnual, 17280);
  assert.equal(zeroOverlap.netYear1SavingsAfterOverlap, 17280 - 3290);

  const fourMonthOverlap = calculateRoiWithContractOverlap({
    tables: 14,
    dailyTournaments: 2,
    legacyPerTableFee: 85,
    legacyServerSupportMonthly: 180,
    tierMode: 'club',
    remainingContractMonths: 4,
  });
  assert.equal(fourMonthOverlap.legacyOverlapCost, 1440 * 4);
  assert.equal(
    fourMonthOverlap.netYear1SavingsAfterOverlap,
    17280 - (1440 * 4 + 3290)
  );

  const charityTier = calculateRoiWithContractOverlap({
    tables: 10,
    dailyTournaments: 1,
    legacyPerTableFee: 85,
    legacyServerSupportMonthly: 100,
    tierMode: 'charity',
    remainingContractMonths: 2,
  });
  assert.equal(charityTier.commanderMonthly, 199);
  assert.equal(charityTier.commanderYear1Spend, 1 + 199 * 11);

  const React = require('react');
  const ReactDOMServer = require('react-dom/server');
  const roiHtml = ReactDOMServer.renderToStaticMarkup(React.createElement(roiMod.default));
  assert.ok(roiHtml.includes('Remaining Months On Current Legacy Contract (0 - 12)'));
  assert.ok(roiHtml.includes('$1 First-Month Parallel Floor Trial'));
  assert.ok(roiHtml.includes('Estimated Local Poker Reach Within 25 Miles'));
});

test('9. public/embed/live-floor.js mounts XSS-escaped Shadow DOM widget and CommanderEmbedBuilder + embeds.js expose 1-click snippet', () => {
  const widgetCode = read('public/embed/live-floor.js');
  const sandbox = {};
  vm.runInNewContext(widgetCode, sandbox);
  const api = sandbox.SmarterPokerLiveFloorEmbed;
  assert.ok(api, 'SmarterPokerLiveFloorEmbed global helper must export cleanly');

  // XSS attack payloads must be neutralized
  assert.equal(api.sanitizeClockCode('"><script>alert(1)</script>'), 'HG-LIVE01');
  assert.equal(api.sanitizeClockCode('javascript:alert(1)'), 'HG-LIVE01');
  assert.equal(api.sanitizeClockCode('atx_gala-09'), 'ATX_GALA-09');
  assert.equal(api.sanitizeMode('onload=evil'), 'clock');
  assert.equal(api.sanitizeTheme('"><img onerror=1>'), 'dark');

  const model = api.buildEmbedModel({
    clock: 'ATX-ROOM1',
    mode: 'clock',
    theme: 'dark',
    title: 'Austin <script>alert(1)</script> Main',
  });
  assert.equal(
    model.iframeUrl,
    'https://smarter.poker/embed/clock/ATX-ROOM1?mode=clock&theme=dark'
  );
  assert.match(model.joinWaitlistUrl, /^https:\/\/smarter\.poker\/join\/ATX-ROOM1\?/);
  assert.match(model.attributionUrl, /^https:\/\/smarter\.poker\/club-commander\?/);
  assert.ok(!model.escapedTitle.includes('<script>'));

  // Minimal mock DOM with attachShadow verification
  function createMockNode(tag) {
    return {
      tagName: String(tag).toUpperCase(),
      attrs: {},
      children: [],
      textContent: '',
      shadowRoot: null,
      parentNode: null,
      nextSibling: null,
      setAttribute(k, v) {
        this.attrs[k] = String(v);
      },
      getAttribute(k) {
        return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
      },
      appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        return child;
      },
      insertBefore(newNode) {
        newNode.parentNode = this;
        this.children.push(newNode);
        return newNode;
      },
      attachShadow(init) {
        const sr = createMockNode('#shadow-root');
        sr.mode = init.mode;
        this.shadowRoot = sr;
        return sr;
      },
    };
  }

  const container = createMockNode('div');
  const scriptTag = createMockNode('script');
  scriptTag.setAttribute('src', 'https://smarter.poker/embed/live-floor.js');
  scriptTag.setAttribute('data-clock', 'TCH-LIVE9');
  scriptTag.setAttribute('data-mode', 'clock');
  scriptTag.setAttribute('data-theme', 'dark');
  container.appendChild(scriptTag);

  const mockDoc = {
    createElement: (tag) => createMockNode(tag),
    querySelectorAll: () => [scriptTag],
  };

  const mounted = api.initAll(mockDoc);
  assert.equal(mounted.length, 1);
  assert.equal(api.initAll(mockDoc).length, 0, 'idempotent against duplicate initAll calls');
  const card = mounted[0].shadowRoot.children[1];
  const iframeNode = card.children[1];
  const footerNode = card.children[2];
  assert.equal(
    iframeNode.getAttribute('src'),
    'https://smarter.poker/embed/clock/TCH-LIVE9?mode=clock&theme=dark'
  );
  assert.equal(footerNode.children[0].textContent, 'Join Waitlist / Get Seat Alert');
  assert.match(footerNode.children[0].getAttribute('href'), /https:\/\/smarter\.poker\/join\/TCH-LIVE9/);
  assert.ok(
    footerNode.children[1].textContent.includes('Powered By') &&
      footerNode.children[1].children[0].textContent === 'Smarter.Poker'
  );

  const builderMod = loadTranspiledComponent(
    'src/components/commander/CommanderEmbedBuilder.jsx'
  );
  assert.equal(
    builderMod.buildLiveFloorScriptSnippet({
      clockCode: 'atx-99',
      mode: 'clock',
      theme: 'dark',
    }),
    '<script async src="https://smarter.poker/embed/live-floor.js" data-clock="ATX-99" data-mode="clock" data-theme="dark"></script>'
  );
  assert.ok(read('pages/tools/embeds.js').includes('<CommanderEmbedBuilder />'));
});

test('10. Repository Law Guardrails: zero em/en-dashes, zero emojis, zero retired $399/$499 quotes across all Phase 19 files', () => {
  const emojiRe = /\p{Extended_Pictographic}/u;
  for (const rel of PHASE19_OWNED_FILES) {
    const src = read(rel);
    assert.doesNotMatch(src, /[—–]/, `${rel} contains forbidden em/en-dash`);
    assert.doesNotMatch(src, emojiRe, `${rel} contains forbidden emoji`);
    assert.doesNotMatch(src, /\$399|\$499/, `${rel} contains forbidden $399/$499 pricing`);
  }
});
