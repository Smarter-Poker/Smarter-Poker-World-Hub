import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceTable, practiceQuestion } from '../src/lib/training/trainingHandLab.mjs';

const setup = { players: 3, stack: 30, opponentStack: 40, thirdStack: 5, variant: 'mixed' };
const play = (moves, number = 0, lang = 'en', override = {}) =>
  practiceTable('cash-003', number, moves, lang, { ...setup, ...override });

test('a mixed table rotates the actual rules on each new hand, never on replay', () => {
  for (let number = 0; number < 6; number++) {
    const pre = play([], number);
    assert.equal(pre.variant, ['holdem', 'plo', 'plo5'][number % 3]);
    assert.equal(pre.hero.length, [2, 4, 5][number % 3]);
    assert.equal(pre.price, 2);
    assert.equal(pre.choices.at(-1).label, 'Raise to 7');
    const flop = play(['raise'], number);
    assert.deepEqual(flop.hero, pre.hero);
    assert.equal(flop.pot, 19);
    assert.equal(flop.thirdLeft, 0);
    assert.equal(flop.choices.at(-1).cost, pre.plo ? 19 : 10);
    assert.deepEqual(flop, play(['raise'], number));
  }
});

test('each pot has its own eligible hands and a short caller cannot win the side pot', () => {
  const hand = play(['raise', 'check', 'check', 'check']);
  assert.deepEqual(hand.pots.map(p => p.amount), [15, 4]);
  assert.deepEqual(hand.pots[0].eligible, [0, 1, 2]);
  assert.deepEqual(hand.pots[1].eligible, [0, 1]);
  assert.ok(!hand.pots[1].winners.includes(2));
  assert.equal(hand.left + hand.opponentLeft + hand.thirdLeft, 75);
});

test('Portuguese game choices, math and action explanations are localized', () => {
  const pre = play([], 1, 'pt');
  assert.deepEqual(pre.choices.map(c => c.label), ['Desistir', 'Pagar 2', 'Aumentar para 7']);
  assert.notEqual(practiceQuestion(pre, 1, 'pt').question, practiceQuestion(pre, 1).question);
  assert.match(play(['raise'], 1, 'pt').history[0].feedback, /pote/);
});

test('odd chips follow the button in a tied main pot, while both split the side pot', () => {
  const line = ['raise', 'check', 'check', 'check'];
  const same = { variant: 'holdem', stack: 200, opponentStack: 200 };
  const button = play(line, 3, 'en', same);
  const bb = play(line, 3, 'en', { ...same, seat: 'bb' });
  assert.equal(button.made.score, button.other.score);
  assert.ok(button.made.score > button.last.score);
  assert.deepEqual(button.board, bb.board);
  assert.deepEqual([button.left, button.opponentLeft, button.thirdLeft], [202, 203, 0]);
  assert.deepEqual([bb.left, bb.opponentLeft, bb.thirdLeft], [203, 202, 0]);
});

test('folded chips stay in the pot and the learner cannot win after folding', () => {
  const bb = play(['fold'], 0, 'en', { seat: 'bb' });
  assert.deepEqual(bb.invested, [2, 4, 4]);
  assert.equal(bb.pots[0].amount, 10);
  assert.deepEqual(bb.pots[0].eligible, [1, 2]);
  assert.equal(bb.change, -2);
  assert.equal(play(['fold', 'check']), null);
  assert.equal(play(['check']), null);
  assert.equal(play([], 0, 'pt', { players: 4 }), null);
  assert.equal(play([], 0, 'en', { thirdStack: 3 }), null);
  const button = play(['fold']);
  assert.equal(button.change, 0);
  assert.deepEqual(button.invested, [0, 2, 2]);
});

test('all branches conserve chips and award each layer only to its best eligible hands', () => {
  const seen = new Set();
  for (const seat of ['bb', 'button']) {
    for (const number of [0, 1, 2]) {
      for (const [stack, opponentStack, thirdStack] of [[4, 100, 32], [51, 7, 5], [9, 4, 51], [200, 100, 11], [12, 12, 12]]) {
        const config = { seat, stack, opponentStack, thirdStack };
        function branch(moves) {
          const hand = play(moves, number, 'en', config);
          const { left, opponentLeft, thirdLeft, outcome, invested, hero, board, rival, third } = hand;
          assert.equal(left + opponentLeft + thirdLeft + hand.pot, stack + opponentStack + thirdStack);
          assert.ok(Math.min(left, opponentLeft, thirdLeft) >= 0);
          if (!outcome) {
            assert.equal(rival, null);
            assert.equal(third, null);
            assert.equal(hand.last, null);
            assert.ok(hand.choices.length > 0 && moves.length < 4);
            for (const lang of ['en', 'es', 'pt']) {
              const quiz = practiceQuestion(hand, number, lang);
              assert.equal(new Set(quiz.choices).size, 2);
              assert.ok(quiz.choices.includes(quiz.answer));
            }
            for (const choice of hand.choices) {
              assert.ok(choice.cost <= left);
              if (hand.plo) assert.ok(choice.cost <= hand.pot + 2 * hand.price);
              branch([...moves, choice.id]);
            }
            return;
          }
          const cards = [...hero, ...board, ...rival, ...third];
          assert.equal(cards.length, new Set(cards).size);
          assert.equal(board.length, 5);
          assert.equal(hand.pots.reduce((sum, p) => sum + p.amount, 0), invested.reduce((a, b) => a + b));
          const scores = [hand.made, hand.other, hand.last].map(h => h?.score);
          if (outcome !== 'fold') {
            const short = Math.min(...invested);
            const tall = Math.max(...invested);
            assert.equal(hand.pots[0].amount, 3 * short);
            if (short < tall) {
              assert.equal(hand.pots[1].amount, 2 * (tall - short));
              assert.ok(hand.pots[1].eligible.every(i => invested[i] === tall));
            }
          }
          for (const pot of hand.pots) {
            const best = Math.max(...pot.eligible.map(i => scores[i]));
            assert.deepEqual(new Set(pot.winners), new Set(pot.eligible.filter(i => scores[i] === best)));
          }
          if (hand.pots.length === 2 && !hand.pots[0].winners.some(i => hand.pots[1].winners.includes(i))) {
            seen.add('different winners');
          }
          if (hand.plo) {
            [hand.made, hand.other, hand.last].forEach((made, index) => {
              if (made) assert.equal(made.five.filter(c => [hero, rival, third][index].includes(c)).length, 2);
            });
          }
        }
        branch([]);
      }
    }
  }
  assert.ok(seen.has('different winners'));
});

test('switching language keeps both heads-up and three-player decisions and outcomes', () => {
  for (const players of [2, 3]) {
    for (const number of [0, 1, 2]) {
      const moves = [];
      while (moves.length <= 4) {
        const hands = ['en', 'es', 'pt'].map(lang => play(moves, number, lang, { players }));
        const [english, spanish, portuguese] = hands;
        for (const hand of [spanish, portuguese]) {
          assert.deepEqual(hand.board, english.board);
          assert.deepEqual(hand.choices.map(c => c.cost), english.choices.map(c => c.cost));
          assert.equal(hand.change, english.change);
          if (moves.length) assert.notEqual(hand.history.at(-1).feedback, english.history.at(-1).feedback);
        }
        if (english.outcome) break;
        moves.push(english.price ? 'call' : 'check');
      }
    }
  }
});

// Exercise the mounted controls using the lobby's TypeScript and React
// renderer path. Keep the real simulator, theme and Arena card components.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

test('Portuguese controls replay the same deal, expose the side pot and rotate only on New Hand', () => {
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const ts = require('typescript');
  function load(url) {
    const source = ts.transpileModule(readFileSync(url, 'utf8'), {
      fileName: url.pathname,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, allowJs: true },
    }).outputText;
    const module = { exports: {} };
    const imports = name => {
      if (name.endsWith('.css')) return { default: {} };
      if (name === '../games/QuestionCardText') return load(new URL(name + '.jsx', url));
      return createRequire(url)(name);
    };
    new Function('require', 'module', 'exports', source)(imports, module, module.exports);
    return module.exports;
  }
  const Lab = load(new URL('../src/components/training/lobby/TrainingHandLab.jsx', import.meta.url)).default;
  let tree;
  act(() => {
    tree = create(React.createElement(Lab, { gameId: 'cash-003', lang: 'pt' }), {
      createNodeMock: node => node.type === 'details' ? { open: true } : null,
    });
  });
  const nodes = type => tree.root.findAllByType(type);
  function click(text) {
    const node = nodes('button').find(node => node.children.join('') === text);
    assert.ok(node && !node.props.disabled, text);
    act(() => node.props.onClick());
  }
  act(() => nodes('details')[0].props.onToggle({ currentTarget: { open: true } }));
  act(() => nodes('select')[1].props.onChange({ target: { value: 'mixed' } }));
  act(() => nodes('input').find(node => node.props.type === 'checkbox').props.onChange({ target: { checked: true } }));
  const third = nodes('input').filter(node => node.props.type === 'text').at(-1);
  act(() => third.props.onChange({ target: { value: '3' } }));
  assert.equal(nodes('button').find(b => b.children.join('') === 'Repetir distribuição').props.disabled, true);
  act(() => third.props.onChange({ target: { value: '5' } }));
  click('Repetir distribuição');
  const cardCount = () => nodes('img').filter(node => node.props.alt).length;
  assert.equal(cardCount(), 2);
  click('Aumentar para 7');
  click('Passar');
  click('Passar');
  click('Passar');
  assert.ok(nodes('p').some(p => p.children.join('').includes('Pote lateral 4')));
  click('Repetir');
  assert.equal(cardCount(), 2);
  click('Desistir');
  click('Nova mão');
  assert.equal(cardCount(), 4);
  click('Pagar 2');
  click('Desfazer jogada');
  assert.equal(cardCount(), 4);
  assert.equal(nodes('select')[1].props.value, 'mixed');
  act(() => nodes('select')[0].props.onChange({ target: { value: 'bb' } }));
  act(() => nodes('input').filter(node => node.props.type === 'text')[1].props.onChange({ target: { value: '5' } }));
  click('Repetir distribuição');
  click('Pagar 2');
  click('Apostar 2');
  assert.ok(nodes('p').some(p => p.children.join('').includes('Devolução da parte não paga (1)')));
  assert.ok(nodes('p').some(p => p.children.join('').includes('Pote principal 15')));
  assert.ok(!nodes('p').some(p => p.children.join('').includes('Pote lateral')));
  act(() => tree.unmount());
});
