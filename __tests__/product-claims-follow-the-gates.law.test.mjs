/**
 * LAW: what we say a product costs is what the product charges (2026-12-23).
 *
 * WHAT BROKE. Access and capability claims were typed by hand on every page, so
 * nothing changed them when a gate or a price did. "100% Free Forever" sat on
 * training games whose levels above 3 need VIP, on trivia rooms that charge 10
 * Diamonds, and on Club Commander sixteen days after it became a paid plan.
 * Pages also sold things no code does: group video around a table (calls refuse
 * groups), a Schedule C export, identity-verified hosts (a phone number).
 *
 * THE RULE. src/content/product/ holds one record per product. This file ties
 * the record to the gates (change a gate and the copy fails here), the pages,
 * Markdown twins, MCP server and llms files to the record, and sweeps every
 * public surface for an absolute "free" or "unlimited" claim nobody classified.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCT_FACTS, factLine } from '../src/content/product/productFacts.mjs';
import {
  DAY_PASS_DIAMONDS, PASS_HOURS, PRINTED_PASSES, TRAINING_FREE_LEVELS, TRIVIA_ENTRY_DIAMONDS, VIP_MONTHLY_PRICE,
} from '../src/content/product/passes.mjs';
import { COMMANDER_PLANS as CHARGED_PLANS, FIRST_MONTH_CENTS } from '../src/lib/commanderBilling.mjs';
import {
  BANKROLL_PRO_PASS_DIAMONDS, BANKROLL_PRO_PASS_HOURS, FREE_BANKROLL_SECTIONS, LOGGING_NEEDS_PRO,
} from '../src/lib/bankroll/bankrollAccess.mjs';
import * as twins from '../src/lib/seo/markdownIngestion.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true })
  .filter((f) => /\.(js|jsx|mjs|ts|tsx)$/.test(f)).map((f) => path.join(dir, f));
const facts = PRODUCT_FACTS;

// ---------------------------------------------------------------------------
// 1. The record follows the gates.
// ---------------------------------------------------------------------------

test('every day pass we quote is the pass the gate sells', () => {
  // The price lives in the database (fn_premium_pass_catalog). The drift check of
  // the required safety gate compares what we print with it on every pull request;
  // here, that comparison is held in place and no second price may come back.
  const gate = read('vendor/commander-shared/src/lib/gates/premiumFeatureGate.js');
  assert.doesNotMatch(gate, /\bcost:\s*\d/, 'a price is typed in the browser gate again');
  const drift = read('scripts/check-reward-catalog-drift.mjs');
  assert.match(drift, /import \{ PRINTED_PASSES \} from '\.\.\/src\/content\/product\/passes\.mjs'/);
  assert.match(drift, /\/rest\/v1\/rpc\/fn_premium_pass_catalog/);
  assert.match(drift, /sold\[pass\]\?\.diamond_cost !== diamonds \|\| sold\[pass\]\?\.duration_hours !== hours/);
  assert.match(read('.github/workflows/build-safety-gate.yml'), /node scripts\/ci\/only-new-problems\.mjs scripts\/check-reward-catalog-drift\.mjs/);
  assert.ok(Object.keys(DAY_PASS_DIAMONDS).length >= 7);
  for (const [key, diamonds] of Object.entries(DAY_PASS_DIAMONDS)) assert.deepEqual(PRINTED_PASSES[key], { diamonds, hours: PASS_HOURS });
  assert.equal(PRINTED_PASSES.weekly_unlock_all.hours, 7 * 24);
  assert.equal(BANKROLL_PRO_PASS_DIAMONDS, DAY_PASS_DIAMONDS.bankroll_pro);
  assert.equal(BANKROLL_PRO_PASS_HOURS, PASS_HOURS);
});

test('training: the free levels are the levels the selector opens without VIP', () => {
  const wall = read('src/components/training/LevelSelector.tsx').match(/if \(level > (\d+) && !vipAllowed\)/);
  assert.ok(wall, 'the level wall exists');
  assert.equal(TRAINING_FREE_LEVELS, Number(wall[1]));
  assert.match(read('pages/hub/training/autopilot.js'), /useFeatureGate\('gto_training'\)/);
});

test('preflop: opening charts are the one scenario the chart page gives away', () => {
  const page = read('pages/hub/training/preflop-charts.js');
  assert.match(page, /useVIPGate\('gto-training'\)/);
  assert.match(page, /if \(s\.value !== 'rfi' && !allowed\)/);
});

test('trivia: the free rooms and the entry price are the ones the engine and the database use', () => {
  const engine = read('src/lib/trivia/triviaEngine.ts');
  const modes = [...engine.matchAll(/id: '([\w-]+)',(?:(?!\n {4}\},)[\s\S])*?diamondCost: (\d+)/g)].map((m) => [m[1], Number(m[2])]);
  const free = modes.filter(([, cost]) => cost === 0).map(([id]) => id).filter((id) => !['pvp', 'tournaments'].includes(id));
  assert.deepEqual(free.sort(), ['daily', 'history', 'pro', 'rules']);
  for (const [id, cost] of modes) if (cost) assert.equal(cost, TRIVIA_ENTRY_DIAMONDS, id);
  const sql = fs.readdirSync(path.join(ROOT, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()
    .map((f) => read(`supabase/migrations/${f}`).match(/v_cost int := CASE p_mode([\s\S]*?)END;/)?.[1]).filter(Boolean).at(-1);
  assert.ok(sql, 'the database entry price was read');
  for (const [, cost] of sql.matchAll(/THEN (\d+)/g)) assert.equal(Number(cost), TRIVIA_ENTRY_DIAMONDS);
  for (const id of free) assert.ok(!sql.includes(`'${id}'`), `${id} is free in the database`);
});

test('bankroll and toke tracker: logging is free, reports and scanning are not', () => {
  assert.equal(LOGGING_NEEDS_PRO, false);
  assert.ok(FREE_BANKROLL_SECTIONS.includes('dashboard') && FREE_BANKROLL_SECTIONS.includes('toke-tracker'));
  for (const route of ['export', 'export-pdf', 'tax-report', 'tax-packet', 'scan-receipt', 'scan-dealer-document']) {
    assert.match(read(`pages/api/bankroll/${route}.js`), /checkServerFeatureAccess\([\s\S]{0,120}'bankroll_pro'\)/, route);
  }
});

test('Poker Near Me: the two trip tools are the only gated tools in the discovery panel', () => {
  const panel = read('src/components/poker-near-me/MoreTabPanel.jsx');
  const gated = [...panel.matchAll(/onClickCapture=\{gate\}>\s*<(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(gated.sort(), ['RoadTripPlanner', 'TripCostCalculator']);
});

test('leak audits stay behind the Personal Assistant pass', () => {
  assert.match(read('pages/hub/personal-assistant/leaks.js'), /useFeatureGate\('personal_assistant'\)/);
});

test('a product we call free asks no gate', () => {
  const surfaces = {
    'poker-messenger-video-calls': ['pages/hub/messenger.js', 'src/components/calls/CallProvider.jsx', 'pages/api/calls/create.js'],
    'interactive-video-coaching': ['pages/hub/video-library.js', 'src/components/video-library/PauseQuiz.jsx'],
    'poker-reels-social-feed': ['pages/hub/reels.js', 'src/components/reels/UploadReelModal.jsx'],
    'home-poker-games': ['pages/hub/home-games.js', 'pages/hub/home-games/[slug].js', 'pages/hub/commander/home-games/create.js'],
    'poker-equity-calculators': ['pages/tools/poker-odds-calculator.js', 'pages/tools/icm-calculator.js'],
    'poker-academy': ['pages/hub/training/academy/index.js'],
  };
  const free = Object.values(facts).filter((f) => f.access === 'free').map((f) => f.id);
  assert.deepEqual(free.sort(), Object.keys(surfaces).sort(), 'every free product names the code that makes it free');
  for (const [id, files] of Object.entries(surfaces)) {
    for (const f of files) assert.doesNotMatch(read(f), /useFeatureGate\(|useVIPGate\(|checkServerFeatureAccess\(/, `${id}: ${f}`);
  }
});

test('Club Commander is quoted at the price Stripe charges', () => {
  const f = facts['club-commander'];
  assert.equal(f.access, 'paid');
  for (const plan of Object.values(CHARGED_PLANS)) assert.ok(f.price.includes(`${plan.name} $${plan.cents / 100}`), plan.name);
  assert.ok(f.price.includes(`First Month $${FIRST_MONTH_CENTS / 100}`));
  assert.doesNotMatch(read('pages/api/email/send-welcome.js'), /COMMANDER_FREE_MODE \?|14-day|\$99\/|\$399\//);
});

test('capabilities we state are the ones the code has', () => {
  assert.match(read('src/components/calls/CallProvider.jsx'), /if \(isGroup\) \{ toast\.error\('Calls Are Only Available In 1-on-1 Conversations'\)/);
  assert.match(read('src/components/home-games/VerifiedHostBadge.jsx'), /This Host Confirmed A Phone Number/);
  assert.match(read('src/lib/videoLibraryQuiz.mjs'), /records the viewer's reasoning, never an invented hand or EV/);
  assert.match(facts['home-poker-games'].features[0].description, /Phone Number.*Not An Identity Check/);
});

// ---------------------------------------------------------------------------
// 2. The words follow the record.
// ---------------------------------------------------------------------------

test('the approved wording states the cost and makes no absolute claim', () => {
  for (const f of Object.values(facts)) {
    assert.doesNotMatch(JSON.stringify(f), /100% Free|Free Forever|Unlimited|Zero (Paywall|Subscription)|—|~/i, f.id);
    if (f.access === 'free') assert.match(f.price, /^(Always )?Free/, f.id);
    if (f.access === 'mixed') assert.match(f.price, /VIP|Diamonds/, f.id);
    if (f.access === 'paid') assert.match(f.price, /\$\d+/, f.id);
  }
});

const TWINS = {
  'bankroll-tax-tracker': 'renderBankrollTrackerMarkdown', 'poker-dealer-toke-tracker': 'renderTokeTrackerMarkdown',
  'virtual-poker-sandbox': 'renderVirtualSandboxMarkdown', 'club-commander': 'renderClubCommanderMarkdown',
  'poker-messenger-video-calls': 'renderMessengerMarkdown', 'poker-trivia': 'renderTriviaMarkdown',
  'poker-training-games': 'renderTrainingMarkdown', 'home-poker-games': 'renderHomeGamesMarkdown',
  'interactive-video-coaching': 'renderVideoCoachingMarkdown', 'poker-near-me': 'renderPokerNearMeMarkdown',
  'private-poker-clubs': 'renderPrivatePokerClubsMarkdown', 'poker-reels-social-feed': 'renderSocialReelsMarkdown',
  'preflop-charts-matrix': 'renderPreflopChartsMarkdown', 'poker-equity-calculators': 'renderEquityCalculatorsMarkdown',
};

test('each feature page and its Markdown twin print the record', () => {
  for (const [id, render] of Object.entries(TWINS)) {
    const page = read(`pages/features/${id}.js`);
    // The comparison table, where one exists, is its own module and also prints the price from the record.
    const table = `src/content/compare/tables/${id}.mjs`;
    const printed = page + (fs.existsSync(path.join(ROOT, table)) ? read(table) : '');
    assert.match(printed, new RegExp(`import facts from '[./\\w]*product/facts/${id}\\.mjs'`), id);
    assert.match(printed, /facts\.(price|answer)/, `${id} prints its cost from the record`);
    const md = twins[render]();
    const f = facts[id];
    assert.ok(md.includes(f.answer) || md.includes(f.price), `${id} twin states the cost`);
    for (const item of f.features || []) assert.ok(md.includes(item.description), `${id} twin: ${item.title}`);
  }
  // The coach page writes its access table by hand; hold it to the record.
  const coach = read('pages/features/poker-ai-coach.js');
  assert.match(coach, /\['Leak Audits', 'VIP Or A Personal Assistant Day Pass'\]/);
  assert.match(coach, /\['Upload And Replay Hands', 'Free'\]/);
});

test('the features index, llms files and MCP server carry the same line for every product', () => {
  const index = read('pages/features/index.js');
  const md = twins.renderFeaturesIndexMarkdown();
  const mcp = read('src/lib/mcp/mcpServer.mjs');
  assert.doesNotMatch(mcp, /pricing: '/, 'the MCP catalogue types no price of its own');
  for (const f of Object.values(facts)) {
    for (const file of ['public/llms.txt', 'public/llms-full.txt']) assert.ok(read(file).includes(`- ${f.name}: ${f.price}`), `${file}: ${f.id}`);
    if (!f.summary) continue;
    assert.ok(md.includes(factLine(f)), `index twin: ${f.id}`);
    if (!['poker-ai-coach', 'poker-equity-calculators'].includes(f.id)) {
      assert.ok(index.includes(factLine(f).replace(/'/g, "\\'")), `features index: ${f.id}`);
    }
  }
  for (const file of ['public/llms.txt', 'public/llms-full.txt']) assert.ok(read(file).includes(`- VIP: ${VIP_MONTHLY_PRICE}`), file);
});

test('a page ships its own product record, never all of them', () => {
  const serverOnly = /^pages\/(api\/|feed\.xml)/;
  const offenders = [...walk('pages'), ...walk('src/components')]
    .filter((f) => !serverOnly.test(f) && /product\/productFacts/.test(read(f)));
  assert.deepEqual(offenders, []);
});

// ---------------------------------------------------------------------------
// 3. Nothing bypasses the record.
// ---------------------------------------------------------------------------

const ABSOLUTE = /100% (?:always )?free(?!-to)|free forever|always[- ]free|\$0 forever|zero (?:paid |hidden |monthly |recurring )?(?:paywalls?|subscriptions?|microtransactions?)|unlimited free|free unlimited|unlimited (?:runs|drills|practice|scenario|session|video|calling|messaging|trivia|gto|interactive|multiway|csv|access|saved)/i;

/** Products with a gated or paid part. None may share a sentence with an absolute claim. */
const GATED = /gto (?:poker )?training|training games?|gto (?:games|drills|wizard alternative)|leak (?:finder|audit|detect)|bankroll|toke tracker|trivia|club commander|(?:club|poker) arena|private (?:poker )?clubs?|preflop (?:range|chart|solution)|sandbox|jarvis|personal assistant/i;

/**
 * Files that may still make an absolute claim, because each one was read and the
 * claim is about something with no gate: the Academy, the calculators, venue and
 * tournament listings, freerolls, home game hosting, open data, or a competitor.
 * A new file fails until someone checks the gate and adds it. A stale entry
 * fails too, so the list only shrinks on its own.
 */
const CLEARED = new Set([
  'pages/404.js',
  'pages/about.js',
  'pages/api/ai/corpus.js',
  'pages/api/ai/facts.js',
  'pages/api/ai/freerolls.js',
  'pages/api/ai/knowledge-graph.js',
  'pages/api/ai/rag-chunks.js',
  'pages/api/compare-markdown.js',
  'pages/api/hub-tool-markdown.js',
  'pages/api/og/daily-spot.js',
  'pages/api/og/poker-iq.js',
  'pages/api/og/tool-card.js',
  'pages/api/seo/badge.js',
  'pages/compare/[slug].js',
  'pages/compare/best-free-pko-bounty-calculators.js',
  'pages/compare/best-free-plo-trainers-and-calculators.js',
  'pages/compare/best-free-poker-courses.js',
  'pages/compare/best-free-poker-icm-calculators.js',
  'pages/compare/best-free-poker-odds-calculators.js',
  'pages/compare/decision-matrix.js',
  'pages/compare/finder.js',
  'pages/compare/free-poker-academy-vs-paid-poker-courses.js',
  'pages/compare/index.js',
  'pages/daily-spot.js',
  'pages/daily-tournaments/index.js',
  'pages/daily-tournaments/under-100.js',
  'pages/embed/poker-academy-spot.js',
  'pages/facts.js',
  'pages/features/index.js',
  'pages/feed.xml.js',
  'pages/freerolls.js',
  'pages/games/index.js',
  'pages/glossary/index.js',
  'pages/hub/events-calendar.js',
  'pages/hub/home-games.js',
  'pages/hub/home-games/in/[state]/index.js',
  'pages/hub/home-games/in/index.js',
  'pages/hub/poker-academy/lessons/[topic].js',
  'pages/hub/poker-academy/lingo.js',
  'pages/hub/poker-tools.js',
  'pages/hub/series/[id].js',
  'pages/hub/training/academy/felt-lab.js',
  'pages/hub/training/equity-calculator.js',
  'pages/hub/training/icm-calculator.js',
  'pages/hub/training/pvp-lobby.js',
  'pages/hub/trivia/endless.js',
  'pages/hub/trivia/mixed.js',
  'pages/hub/trivia/survival-game.js',
  'pages/hub/trivia/time-attack.js',
  'pages/learn/best-poker-players-of-all-time.js',
  'pages/learn/index.js',
  'pages/poker-series/2027/[slug].js',
  'pages/research/2027-us-live-poker-room-and-tournament-index.js',
  'pages/research/index.js',
  'pages/rules/index.js',
  'pages/search.js',
  'pages/sitemap.js',
  'pages/tools/embeds.js',
  'pages/tools/gto-leak-finder/index.js',
  'pages/tools/index.js',
  'pages/tools/preflop-ranges.js',
  'public/llms-full.txt',
  'public/llms.txt',
  'src/components/landing/LandingProductSummary.js',
  'src/components/poker-near-me/CreateHomeGame.jsx',
  'src/components/seo/DailyTournamentFilterHubPage.jsx',
  'src/components/seo/HubPageSummary.js',
  'src/components/seo/SEOHead.js',
  'src/components/seo/SmarterUnlockedWelcomeBanner.jsx',
  'src/components/training/academy/AcademySeoGeoAeoSection.jsx',
  'src/components/training/academy/CourseSeoGeoAeoSection.jsx',
  'src/components/training/academy/FirstNightCasinoWalkthrough.jsx',
  'src/content/guides/states.js',
  'src/content/learn/playerGuides.mjs',
  'src/content/learn/playerTypes.js',
  'src/lib/mcp/mcpServer.mjs',
  'src/lib/seo/hubPageSummariesData.js',
  'src/lib/seo/markdownIngestion.mjs',
  'src/lib/seo/outreachEngine.mjs',
  'src/lib/seo/pokerAcademySeo.mjs',
]);

const surfaces = () => [
  ...walk('pages'), ...walk('src/content'), ...walk('src/components'), ...walk('src/lib/seo'), ...walk('src/lib/mcp'),
  'public/llms.txt', 'public/llms-full.txt',
].filter((f) => !/field-guides|\/corrections\/|components\/horses|content\/product\//.test(f));

/** Sentences and table cells of a file, without comments. */
const claimsIn = (rel) => read(rel).split('\n').flatMap((line, i) => (/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line) ? []
  : line.split(/(?<=[.!?])\s|\| /).map((text) => ({ at: `${rel}:${i + 1}`, text: text.trim() }))));

test('no absolute claim names a product with a paid part, and none is unclassified', () => {
  const gated = [];
  const found = new Set();
  for (const file of surfaces()) {
    for (const { at, text } of claimsIn(file)) {
      if (!ABSOLUTE.test(text)) continue;
      found.add(file);
      if (GATED.test(text)) gated.push(`${at} ${text.slice(0, 160)}`);
    }
  }
  assert.deepEqual(gated, [], 'a gated product is called free without limits');
  assert.deepEqual([...found].filter((f) => !CLEARED.has(f)), [], 'check the gate, then use src/content/product/ or add the file');
  assert.deepEqual([...CLEARED].filter((f) => !found.has(f)), [], 'remove these from CLEARED');
});

test('no page calls Club Commander free for rooms or quotes a price Stripe does not charge', () => {
  const allowed = new Set([...Object.values(CHARGED_PLANS).map((p) => p.cents / 100), FIRST_MONTH_CENTS / 100, 0]);
  const wrong = [];
  for (const file of surfaces()) {
    if (/pages\/api\/(store|horses|cron)/.test(file)) continue;
    for (const { at, text } of claimsIn(file)) {
      if (!/Club Commander/i.test(text)) continue;
      if (/free (?:cloud )?club commander|club commander[^.;|]{0,40}(?:\bis free|free of charge|free tier|100% free|free cloud)|free cloud[- ](?:based )?(?:poker room|operating)/i.test(text)) wrong.push(`${at} ${text.slice(0, 160)}`);
      for (const [, n] of text.matchAll(/\$(\d+)(?!\d|,\d|\+)/g)) {
        if (!allowed.has(Number(n)) && !/TablesReady|PokerAtlas|Bravo|Genesis|TableCaptain|Pokerpy|LynxPoker|Tournament Director/i.test(text)) wrong.push(`${at} $${n}`);
      }
    }
  }
  assert.deepEqual(wrong, []);
});

test('the capabilities that never existed do not come back', () => {
  const NEVER = /spatial (?:voice|audio) (?:chat|audio|optimi)|spatial voice|multi-peer|video table (?:rooms?|calls?)|end-to-end encrypted poker messag|identity-verified|free verified host identity|schedule c (?:csv|ledger|export|structured)|turbotax|satellite feeder trees|runout heatmaps, and|zero-branded|60-second (?:blitz|speed run)|cross-device call handoff|shift bidding|crowdsourced casino toke/i;
  const hits = surfaces().flatMap(claimsIn).filter(({ text }) => NEVER.test(text)).map(({ at, text }) => `${at} ${text.slice(0, 140)}`);
  assert.deepEqual(hits, []);
});

test('no page prices VIP in Diamonds', () => {
  // VIP is paid by card only (#4631, 2026-12-23). The store's own FAQ still
  // quoted 2,000, 20,000 and 50,000 Diamonds after the button was removed.
  const hits = ['pages', 'src/components', 'src/content', 'src/lib/seo'].flatMap((dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true })
    .map((f) => path.join(dir, String(f))).filter((f) => /\.(js|jsx|mjs|tsx)$/.test(f) && !/corrections\/|field-guides/.test(f)))
    .filter((f) => /(Monthly|Yearly|Annual|Lifetime)[^.'"`]{0,60}\b(2|20|50),000 Diamonds|VIP[^.'"`]{0,40}Card Or Diamonds/i.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  assert.deepEqual(hits, []);
});
