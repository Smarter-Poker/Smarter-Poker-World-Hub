import assert from 'node:assert/strict';
import test from 'node:test';
import { getPsychologyQuestions, getPsychologyGameIds } from '../src/data/psychologyQuestionBank.js';
import { withPortugueseText, portugueseReview } from '../src/lib/training/psychologyPortuguese.server.mjs';
import { portugueseCatalog } from '../src/lib/training/catalogPortuguese.mjs';
import { toPublicTrainingQuestion } from '../src/lib/training/gradingReceipt.mjs';
import phrases from '../src/lib/training/psychologyPortuguese.json' with { type: 'json' };

test('Portuguese scenarios preserve signed English and each shuffled option without pre-answer coaching', () => {
  for (const [source, translated] of Object.entries(phrases)) {
    assert.deepEqual(translated.match(/[0-9]+/g), source.match(/[0-9]+/g), source);
    assert.ok(translated.trim());
  }
  let count = 0;
  for (const game of getPsychologyGameIds()) {
    for (const row of getPsychologyQuestions(game, 12, 30, [])) {
      const safe = toPublicTrainingQuestion(row);
      const { ptText, ...unchanged } = withPortugueseText(safe);
      assert.deepEqual(unchanged, safe);
      assert.ok(ptText, row.id);
      assert.deepEqual(Object.keys(ptText).sort(), ['context','labels','prompt']);
      assert.equal(ptText.prompt, phrases[row.question]);
      assert.equal(ptText.context, phrases[row.scenario.description]);
      assert.equal(new Set(ptText.labels).size, 4);
      for (const [i, option] of row.options.entries()) assert.equal(ptText.labels[i], phrases[option.text]);
      assert.equal(portugueseCatalog(game, { ...safe, ptText }).prompt, ptText.prompt);
      assert.deepEqual(portugueseReview(safe), {});
      assert.equal(portugueseReview(row).ptReview, phrases[row.explanation]);
      assert.ok(phrases[row.explanation]?.length);
      assert.equal(ptText.labels.includes(phrases[row.explanation]), false);
      const changed = { ...safe, question: 'Changed after translation' };
      assert.equal(withPortugueseText(changed), changed);
      count++;
    }
  }
  assert.equal(count, 630);
});

test('Portuguese scenarios retain timing boundaries and evidence even when quantities are spelled out', () => {
  const requiredFacts = [
    ["Cards Identify The Holding. A Win Does Not Establish The Bettor's Private Intention.", "As cartas revelam a mão"],
    ["Four Of Eight Manual Decisions Took Under Five Seconds. Two More Took Exactly Five.", "Outras duas levaram exatamente cinco segundos."],
    ["Missing Raises Fails The Tracking Requirement. Screen Space And Recent Results Cannot Establish That You Followed The Action.", "Se você não percebeu aumentos, deixou de acompanhar a ação"],
    ["No Personal Timing Baseline Was Collected. The Quick Bet Alone Cannot Supply It.", "Não há registro do ritmo habitual do rival"],
    ["Recompute From The Inputs. A Lost Pot Cannot Invalidate Arithmetic.", "Refaça a conta com os dados originais"],
    ["Up To Sets An Upper Bound. You Can Finish Below It Or Spend Nothing.", "A expressão “até” indica um limite máximo"],
    ["Your Earlier Gain Shrinks. You Notice Yourself Wanting To Keep Playing Beyond Your Deadline.", "Seu ganho anterior diminuiu"],
  ];
  for (const [source, fact] of requiredFacts) assert.ok(phrases[source]?.includes(fact), source);
});
