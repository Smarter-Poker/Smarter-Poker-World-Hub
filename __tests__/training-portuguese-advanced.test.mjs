import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { portugueseCatalog, portugueseExplanation, portugueseOption } from '../src/lib/training/catalogPortuguese.mjs';
import { flopPromptPt, flopOptionPt, flopExplanationPt, flopLabelPt } from '../src/lib/training/flopPortuguese.mjs';
import { questionCardTokens } from '../src/lib/training/questionPresentation.mjs';

const packets = file => JSON.parse(readFileSync(new URL(
  '../docs/training/reviews/2026-12-13-' + file + '.json', import.meta.url))).packets;
const amounts = text => text.replaceAll('Minus ', '-').replaceAll('−', '-')
  .replace(/(\d),(?=\d)/g, '$1.').match(/[+-]?\d+(?:\.\d+)?%?/g) || [];
const cards = text => questionCardTokens(text).flatMap(token => token.cards || []);

test('all 158 advanced Portuguese prompts preserve the reviewed cards, amounts, order and signed choices', () => {
  let count = 0;
  for (const file of ['ev-calculations', 'combo-counting', 'suit-comparisons']) {
    for (const { question: full } of packets(file)) {
      const { correctAnswer, correctAnswerText, explanation, ...question } = full;
      const original = structuredClone(question);
      const pt = portugueseCatalog(question.gameId, question);
      assert.ok(pt?.prompt && pt.title, full.id);
      assert.deepEqual(cards(pt.prompt), cards(full.question), full.id);
      assert.deepEqual(amounts(pt.prompt), amounts(full.question), full.id);
      assert.equal(portugueseExplanation(question.explanation), null);
      const translated = full.options.map(o => portugueseOption(o.text));
      assert.equal(new Set(translated).size, 4);
      for (const [index, label] of translated.entries()) {
        assert.ok(label, full.id);
        assert.deepEqual(amounts(label), amounts(full.options[index].text), full.id);
      }
      const revealed = portugueseExplanation(explanation);
      assert.ok(revealed, full.id);
      assert.deepEqual(amounts(revealed), amounts(explanation), full.id);
      assert.deepEqual(cards(revealed), cards(explanation), full.id);
      assert.equal(translated[full.options.findIndex(o => o.id === correctAnswer)], portugueseOption(correctAnswerText));
      assert.deepEqual(question, original);
      count++;
    }
  }
  assert.equal(count, 158);
});

test('all 139 fixed-flop Portuguese prompts preserve the signed cards, stack, stakes, frequencies, EVs and credit rules', () => {
  let count = 0;
  for (const file of ['flop', 'position-power', 'texture-reading', 'mixed-strategies']) {
    for (const { question: original } of packets(file)) {
      const { gameId, id, question, explanation } = original;
      const blind = { gameId, id, question, options: original.options.map(({id, text}) => ({id, text})) };
      const pt = flopPromptPt(gameId, blind);
      assert.equal(pt?.length, 4, id);
      assert.deepEqual(cards(pt.join(' ')), cards(question), id);
      assert.deepEqual(amounts(pt.join(' ')), amounts(question), id);
      assert.match(pt[3], /pelo menos 5%/);
      for (const { text } of original.options) {
        assert.ok(flopOptionPt(text));
        assert.deepEqual(amounts(flopOptionPt(text)), amounts(text), id);
      }
      const why = flopExplanationPt(explanation);
      assert.ok(why.startsWith('Estratégia do PioSOLVER'), id);
      assert.deepEqual(amounts(why), amounts(explanation), id);
      assert.match(why, /frequências sem arredondar/);
      assert.equal(flopPromptPt(gameId, { ...blind, question: question.replace('80 BB', '90 BB') }), null);
      assert.equal(flopPromptPt('custom', blind), null);
      assert.equal(flopPromptPt(gameId, { ...blind, options: [{id: 'a', text: 'Unknown'}] }), null);
      count++;
    }
  }
  assert.equal(count, 139);
  assert.equal(flopLabelPt('Most Frequent'), 'Mais frequente');
  assert.equal(flopExplanationPt('No reveal'), 'No reveal');
});
