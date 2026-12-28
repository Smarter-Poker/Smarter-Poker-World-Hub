import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { spanishPracticeText } from '../src/content/academy/es/inlinePractice.es.mjs';
import { PRACTICE_ES_PHASE_1 } from '../src/content/academy/es/practice.phase1.es.mjs';
import { PRACTICE_ES_PHASE_3 } from '../src/content/academy/es/practice.phase3.es.mjs';
import { TALK } from '../src/content/academy/es/phaseFinalWidgets.mjs';

test('la ciega pequeña junto al botón presupone más de dos jugadores', () => {
  const { prompt } = PRACTICE_ES_PHASE_1['find-button-and-blinds'].rounds[0];
  assert.match(prompt, /mesa de seis/i);
});

test('las probabilidades del flop incluyen el turn y el river y se redondean', () => {
  const rounds = PRACTICE_ES_PHASE_3['estimate-a-draw'].rounds;
  for (const [index, outs, digits] of [[0, 9, 0], [5, 15, 1]]) {
    const { prompt, feedback } = rounds[index];
    // Count unordered two-card runouts in which at least one card is an out.
    const pairs = n => n * (n - 1) / 2;
    const probability = (pairs(47) - pairs(47 - outs)) / pairs(47);
    assert.ok(feedback.includes((100 * probability).toFixed(digits) + '%'));
    assert.match(feedback, /redondead|aproximadamente/i);
    assert.doesNotMatch(prompt, /antes del river/i);
  }
  assert.match(rounds[5].prompt, /turn o en el river/i);
});

test('una ficha sin anuncio iguala cuando ya hay una apuesta que cubrir', () => {
  const sentence = TALK.find(s => s.id === 'live-rules').parts.map(p => p.text ?? p.label).join('');
  assert.match(sentence, /ante una apuesta[^.]+una (?:sola )?ficha[^.]+sin (?:decir|anunciar)/i);
});

test('una señal de juego emocional mantiene el singular en la frase completa', () => {
  const suffix = ' Checked. Protect Your Bankroll Today - Close The Table, Run The 60-Second Reset, And Review 2 Key Hands Calmly.';
  assert.match(spanishPracticeText('1 Tilt Trigger' + suffix), /^1 señal de juego emocional\./);
  assert.match(spanishPracticeText('2 Tilt Triggers' + suffix), /^2 señales de juego emocional\./);
});

test('retirarse no se presenta como una pérdida de valor esperado cuando igualar pierde', () => {
  const input = 'FOLD (-EV) - Your 8% Exact Equity Falls Short Of The 20% Break-Even Threshold By 12% (Needs Implied Odds To Continue).';
  assert.match(spanishPracticeText(input), /^RETIRARSE\. Igualar pierde valor\./);
});

test('English and Spanish drills agree about board timing, blinds and chip values', () => {
  const file = new URL('../src/components/training/academy/AcademyBeginnerPractice.jsx', import.meta.url);
  const literal = readFileSync(file, 'utf8').match(/const PRACTICE = Object.freeze\((\{[\s\S]*?\n\})\);/)[1];
  const practice = vm.runInNewContext('(' + literal + ')');
  assert.match(practice['find-button-and-blinds'].rounds[0].prompt, /six-player/i);
  const draws = practice['estimate-a-draw'].rounds;
  for (const i of [0, 5]) assert.match(draws[i].feedback, /about|rounded|approximately/i);
  assert.match(draws[5].prompt, /turn or (?:the )?river/i);
  for (const topic of ['count-your-chips', 'read-a-stack']) {
    for (const [index, round] of practice[topic].rounds.entries()) {
      if (!round.chips) continue;
      const amount = round.chips.reduce((sum, chip) => sum + chip.count * chip.denomination, 0);
      assert.equal(round.options[round.answer], String(amount));
      assert.equal(PRACTICE_ES_PHASE_1[topic].rounds[index].options[round.answer], String(amount));
    }
  }
});

test('the tournament slider keeps its Spanish denominations after English typography changes', () => {
  const source = readFileSync(new URL('../src/components/training/academy/AcademyInlineWidgets.jsx', import.meta.url), 'utf8');
  const labels = [...source.matchAll(/<span>((?:5|12|20|25) BB \([^)]+\))<\/span>/g)].map(match => match[1]);
  assert.deepEqual(labels.map(spanishPracticeText), [
    '5 ciegas (pocas fichas)',
    '12 ciegas (transición del ejemplo)',
    '20 ciegas (resubida all-in)',
    '25 ciegas (apertura normal)',
  ]);
});

test('breathing countdown never interprets suited card notation as seconds', () => {
  const source = readFileSync(new URL('../src/components/training/academy/AcademyInlineWidgets.jsx', import.meta.url), 'utf8');
  const table = source.match(/const SEAT_RANGE_PROFILES = (\[[\s\S]*?\n\]);/)[1];
  const ranges = vm.runInNewContext(table).flatMap(row => row.sampleHands)
    .filter(label => /^[AKQJT2-9so +,-]+$/.test(label));
  assert.ok(ranges.includes('T8s, 98s - 65s'));
  for (const label of ranges) assert.equal(spanishPracticeText(label), label);
  for (const [phase, label] of [['Inhale', 'Inhala'], ['Hold', 'Pausa'], ['Exhale', 'Exhala']]) {
    for (let second = 1; second <= 4; second++) {
      assert.equal(spanishPracticeText(phase + ' (4s) - ' + second + 's'), label + ' (4 s) · ' + second + ' s');
    }
  }
});

test('Spanish decisions put the amount after the bet and separate chips from the number', () => {
  for (const amount of [33, 66, 100]) {
    assert.equal(spanishPracticeText('Defend Vs ' + amount + '% Pot Bet'), 'Defensa ante una apuesta del ' + amount + '% del bote');
  }
  assert.equal(spanishPracticeText('Chip Stack Visual For Your 60-Chip Raise'), 'Fichas para tu subida a 60');
  const shortRaise = spanishPracticeText('If A Short-Stacked Opponent Goes All-In For 80 Chips (A Smaller Increase Than The 40-Chip Increment Needed To Reach 100 Chips), The All-In Stands But Does');
  assert.match(shortRaise, /80 fichas.*40 fichas.*100 fichas/);
  assert.match(spanishPracticeText('CO Seat · 10 BB Effective · Low ICM Pressure'), /^Posición CO · 10 ciegas grandes efectivas · Poca presión/);
  assert.match(spanishPracticeText('From SB At 10BB With 1 Player Behind, The Example Starts At 58%. More Players Behind Increase The Chance Of Facing A Strong Hand.'),
    /SB.*10 ciegas grandes.*1 jugador.*58%/);
});

test('Spanish preserves signs, precision and singular units in bankroll and equity results', () => {
  for (const [amount, word] of [['-1.0', 'entrada'], ['+1.0','entrada'], ['+3.1','entradas'], ['0.0','entradas']]) {
    assert.equal(spanishPracticeText(amount + ' Buy-In' + (word === 'entrada' ? '' : 's')), amount + ' ' + word);
  }
  assert.match(spanishPracticeText('CALL (+EV) - Your 26% Exact Equity Beats The 25% Break-Even Threshold By 1.0 Percentage Point.'), /26%.*25%.*1\.0 punto porcentual\.$/);
  assert.match(spanishPracticeText('FOLD (Call Is -EV) - Your 24% Exact Equity Falls Short Of The 25% Break-Even Threshold By 1.0 Percentage Point.'), /24%.*1\.0 punto porcentual.*25%/);
  assert.match(spanishPracticeText('CALL (+EV) - Your 25.001% Exact Equity Beats The 25% Break-Even Threshold By 0.001 Percentage Points.'), /25\.001%.*25%.*0\.001 puntos porcentuales/);
  assert.match(spanishPracticeText('BREAK EVEN (0 EV). Calling and folding have the same expected value under these assumptions.'), /mismo valor esperado/);
});
