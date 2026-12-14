// Independent recomputation from amounts in the displayed question only.
export function reference(kind, prompt) {
  const [a,b,c,d,e] = prompt.match(/\d+(?:\.\d+)?/g).map(Number);
  const first = a/(a+b+c);
  const second = (b*a/(a+c) + c*a/(a+b))/(a+b+c);
  switch (kind) {
    case 'topTwo': return 100*(1-(b*c/(a+c)+c*b/(a+b))/(a+b+c));
    case 'first': return 100*first;
    case 'second': return 100*second;
    case 'prize': return first*d+second*e;
    case 'headsUp': return (c*a+d*b)/(a+b);
    case 'risk': return 100*(a-c)/(b-c);
    case 'premium': return 100*(a-c)/(b-c)-d;
    case 'satellite': return a-b;
    case 'ladder': return c-a;
    case 'bounty': return a-a*b/100;
    case 'knockout': return a+b+c/2;
    case 'cover': return a-b;
    case 'side': return b+c-2*a;
    case 'ante': return a+b+c;
    case 'orbit': return d-a-b-c;
    case 'clock': return Math.trunc(a*60/b);
    case 'levels': return a/c;
    case 'entry': return a-b*c;
    case 'fees': return a*c;
    case 'jackpot': return c*a*b/100;
    case 'depth': return Math.min(a,b)/c;
    case 'deep': return (a-b)/c;
    case 'short': return a*b-c;
    case 'spr': case 'check': return b/a;
    case 'jam': return 100/(2+b/a);
    case 'jamEV': return (a+b)*c/100-a*(1-c/100);
    case 'steal': return 100*b/(a+b);
    case 'resteal': return a+b+c;
    case 'squeeze': return a+b+2*c;
    case 'open': return a+2*c;
    case 'threeBet': return a+b+2*d;
    case 'fourBet': return a+b+2*e;
    case 'blind': case 'huLimp': case 'limp': return c-b;
    case 'defend': return (c-b)/(2*c+a)*100;
    case 'call': case 'catch': return 100/(2+a/b);
    case 'lead': return b+2*a;
    case 'raise': return a+b+c+(c-b);
    case 'price': return (c-a)*100/(b+2*c);
    case 'ev': return (a+b)*c/100-b*(1-c/100);
    case 'value': return b*(2*a-100)/100;
    case 'called': return a*b/100;
    case 'bluff': case 'overFold': return 100/(1+b/a);
    case 'probe': return b*100/a;
    case 'size': return b*a/100;
    case 'barrel': return a*2**3;
    case 'over': return 100*a/b;
    case 'overCall': return 100/(2+b/a);
    case 'mdf': return 100-100*a/(a+b);
    case 'multi': return a+3*b;
    case 'plo': return b+(a+2*b);
    case 'ploRaise': return b+3*a;
    case 'ploHands': return a*(4*3/2);
    case 'rake': return Math.min(c,a*b/100);
    case 'net': return (b-c)/a;
    case 'rakedCall': return b*100/(a+2*b-c);
    case 'straddle': return a+b+c;
    case 'straddleDepth': return d/c;
    case 'straddleCall': return d-c;
    case 'outs': return 100*a/b;
    case 'denial': return a*b/100;
    case 'combos': return 6*a+4*b;
    case 'range': return 100-(100*b/a);
    case 'nut': return a/b*100;
    case 'mix': return (b-a+1)*e/(d-c+1);
    case 'sample': return c*100/(a-b);
    case 'rate': return 100/(1+b/a);
    case 'gap': return Math.abs(a-b);
    case 'weighted': return c+(b-c)*a/100;
    case 'lock': return c*(a-b)/100;
    case 'bluffEV': return (b+c)*a/100-b;
    default: throw new Error(kind);
  }
}

import {gradeCanonicalPolicyDecision} from '../src/lib/training/cacheTruthContract.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {validateReviewPackage} from '../scripts/training-question-review.mjs';
import {trainingQuestionReviewEligibility} from '../src/lib/training/questionReviewGate.mjs';
import {lessons, matchesCatalogExercise} from '../src/lib/training/catalogExercises.mjs';
import {exerciseSelectionError} from '../src/lib/training/catalogLessons.mjs';

test('every calculated answer follows from displayed amounts and only the reviewed payload is served', () => {
  const questions = new Set();
  const packets = ['mtt','adv','cash','spins'].flatMap(group =>
    JSON.parse(fs.readFileSync(new URL('../docs/training/reviews/2026-12-13-catalog-'+group+'.json',import.meta.url))).packets);
  assert.equal(packets.length,2400);
  assert.equal(Object.keys(lessons).length,80);
  for (const [gameId,[title,...topics]] of Object.entries(lessons)) {
    const bank = packets.filter(p => p.question.gameId === gameId);
    assert.equal(bank.length,30);
    const selection = {gameMode:'full',handSelection:'all'};
    assert.equal(exerciseSelectionError(gameId,selection,[]),'');
    assert.ok(exerciseSelectionError(gameId,selection,['CO']));
    assert.ok(exerciseSelectionError(gameId,{...selection,variant:gameId==='cash-005'?'nlh':'plo4'},[]));
    for(const [i,packet] of bank.entries()){
      const q=packet.question;
      assert.equal(q.id,'curated_'+gameId+'_L1_exercise_'+i+'_v1');
      assert.ok(matchesCatalogExercise(q),q.id);
      assert.ok(validateReviewPackage(packet).eligible);
      assert.ok(trainingQuestionReviewEligibility(q).eligible);
      const prompt=q.question.slice(title.length+2);
      assert.ok(!questions.has(q.question),prompt);
      questions.add(q.question);
      const value=reference(topics[i%3],prompt);
      assert.ok(Number.isFinite(value));
      for(const option of q.options){
        const correct = Math.abs(parseFloat(option.text)-value)<.00500001;
        assert.equal(correct,option.id===q.correctAnswer);
        assert.equal(correct,option.text===q.correctAnswerText);
        const grade = gradeCanonicalPolicyDecision(q.solverPolicy, option.id);
        assert.equal(grade.valid, true);
        assert.equal(grade.isCorrect, correct);
        assert.equal(grade.evLossMeasured, false);
        assert.equal(grade.solverVerified, false);
        assert.equal(q.solverPolicy.distribution[option.id],Number(correct));
      }
      assert.ok(q.explanation.endsWith('Result = '+q.correctAnswerText+'.'));
      assert.ok(!matchesCatalogExercise({...q,correctAnswer:'unknown'}));
      assert.ok(!trainingQuestionReviewEligibility({...q,explanation:q.explanation+'!' }).eligible);
    }
  }
});
