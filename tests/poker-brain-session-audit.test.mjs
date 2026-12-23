#!/usr/bin/env node

/**
 * Poker Brain finished-hand review (session-audit.js): analyzeHand, analyzeSession, leak detection.
 * Run: node tests/poker-brain-session-audit.test.mjs
 */

import assert from 'assert';

let pass = 0, fail = 0;
const failures = [];

function section(name) { console.log('\n' + name); }

function test(cond, msg) {
  if (cond) { pass++; console.log('  \u2713 ' + msg); }
  else { fail++; failures.push(msg); console.log('  \u2717 ' + msg); }
}

function testEq(a, b, msg) {
  test(a === b, `${msg} (got ${JSON.stringify(a)}, expected ${JSON.stringify(b)})`);
}

// ============================================================================
// PART 1: Session Audit
// ============================================================================

section('=== PART 1: Session Audit — analyzeHand ===');

const { analyzeHand, analyzeSession } = await import('../src/lib/poker-brain/session-audit.js');

// Empty hand
{
  const r = analyzeHand(null);
  testEq(r.grade, null, 'analyzeHand: null hand -> null grade');
}

{
  const r = analyzeHand({ handId: 'h1' });
  test(r.comments && r.comments[0] === 'No decision data', 'analyzeHand: missing streetDecisions -> No decision data');
}

// Strong hand played aggressively
{
  const hand = {
    handId: 'h2',
    streetDecisions: {
      preflop: { action: 'RAISE', equity: 75, potOdds: 20, confidence: 85 },
      flop: { action: 'RAISE', equity: 80, potOdds: 30, confidence: 90 },
    },
    position: 'BTN',
    gameType: 'nlhe',
    bigBlind: 2,
    holeCards: [{ rank: 'A', suit: 's' }, { rank: 'A', suit: 'h' }],
    finalBoard: [],
  };
  const r = analyzeHand(hand);
  test(r.score >= 70, `analyzeHand: strong aggressive play scores well (${r.score})`);
  test(r.grade === 'A' || r.grade === 'B', `analyzeHand: strong play gets A or B (${r.grade})`);
  testEq(r.mistakes.length, 0, 'analyzeHand: no mistakes for strong play');
}

// Folding with positive equity = mistake
{
  const hand = {
    handId: 'h3',
    streetDecisions: {
      flop: { action: 'FOLD', equity: 60, potOdds: 30, confidence: 70 },
    },
    position: 'CO',
    gameType: 'nlhe',
    bigBlind: 2,
    holeCards: [{ rank: 'K', suit: 's' }, { rank: 'Q', suit: 's' }],
    finalBoard: [],
  };
  const r = analyzeHand(hand);
  test(r.score < 50, `analyzeHand: folding 60% equity scores poorly (${r.score})`);
  test(r.mistakes.length > 0, 'analyzeHand: folding with equity flagged as mistake');
}

// Correct fold with bad equity
{
  const hand = {
    handId: 'h4',
    streetDecisions: {
      river: { action: 'FOLD', equity: 15, potOdds: 40, confidence: 80 },
    },
    position: 'UTG',
    gameType: 'nlhe',
    bigBlind: 2,
    holeCards: [],
    finalBoard: [],
  };
  const r = analyzeHand(hand);
  test(r.score >= 55, `analyzeHand: correct fold with bad equity scores well (${r.score})`);
}

section('=== PART 1b: Session Audit — analyzeSession ===');

// Empty session
{
  const r = analyzeSession([]);
  testEq(r.grade, 'N/A', 'analyzeSession: empty hands -> N/A grade');
  testEq(r.totalHands, 0, 'analyzeSession: empty -> 0 total hands');
}

// Session with over-folding leak
{
  const hands = [];
  for (let i = 0; i < 10; i++) {
    hands.push({
      handId: `h${i}`,
      streetDecisions: {
        flop: { action: 'FOLD', equity: 55, potOdds: 25, confidence: 70 },
      },
      position: 'BB',
      gameType: 'nlhe',
      bigBlind: 2,
      holeCards: [],
      finalBoard: [],
    });
  }
  const r = analyzeSession(hands);
  test(r.leaks.some(l => l.type === 'over-folding'), 'analyzeSession: detects over-folding leak');
  test(r.recommendations.length > 0, 'analyzeSession: generates recommendations');
  testEq(r.totalHands, 10, 'analyzeSession: correct total hands');
}

// Session with calling station pattern
{
  const hands = [];
  for (let i = 0; i < 10; i++) {
    hands.push({
      handId: `cs${i}`,
      streetDecisions: {
        turn: { action: 'CALL', equity: 15, potOdds: 30, confidence: 60 },
      },
      position: 'CO',
      gameType: 'nlhe',
      bigBlind: 2,
      holeCards: [],
      finalBoard: [],
    });
  }
  const r = analyzeSession(hands);
  test(r.leaks.some(l => l.type === 'calling-station'), 'analyzeSession: detects calling-station leak');
}

// Mixed good session
{
  const hands = [
    {
      handId: 'g1',
      streetDecisions: {
        preflop: { action: 'RAISE', equity: 80, potOdds: 15, confidence: 90 },
        flop: { action: 'RAISE', equity: 85, potOdds: 20, confidence: 92 },
      },
      position: 'BTN', gameType: 'nlhe', bigBlind: 2, holeCards: [], finalBoard: [],
    },
    {
      handId: 'g2',
      streetDecisions: {
        preflop: { action: 'FOLD', equity: 12, potOdds: 50, confidence: 80 },
      },
      position: 'UTG', gameType: 'nlhe', bigBlind: 2, holeCards: [], finalBoard: [],
    },
  ];
  const r = analyzeSession(hands);
  test(r.overallScore >= 60, `analyzeSession: good session scores well (${r.overallScore})`);
  testEq(r.handsAnalyzed, 2, 'analyzeSession: analyzed 2 hands');
  test(Object.keys(r.positionBreakdown).length > 0, 'analyzeSession: position breakdown populated');
}

console.log(`\n${'='.repeat(60)}`);
console.log(`PASSED: ${pass}   FAILED: ${fail}   TOTAL: ${pass + fail}`);
if (failures.length) {
  console.log('\nFailures:');
  failures.forEach(f => console.log('  - ' + f));
}
console.log(`${'='.repeat(60)}`);
process.exit(fail > 0 ? 1 : 0);
