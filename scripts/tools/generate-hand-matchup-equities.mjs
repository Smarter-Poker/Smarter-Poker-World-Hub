#!/usr/bin/env node
/**
 * Regenerates every win / loss / tie figure in the two matchup registries
 * from src/lib/poker/tools/exactShowdown.mjs:
 *
 *   src/content/tools/handMatchups.js   (the /tools/odds/[matchup] pages)
 *   src/content/learn/matchups.js       (the /learn/matchups pages, MCP lookup, !matchup)
 *
 * Method per entry
 *   - Hold'em, Short Deck, PLO4, PLO5 with both hands listed: EXACT. Every
 *     remaining five-card board is dealt once.
 *   - Hold'em hand vs a random hand: EXACT. Every board and every opposing
 *     holding (2,097,572,400 showdowns).
 *   - Omaha hand vs a random hand: SAMPLED. 2,000,000 seeded deals
 *     (seed 20261217); standard error under 0.04 points. The entry is
 *     marked method 'monte-carlo' and the page says so.
 *   - Learn entries are hand CLASSES (AKs vs QQ): EXACT mean over every
 *     non-overlapping suit pairing of the two classes.
 *
 *   - Secondary facts quoted in the prose (flop hit rates, equity on a named
 *     flop, equity given a flop event, equity of another suit layout) are
 *     declared under each entry's `facts` key and computed EXACTLY by
 *     src/lib/poker/tools/matchupFacts.mjs. They are written to the same
 *     generated file as HAND_MATCHUP_FACTS and printed through prose tokens
 *     (src/content/tools/matchupProse.mjs), so prose never types a number.
 *
 *   - A short list of extra hand classes quoted by the MCP fallback table and
 *     the stream command (EXTRA_CLASS_MATCHUPS) is generated the same way.
 *
 * Counts are written to src/content/tools/handMatchupCounts.generated.mjs,
 * which doubles as the resume cache: an entry whose cards have not changed is
 * not recomputed (a fact whose declaration or cards changed is). Use --force
 * to recompute everything, --check to fail without writing anything when a
 * registry number differs from its counts, a declared fact has no counts, or
 * the generated file is not byte-identical to what this script would write.
 *
 * Run:  node scripts/tools/generate-hand-matchup-equities.mjs
 * Time: about 4 minutes on 2 cores from an empty cache.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { spawn } from 'node:child_process';
import os from 'node:os';

import {
  parseCardList,
  enumerateHeadsUp,
  enumerateVsRandomHoldem,
  sampleOmahaVsRandomMonteCarlo,
  headsUpPercentages,
  RANK_CHARS,
} from '../../src/lib/poker/tools/exactShowdown.mjs';
import { computeFact, showdownGame } from '../../src/lib/poker/tools/matchupFacts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TOOLS_FILE = path.join(root, 'src/content/tools/handMatchups.js');
const LEARN_FILE = path.join(root, 'src/content/learn/matchups.js');
const COUNTS_FILE = path.join(root, 'src/content/tools/handMatchupCounts.generated.mjs');
const MC_TRIALS = 2000000;
const MC_SEED = 20261217;

// Hand-class matchups quoted outside the two registries (the MCP fallback
// table and the stream command). Stored under "class:<a>-vs-<b>".
const EXTRA_CLASS_MATCHUPS = [
  ['AA', 'QQ'], ['KK', 'AKo'], ['JJ', 'AKs'], ['JJ', 'AQs'], ['77', 'AKo'], ['AKs', 'AQs'], ['AKo', 'AQo'],
  ['AKs', 'KQs'], ['AA', '87s'], ['QQ', 'KQs'], ['55', 'JTs'], ['AA', 'AKo'], ['TT', 'AKo'],
];

const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const CHECK = args.includes('--check');

// ── one job = one registry entry ───────────────────────────────────────────
function classCombos(code) {
  // 'AA', 'AKs', 'AKo', '72o', 'JTs' -> every two-card holding of the class.
  const m = /^([2-9TJQKA])([2-9TJQKA])([so]?)$/.exec(String(code).trim().replace(/10/g, 'T'));
  if (!m) throw new Error(`Unreadable hand class: ${code}`);
  const r1 = RANK_CHARS.indexOf(m[1]);
  const r2 = RANK_CHARS.indexOf(m[2]);
  const out = [];
  for (let s1 = 0; s1 < 4; s1++) {
    for (let s2 = 0; s2 < 4; s2++) {
      if (r1 === r2) { if (s1 < s2) out.push([r1 * 4 + s1, r2 * 4 + s2]); continue; }
      if (m[3] === 's' && s1 !== s2) continue;
      if (m[3] === 'o' && s1 === s2) continue;
      out.push([r1 * 4 + s1, r2 * 4 + s2]);
    }
  }
  return out;
}

export function computeJob(job) {
  if (job.kind === 'fact') return computeFact(job.spec, job.subject);
  if (job.kind === 'class') {
    const A = classCombos(job.a);
    const B = classCombos(job.b);
    const total = { boards: 0, winA: 0, winB: 0, tie: 0 };
    let pairings = 0;
    for (const a of A) {
      for (const b of B) {
        if (a.includes(b[0]) || a.includes(b[1])) continue;
        const r = enumerateHeadsUp(a, b);
        total.boards += r.boards; total.winA += r.winA; total.winB += r.winB; total.tie += r.tie;
        pairings++;
      }
    }
    return { ...total, method: 'exact', pairings };
  }
  const a = parseCardList(job.a).cards;
  const b = parseCardList(job.b).cards;
  const omaha = job.game === 'plo4' || job.game === 'plo5';
  if (!b.length) {
    if (omaha) {
      const r = sampleOmahaVsRandomMonteCarlo(a, { trials: MC_TRIALS, seed: MC_SEED });
      return { boards: r.boards, winA: r.winA, winB: r.winB, tie: r.tie, method: 'monte-carlo', seed: MC_SEED };
    }
    const r = enumerateVsRandomHoldem(a);
    return { boards: r.boards, winA: r.winA, winB: r.winB, tie: r.tie, method: 'exact' };
  }
  const game = omaha ? 'omaha' : job.game === 'short_deck' ? 'short_deck' : 'holdem';
  const r = enumerateHeadsUp(a, b, { game });
  return { boards: r.boards, winA: r.winA, winB: r.winB, tie: r.tie, method: 'exact' };
}

if (args[0] === '--worker') {
  process.stdout.write(JSON.stringify(computeJob(JSON.parse(args[1]))));
  process.exit(0);
}

// ── source-text helpers ────────────────────────────────────────────────────
function splitBlocks(text) {
  // Each entry starts with "  {\n    slug: '...'" at two-space indent.
  const re = /^ {2}\{\n {4}slug: '([^']+)',/gm;
  const starts = [];
  let m;
  while ((m = re.exec(text))) starts.push({ index: m.index, slug: m[1] });
  return starts.map((s, i) => ({
    slug: s.slug,
    start: s.index,
    end: i + 1 < starts.length ? starts[i + 1].index : text.indexOf('\n];', s.index),
  }));
}

const fmt = (n) => String(Number(n.toFixed(2)));

function rewriteBlock(block, fields, next) {
  // fields: [winKeyA, winKeyB, tieKey, eqKeyA, eqKeyB]
  const order = [fields[3], fields[4], fields[0], fields[1], fields[2]];
  const nextBy = {
    [fields[0]]: next.winA, [fields[1]]: next.winB, [fields[2]]: next.tie,
    [fields[3]]: next.equityA, [fields[4]]: next.equityB,
  };
  const old = {};
  for (const key of order) {
    const m = new RegExp(`^( {4}${key}: )([0-9.]+),$`, 'm').exec(block);
    if (!m) throw new Error(`Field ${key} not found`);
    old[key] = Number(m[2]);
  }
  // Prose never carries these figures: it prints them through tokens
  // ({eqA}, {winB|1}) rendered from the counts, so only the fields move.
  let out = block;
  for (const key of order) {
    const value = key === fields[2] && /tiePct/.test(key) ? nextBy[key].toFixed(2) : fmt(nextBy[key]);
    out = out.replace(new RegExp(`^( {4}${key}: )[0-9.]+,$`, 'm'), `$1${value},`);
  }
  return out;
}

function runWorker(job) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--worker', JSON.stringify(job)], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let buf = '';
    child.stdout.on('data', (d) => { buf += d; });
    child.on('close', (code) => (code === 0 ? resolve(JSON.parse(buf)) : reject(new Error(`worker failed: ${job.key}`))));
  });
}

function countsText(counts, facts) {
  const keys = Object.keys(counts).sort();
  const lines = keys.map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(counts[k])},`);
  const factLines = [];
  for (const key of Object.keys(facts).sort()) {
    factLines.push(`  ${JSON.stringify(key)}: {`);
    for (const name of Object.keys(facts[key]).sort()) {
      factLines.push(`    ${JSON.stringify(name)}: ${JSON.stringify(facts[key][name])},`);
    }
    factLines.push('  },');
  }
  return (
    `/**\n * GENERATED by scripts/tools/generate-hand-matchup-equities.mjs. Do not edit.\n *\n * Showdown counts behind every matchup percentage on the site. Keys starting\n * "tools:" are card-vs-card entries of src/content/tools/handMatchups.js;\n * keys starting "learn:" are hand-class entries of src/content/learn/matchups.js\n * and keys starting "class:" are extra hand classes quoted elsewhere (both\n * summed over every non-overlapping suit pairing). method 'exact' means every\n * board was dealt once; 'monte-carlo' means seeded sampling (trials = boards).\n */\nexport const HAND_MATCHUP_COUNTS = Object.freeze({\n${lines.join('\n')}\n});\n` +
    `\n/**\n * Exact secondary facts quoted in matchup prose, per registry key and fact\n * name (src/lib/poker/tools/matchupFacts.mjs). 'spec' is the declaration the\n * numbers were computed from; freq facts store num / den, equity facts store\n * board counts. A prose token whose declaration no longer matches 'spec'\n * renders as unresolved.\n */\nexport const HAND_MATCHUP_FACTS = Object.freeze({\n${factLines.join('\n')}${factLines.length ? '\n' : ''}});\n`
  );
}

function writeCounts(counts, facts) {
  writeFileSync(COUNTS_FILE, countsText(counts, facts));
}

async function main() {
  const { TOOL_HAND_MATCHUPS, TOOL_MATCHUP_SOURCES } = await import(pathToFileURL(TOOLS_FILE).href);
  const { HAND_MATCHUPS, HAND_MATCHUP_SOURCES } = await import(pathToFileURL(LEARN_FILE).href);
  let cache = {};
  let factCache = {};
  if (existsSync(COUNTS_FILE) && !FORCE) {
    const mod = await import(pathToFileURL(COUNTS_FILE).href);
    cache = { ...mod.HAND_MATCHUP_COUNTS };
    factCache = { ...(mod.HAND_MATCHUP_FACTS || {}) };
  }
  const jobs = [
    ...TOOL_HAND_MATCHUPS.map((m) => ({ key: `tools:${m.slug}`, kind: 'cards', game: m.game, a: m.handACards, b: m.handBCards || '' })),
    ...HAND_MATCHUPS.map((m) => ({ key: `learn:${m.slug}`, kind: 'class', game: 'nlhe', a: m.handA, b: m.handB })),
    ...EXTRA_CLASS_MATCHUPS.map(([a, b]) => ({ key: `class:${a.toLowerCase()}-vs-${b.toLowerCase()}`, kind: 'class', game: 'nlhe', a, b })),
  ];
  const counts = {};
  const todo = [];
  for (const job of jobs) {
    const hit = cache[job.key];
    if (hit && hit.a === job.a && hit.b === job.b && hit.game === job.game) counts[job.key] = hit;
    else todo.push(job);
  }
  // Declared prose facts.
  const facts = {};
  const factJobs = [];
  const declare = (key, subject, declared) => {
    for (const [name, spec] of Object.entries(declared || {})) {
      const hit = factCache[key]?.[name];
      const same = hit && JSON.stringify(hit.spec) === JSON.stringify(spec)
        && hit.a === subject.a && hit.b === subject.b && hit.game === subject.game;
      if (same) (facts[key] ||= {})[name] = hit;
      else factJobs.push({ key: `${key}#${name}`, kind: 'fact', factKey: key, name, spec, subject });
    }
  };
  for (const m of TOOL_MATCHUP_SOURCES) {
    declare(`tools:${m.slug}`, { game: showdownGame(m.game), a: m.handACards, b: m.handBCards || '' }, m.facts);
  }
  for (const m of HAND_MATCHUP_SOURCES) {
    declare(`learn:${m.slug}`, { game: 'holdem', a: m.handA, b: m.handB }, m.facts);
  }
  todo.push(...factJobs);

  if (CHECK && todo.length) {
    console.error(`${todo.length} entries have no counts (first: ${todo[0].key}). Run the generator.`);
    process.exit(1);
  }
  console.log(`${jobs.length} entries, ${todo.length} to compute`);
  const width = Math.max(1, Math.min(2, os.cpus().length));
  let cursor = 0;
  let done = 0;
  await Promise.all(Array.from({ length: width }, async () => {
    while (cursor < todo.length) {
      const job = todo[cursor++];
      const r = await runWorker(job);
      if (job.kind === 'fact') {
        (facts[job.factKey] ||= {})[job.name] = { spec: job.spec, game: job.subject.game, a: job.subject.a, b: job.subject.b, ...r };
      } else {
        counts[job.key] = { game: job.game, a: job.a, b: job.b, ...r };
      }
      done++;
      if (done % 10 === 0 || done === todo.length) {
        writeCounts({ ...cache, ...counts }, facts); // resumable: partial results survive an interrupt
        console.log(`  ${done}/${todo.length}`);
      }
    }
  }));
  if (CHECK) {
    const onDisk = existsSync(COUNTS_FILE) ? readFileSync(COUNTS_FILE, 'utf8') : '';
    if (onDisk !== countsText(counts, facts)) {
      console.error(`${path.relative(root, COUNTS_FILE)} is not byte-identical to what the generator writes. Run the generator.`);
      process.exit(1);
    }
  } else {
    writeCounts(counts, facts);
  }

  let changed = 0;
  const apply = (file, kind, fields) => {
    let text = readFileSync(file, 'utf8');
    const blocks = splitBlocks(text).reverse();
    for (const b of blocks) {
      const c = counts[`${kind}:${b.slug}`];
      if (!c) throw new Error(`No counts for ${kind}:${b.slug}`);
      const before = text.slice(b.start, b.end);
      const after = rewriteBlock(before, fields, headsUpPercentages(c));
      if (after !== before) { changed++; text = text.slice(0, b.start) + after + text.slice(b.end); }
    }
    if (!CHECK) writeFileSync(file, text);
  };
  apply(TOOLS_FILE, 'tools', ['winA', 'winB', 'tie', 'equityA', 'equityB']);
  apply(LEARN_FILE, 'learn', ['handAWinPct', 'handBWinPct', 'tiePct', 'handAEquity', 'handBEquity']);
  console.log(`${changed} registry entries ${CHECK ? 'differ from' : 'updated to'} their counts`);
  if (CHECK && changed) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
