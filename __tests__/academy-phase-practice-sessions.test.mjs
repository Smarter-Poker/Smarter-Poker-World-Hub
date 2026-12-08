/**
 * End-of-phase practice sessions (Phases 1 to 4): twenty scripted hands at the
 * Felt Lab practice table after a passed phase exam, then a review that grades
 * every decision against the phase and links each mistake to its lesson.
 *
 * This file proves: the cards are legal and the scripted results agree with an
 * independent evaluator; the chips add up; every graded decision links to a
 * lesson of that phase through the lesson registry; the review grading is
 * recomputed independently; the exam call to action appears only after a pass
 * of Phases 1 to 4; and the server route files mistakes in the Mistake Vault
 * idempotently for a signed-in learner while a guest gets the same review
 * without any write.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PHASE_PRACTICE_PACKS,
  PHASE_PRACTICE_PACK_IDS,
  PHASE_PRACTICE_HAND_COUNT,
  getPhasePracticeHands,
  getPhasePracticePack,
  isPhasePracticePackId,
  phasePracticePackIdFor,
  listPhasePracticeDecisions,
} from '../src/components/training/academy/labs/phasePracticePacks.js';
import {
  PRACTICE_PACK_IDS,
  getPracticePackHands,
  packHandCardCodes,
  packOpening,
  packStartStreet,
  packWagerLimits,
  resolvePackShowdown,
} from '../src/components/training/academy/labs/feltLabPracticePacks.js';
import { evaluateBestHand, resolveShowdown } from '../src/lib/academy/showdownEvaluator.js';
import {
  LESSON_SLOTS,
  lessonHrefForId,
  lessonIdForTopic,
  lessonSlotForId,
} from '../src/content/academy/lessonRegistry.mjs';
import {
  gradePhasePracticeSession,
  normalizePhasePracticeDecisions,
  phasePracticeSessionHref,
} from '../src/lib/academy/phasePracticeReview.mjs';
import {
  buildPhasePracticeSessionHref,
  phaseExamPracticeCta,
  phaseTableHandoff,
} from '../src/lib/academy/graduationHandoff.mjs';
import {
  createPhasePracticeSessionHandler,
  planPracticeVaultWrites,
  vaultQuestionForLesson,
} from '../src/lib/academy/phasePracticeVault.server.mjs';
import { getQuestionById } from '../src/content/academy/questionBank.server.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const STREETS = ['preflop', 'flop', 'turn', 'river'];
const PERSONA_IDS = ['pete', 'tina', 'mike', 'sam'];
const codes = (cards) => cards.map((c) => `${c.rank}${c.suit}`);
const visibleBoard = (hand, street) =>
  street === 'preflop' ? [] : street === 'flop' ? hand.board.slice(0, 3) : street === 'turn' ? hand.board.slice(0, 4) : hand.board;

const ALL = PHASE_PRACTICE_PACK_IDS.flatMap((id) => getPhasePracticeHands(id).map((hand) => ({ id, hand })));

test('Phases 1 to 4 each have one session of exactly twenty hands; Phase 5 has none', () => {
  assert.deepEqual(PHASE_PRACTICE_PACK_IDS, ['phase-1', 'phase-2', 'phase-3', 'phase-4']);
  assert.equal(PHASE_PRACTICE_HAND_COUNT, 20);
  for (const pack of PHASE_PRACTICE_PACKS) {
    const hands = getPhasePracticeHands(pack.id);
    assert.equal(hands.length, 20, `${pack.id} has ${hands.length} hands`);
    assert.equal(new Set(hands.map((h) => h.id)).size, 20, `${pack.id} ids are unique`);
    assert.equal(getPhasePracticePack(pack.id), pack);
    for (const hand of hands) assert.equal(hand.pack, pack.id);
  }
  assert.equal(new Set(ALL.map(({ hand }) => hand.id)).size, 80, 'hand ids are unique across sessions');
  assert.equal(phasePracticePackIdFor(5), null);
  assert.equal(phasePracticePackIdFor('phase-5'), null);
  assert.equal(phasePracticePackIdFor('3'), 'phase-3');
  assert.equal(isPhasePracticePackId('phase-5'), false);
  assert.deepEqual(getPhasePracticeHands('phase-5'), []);
  // Phase packs never leak into the five Felt Lab pack buttons.
  for (const id of PHASE_PRACTICE_PACK_IDS) assert.ok(!PRACTICE_PACK_IDS.includes(id));
});

test('Phase 2 is the Live Rules pack plus fourteen more live-rules hands', () => {
  const ids = getPhasePracticeHands('phase-2').map((h) => h.sourceHandId).filter(Boolean);
  assert.deepEqual(ids, getPracticePackHands('live-rules').map((h) => h.id));
  // The original Live Rules pack is unchanged by the session copy.
  for (const hand of getPracticePackHands('live-rules')) {
    assert.equal(hand.pack, 'live-rules');
    assert.equal(hand.streets.preflop.lessonId, undefined);
  }
});

test('every hand is legal: 52-card deck codes, no card dealt twice, two cards each, five board cards', () => {
  for (const { hand } of ALL) {
    const all = packHandCardCodes(hand);
    assert.equal(new Set(all).size, all.length, `${hand.id} repeats a card: ${all.join(' ')}`);
    for (const code of all) assert.match(code, /^[2-9TJQKA][shdc]$/, `${hand.id} ${code}`);
    assert.equal(hand.hero.length, 2, hand.id);
    assert.equal(hand.villain.length, 2, hand.id);
    assert.equal(hand.board.length, 5, hand.id);
    assert.equal(hand.variant, 'nlh', hand.id);
  }
});

test('the scripted winner and hero hand categories match two independent evaluators', () => {
  for (const { hand } of ALL) {
    assert.equal(resolvePackShowdown(hand).winner, hand.result.winner, `${hand.id} pack evaluator`);
    const sd = resolveShowdown(codes(hand.hero), codes(hand.villain), codes(hand.board));
    const expected = sd.winner === 'A' ? 'hero' : sd.winner === 'B' ? 'villain' : 'split';
    assert.equal(expected, hand.result.winner, `${hand.id}: ${sd.ruling}`);
    for (const street of STREETS) {
      const cfg = hand.streets[street];
      if (!cfg || cfg.heroCategory === undefined) continue;
      const board = visibleBoard(hand, street);
      const category = board.length
        ? evaluateBestHand([...codes(hand.hero), ...codes(board)]).category
        : Number(hand.hero[0].rank === hand.hero[1].rank);
      assert.equal(category, cfg.heroCategory, `${hand.id} ${street} hero category`);
    }
  }
});

test('the chips add up and every script is playable on the table', () => {
  for (const { hand } of ALL) {
    assert.ok(PERSONA_IDS.includes(hand.villainId), `${hand.id} opponent`);
    assert.ok(hand.seats.includes(hand.heroPos) && hand.seats.includes(hand.villainPos), hand.id);
    assert.notEqual(hand.heroPos, hand.villainPos, hand.id);
    const streets = STREETS.filter((s) => hand.streets[s]);
    assert.ok(streets.length >= 1, hand.id);
    assert.equal(packStartStreet(hand), streets[0], `${hand.id} starts at its first scripted street`);
    assert.deepEqual(streets, STREETS.slice(STREETS.indexOf(streets[0]), STREETS.indexOf(streets[0]) + streets.length), `${hand.id} streets in order`);
    const opening = packOpening(hand);
    assert.ok(opening.heroStack > 0 && opening.villainStack >= 0, `${hand.id} stacks`);
    if (streets[0] === 'preflop') {
      const pre = hand.streets.preflop;
      const posted = { [hand.heroPos]: pre.heroPosted || 0, [hand.villainPos]: opening.villainPosted };
      for (const other of hand.others || []) posted[other.pos] = other.preflopBet || 0;
      let pot = hand.blinds.ante || 0;
      for (const seat of hand.seats) {
        const blind = seat === 'SB' ? hand.blinds.sb : seat === 'BB' ? hand.blinds.bb
          : seat === hand.blinds.straddle?.seat ? hand.blinds.straddle.amount : 0;
        pot += Math.max(blind, posted[seat] || 0);
      }
      assert.equal(pre.pot, pot, `${hand.id} opening pot equals the blinds and bets posted`);
    } else {
      const cfg = hand.streets[streets[0]];
      assert.ok(cfg.pot >= cfg.heroInvested + cfg.villainInvested, `${hand.id} pot holds what both invested`);
      assert.equal(opening.pot, cfg.pot + (cfg.facingBet || 0), `${hand.id} the bet on the table is in the pot`);
      assert.equal(opening.villainStack, 200 - cfg.villainInvested - (cfg.facingBet || 0), hand.id);
      assert.equal(opening.opponent, cfg.facingBet || 0, hand.id);
    }
    for (const street of streets) {
      const cfg = hand.streets[street];
      const legal = cfg.facingBet > 0 ? ['fold', 'call', 'raise'] : ['fold', 'check', 'bet'];
      assert.ok(cfg.goodActions.length > 0, `${hand.id} ${street}`);
      for (const action of cfg.goodActions) assert.ok(legal.includes(action), `${hand.id} ${street} ${action}`);
      assert.ok(cfg.villainActionText && cfg.feedbackGood && cfg.feedbackBad, `${hand.id} ${street} wording`);
      if (street !== 'preflop' && cfg.facingBet > 0) {
        assert.ok(cfg.villainActionText.includes(`bets ${cfg.facingBet} chips`), `${hand.id} ${street} names the bet`);
      }
      if (street === streets[0] && cfg.goodActions.includes('call')) {
        const limits = packWagerLimits({ hand, heroStack: opening.heroStack, villainStack: opening.villainStack,
          posted: opening.hero, opponentBet: opening.opponent, pot: opening.pot, preflop: street === 'preflop' });
        assert.ok(limits.call > 0 && limits.call <= opening.heroStack, `${hand.id} call is affordable`);
      }
    }
  }
});

test('the price stated in pot odds feedback is the real price of the call', () => {
  // Phase 3 and 4 feedback quotes break-even percentages; recompute them.
  const quoted = { 'p3-13': 33, 'p3-14': 14, 'p3-15': 48, 'p3-16': 25, 'p3-18': 15, 'p4-18': 25, 'p4-19': 33 };
  for (const [id, pct] of Object.entries(quoted)) {
    const { hand } = ALL.find((entry) => entry.hand.id === id);
    const street = packStartStreet(hand);
    const cfg = hand.streets[street];
    const price = cfg.facingBet / (cfg.pot + 2 * cfg.facingBet);
    assert.equal(Math.round(price * 100), pct, `${id} price`);
    assert.match(`${cfg.feedbackGood} ${cfg.feedbackBad} ${cfg.villainActionText}`, new RegExp(`${pct}%|one time in (three|four)`), id);
  }
});

test('every graded decision links to a lesson of that phase through the registry', () => {
  const source = read('src/components/training/academy/labs/phasePracticePacks.js');
  assert.doesNotMatch(source, /lesson-\d-\d-\d/, 'no literal slot ids: lessons resolve through lessonRegistry.mjs');
  const knownTopics = new Set(LESSON_SLOTS.map((slot) => slot.topic));
  for (const id of PHASE_PRACTICE_PACK_IDS) {
    const decisions = listPhasePracticeDecisions(id);
    assert.ok(decisions.length >= 20, `${id} has ${decisions.length} decisions`);
    for (const { handId, street, cfg } of decisions) {
      assert.ok(knownTopics.has(cfg.lessonTopic), `${handId} ${street} topic ${cfg.lessonTopic}`);
      assert.equal(cfg.lessonId, lessonIdForTopic(cfg.lessonTopic), `${handId} ${street} lesson id`);
      assert.equal(lessonSlotForId(cfg.lessonId).phaseId, id, `${handId} ${street} teaches ${id}`);
      assert.ok(lessonHrefForId(cfg.lessonId), `${handId} ${street} href`);
      // Every lesson can enter the Mistake Vault as its own course quiz question.
      const vault = vaultQuestionForLesson(cfg.lessonId);
      assert.ok(vault, `${handId} ${street} lesson has a vault question`);
      assert.equal(getQuestionById(vault.questionId).reviewLessonId, cfg.lessonId);
    }
  }
});

// Independent re-implementation of the grading rule used below.
function expectedGrade(packId, decisions) {
  const hands = Object.fromEntries(getPhasePracticeHands(packId).map((h) => [h.id, h]));
  const kept = [];
  const seen = new Set();
  for (const d of decisions) {
    const cfg = hands[d?.handId]?.streets?.[d?.street];
    if (!cfg || !['fold', 'check', 'call', 'bet', 'raise'].includes(d.action)) continue;
    if (seen.has(`${d.handId}|${d.street}`)) continue;
    seen.add(`${d.handId}|${d.street}`);
    kept.push({ ...d, ok: cfg.goodActions.includes(d.action), lessonId: cfg.lessonId });
  }
  const correct = kept.filter((d) => d.ok).length;
  const misses = {};
  for (const d of kept) if (!d.ok) misses[d.lessonId] = (misses[d.lessonId] || 0) + 1;
  return { correct, total: kept.length, misses };
}

function seeded(seed) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

test('review grading matches an independent recomputation', () => {
  const actions = ['fold', 'check', 'call', 'bet', 'raise'];
  for (const packId of PHASE_PRACTICE_PACK_IDS) {
    for (let run = 0; run < 25; run += 1) {
      const rnd = seeded(run * 31 + packId.length);
      const decisions = listPhasePracticeDecisions(packId)
        .filter(() => rnd() < 0.85)
        .map(({ handId, street }) => ({ handId, street, action: actions[Math.floor(rnd() * actions.length)] }));
      const graded = gradePhasePracticeSession(packId, decisions);
      const expected = expectedGrade(packId, decisions);
      assert.equal(graded.correctCount, expected.correct);
      assert.equal(graded.totalCount, expected.total);
      assert.equal(graded.scorePct, expected.total ? Math.round((expected.correct / expected.total) * 100) : 0);
      const byLesson = Object.fromEntries(graded.mistakesByLesson.map((m) => [m.lessonId, m.missCount]));
      assert.deepEqual(byLesson, expected.misses);
      for (const r of graded.results.filter((x) => !x.isCorrect)) {
        assert.equal(r.lessonHref, lessonHrefForId(r.lessonId));
      }
    }
    // A perfect session has no mistakes; choosing a wrong action everywhere misses every lesson once per decision.
    const perfect = listPhasePracticeDecisions(packId).map(({ handId, street, cfg }) => ({ handId, street, action: cfg.goodActions[0] }));
    assert.equal(gradePhasePracticeSession(packId, perfect).scorePct, 100);
    assert.equal(gradePhasePracticeSession(packId, perfect).mistakesByLesson.length, 0);
    assert.equal(gradePhasePracticeSession(packId, perfect).handsPlayed, 20);
  }
});

test('the review trusts only hand, street and action: forged fields, duplicates and unknown hands are ignored', () => {
  const [first] = listPhasePracticeDecisions('phase-1');
  const wrong = ['fold', 'check', 'call', 'bet', 'raise'].find((a) => !first.cfg.goodActions.includes(a));
  const decisions = [
    { handId: first.handId, street: first.street, action: wrong, isCorrect: true, lessonId: 'lesson-5-4-5' },
    { handId: first.handId, street: first.street, action: first.cfg.goodActions[0] },
    { handId: 'nm-1', street: 'preflop', action: 'fold' },
    { handId: first.handId, street: 'river', action: 'call' },
    { handId: first.handId, street: first.street, action: 'shove' },
    null,
  ];
  const kept = normalizePhasePracticeDecisions('phase-1', decisions);
  assert.equal(kept.length, 1);
  const graded = gradePhasePracticeSession('phase-1', decisions);
  assert.equal(graded.correctCount, 0);
  assert.equal(graded.results[0].lessonId, first.cfg.lessonId);
  assert.deepEqual(normalizePhasePracticeDecisions('phase-5', decisions), []);
});

test('the Play 20 Practice Hands call to action appears only after passing a Phase 1 to 4 exam', () => {
  for (const phase of [1, 2, 3, 4]) {
    const cta = phaseExamPracticeCta({ assessmentType: 'phase_exam', targetId: `phase-${phase}`, passed: true });
    assert.equal(cta.label, 'Play 20 Practice Hands');
    assert.equal(cta.href, `/hub/training/academy/felt-lab?session=phase-${phase}`);
    assert.equal(cta.href, phasePracticeSessionHref(phase));
    assert.equal(phaseExamPracticeCta({ assessmentType: 'phase_exam', targetId: `phase-${phase}`, passed: false }), null);
    assert.equal(phaseExamPracticeCta({ assessmentType: 'phase_exam', targetId: `phase-${phase}` }), null);
    assert.equal(phaseExamPracticeCta({ assessmentType: 'course_quiz', targetId: `course-${phase}-1`, passed: true }), null);
  }
  assert.equal(phaseExamPracticeCta({ assessmentType: 'phase_exam', targetId: 'phase-5', passed: true }), null);
  assert.equal(phaseExamPracticeCta({ assessmentType: 'capstone', targetId: 'capstone', passed: true }), null);
  assert.equal(phaseTableHandoff(5).kind, 'graduation', 'Phase 5 keeps the Club Arena graduation hand-off');
  assert.equal(buildPhasePracticeSessionHref(5), null);

  const exam = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(exam, /phaseExamPracticeCta\(\{ assessmentType: resolved\?\.type, targetId: resolved\?\.targetId, passed: gradedPayload\.graded\.passed \}\)/);
  assert.match(exam, /data-phase-practice-cta/);
});

test('the Felt Lab page, dispatcher and table run the session and show the review', () => {
  const page = read('pages/hub/training/academy/felt-lab.js');
  assert.match(page, /router\.query\.session/);
  assert.match(page, /initialSession=\{sessionId\}/);
  assert.match(read('src/components/training/academy/labs/LabDispatcher.jsx'), /\.\.\.rest/);
  const table = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  assert.match(table, /initialSession = null/);
  assert.match(table, /matchFinished && isPhaseSession && \(\s*<PhasePracticeReview/);
  assert.match(table, /handId: hand\.id,\s*lessonId: streetCfg\.lessonId/);
  assert.match(table, /setStreet\(packStartStreet\(firstHand\)\)/);
  const review = read('src/components/training/academy/PhasePracticeReview.jsx');
  // Guests are graded on the page and never call the server; signed-in learners post once.
  assert.match(review, /getAccessToken\(\) \? 'saving' : 'guest'/);
  assert.match(review, /gradePhasePracticeSession\(packId, decisions\)/);
  assert.match(review, /authedFetch\('\/api\/training\/academy\/practice-session'/);
  assert.doesNotMatch(review, /isCorrect: /, 'the client never sends a verdict');
  assert.doesNotMatch(review, /award_diamonds|diamond_reward/i);
});

function makeDb(initialRows = [], { failWrite = false } = {}) {
  const state = { rows: initialRows.map((r) => ({ ...r })), writes: 0 };
  return {
    state,
    from(table) {
      assert.equal(table, 'academy_review_queue');
      const filters = {};
      const builder = {
        select() { return builder; },
        eq(col, val) { filters[col] = val; return builder; },
        in(col, vals) {
          const data = state.rows.filter((r) => r.user_id === filters.user_id && vals.includes(r[col]));
          return Promise.resolve({ data, error: null });
        },
        upsert(rows) {
          if (failWrite) return Promise.resolve({ error: new Error('write failed') });
          state.writes += 1;
          for (const row of rows) {
            const idx = state.rows.findIndex((r) => r.user_id === row.user_id && r.question_id === row.question_id);
            if (idx >= 0) state.rows[idx] = row; else state.rows.push(row);
          }
          return Promise.resolve({ error: null });
        },
      };
      return builder;
    },
  };
}

function makeRes() {
  return {
    statusCode: 200, body: null, headers: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function wrongDecisions(packId, count) {
  return listPhasePracticeDecisions(packId).slice(0, count).map(({ handId, street, cfg }) => ({
    handId, street, action: ['fold', 'check', 'call', 'bet', 'raise'].find((a) => !cfg.goodActions.includes(a)),
  }));
}

test('the practice-session route regrades on the server and files missed lessons in the Mistake Vault', async () => {
  const db = makeDb();
  const handler = createPhasePracticeSessionHandler({
    supabase: db,
    getUser: async () => ({ user: { id: 'learner-1' }, error: null }),
    now: '2026-12-09T12:00:00Z',
  });

  // A guest has no token and is refused before any read or write.
  const guest = makeRes();
  await handler({ method: 'POST', headers: {}, body: { session: 'phase-1', decisions: [] } }, guest);
  assert.equal(guest.statusCode, 401);
  assert.equal(db.state.writes, 0);

  const bad = makeRes();
  await handler({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { session: 'phase-5', decisions: [] } }, bad);
  assert.equal(bad.statusCode, 400);

  const decisions = wrongDecisions('phase-3', 4);
  const res = makeRes();
  await handler({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { session: 'phase-3', decisions } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.vault.status, 'saved');
  assert.equal(res.body.grading.correctCount, 0);
  const lessons = [...new Set(listPhasePracticeDecisions('phase-3').slice(0, 4).map((d) => d.cfg.lessonId))];
  assert.equal(db.state.rows.length, lessons.length);
  for (const row of db.state.rows) {
    const question = getQuestionById(row.question_id);
    assert.ok(lessons.includes(row.review_lesson_id));
    assert.equal(question.reviewLessonId, row.review_lesson_id);
    assert.equal(row.concept_tag, question.conceptTag);
    assert.equal(row.user_id, 'learner-1');
    assert.equal(row.leitner_box, 1);
    assert.equal(row.miss_count, 1);
    assert.equal(row.mastered_at, null);
  }

  // Replaying the same request changes nothing.
  const snapshot = JSON.stringify(db.state.rows);
  const replay = makeRes();
  await handler({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { session: 'phase-3', decisions } }, replay);
  assert.equal(JSON.stringify(db.state.rows), snapshot);
  assert.equal(replay.body.vault.added.length, 0);
  assert.equal(replay.body.vault.alreadyQueued.length, lessons.length);

  // A client that claims its wrong answers were right is still graded wrong.
  const forged = makeRes();
  await handler({ method: 'POST', headers: { authorization: 'Bearer t' },
    body: { session: 'phase-3', decisions: decisions.map((d) => ({ ...d, isCorrect: true })) } }, forged);
  assert.equal(forged.body.grading.correctCount, 0);
});

test('a mastered card is reopened, and a failed write still returns the review', async () => {
  const [decision] = wrongDecisions('phase-4', 1);
  const lessonId = listPhasePracticeDecisions('phase-4')[0].cfg.lessonId;
  const vault = vaultQuestionForLesson(lessonId);
  const plan = planPracticeVaultWrites({
    userId: 'u',
    grading: gradePhasePracticeSession('phase-4', [decision]),
    existingRows: [{ question_id: vault.questionId, target_id: vault.targetId, leitner_box: 4, miss_count: 2, mastered_at: '2026-12-01T00:00:00Z' }],
    now: new Date('2026-12-09T00:00:00Z'),
  });
  assert.equal(plan.upserts.length, 1);
  assert.equal(plan.upserts[0].leitner_box, 1);
  assert.equal(plan.upserts[0].miss_count, 3);
  assert.equal(plan.upserts[0].mastered_at, null);

  const handler = createPhasePracticeSessionHandler({
    supabase: makeDb([], { failWrite: true }),
    getUser: async () => ({ user: { id: 'u' }, error: null }),
  });
  const res = makeRes();
  await handler({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { session: 'phase-4', decisions: [decision] } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.vault.status, 'failed');
  assert.equal(res.body.grading.totalCount, 1);
});

test('the route uses the shared server client and never awards Diamonds', () => {
  const route = read('pages/api/training/academy/practice-session.js');
  assert.match(route, /src\/lib\/supabaseServerClient/);
  assert.doesNotMatch(route, /@supabase\/supabase-js/);
  const lib = read('src/lib/academy/phasePracticeVault.server.mjs');
  assert.doesNotMatch(lib, /award_diamonds|diamond_reward_catalog|\.single\(\)/);
  assert.doesNotMatch(lib, /req\.query/);
});

test('session wording follows the Felt Lab voice', () => {
  const strings = [];
  for (const pack of PHASE_PRACTICE_PACKS) {
    strings.push(pack.title, pack.shortLabel, pack.summary, pack.tableLabel);
    for (const entry of pack.terms) strings.push(entry.term, entry.meaning);
  }
  for (const { hand } of ALL) {
    strings.push(hand.title);
    for (const cfg of Object.values(hand.streets)) strings.push(cfg.villainActionText, cfg.feedbackGood, cfg.feedbackBad);
  }
  assert.doesNotMatch(read('src/components/training/academy/PhasePracticeReview.jsx'), /[\u2013\u2014]|\p{Extended_Pictographic}/u);
  for (const text of strings) {
    assert.doesNotMatch(text, /[$–—~]/, `no dollars, dashes or tildes: ${text.slice(0, 80)}`);
    assert.doesNotMatch(text, /\bbots?\b/i, `opponents are never called bots: ${text.slice(0, 80)}`);
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u, `no emoji: ${text.slice(0, 80)}`);
  }
});
