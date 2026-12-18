/**
 * LAW: what machines read about a calculator says what the calculator's page
 * says about itself.
 *
 * Why this exists: the 2026-12-17 audit made each tool page state its method
 * and label every rule of thumb. The copies that AI directories, crawlers and
 * embeds read were written apart from the tools and kept the old claims:
 * "Small Blind Vs Big Blind (BvB) GTO Equilibrium Matrix Solver", "Flop C-Bet
 * Solver", "Solver-Approved" 3-bet sizes, "Optimal" isolation raises, a
 * "Nash Equilibrium Chart" for seats that are an approximate chart, a
 * "1BB-25BB" badge on a 1 to 20 big blind table, and "exact" Omaha equity
 * where preflop Omaha is a sample. 60 such lines were corrected on
 * 2026-12-18. See docs/changelog/2026-12-17-every-calculator-audited.md.
 *
 * What it does:
 *   1. holds the rule-of-thumb list to the method entries the pages print;
 *   2. fails an MCP tool, prompt or instruction that describes a rule-of-thumb
 *      tool as GTO, Nash, Solver, Equilibrium or Optimal;
 *   3. scans every catalogue surface for the same claim next to the tool;
 *   4. scans the static discovery manifests and crawler files;
 *   5. recomputes the published worked examples from the shared modules and
 *      keeps /.well-known/mcp-tool-methods.json equal to its generator.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { TOOL_METHODS } from '../src/content/tools/toolMethods.mjs';
import {
  EXACTNESS_CLAIM,
  EXACT_WITH_A_RULE_OF_THUMB_PART,
  HEADLINE_RULE_OF_THUMB_TOOLS,
  HONEST_QUALIFIER,
  MCP_TOOL_EXAMPLES,
  MCP_TOOL_METHOD_SLUG,
  RULE_OF_THUMB_MARKER,
  methodLabelForSlug,
} from '../src/lib/mcp/toolMethodLabels.mjs';
import { MCP_INSTRUCTIONS, MCP_PROMPTS, MCP_TOOLS, executeMcpTool } from '../src/lib/mcp/mcpServer.mjs';
import { renderManifest, MANIFEST_PATH } from '../scripts/generate-mcp-tool-methods.mjs';
import { solveSatelliteSpot } from '../src/lib/poker/satelliteIcm.mjs';
import { exactSpotEquity } from '../src/lib/poker/tools/poker-odds-calculator.mjs';
import { CORRECTIONS } from '../src/content/corrections.mjs';

const GUARD = '__tests__/machine-descriptions-match-the-tool-methods.law.test.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const methodText = (slug) => `${TOOL_METHODS[slug]?.method ?? ''} ${TOOL_METHODS[slug]?.notModelled ?? ''}`;

/** A claim of exactness in `text`, unless the sentence it sits in is honest about it. */
function exactnessClaims(text) {
  const hits = [];
  for (const sentence of String(text).split(/(?<=[.;!?])\s+|\n/)) {
    if (!EXACTNESS_CLAIM.test(sentence)) continue;
    if (HONEST_QUALIFIER.test(sentence)) continue;
    hits.push(sentence.trim().slice(0, 160));
  }
  return hits;
}

test('the rule-of-thumb list is what the tool pages themselves state', () => {
  const headline = Object.keys(HEADLINE_RULE_OF_THUMB_TOOLS);
  const partial = Object.keys(EXACT_WITH_A_RULE_OF_THUMB_PART);
  assert.ok(headline.length >= 9, 'the headline rule-of-thumb list shrank');
  for (const slug of [...headline, ...partial]) {
    assert.ok(TOOL_METHODS[slug], `${slug} has no method entry`);
    assert.match(methodText(slug), RULE_OF_THUMB_MARKER, `${slug} is listed as a rule of thumb but its page does not say so`);
  }
  // A tool whose page states a rule of thumb must be classified here, so a new
  // one cannot be described as exact by default.
  for (const slug of Object.keys(TOOL_METHODS)) {
    if (!RULE_OF_THUMB_MARKER.test(methodText(slug))) continue;
    assert.notEqual(methodLabelForSlug(slug), 'exact', `${slug} states a rule of thumb on its page; add it to toolMethodLabels.mjs`);
  }
  for (const slug of new Set(Object.values(MCP_TOOL_METHOD_SLUG))) assert.ok(TOOL_METHODS[slug], `${slug} has no method entry`);
});

test('no MCP tool, prompt or instruction calls a rule-of-thumb tool GTO, Nash, Solver or Optimal', () => {
  const names = new Set(MCP_TOOLS.map((t) => t.name));
  for (const tool of Object.keys(MCP_TOOL_METHOD_SLUG)) assert.ok(names.has(tool), `${tool} is not an MCP tool`);
  const ruleTools = Object.entries(MCP_TOOL_METHOD_SLUG).filter(([, slug]) => methodLabelForSlug(slug) === 'rule-of-thumb').map(([tool]) => tool);
  assert.ok(ruleTools.length >= 6);
  for (const name of ruleTools) {
    const tool = MCP_TOOLS.find((t) => t.name === name);
    const text = [tool.description, tool.annotations?.title, ...Object.values(tool.inputSchema?.properties ?? {}).map((p) => p.description)].filter(Boolean).join('\n');
    assert.deepEqual(exactnessClaims(text), [], `${name} claims exactness for a rule of thumb`);
    assert.match(tool.description, HONEST_QUALIFIER, `${name} must say its output is a rule of thumb, a convention or an estimate`);
  }
  // Every MCP tool that says "rule of thumb" in its own description is classified.
  for (const tool of MCP_TOOLS) {
    if (/rule[- ]of[- ]thumb|not solver output/i.test(tool.description) && !Object.hasOwn(MCP_TOOL_METHOD_SLUG, tool.name)) {
      assert.ok(['calculate_cash_session_plan'].includes(tool.name), `${tool.name} states a rule of thumb; map it in toolMethodLabels.mjs`);
    }
  }
  // Prompts and the server instructions: the clause that names the tool.
  const prose = [...MCP_PROMPTS.map((p) => p.description), ...(Array.isArray(MCP_INSTRUCTIONS) ? MCP_INSTRUCTIONS : [MCP_INSTRUCTIONS])].join('\n');
  for (const clause of prose.split(/;|\n/)) {
    const about = ruleTools.some((name) => clause.includes(name)) || /flop board texture|c-bet|blind vs blind|isolation raise/i.test(clause);
    if (about) assert.deepEqual(exactnessClaims(clause), [], 'an MCP prompt or instruction claims exactness for a rule of thumb');
  }
});

// ── Catalogue surfaces ──────────────────────────────────────────────────────
const CATALOGUE_DIRS = ['pages', 'src/lib/seo', 'src/lib/mcp', 'src/components/seo'];
const CATALOGUE_FILES = ['public/embed-sdk.js', 'public/llms.txt', 'public/llms-full.txt', 'scripts/generate-llms-full.mjs', 'src/content/learn/tournamentStages.js'];
const FIELD = /^\s*['"]?(title|desc|description|badge|badgeValue|summary|label|name|tagline|shortTitle|h1|headline)['"]?\s*:/;
/** Lines the scan would misread. [file, exact text on the line, why]. */
const NOT_A_CLAIM = [
  ['src/lib/seo/conceptToolBridge.mjs', "headline: 'Diagnose Your Biggest GTO Leaks In 60 Seconds'", 'The entry is the GTO Leak Finder; the board texture analyzer is only a related link in it.'],
  ['pages/api/ai/rag-chunks.js', "title: 'Rake-Adjusted Cold-Call vs. 3-Bet-Or-Fold Matrix Solver'", 'A study note that links the 3-bet calculator; it is not the calculator.'],
];

function walk(rel, out = []) {
  for (const name of readdirSync(path.join(root, rel))) {
    const child = `${rel}/${name}`;
    if (statSync(path.join(root, child)).isDirectory()) walk(child, out);
    else if (/\.(js|jsx|mjs)$/.test(name)) out.push(child);
  }
  return out;
}

function catalogueClaims(file, text) {
  const lines = text.split('\n');
  const hits = [];
  const allowed = (line) => NOT_A_CLAIM.some(([f, phrase]) => f === file && line.includes(phrase));
  for (const slug of Object.keys(HEADLINE_RULE_OF_THUMB_TOOLS)) {
    const pattern = new RegExp(`(/tools/|['"])${slug.replace(/[-]/g, '\\-')}(?![\\w-])`, 'g');
    lines.forEach((line, i) => {
      if (/^\s*(\*|\/\/|\/\*)/.test(line)) return; // a code comment is not published copy
      if (/^\s*(import|export)\b[^'"]*from\s|^\s*\}?\s*from\s+['"]/.test(line)) return; // a module path is not copy
      if (!pattern.test(line)) return;
      pattern.lastIndex = 0;
      // The clause on the same line that leads up to the tool's address.
      for (const m of line.matchAll(pattern)) {
        const before = line.slice(Math.max(0, m.index - 220), m.index);
        const cut = Math.max(before.lastIndexOf(' - '), before.lastIndexOf('\\n'), before.lastIndexOf('`,'), before.lastIndexOf(' | https'));
        const clause = cut > 0 ? before.slice(cut) : before;
        if (exactnessClaims(clause).length && !allowed(line)) hits.push(`${file}:${i + 1} [${slug}] ${clause.trim().slice(-140)}`);
      }
      if (line.length > 300) return;
      // The fields of the object the line belongs to.
      let start = i;
      while (start > 0 && i - start < 12 && !/\{\s*$/.test(lines[start])) {
        if (start < i && /^\s*\},?\s*$/.test(lines[start])) { start += 1; break; }
        start -= 1;
      }
      let end = i;
      while (end < lines.length - 1 && end - i < 12 && !/^\s*\}/.test(lines[end])) end += 1;
      for (let j = start; j <= end; j += 1) {
        if (j === i || !FIELD.test(lines[j]) || allowed(lines[j])) continue;
        if (exactnessClaims(lines[j]).length) hits.push(`${file}:${j + 1} [${slug}] ${lines[j].trim().slice(0, 140)}`);
      }
    });
  }
  return hits;
}

test('no catalogue surface puts GTO, Nash, Solver, Equilibrium or Optimal on a rule-of-thumb tool', () => {
  const files = [...CATALOGUE_DIRS.flatMap((d) => walk(d)), ...CATALOGUE_FILES];
  for (const f of CATALOGUE_FILES) assert.ok(existsSync(path.join(root, f)), `${f} moved: update the scan`);
  assert.ok(files.length >= 800, `the scan read only ${files.length} files`);
  let mentions = 0;
  const failures = [];
  for (const file of files) {
    const text = read(file);
    if (!Object.keys(HEADLINE_RULE_OF_THUMB_TOOLS).some((slug) => text.includes(slug))) continue;
    mentions += 1;
    failures.push(...catalogueClaims(file, text));
  }
  assert.ok(mentions >= 30, `only ${mentions} files mention a rule-of-thumb tool: the scan is not reading the catalogue`);
  assert.deepEqual([...new Set(failures)], [], `catalogue copy must match src/content/tools/toolMethods.mjs:\n${[...new Set(failures)].join('\n')}`);
  for (const [file, phrase] of NOT_A_CLAIM) assert.ok(read(file).includes(phrase), `allowance for ${file} is stale: ${phrase}`);
});

test('the scan fires on the wording that was corrected', () => {
  const samples = [
    ["{\n  title: 'Flop Board Texture & GTO C-Bet Strategy Analyzer',\n  landerUrl: 'https://smarter.poker/tools/board-texture-analyzer',\n}", 'board texture'],
    ["{\n  title: 'Blind-Vs-Blind (SB Vs BB) GTO Range & Limp-Raise Matrix Calculator',\n  href: '/tools/blind-vs-blind-calculator',\n  badge: 'SB Vs BB Equilibrium',\n}", 'blind vs blind'],
    ["- Small Blind Vs Big Blind (BvB) GTO Equilibrium Matrix Solver: https://smarter.poker/tools/blind-vs-blind-calculator (Raw Markdown)", 'llms line'],
    ["{\n  name: 'Short-Stack Push/Fold Nash Equilibrium Chart',\n  href: '/tools/push-fold-calculator',\n}", 'push/fold'],
    ["{\n  id: 'iso-calculator',\n  description: 'Calculates optimal pre-flop isolation raise sizing against live and online limpers.',\n}", 'isolation'],
    ["{ title: 'Preflop 3-Bet Calculator', desc: 'Solver-approved IP/OOP 3-bet and 4-bet sizing with MDF', url: 'https://smarter.poker/tools/3bet-calculator' },", '3-bet'],
  ];
  for (const [sample, what] of samples) assert.ok(catalogueClaims('pages/example.js', sample).length >= 1, `the scan missed the ${what} claim`);
  const honest = "{\n  title: 'Short-Stack Push/Fold Chart By Seat',\n  description: 'Heads-up Nash for the small blind, an approximate single-caller chart for every other seat.',\n  href: '/tools/push-fold-calculator',\n}";
  assert.deepEqual(catalogueClaims('pages/example.js', honest), []);
});

// ── Static manifests and crawler files ──────────────────────────────────────
const STATIC = [
  'public/.well-known/mcp.json',
  'public/.well-known/mcp-registry.json',
  'public/.well-known/agent.json',
  'public/.well-known/ai-plugin.json',
  'public/api/openapi.json',
  'public/llms.txt',
  'public/llms-full.txt',
];
const RETIRED = [
  [/Blind vs\.? Blind Equilibrium/i, 'the blind versus blind chart is an approximate rule of thumb'],
  [/GTO Equilibrium Matrix Solver/i, 'same'],
  [/1\s?BB\s?-\s?25\s?BB/i, 'the heads-up Nash table covers 1 to 20 big blinds'],
  [/3-Max Spin Push\/Fold Nash/i, 'the Nash chart is heads-up only'],
  [/GTO C-Bet (Sizing|Strategy|Frequency|Analyzer)/i, 'the c-bet mix is a rule of thumb, not solver output'],
  [/Flop C-Bet Solver/i, 'same'],
  [/Solver-(Approved|Backed) (IP|In-Position)/i, '3-bet sizes follow a sizing convention'],
  [/exact Hold'?em\/(Omaha|PLO) equit/i, 'Omaha before the flop is a labelled sample'],
  [/(?<!Heads-Up )Nash Push\/Fold Charts/i, 'only the heads-up chart is Nash'],
  [/\b64\.1%/, 'the heads-up 10 BB push frequency is 58.1% with no ante'],
  [/pot-sized bet[^.]{0,60}(half|50%) bluffs/i, 'a balanced pot-sized bet is one third bluffs'],
];

test('the discovery manifests and crawler files carry none of the retired claims', () => {
  for (const file of STATIC) {
    assert.ok(existsSync(path.join(root, file)), `${file} moved: update the list`);
    const text = read(file);
    assert.ok(text.length > 2000, `${file} is nearly empty`);
    for (const [pattern, why] of RETIRED) assert.doesNotMatch(text, pattern, `${file}: ${why}`);
  }
  // The same patterns over the MCP server source and the catalogue pages.
  for (const file of ['src/lib/mcp/mcpServer.mjs', 'pages/tools/index.js', 'pages/search.js', 'pages/tools/embeds.js', 'pages/api/seo/oembed.js', 'pages/feed.xml.js', 'pages/api/ai/corpus.js', 'pages/sitemap.js', 'public/embed-sdk.js', 'src/lib/seo/markdownIngestion.mjs']) {
    const text = read(file);
    for (const [pattern, why] of RETIRED) assert.doesNotMatch(text, pattern, `${file}: ${why}`);
  }
});

// ── Worked examples ─────────────────────────────────────────────────────────
test('every published example is what the tool returns, and equals the shared module', async () => {
  const committed = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  assert.equal(`${JSON.stringify(committed, null, 2)}\n`, await renderManifest(), 'run node scripts/generate-mcp-tool-methods.mjs --write');
  assert.equal(committed.examples.length, MCP_TOOL_EXAMPLES.length);
  const byId = Object.fromEntries(committed.examples.map((e) => [e.id, e]));

  // Heads-up 10 BB, no ante: read straight from the generated Nash table.
  const nash = JSON.parse(read('src/content/tools/headsUpNash.generated.json'));
  const flat = JSON.stringify(nash);
  assert.ok(flat.length > 1000, 'the generated Nash table was read');
  assert.equal(byId['heads-up-10bb-no-ante'].result.is_nash, true);
  const pushed = byId['heads-up-10bb-no-ante'].result.sb_push_frequency_percent;
  assert.equal(pushed, 58.1);
  const again = JSON.parse((await executeMcpTool('solve_heads_up_push_fold_nash', { stack_bb: 10, role: 'sb_push', ante_pct_bb: 0 })).content[0].text);
  assert.equal(again.sb_push_frequency_percent, pushed);

  // A pot-sized bet: closed forms.
  const pot = byId['pot-sized-bet'].result;
  assert.equal(pot.required_calling_equity_percent, Number(((100 / 300) * 100).toFixed(2)));
  assert.equal(pot.optimal_polarized_bluff_share_percent, Number(((100 / 300) * 100).toFixed(2)));
  assert.equal(pot.minimum_defense_frequency_percent, 50);

  // AKo against 22: the exact enumeration module.
  const odds = byId['ako-vs-22'].result;
  const exact = exactSpotEquity({ game: 'nlhe', hands: [['Ah', 'Kd'], ['2c', '2s']] });
  assert.ok(exact, 'the exact module enumerates the spot');
  assert.equal(odds.method, 'exact');
  assert.equal(odds.evaluated_runouts, 1712304);
  assert.equal(odds['seats.0.equity_percent'], 46.96);
  assert.equal(odds['seats.1.equity_percent'], 53.04);

  // The satellite table: the satellite module.
  const short = solveSatelliteSpot({ seats: 5, stacks: [30000, 220000, 150000, 100000, 60000, 40000], heroIndex: 0 });
  assert.equal(byId['satellite-short-stack'].result.seat_win_probability_percent, short.seatProbabilityPct);
  assert.equal(short.seatProbabilityPct, 56.9);
  const call = solveSatelliteSpot({ seats: 5, stacks: [100000, 60000, 220000, 150000, 40000, 30000], heroIndex: 0, villainIndex: 1 });
  assert.equal(byId['satellite-call'].result.seat_win_probability_percent, call.seatProbabilityPct);
  assert.equal(byId['satellite-call'].result.required_all_in_calling_equity_percent, call.requiredEquityPct);
  assert.equal(call.requiredEquityPct, 75.9);

  for (const entry of committed.methods) {
    assert.ok(['exact', 'rule-of-thumb', 'exact-with-a-rule-of-thumb-part', 'estimate'].includes(entry.label));
    if (entry.label !== 'exact') assert.ok(entry.caveat, `${entry.tool} must say what its rule of thumb or estimate is`);
  }
});

test('the tax tool never states the 2026 poker W-2G threshold as settled', () => {
  const tool = MCP_TOOLS.find((t) => t.name === 'calculate_poker_taxes_w2g');
  assert.match(tool.description, /Confirm The 2026 Form W-2G Threshold/);
  assert.match(tool.description, /Only This Calculator's Working Figure/);
  assert.doesNotMatch(tool.description, /W-2G (is|are) (issued|required|triggered) (at|above|over) \$5,000/i);
  // An estimate on figures still to be confirmed is never published as exact.
  const published = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')).methods.find((m) => m.tool === 'calculate_poker_taxes_w2g');
  assert.equal(published.label, 'estimate');
  assert.match(published.caveat, /to be confirmed/);
  assert.match(TOOL_METHODS['poker-tax-calculator'].method, /Tax Year 2026/);
});

test('the corrections are on the public log and name this guard', () => {
  const mine = CORRECTIONS.filter((c) => c.guard === GUARD);
  assert.ok(mine.length >= 4);
  const affected = new Set(mine.flatMap((c) => c.affected));
  for (const p of ['/tools/blind-vs-blind-calculator', '/tools/board-texture-analyzer', '/tools/push-fold-calculator', '/tools/3bet-calculator', '/tools/iso-calculator', '/tools/heads-up-push-fold-calculator']) {
    assert.ok(affected.has(p), `no correction names ${p}`);
  }
});
