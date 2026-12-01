#!/usr/bin/env node
// Independent check of the 'gto_scenarios' solved-spot trivia questions
// (source 'chart-solved-spot-v1').
//
// A second code path, separate from the migration's own SQL re-read:
//   * it reads public.memory_charts_gold with its own query;
//   * it never uses the chart_id / hand / action the generator attached to a
//     question: it parses the question's own TEXT back into (table size,
//     hero seat, opener, stack, hand) and finds the chart row from that;
//   * it maps a hand name to its chart cell with its own code, written from
//     the documented layout (scripts/nash-pushfold/README.md: hand_matrix is
//     keyed by hand class, higher rank first, 's'/'o' suffix, pairs bare;
//     cells {push, fold} for 'fold_to_hero', {call, fold} for '<seat>_push'
//     and 'sb_push');
//   * it accepts an answer only when the cell is pure (exactly 1 or 0, fold
//     its complement) and agrees with the marked option.
//
// Usage:
//   node scripts/trivia/verify-gto-scenarios-solved-spots.mjs built  <migration.sql>
//       runs the migration's GENERATION select (read only) and checks what it would insert
//   node scripts/trivia/verify-gto-scenarios-solved-spots.mjs stored
//       checks every stored question of the source
// Needs SUPABASE_ACCESS_TOKEN (Management API, read-only SQL). Exit 1 on any disagreement.

import fs from 'node:fs';

const PROJECT = process.env.SUPABASE_PROJECT_REF || 'kuklfnapbkmacvwxktbh';
const SOURCE = 'chart-solved-spot-v1';

export async function sql(query) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error('SUPABASE_ACCESS_TOKEN is not set');
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, read_only: true }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`query failed ${res.status}: ${text.slice(0, 400)}`);
  return JSON.parse(text);
}

const RANKS = 'AKQJT98765432';
const TABLES = { nine: 9, six: 6, three: 3 };
const GAME_TYPE = { 9: 'Tournament_9max_bba', 6: 'Tournament_6max_bba', 3: 'Tournament_3max_bba', 2: 'Tournament_bba' };
// Seat order per table, first to act first; blinds last.
const SEATS = {
  9: ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
  6: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB'],
  3: ['BTN', 'SB', 'BB'],
};
const PHRASE_TO_SEAT = {
  'under the gun': 'UTG', 'under the gun +1': 'UTG+1', 'middle position': 'MP',
  'middle position +1': 'MP+1', 'the hijack': 'HJ', 'the cutoff': 'CO', 'the button': 'BTN',
};
const NOUN_TO_SEAT = {
  'The player under the gun': 'UTG', 'The player under the gun +1': 'UTG+1', 'The middle-position player': 'MP',
  'The player in middle position +1': 'MP+1', 'The hijack': 'HJ', 'The cutoff': 'CO', 'The button': 'BTN',
};
const PUSH_CODE = (seat) => `${seat.toLowerCase().replace('+', 'p')}_push`;

// "pocket 77" -> 77, "AK suited" -> AKs, "KA offsuit" -> AKo (higher rank first).
export function handKey(name) {
  let m = /^pocket ([AKQJT2-9])\1$/.exec(name);
  if (m) return m[1] + m[1];
  m = /^([AKQJT2-9])([AKQJT2-9]) (suited|offsuit)$/.exec(name);
  if (!m || m[1] === m[2]) return null;
  const [hi, lo] = RANKS.indexOf(m[1]) < RANKS.indexOf(m[2]) ? [m[1], m[2]] : [m[2], m[1]];
  return hi + lo + (m[3] === 'suited' ? 's' : 'o');
}

// Question text -> the chart spot it describes, or a reason it cannot be read.
export function parseSpot(text) {
  let m = /^Tournament chip-EV spot: 1 BB big-blind ante, you and the big blind each started the hand with (\d+) BB\. It is folded to you in the small blind with (.+)\. Jam all-in or fold\?$/.exec(text);
  if (m) return { tbl: 2, hero: 'SB', va: 'fold_to_hero', depth: +m[1], hand: handKey(m[2]), options: ['Jam all-in', 'Fold'] };
  m = /^Tournament chip-EV spot: 1 BB big-blind ante, you and the small blind each started the hand with (\d+) BB\. It is folded to the small blind, who moves all-in\. You hold (.+) in the big blind\. Call or fold\?$/.exec(text);
  if (m) return { tbl: 2, hero: 'BB', va: 'sb_push', depth: +m[1], hand: handKey(m[2]), options: ['Call', 'Fold'] };
  m = /^Tournament chip-EV spot: (nine|six|three)-handed, 1 BB big-blind ante, every player started the hand with (\d+) BB\. You are first in from (.+) \((\d) players behind\) with (.+)\. Jam all-in or fold\?$/.exec(text);
  if (m) {
    const tbl = TABLES[m[1]];
    const hero = PHRASE_TO_SEAT[m[3]];
    const order = SEATS[tbl];
    if (!hero || !order.includes(hero)) return { error: `seat "${m[3]}" not at a ${tbl}-handed table` };
    if (order.length - order.indexOf(hero) - 1 !== +m[4]) return { error: `"${m[4]} players behind" is wrong for ${hero}` };
    return { tbl, hero, va: 'fold_to_hero', depth: +m[2], hand: handKey(m[5]), options: ['Jam all-in', 'Fold'] };
  }
  m = /^Tournament chip-EV spot: (nine|six|three)-handed, 1 BB big-blind ante, every player started the hand with (\d+) BB\. (.+) moves all-in first in; nobody has called( and the small blind folds)?\. You hold (.+) in the (small|big) blind(, with the big blind still to act behind you)?\. Call or fold\?$/.exec(text);
  if (m) {
    const tbl = TABLES[m[1]];
    const opener = NOUN_TO_SEAT[m[3]];
    const hero = m[6] === 'small' ? 'SB' : 'BB';
    if (!opener || !SEATS[tbl].includes(opener)) return { error: `opener "${m[3]}" not at a ${tbl}-handed table` };
    if ((hero === 'SB') !== Boolean(m[7]) || (hero === 'BB') !== Boolean(m[4])) return { error: 'blind wording inconsistent' };
    return { tbl, hero, va: PUSH_CODE(opener), depth: +m[2], hand: handKey(m[5]), options: ['Call', 'Fold'] };
  }
  return { error: 'question text matches no known spot wording' };
}

export function checkQuestion(q, charts) {
  const spot = parseSpot(q.question);
  if (spot.error) return spot.error;
  if (!spot.hand) return 'hand name not readable';
  if (spot.depth < 2 || spot.depth > 12) return `stack ${spot.depth} BB outside 2 to 12`;
  if (spot.hero === 'BB' && spot.depth < 3) return 'big blind already all-in';
  const options = typeof q.options === 'string' ? JSON.parse(q.options) : q.options;
  if (JSON.stringify(options) !== JSON.stringify(spot.options)) return `options ${JSON.stringify(options)}`;
  const key = `${GAME_TYPE[spot.tbl]}|${spot.hero}|${spot.va}|${spot.depth}`;
  const chart = charts.get(key);
  if (!chart) return `no chart ${key}`;
  const cell = chart[spot.hand];
  if (!cell) return `${spot.hand} not an explicit entry of ${key}`;
  const action = spot.va === 'fold_to_hero' ? 'push' : 'call';
  const a = Number(cell[action]);
  const fold = Number(cell.fold);
  if (!(a === 1 || a === 0) || a + fold !== 1) return `${spot.hand} in ${key} is not pure (${JSON.stringify(cell)})`;
  const marked = options[Number(q.correct_index)];
  const expected = a === 1 ? spot.options[0] : 'Fold';
  if (marked !== expected) return `marked "${marked}", chart says "${expected}" (${key} ${spot.hand})`;
  return { ok: true, spotKey: `${key}|${spot.hand}` };
}

async function loadCharts() {
  const rows = await sql(`SELECT game_type, hero_position, villain_action, stack_depth, hand_matrix
                            FROM public.memory_charts_gold
                           WHERE game_type IN ('Tournament_bba','Tournament_3max_bba','Tournament_6max_bba','Tournament_9max_bba')`);
  const charts = new Map();
  for (const r of rows) {
    const m = typeof r.hand_matrix === 'string' ? JSON.parse(r.hand_matrix) : r.hand_matrix;
    charts.set(`${r.game_type}|${r.hero_position}|${r.villain_action}|${r.stack_depth}`, m);
  }
  return charts;
}

async function main() {
  const [mode, file] = process.argv.slice(2);
  let questions;
  if (mode === 'built') {
    const text = fs.readFileSync(file, 'utf8');
    const m = /-- BEGIN GENERATION\n([\s\S]*?)-- END GENERATION/.exec(text);
    if (!m) throw new Error('no GENERATION block in ' + file);
    questions = await sql(`SELECT g.id, g.question, g.options, g.correct_index, g.difficulty FROM (${m[1]}) g`);
  } else if (mode === 'stored') {
    questions = await sql(`SELECT id, question, options, correct_index, difficulty FROM public.trivia_questions WHERE source = '${SOURCE}'`);
  } else {
    throw new Error('usage: verify-gto-scenarios-solved-spots.mjs built <migration.sql> | stored');
  }
  const charts = await loadCharts();
  const bad = [];
  const seen = new Map();
  const tally = { easy: 0, medium: 0, hard: 0, first: 0, second: 0 };
  for (const q of questions) {
    const r = checkQuestion(q, charts);
    if (r.ok !== true) { bad.push({ id: q.id, reason: r }); continue; }
    if (seen.has(r.spotKey)) { bad.push({ id: q.id, reason: `same spot as ${seen.get(r.spotKey)}` }); continue; }
    seen.set(r.spotKey, q.id);
    tally[q.difficulty] += 1;
    tally[Number(q.correct_index) === 0 ? 'first' : 'second'] += 1;
  }
  console.log(JSON.stringify({ mode, questions: questions.length, agree: questions.length - bad.length,
    disagree: bad.length, charts: charts.size, by_difficulty: { easy: tally.easy, medium: tally.medium, hard: tally.hard },
    jam_or_call: tally.first, fold: tally.second, disagreements: bad }, null, 2));
  if (bad.length || questions.length === 0) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e.message); process.exit(2); });
}
