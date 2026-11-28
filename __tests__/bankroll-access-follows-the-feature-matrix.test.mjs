// The Bankroll Manager's access follows the written feature matrix
// (src/config/vip-feature-matrix.js, 'bankroll-manager'), and everything we
// publish about its price says the same thing.
//
// Before 2026-11-28 the page asked a free player for VIP or a 25-diamond pass
// to LOG a session, the first thing the matrix lists as free, and the page FAQ,
// the AI corpus, the features page, the comparisons and the tax-advisor
// outreach email called the whole manager "100% free" with "zero paywalls"
// while trips, staking, receipts, tax reports and exports were gated.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { VIP_FEATURE_MATRIX } from '../src/config/vip-feature-matrix.js';
import {
  BANKROLL_MATRIX_CAPABILITIES,
  FREE_BANKROLL_SECTIONS,
  LOGGING_NEEDS_PRO,
  BANKROLL_PRO_FEATURE_KEY,
  bankrollSectionNeedsPro,
} from '../src/lib/bankroll/bankrollAccess.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const stripLineComments = (src) => src.split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n');
const PAGE = read('pages/hub/bankroll-manager.js');
const CODE = stripLineComments(PAGE);
const MATRIX = VIP_FEATURE_MATRIX['bankroll-manager'];

const sidebarIds = () => {
  const block = PAGE.slice(PAGE.indexOf('const SIDEBAR_SECTIONS = ['), PAGE.indexOf('];', PAGE.indexOf('const SIDEBAR_SECTIONS = [')));
  return [...block.matchAll(/\{ id: '([^']+)'/g)].map((m) => m[1]);
};

test('every bankroll line of the matrix is mapped, with the matrix tier', () => {
  assert.ok(MATRIX, 'the matrix still has a bankroll-manager entry');
  const written = [
    ...MATRIX.free.map((line) => [line, false]),
    ...MATRIX.vip.map((line) => [line, true]),
  ];
  for (const [line, pro] of written) {
    const capability = BANKROLL_MATRIX_CAPABILITIES[line];
    assert.ok(capability, `matrix line "${line}" has no entry in bankrollAccess.mjs`);
    assert.equal(capability.pro, pro, `"${line}" is ${pro ? 'Pro' : 'free'} in the matrix`);
  }
  assert.deepEqual(
    Object.keys(BANKROLL_MATRIX_CAPABILITIES).sort(),
    written.map(([line]) => line).sort(),
    'bankrollAccess.mjs maps exactly the lines the matrix writes',
  );
});

test('free matrix capabilities open without the gate; Pro ones keep it', () => {
  const ids = sidebarIds();
  for (const [line, capability] of Object.entries(BANKROLL_MATRIX_CAPABILITIES)) {
    for (const section of capability.sections || []) {
      assert.ok(ids.includes(section), `"${line}" names section ${section}, which the page does not have`);
      assert.equal(bankrollSectionNeedsPro(section), capability.pro, `${section} (${line})`);
    }
    if (capability.logging) assert.equal(LOGGING_NEEDS_PRO, capability.pro, `logging (${line})`);
    if (capability.ungatedInCode) {
      assert.equal(capability.pro, true, 'only a Pro line can be listed as ungated in code');
      assert.ok(!capability.sections && !capability.routes, `${line}: an ungated line names no gated code`);
    }
  }
  for (const id of FREE_BANKROLL_SECTIONS) assert.ok(ids.includes(id), `free section ${id} exists`);
});

test('the page asks bankrollAccess.mjs, not its own rule', () => {
  assert.match(CODE, new RegExp(`useFeatureGate\\('${BANKROLL_PRO_FEATURE_KEY}'\\)`), 'the Pro gate itself is kept');
  const logClick = CODE.slice(CODE.indexOf('const handleLogClick'), CODE.indexOf('const handleLogClick') + 900);
  assert.doesNotMatch(logClick, /if \(!guardAction\(\)\)/, 'logging is free');
  assert.match(logClick, /if \(LOGGING_NEEDS_PRO && !guardAction\(\)\) return;/);
  const sidebar = CODE.slice(CODE.indexOf('const handleSidebarClick'), CODE.indexOf("if (sectionId === 'scan-receipt')"));
  assert.match(sidebar, /if \(bankrollSectionNeedsPro\(sectionId\) && !guardAction\(\)\) return;/);
  assert.doesNotMatch(sidebar, /sectionId !== 'dashboard' && !guardAction/);
});

test('every Pro server route named by the matrix checks bankroll_pro on the server', () => {
  for (const [line, capability] of Object.entries(BANKROLL_MATRIX_CAPABILITIES)) {
    for (const route of capability.routes || []) {
      const src = read(`pages/api/${route}`);
      assert.match(
        src,
        new RegExp(`checkServerFeatureAccess\\([^;]{0,120}?'${BANKROLL_PRO_FEATURE_KEY}'\\)`),
        `${route} (${line}) checks Bankroll Pro`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// What we publish about the price.
// ---------------------------------------------------------------------------

const FALSE_FREE = /100%\s*free|zero paywalls?|zero paid paywalls|free forever|unlimited receipt|zero in-app|unlimited csv|free csv export|full (cpa|tax) exports? with zero/i;

function assertTrue(label, text) {
  assert.doesNotMatch(text, FALSE_FREE, `${label} calls a gated Bankroll tool free`);
}

test('the page FAQ says what is free and what needs VIP or the pass', () => {
  const at = PAGE.indexOf("question: 'Is the Smarter.Poker Bankroll Manager free to use?'");
  assert.ok(at > -1);
  const answer = PAGE.slice(at, PAGE.indexOf('},', at));
  assertTrue('page FAQ', answer);
  assert.match(answer, /Logging sessions[\s\S]*free/);
  assert.match(answer, /VIP/);
  assert.match(answer, /25 diamonds/);
});

test('the Bankroll AI-corpus markdown and API make no false free claim', async () => {
  const { renderBankrollTrackerMarkdown } = await import('../src/lib/seo/markdownIngestion.mjs');
  const md = renderBankrollTrackerMarkdown();
  assertTrue('bankroll markdown', md);
  assert.match(md, /25 Diamonds/);
  const ingestion = read('src/lib/seo/markdownIngestion.mjs');
  for (const marker of ['**Bankroll & Tax Ledger**', '**Bankroll & Form W-2G Tax**']) {
    const at = ingestion.indexOf(marker);
    assert.ok(at > -1, marker);
    assertTrue(marker, ingestion.slice(at, ingestion.indexOf('\n', at)));
  }
  const api = read('pages/api/ai/bankroll.js');
  assertTrue('/api/ai/bankroll', api);
  assert.match(api, /25 Diamonds/);
});

test('the features page and its index make no false free claim', () => {
  const page = read('pages/features/bankroll-tax-tracker.js');
  assertTrue('features/bankroll-tax-tracker', page);
  assert.match(page, /25 Diamonds/);
  const index = read('pages/features/index.js');
  const entry = index.slice(index.indexOf("slug: 'bankroll-tax-tracker'"), index.indexOf('},', index.indexOf("slug: 'bankroll-tax-tracker'")));
  assertTrue('features index bankroll entry', entry);
});

test('the comparisons make no false free claim about the Bankroll Manager', async () => {
  const { COMPARE_PAGES } = await import('../src/content/compare/pages.js');
  const pages = Array.isArray(COMPARE_PAGES) ? COMPARE_PAGES : Object.values(COMPARE_PAGES);
  const pbt = pages.find((p) => p.slug === 'smarter-poker-vs-poker-bankroll-tracker');
  assert.ok(pbt, 'the Poker Bankroll Tracker comparison exists');
  assertTrue('vs Poker Bankroll Tracker', JSON.stringify(pbt));
  const facts = read('src/content/compare/facts.js');
  const own = facts.slice(facts.indexOf('  bankrollManager: {'), facts.indexOf('  pokerBankrollTracker: {'));
  assert.doesNotMatch(own, /pricing: fact\('Free To Play'/);
  assert.match(own, /export: fact\('CSV Export With Bankroll Pro'/);
  const index = read('pages/compare/index.js');
  const at = index.indexOf('How Does Smarter.Poker Bankroll Manager Compare To Pokerbase');
  assertTrue('compare index bankroll answer', index.slice(at, index.indexOf('},', at)));
  const matrix = read('pages/compare/decision-matrix.js');
  const row = matrix.slice(matrix.indexOf('Best Poker Bankroll Tracker For IRS'), matrix.indexOf('runnerUp', matrix.indexOf('Best Poker Bankroll Tracker For IRS')));
  assertTrue('decision matrix bankroll row', row);
});

test('the tax-advisor outreach email makes no false free claim about the ledger', () => {
  const src = read('src/lib/seo/outreachEngine.mjs');
  const at = src.indexOf('Schedule C Session Ledger');
  assert.ok(at > -1);
  const email = src.slice(src.lastIndexOf('emailSubjectTemplate', at), src.indexOf('Best regards', at));
  assertTrue('W-2G outreach email', email);
  assert.doesNotMatch(email, /emailSubjectTemplate: 'Free /);
  assert.match(email, /25 diamonds/);
});
