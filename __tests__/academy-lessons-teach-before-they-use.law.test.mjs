/**
 * LAW: a Poker Academy lesson never uses a poker word it has not taught.
 *
 * The Academy is written for someone with zero poker knowledge. A lesson that
 * says "the SPR is low" or "the cutoff 3-bets" before the course has ever said
 * what those words mean loses that learner on the spot. This test walks all
 * 100 lessons in curriculum order (ALL_LESSONS from curriculum.js, content from
 * lessonsIndex.js getLessonContent) and fails the build when a glossary term is
 * used before it is taught.
 *
 * WHAT COUNTS AS A GLOSSARY TERM
 *   Every entry of ACADEMY_LINGO (lingo.js), matched the way the lesson page's
 *   InlineLingoHighlighter matches it: the term with any "(...)" part removed,
 *   skipped when it contains "/" or "&", plus every alias; case-insensitive;
 *   bounded so a match never touches a letter, digit or hyphen on either side.
 *   The highlighter ignores phrases shorter than 4 characters to keep its
 *   popovers quiet. This law is stricter: a short phrase is still checked when
 *   it is an abbreviation written in capitals (GTO, SPR, ICM, MDF, SB, BB, UTG,
 *   HJ, CO, BTN, IP, OOP, EV, TAG, LAG, MTT, SNG, RFI and so on). Those are
 *   taken from the term itself and from the "(...)" part of the term, and are
 *   matched case-sensitively, so the English word "co" or "tag" never counts.
 *   Short lowercase words (set, nit, rag) are checked case-insensitively.
 *
 * WHAT COUNTS AS PROSE
 *   summary, workedExample, every section's paragraphs and bullets,
 *   keyTakeaways, mythBuster (myth and truth), beginnerTrap, proTip and
 *   quickCheck (prompt, options and feedback) and the per-choice notes for
 *   both reader questions (src/content/academy/choiceWhy/phaseN.mjs).
 *
 * WHAT "TAUGHT" MEANS
 *   A term T used in the prose of lesson L is taught when ANY of these holds:
 *     1. T's slug is in the lingoSlugs of L or of a lesson before L. A slug in
 *        lingoSlugs puts T's glossary card on the lesson page.
 *     2. The prose of L, or of a lesson before L, DEFINES T. A sentence
 *        defines T when it matches one of these forms (case-insensitive, an
 *        optional closing quote or bracket may sit right after T):
 *          "T means ..." / "T meaning ..." / "T refers to ..." /
 *          "T stands for ..." / "T is short for ..."
 *          "T: ..."                         (a definition bullet)
 *          "T is|are a|an|the|any|when|what|how|one|two|your|every|each|just ..."
 *          "T, which ..." / "T, meaning ..."
 *          "T (...)"                         (a gloss in brackets after T)
 *          "(T)" or "(the|a|an T)"           (a gloss before the bracket)
 *          "called|known as|named|nicknamed|written [a|an|the] T"
 *   Being defined anywhere in the lesson covers every use in that lesson;
 *   being taught in lesson L covers every later lesson.
 *
 * EXCEPTIONS
 *   EVERYDAY_ENGLISH lists the only exact phrases this law does not check,
 *   each an ordinary English phrase that happens to contain a glossary word
 *   ("your turn", "rock, paper, scissors"). Phrases, never whole terms, so
 *   the poker word is still checked everywhere else. Keep it short and give
 *   a reason per entry.
 *   PHASE1_PENDING_FIXES lists violations in phase1.js that another workstream
 *   owns. Each entry must still be a real violation, so the list cannot go
 *   stale: once phase1.js is fixed, the entry must be removed.
 *
 * Report mode: ACADEMY_TEACH_REPORT=1 node --test <this file> prints every
 * violation, ignoring the pending list.
 */
import test from 'node:test';
import { PHASE_1_CHOICE_WHY } from '../src/content/academy/choiceWhy/phase1.mjs';
import { PHASE_2_CHOICE_WHY } from '../src/content/academy/choiceWhy/phase2.mjs';
import { PHASE_3_CHOICE_WHY } from '../src/content/academy/choiceWhy/phase3.mjs';
import { PHASE_4_CHOICE_WHY } from '../src/content/academy/choiceWhy/phase4.mjs';
import { PHASE_5_CHOICE_WHY } from '../src/content/academy/choiceWhy/phase5.mjs';
import { topicForLessonId } from '../src/content/academy/lessonRegistry.mjs';

const CHOICE_WHY = { ...PHASE_1_CHOICE_WHY, ...PHASE_2_CHOICE_WHY, ...PHASE_3_CHOICE_WHY, ...PHASE_4_CHOICE_WHY, ...PHASE_5_CHOICE_WHY };
import assert from 'node:assert/strict';

import { ALL_LESSONS } from '../src/content/academy/curriculum.js';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import { ACADEMY_LINGO } from '../src/content/academy/lingo.js';

// Everyday English phrases that contain a glossary word in its ordinary
// sense. They are blanked out of the prose before terms are matched, so the
// glossary term itself is still checked everywhere else.
const EVERYDAY_ENGLISH = Object.freeze([
  { phrase: /\b(?:your|my|their|his|her|whose) turn\b/gi, reason: 'Turn as in "your turn to act", not the fourth shared card.' },
  { phrase: /\brock, paper, scissors\b/gi, reason: 'The playground game, not the rock player type.' },
]);

// lessonId -> sorted list of glossary slugs that phase1.js uses before
// teaching them. Owned by the lead: empty it as phase1.js is fixed.
// Emptied 2026-12-09 once phase1.js taught each term; it must stay empty.
const PHASE1_PENDING_FIXES = Object.freeze({});

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPhrases() {
  const phrases = [];
  const seen = new Set();
  const add = (phrase, item, caseSensitive) => {
    const clean = String(phrase || '').trim();
    if (!clean) return;
    const key = `${caseSensitive ? 'cs' : 'ci'}:${caseSensitive ? clean : clean.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    phrases.push({ phrase: clean, slug: item.slug, caseSensitive });
  };
  const isAbbrev = (s) => /^[A-Z0-9-]{2,}$/.test(s) && /[A-Z]/.test(s);
  for (const item of ACADEMY_LINGO) {
    if (!item?.term || !item?.slug) continue;
    const base = item.term.replace(/\s*\([^)]*\)/g, '').trim();
    const candidates = base.includes('/') || base.includes('&') ? [] : [base];
    for (const m of item.term.matchAll(/\(([^)]*)\)/g)) {
      for (const part of m[1].split('/').map((p) => p.trim())) {
        if (isAbbrev(part)) candidates.push(part);
      }
    }
    for (const part of base.split('/').map((p) => p.trim())) {
      if (isAbbrev(part)) candidates.push(part);
    }
    for (const raw of [...candidates, ...(item.aliases || [])]) {
      const clean = raw.trim();
      if (isAbbrev(clean) && clean.length < 4) add(clean, item, true);
      else if (clean.length >= 4 || /^[a-z]+$/i.test(clean)) add(clean, item, false);
    }
  }
  return phrases
    .map((p) => ({
      ...p,
      regex: new RegExp(`(?<![A-Za-z0-9-])${escapeRegex(p.phrase)}(?![A-Za-z0-9-])`, p.caseSensitive ? 'g' : 'gi'),
    }));
}

const PHRASES = buildPhrases();

function proseOf(content) {
  const out = [];
  const push = (v) => {
    if (typeof v !== 'string' || !v.trim()) return;
    let text = v;
    for (const { phrase } of EVERYDAY_ENGLISH) text = text.replace(phrase, (m) => ' '.repeat(m.length));
    out.push(text);
  };
  push(content.summary);
  push(content.workedExample);
  for (const s of content.sections || []) {
    (s.paragraphs || []).forEach(push);
    (s.bullets || []).forEach(push);
  }
  (content.keyTakeaways || []).forEach(push);
  if (content.mythBuster) { push(content.mythBuster.myth); push(content.mythBuster.truth); }
  push(content.beginnerTrap);
  push(content.proTip);
  if (content.quickCheck) {
    push(content.quickCheck.prompt);
    (content.quickCheck.options || []).forEach(push);
    push(content.quickCheck.feedback);
  }
  // The per-choice notes a learner reads after picking an answer
  // (choiceWhy/*.mjs) are lesson prose too.
  const notes = CHOICE_WHY[topicForLessonId(content.id)];
  if (notes) [...(notes.check || []), ...(notes.practice || [])].forEach(push);
  return out;
}

const Q = '["“”’\')]?';
function definitionRegexes(p) {
  const t = escapeRegex(p.phrase);
  const flags = p.caseSensitive ? '' : 'i';
  const b = (s) => `(?<![A-Za-z0-9-])${s}(?![A-Za-z0-9-])`;
  return [
    new RegExp(`${b(t)}${Q}\\s*(?:means|meaning|refers to|stands for|is short for)\\b`, flags),
    new RegExp(`${b(t)}${Q}\\s*:`, flags),
    new RegExp(`${b(t)}s?${Q}\\s+(?:is|are)\\s+(?:a|an|the|any|when|what|how|one|two|your|every|each|just)\\b`, flags),
    new RegExp(`${b(t)}${Q},\\s*(?:which|meaning)\\b`, flags),
    new RegExp(`${b(t)}${Q}\\s*\\((?![so]\\))`, flags),
    new RegExp(`\\(\\s*(?:the\\s+|a\\s+|an\\s+)?["“]?${t}["”]?\\s*\\)`, flags),
    new RegExp(`\\b(?:called|known as|named|nicknamed|written)\\s+(?:a\\s+|an\\s+|the\\s+)?["“]?${b(t)}`, flags),
  ];
}

function analyse() {
  const taughtSlugs = new Set();
  const violations = {};
  const lessons = ALL_LESSONS.map((meta) => ({ meta, content: getLessonContent(meta.id) }));
  for (const { meta, content } of lessons) {
    assert.ok(content, `${meta.id} has content`);
    const prose = proseOf(content);
    const ownSlugs = new Set(content.lingoSlugs || []);
    const used = new Map();
    const definedHere = new Set();
    for (const p of PHRASES) {
      for (const text of prose) {
        p.regex.lastIndex = 0;
        if (p.regex.test(text)) {
          if (!used.has(p.slug)) used.set(p.slug, p.phrase);
        }
        if (definitionRegexes(p).some((re) => re.test(text))) definedHere.add(p.slug);
      }
    }
    const missing = [];
    for (const [slug, phrase] of used) {
      if (taughtSlugs.has(slug) || ownSlugs.has(slug) || definedHere.has(slug)) continue;
      missing.push({ slug, phrase });
    }
    if (missing.length) violations[meta.id] = missing;
    for (const s of ownSlugs) taughtSlugs.add(s);
    for (const s of definedHere) taughtSlugs.add(s);
  }
  return violations;
}

const VIOLATIONS = analyse();

if (process.env.ACADEMY_TEACH_REPORT === '1') {
  let n = 0;
  for (const [id, list] of Object.entries(VIOLATIONS)) {
    n += list.length;
    console.log(`${id}: ${list.map((v) => `${v.slug} ("${v.phrase}")`).join(', ')}`);
  }
  console.log(`TOTAL ${n} violations in ${Object.keys(VIOLATIONS).length} lessons`);
}

test('the glossary matcher sees the terms a beginner is most likely to trip on', () => {
  const phrases = new Set(PHRASES.map((p) => p.phrase));
  for (const word of ['SPR', 'GTO', 'ICM', 'MDF', 'UTG', 'Cutoff', 'Pot Odds', 'C-Bet', 'Equity']) {
    assert.ok(phrases.has(word), `${word} is checked`);
  }
  // Abbreviations are case-sensitive, so the English words "co" and "tag" never match.
  const co = PHRASES.find((p) => p.phrase === 'CO');
  co.regex.lastIndex = 0;
  assert.equal(co.regex.test('a co-worker and a co op'), false);
});

test('a definition in a lesson counts as teaching; a bare mention does not', () => {
  const spr = PHRASES.find((p) => p.phrase === 'SPR');
  const defines = (s) => definitionRegexes(spr).some((re) => re.test(s));
  assert.equal(defines('SPR means stack-to-pot ratio.'), true);
  assert.equal(defines('The stack-to-pot ratio (SPR) is low.'), true);
  assert.equal(defines('With a low SPR, just get it in.'), false);
});

test('every Phase 2 to 5 lesson teaches each glossary term before using it', () => {
  const outside = Object.entries(VIOLATIONS)
    .filter(([id]) => !id.startsWith('lesson-1-'))
    .map(([id, list]) => `${id}: ${list.map((v) => `${v.slug} ("${v.phrase}")`).join(', ')}`);
  assert.deepEqual(outside, [], `Used before taught:\n${outside.join('\n')}`);
});

test('Phase 1 violations are exactly the reported pending list, and every pending entry is still real', () => {
  const actual = {};
  for (const [id, list] of Object.entries(VIOLATIONS)) {
    if (id.startsWith('lesson-1-')) actual[id] = list.map((v) => v.slug).sort();
  }
  const pending = {};
  for (const [id, list] of Object.entries(PHASE1_PENDING_FIXES)) pending[id] = [...list].sort();
  assert.deepEqual(actual, pending,
    'Phase 1 violations must match PHASE1_PENDING_FIXES exactly: remove an entry once phase1.js teaches the term, never add one to hide a new violation.');
});

test('the everyday-English allowlist stays short, every entry has a reason and still matches a lesson', () => {
  assert.ok(EVERYDAY_ENGLISH.length <= 10);
  const all = ALL_LESSONS.map((m) => JSON.stringify(getLessonContent(m.id))).join('\n');
  for (const { phrase, reason } of EVERYDAY_ENGLISH) {
    assert.ok(reason.length > 20, `${phrase} has a reason`);
    phrase.lastIndex = 0;
    assert.ok(phrase.test(all), `${phrase} still appears in a lesson, or it should be removed`);
  }
});

const RANGE_SHORTHAND = /(?<![A-Za-z0-9])(?:[2-9TJQKA]{2}[so]?\+|[2-9TJQKA]{2}[so]?-[2-9TJQKA]{2}[so]?)(?![A-Za-z0-9])/;

test('the first lesson that writes range shorthand explains it in plain words', () => {
  const lessons = ALL_LESSONS.map((m) => ({ id: m.id, content: getLessonContent(m.id) }));
  const firstUse = lessons.find(({ content }) => {
    const sectionText = (content.sections || []).flatMap((s) => [...(s.paragraphs || []), ...(s.bullets || [])]);
    return [...proseOf(content), ...sectionText].some((t) => RANGE_SHORTHAND.test(t));
  });
  assert.ok(firstUse, 'some lesson uses range shorthand');
  const text = proseOf(firstUse.content).join(' ');
  assert.match(text, /A7s\+ means A7s, A8s, A9s, ATs, AJs, AQs and AKs/, `${firstUse.id} explains the plus sign`);
  assert.match(text, /66\+ means 66 through AA/, `${firstUse.id} explains a pair plus`);
  assert.match(text, /TT-88 means TT, 99 and 88/, `${firstUse.id} explains a dash`);
});

test('range shorthand dashes always run from the higher hand to the lower one', () => {
  const order = '23456789TJQKA';
  const bad = [];
  for (const m of ALL_LESSONS) {
    for (const t of proseOf(getLessonContent(m.id))) {
      for (const [, a, b] of t.matchAll(/(?<![A-Za-z0-9])([2-9TJQKA]{2})[so]?-([2-9TJQKA]{2})[so]?(?![A-Za-z0-9])/g)) {
        const hi = (h) => order.indexOf(h[0]) * 13 + order.indexOf(h[1]);
        if (hi(a) < hi(b)) bad.push(`${m.id}: ${a}-${b}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

// Responsible play rides along with the same walk over the lessons: wherever
// the course sends a learner toward real money, it says who may play, that
// this site is play credits only, and it never promises a profit.
test('every lesson that discusses real-money play states the adult age rule', () => {
  for (const id of ['lesson-2-4-1', 'lesson-2-4-5', 'lesson-5-3-1', 'lesson-5-3-4', 'lesson-5-4-5']) {
    const text = proseOf(getLessonContent(id)).join(' ');
    assert.match(text, /\b21\b/, `${id} names 21`);
    assert.match(text, /\b18\b/, `${id} names 18`);
    assert.match(text, /local law/, `${id} says to check the local law`);
    if (id !== 'lesson-2-4-5') assert.match(text, /adults only/, `${id} says adults only`);
  }
  for (const id of ['lesson-5-3-1', 'lesson-5-3-4', 'lesson-5-4-5']) {
    assert.match(proseOf(getLessonContent(id)).join(' '), /play credits/, `${id} says the site is play credits only`);
  }
  assert.match(proseOf(getLessonContent('lesson-5-3-4')).join(' '), /1-800-MY-RESET/);
});

test('no lesson promises profit', () => {
  const promise = /\b(guaranteed (?:profit|win|winnings|income)|make a living|easy money|get rich|quit your job|sure profit|will (?:make|earn) you (?:money|a profit))\b/i;
  const found = [];
  for (const m of ALL_LESSONS) {
    for (const t of proseOf(getLessonContent(m.id))) if (promise.test(t)) found.push(`${m.id}: ${t.slice(0, 80)}`);
  }
  assert.deepEqual(found, []);
});
