/**
 * LAW: tax figures have ONE source, src/lib/poker/tools/poker-tax-calculator.mjs,
 * and no page states an unsettled figure as settled or a superseded figure as
 * current.
 *
 * Why this exists (TX2, 2026-12-17): the tax calculator was moved to verified
 * tax year 2026 figures in one module, but the research whitepaper, the tax
 * statute page, 28 state guides, 17 corridor lines, the security guide, the AI
 * corpus, the backlink catalog and the Poker As A Business guide still typed
 * "$5,000 net triggers Form W-2G" as settled fact. The IRS instructions for
 * 2026 payments state a $2,000 general minimum and name no separate poker
 * figure, so the module marks the poker threshold unverified. The business
 * guide also said losses were "capped at 90% of winnings" (the rule is 90% of
 * the LOSSES, never more than winnings) and stated both "$2,000" and "poker
 * over $5,000 still triggers" side by side. Every one of those strings was a
 * hand-typed copy of a figure, so when the figure changed the copies did not.
 *
 * Guards:
 *   1. no file states a poker / tournament W-2G threshold of $5,000 (or
 *      "5,000 Dollars") without saying it is a working figure or to be
 *      confirmed, or dating it as history;
 *   2. no stale tax year 2024 single-filer bracket top outside dated history;
 *   3. no claim that 100% of gambling losses are deductible for 2026, and no
 *      "capped at 90% of winnings" misstatement of the rule;
 *   4. the pages that print these figures import the module, and the worked
 *      examples are the module's arithmetic.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  POKER_TAX_ILLUSTRATIVE_FIGURES,
  POKER_TAX_W2G_RULE_LINE,
  POKER_TAX_W2G_PAYOUT_PHRASE,
  POKER_TAX_W2G_SHORT_TAG,
  POKER_TAX_W2G_POKER_THRESHOLD_STATUS,
  POKER_TAX_LOSS_RULE_SHORT,
  pokerTaxLossExample,
} from '../src/lib/poker/tools/poker-tax-calculator.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

/**
 * Files allowed to carry these figures, each with its reason. Anything else
 * that states them must take them from the module.
 */
const WHITELIST = new Map([
  ['src/lib/poker/tools/poker-tax-calculator.mjs', 'The one source: the figures, their sources and the unverified list live here.'],
  ['src/lib/bankroll/taxMath.mjs', 'Year-keyed bracket table (2024, 2025, 2026) for past tax years in the bankroll State Tax Report; every row is labelled by its year.'],
  ['src/content/corrections/', 'Dated correction records: "What Was Wrong" quotes the superseded figures as history.'],
  ['src/content/corrections.mjs', 'Index of the dated correction records.'],
]);
const isWhitelisted = (r) => [...WHITELIST.keys()].some((k) => (k.endsWith('/') ? r.startsWith(k) : r === k));

const EXT = /\.(js|jsx|mjs|cjs|ts|tsx|json|md|txt)$/;
const SKIP_DIRS = new Set(['node_modules', '.next', '.git', '__tests__', 'tests', '__mocks__']);

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (EXT.test(name) && !/\.test\.(m?js|tsx?)$/.test(name) && st.size < 8_000_000) out.push(full);
  }
  return out;
}

function corpus() {
  const files = [...walk(path.join(ROOT, 'pages'), []), ...walk(path.join(ROOT, 'src'), [])];
  for (const name of readdirSync(path.join(ROOT, 'public'))) {
    if (/^llms.*\.txt$/.test(name)) files.push(path.join(ROOT, 'public', name));
  }
  return files.map((f) => ({ rel: rel(f), text: readFileSync(f, 'utf8') })).filter((f) => !isWhitelisted(f.rel));
}
const FILES = corpus();

/** Words that mark a figure as unsettled or as dated history. */
const HEDGE = /to be confirmed|not settled|working figure|confirm the|unverified|through 2025|before 2026|pre-2026|before tax year 2026|until 2025|in 2025|for 2025|2024/i;

function windowAt(text, index, length, span = 220) {
  const lineStart = text.lastIndexOf('\n', index) + 1;
  const lineEndRaw = text.indexOf('\n', index + length);
  const lineEnd = lineEndRaw === -1 ? text.length : lineEndRaw;
  return text.slice(Math.max(lineStart, index - span), Math.min(lineEnd, index + length + span));
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

test('the scan reads the whole site (floor)', () => {
  assert.ok(FILES.length >= 3000, `scanned only ${FILES.length} files`);
  for (const must of ['pages/learn/poker-as-a-business.js', 'src/content/guides/states.js', 'src/content/guides/corridors.js', 'src/content/research/reports.js', 'public/llms-full.txt', 'public/llms.txt']) {
    assert.ok(FILES.some((f) => f.rel === must), `${must} is in the scan`);
  }
});

test('no page states a poker Form W-2G threshold of $5,000 as settled', () => {
  const FIVE_K = /\$\s?5,?000\b(?![,.]\d)|\b5,000 Dollars\b/gi;
  const TAX_CONTEXT = /W-?2G|(?:poker|tournament)[^.\n]{0,120}(?:threshold|irs|report|withh)|(?:threshold|irs|report|withh)[^.\n]{0,120}(?:poker|tournament)/i;
  const offenders = [];
  for (const { rel: r, text } of FILES) {
    for (const m of text.matchAll(FIVE_K)) {
      const w = windowAt(text, m.index, m[0].length);
      if (!TAX_CONTEXT.test(w)) continue;
      if (HEDGE.test(w)) continue;
      offenders.push(`${r}:${lineOf(text, m.index)}  ...${w.replace(/\s+/g, ' ').slice(0, 200)}...`);
    }
  }
  assert.deepEqual(offenders, [], `W-2G poker threshold stated as settled; take the wording from POKER_TAX_W2G_RULE_LINE:\n${offenders.join('\n')}`);
});

test('no page states a superseded general W-2G figure as current for 2026', () => {
  // "$1,200" slot threshold or "$5,000" poker as "the 2026" threshold.
  const offenders = [];
  const STALE = /(?:2026|current)[^.\n]{0,80}W-?2G[^.\n]{0,80}\$1,200|\$1,200[^.\n]{0,80}W-?2G[^.\n]{0,80}2026/gi;
  for (const { rel: r, text } of FILES) {
    for (const m of text.matchAll(STALE)) {
      const w = windowAt(text, m.index, m[0].length);
      if (/rose|raised|increased|was|replac|legacy|before|through 2025/i.test(w)) continue;
      offenders.push(`${r}:${lineOf(text, m.index)}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('no stale tax year 2024 single-filer bracket top outside dated history', () => {
  const TOPS = /(?:\$\s?|\b)(?:11,600|47,150|100,525|191,950|243,725|609,350)\b|\$(?:11600|47150|100525|191950|243725|609350)\b/g;
  const offenders = [];
  for (const { rel: r, text } of FILES) {
    for (const m of text.matchAll(TOPS)) {
      const w = windowAt(text, m.index, m[0].length, 160);
      if (/\b2024\b/.test(w)) continue;
      if (!/tax|bracket|income|irs|filer/i.test(w)) continue;
      offenders.push(`${r}:${lineOf(text, m.index)}  ...${w.replace(/\s+/g, ' ').slice(0, 160)}...`);
    }
  }
  assert.deepEqual(offenders, [], `2024 bracket figures outside dated history:\n${offenders.join('\n')}`);
});

test('no page claims gambling losses are 100% deductible for 2026 or misstates the 90% rule', () => {
  const FULL = /(?:100%|in full|fully)[^.\n]{0,60}(?:gambling |wagering )?losses[^.\n]{0,60}deduct|deduct[^.\n]{0,60}(?:100%|in full|fully)[^.\n]{0,40}(?:gambling |wagering )?loss/gi;
  const MISSTATED = /(?:capped|limited)\s+at\s+90%\s+of\s+(?:(?:gross|their|your)\s+)?(?:gambling\s+)?(?:winning|winnings)/gi;
  const offenders = [];
  for (const { rel: r, text } of FILES) {
    for (const m of text.matchAll(FULL)) {
      const w = windowAt(text, m.index, m[0].length, 160);
      if (/\b(?:2024|2025)\b|before 2026|pre-2026|were deducted|was deducted/i.test(w)) continue;
      offenders.push(`${r}:${lineOf(text, m.index)} full-deduction claim`);
    }
    for (const m of text.matchAll(MISSTATED)) offenders.push(`${r}:${lineOf(text, m.index)} "${m[0]}" (the rule is 90% of LOSSES, never more than winnings)`);
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('the shared wording says the poker threshold is unsettled while the module says so', () => {
  const fig = POKER_TAX_ILLUSTRATIVE_FIGURES;
  assert.ok(fig.unverified.includes('w2gTournamentNetThresholdDollars'), 'if this is ever verified, update the shared wording and this law together');
  for (const line of [POKER_TAX_W2G_RULE_LINE, POKER_TAX_W2G_PAYOUT_PHRASE, POKER_TAX_W2G_SHORT_TAG, POKER_TAX_W2G_POKER_THRESHOLD_STATUS]) {
    assert.match(line, /To Be Confirmed/);
    assert.ok(line.includes(String(fig.taxYear)));
  }
  assert.ok(POKER_TAX_W2G_RULE_LINE.includes('$2,000') && POKER_TAX_W2G_RULE_LINE.includes('$5,000'));
  assert.equal(POKER_TAX_LOSS_RULE_SHORT, '90% Of Losses Deductible, Never More Than Winnings');
  for (const line of [POKER_TAX_W2G_RULE_LINE, POKER_TAX_W2G_PAYOUT_PHRASE, POKER_TAX_W2G_POKER_THRESHOLD_STATUS]) {
    assert.ok(!/[\u2013\u2014]/.test(line), 'no em or en dash');
  }
});

test('worked examples are the 90% rule: min(winnings, 90% of losses)', () => {
  const breakEven = pokerTaxLossExample(200000, 200000);
  assert.equal(breakEven.deductible, 180000);
  assert.equal(breakEven.taxable, 20000);
  const grinder = pokerTaxLossExample(300000, 250000);
  assert.equal(grinder.deductible, 225000);
  assert.equal(grinder.taxable, 75000);
  assert.equal(grinder.cashNet, 50000);
  // The cap binds only when 90% of losses exceeds winnings.
  const capped = pokerTaxLossExample(10000, 50000);
  assert.equal(capped.deductible, 10000);
  assert.equal(capped.taxable, 0);
  // A pro's expenses join the losses before the 90% share.
  const pro = pokerTaxLossExample(100000, 60000, 10000);
  assert.equal(pro.deductible, 63000);
  assert.equal(pro.taxable, 37000);
});

test('the pages that state tax figures import them from the module', () => {
  const importers = [
    'pages/learn/poker-as-a-business.js',
    'pages/research/annual-state-of-poker-2026.js',
    'pages/poker-rooms/states/index.js',
    'pages/poker-rooms/security-and-disputes-guide.js',
    'pages/api/ai/rag-chunks.js',
    'src/content/research/reports.js',
    'src/content/guides/states.js',
    'src/content/guides/corridors.js',
    'src/content/authors.js',
    'src/lib/seo/backlinkCatalog.mjs',
    'src/lib/seo/markdownIngestion.mjs',
    'src/lib/seo/hubPageSummariesData.js',
    'src/components/seo/HubPageSummary.js',
    'src/lib/bankroll/taxMath.mjs',
  ];
  for (const p of importers) {
    assert.match(read(p), /from '[./]+(?:src\/)?lib\/poker\/tools\/poker-tax-calculator\.mjs'|from '\.\.\/poker\/tools\/poker-tax-calculator\.mjs'/, `${p} imports the tax module`);
  }
  const biz = read('pages/learn/poker-as-a-business.js');
  assert.match(biz, /pokerTaxLossExample\(200000, 200000\)/);
  assert.match(biz, /pokerTaxLossExample\(300000, 250000\)/);
  assert.ok(!/\$(?:225|75|50|20|180),000/.test(biz), 'worked example amounts are computed, not typed');
  assert.match(read('src/lib/seo/markdownIngestion.mjs'), /W-2G \(Statute\)\*\*: \$\{POKER_TAX_W2G_RULE_LINE\} \$\{POKER_TAX_LOSS_RULE_LINE\}/);
});

test('rendered content modules carry the unsettled wording', async () => {
  const { RESEARCH_REPORTS } = await import('../src/content/research/reports.js');
  const statute = RESEARCH_REPORTS.find((r) => r.basis === 'statute');
  const text = JSON.stringify(statute);
  assert.match(text, /Poker Figure Is To Be Confirmed/);
  assert.ok(!/Exceeds 5,000 Dollars/.test(text));
  const { US_POKER_STATES } = await import('../src/content/guides/states.js');
  const statesText = JSON.stringify(US_POKER_STATES);
  assert.ok(statesText.includes(POKER_TAX_W2G_PAYOUT_PHRASE));
  assert.ok(!/\$5,000/.test(statesText));
  const { POKER_TRAVEL_CORRIDORS } = await import('../src/content/guides/corridors.js');
  const corridorText = JSON.stringify(POKER_TRAVEL_CORRIDORS);
  assert.ok(corridorText.includes(POKER_TAX_W2G_SHORT_TAG));
  assert.ok(!/\$5,000/.test(corridorText));
});

test('the TX2 correction record names real pages and this guard', async () => {
  const records = (await import('../src/content/corrections/TX2.mjs')).default;
  assert.ok(records.length >= 2);
  for (const c of records) {
    assert.equal(c.date, '2026-12-17');
    assert.equal(c.guard, '__tests__/tax-figures-have-one-source.law.test.mjs');
    for (const route of c.affected) {
      const candidates = [`pages${route}.js`, `pages${route}/index.js`];
      if (route.startsWith('/research/') && route !== '/research/annual-state-of-poker-2026') candidates.push('pages/research/[slug].js');
      assert.ok(candidates.some((p) => { try { return statSync(path.join(ROOT, p)).isFile(); } catch { return false; } }), `${route} resolves to a page`);
    }
  }
  const { RESEARCH_REPORTS } = await import('../src/content/research/reports.js');
  assert.ok(RESEARCH_REPORTS.some((r) => r.slug === 'us-poker-player-tax-w2g-reporting-and-session-accounting-benchmark'));
});

test('no page says 24% is withheld from every poker tournament win', async () => {
  // IRS Instructions for Forms W-2G and 5754 (Rev. January 2026): when the payer
  // files Form W-2G for a poker tournament winner, regular gambling withholding
  // does not apply; 24% backup withholding applies only without a taxpayer ID.
  // 13 travel-corridor labels said "24% Federal W-2G On Net Tournament Wins".
  const { POKER_TAX_TOURNAMENT_WITHHOLDING_SHORT } = await import('../src/lib/poker/tools/poker-tax-calculator.mjs');
  assert.match(POKER_TAX_TOURNAMENT_WITHHOLDING_SHORT, /Backup Withholding Only If No Taxpayer ID/);
  const { readdirSync, statSync } = await import('node:fs');
  const files = [];
  const walk = (rel) => {
    for (const name of readdirSync(path.join(ROOT, rel))) {
      const child = `${rel}/${name}`;
      if (statSync(path.join(ROOT, child)).isDirectory()) walk(child);
      else if (/\.(js|jsx|mjs)$/.test(name)) files.push(child);
    }
  };
  walk('pages');
  walk('src');
  files.push('public/llms.txt', 'public/llms-full.txt');
  assert.ok(files.length > 3000, `scan read only ${files.length} files`);
  const bad = [];
  // Corrections records quote the retired wording on purpose; they are history, not a claim.
  for (const rel of files.filter((f) => !f.startsWith('src/content/corrections'))) {
    for (const line of readFileSync(path.join(ROOT, rel), 'utf8').split('\n')) {
      if (/24% (Federal )?(W-2G|Withholding)|Withhold(s|ing)? 24%/i.test(line) && !/backup|no (ssn|tin|taxpayer)|without a/i.test(line)) {
        bad.push(`${rel}: ${line.trim().slice(0, 120)}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});
