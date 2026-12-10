// A lesson that prints "about N% of hands" next to a hand list must print a
// list that counts to N. Three lessons once printed lists roughly half as wide
// as their labels (a "42%-52%" Button range that counted to 36%). The lists
// below are the authoritative full ranges, so each is counted here against the
// percentage printed beside it.
import test from 'node:test';
import assert from 'node:assert/strict';

const { PHASE_3_LESSONS } = await import('../src/content/academy/phases/phase3.js');
const { PHASE_5_LESSONS } = await import('../src/content/academy/phases/phase5.js');

const RANKS = 'AKQJT98765432';
const TOTAL_COMBOS = 1326;
const TOLERANCE = 1.5;

// Expands one shorthand token into hand classes such as "AKs", "AKo", "77".
function expandToken(raw) {
  const tok = raw.trim();
  const out = new Set();
  const add = (a, b, type) => {
    if (a === b) {
      out.add(RANKS[a] + RANKS[a]);
      return;
    }
    const hi = Math.min(a, b);
    const lo = Math.max(a, b);
    if (type !== 'o') out.add(`${RANKS[hi]}${RANKS[lo]}s`);
    if (type !== 's') out.add(`${RANKS[hi]}${RANKS[lo]}o`);
  };
  const idx = (c) => RANKS.indexOf(c);
  let m;
  if ((m = tok.match(/^([AKQJT2-9])\1(\+)?$/))) {
    // "77" or "77+"
    for (let k = m[2] ? 0 : idx(m[1]); k <= idx(m[1]); k++) add(k, k);
  } else if ((m = tok.match(/^([AKQJT2-9])\1-([AKQJT2-9])\2$/))) {
    // "55-22"
    const a = idx(m[1]);
    const b = idx(m[2]);
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) add(k, k);
  } else if ((m = tok.match(/^([AKQJT2-9])([AKQJT2-9])([so]?)(\+)?$/))) {
    // "KQo", "AK", "ATs+" (kicker and up, short of a pair), "A2+"
    const a = idx(m[1]);
    const b = idx(m[2]);
    assert.ok(a < b, `high card first in "${tok}"`);
    for (let k = m[4] ? a + 1 : b; k <= b; k++) add(a, k, m[3]);
  } else if ((m = tok.match(/^([AKQJT2-9])([AKQJT2-9])([so]?)-\1([AKQJT2-9])\3$/))) {
    // "A9s-A2s"
    const a = idx(m[1]);
    const b = idx(m[2]);
    const c = idx(m[4]);
    for (let k = Math.min(b, c); k <= Math.max(b, c); k++) add(a, k, m[3]);
  } else {
    assert.fail(`unreadable range token "${tok}"`);
  }
  return out;
}

const TOKEN = /\b(?:[AKQJT2-9]{2}[so]?(?:-[AKQJT2-9]{2}[so]?|\+)?)(?![A-Za-z0-9])/g;

// Every hand class named anywhere in a piece of prose.
function handsIn(text) {
  const set = new Set();
  for (const tok of text.match(TOKEN) || []) for (const h of expandToken(tok)) set.add(h);
  return set;
}

function comboCount(set) {
  let n = 0;
  for (const h of set) n += h.length === 2 ? 6 : h.endsWith('s') ? 4 : 12;
  return n;
}

const pctOf = (set) => (comboCount(set) / TOTAL_COMBOS) * 100;

function assertNear(actual, printed, what) {
  assert.ok(
    Math.abs(actual - printed) <= TOLERANCE,
    `${what}: the listed hands count to ${actual.toFixed(1)}% but the lesson prints about ${printed}%`
  );
}

const bullet = (lesson, sectionIndex, startsWith) => {
  const found = lesson.sections[sectionIndex].bullets.find((b) => b.startsWith(startsWith));
  assert.ok(found, `bullet "${startsWith}" is present`);
  return found;
};

// "(about 12%-16%)" gives [12, 16]; "(about 7%)" gives [7, 7].
function printedRange(text) {
  const m = text.match(/\(about (\d+)%(?:-(\d+)%)?/);
  assert.ok(m, `a printed percentage in "${text.slice(0, 60)}"`);
  return [Number(m[1]), Number(m[2] || m[1])];
}

test('the shorthand counter counts combos exactly', () => {
  assert.equal(comboCount(handsIn('AA, KK, QQ, JJ, AKs, AKo')), 40);
  assert.equal(comboCount(handsIn('77+')), 48);
  assert.equal(comboCount(handsIn('ATs+')), 16);
  assert.equal(comboCount(handsIn('KQo')), 12);
  assert.equal(comboCount(handsIn('A2+')), 192);
  assert.equal(comboCount(handsIn('55-22, A9s-A2s')), 56);
  assert.equal(comboCount(handsIn('22+, A2+, K2+, Q2+, J2+, T2+, 92+, 82+, 72+, 62+, 52+, 42+, 32')), TOTAL_COMBOS);
});

test('lesson-3-1-2: each tier list counts to its printed share and the tiers partition the deck', () => {
  const lesson = PHASE_3_LESSONS['lesson-3-1-2'];
  const seen = new Set();
  let listed = 0;
  for (const tier of [1, 2, 3, 4]) {
    const text = bullet(lesson, 0, `Tier ${tier} - `);
    const [printed] = printedRange(text);
    // The hand list sits between the label's colon and the first full stop.
    const list = text.slice(text.indexOf('):') + 2).split('. ')[0];
    const hands = handsIn(list);
    for (const h of hands) {
      assert.ok(!seen.has(h), `${h} is listed in only one tier`);
      seen.add(h);
    }
    listed += comboCount(hands);
    assertNear(pctOf(hands), printed, `Tier ${tier}`);
  }
  const tier5 = bullet(lesson, 0, 'Tier 5 - ');
  const [printed5] = printedRange(tier5);
  assert.match(tier5, /Everything else/);
  assertNear(((TOTAL_COMBOS - listed) / TOTAL_COMBOS) * 100, printed5, 'Tier 5 (everything not listed)');
  // Tier 5's named examples really are outside Tiers 1 to 4.
  for (const h of handsIn(tier5.slice(tier5.indexOf('Examples')))) {
    assert.ok(!seen.has(h), `Tier 5 example ${h} is not in a playable tier`);
  }
});

test('lesson-3-2-2: the UTG lists count to the printed 6-max and 9-max percentages', () => {
  const lesson = PHASE_3_LESSONS['lesson-3-2-2'];
  const sixText = bullet(lesson, 0, '6-Max UTG RFI Core');
  const nineText = bullet(lesson, 0, '9-Max UTG RFI Core');
  const six = handsIn(sixText.slice(sixText.indexOf('):') + 2));
  const [sixPrinted] = printedRange(sixText);
  assertNear(pctOf(six), sixPrinted, '6-max UTG');

  const dropped = handsIn(nineText.slice(nineText.indexOf('drop')));
  const nine = new Set(six);
  for (const h of dropped) {
    assert.ok(nine.delete(h), `${h} is dropped at 9-max, so it must be in the 6-max list`);
  }
  const [nineLow, nineHigh] = printedRange(nineText);
  assertNear(pctOf(nine), (nineLow + nineHigh) / 2, '9-max UTG');

  // The other places this lesson prints the same two numbers.
  const label = lesson.sections[0].tableHighlight.label.match(/about (\d+)% (?:at )?6-Max(?:,| \/) about (\d+)% (?:at )?9-Max/);
  assert.ok(label, 'table label prints both percentages');
  assertNear(pctOf(six), Number(label[1]), '6-max UTG table label');
  assertNear(pctOf(nine), Number(label[2]), '9-max UTG table label');
  const combosLine = lesson.sections[1].bullets.find((b) => /of the 1,326/.test(b));
  const printedCombos = Number(combosLine.match(/roughly (\d+) of the 1,326/)[1]);
  assert.ok(Math.abs(comboCount(six) - printedCombos) <= 15, `6-max UTG counts to ${comboCount(six)} combos`);

  // The hands the lesson says are missing from UTG are missing.
  const missingText = bullet(lesson, 0, 'Notice what is missing');
  for (const h of handsIn(missingText.slice(0, missingText.indexOf('and low offsuit')))) {
    assert.ok(!six.has(h), `${h} is described as missing from UTG`);
  }
});

test('lesson-3-2-3 & lesson-3-2-4: HJ additions are strictly new over UTG and UTG ⊂ HJ ⊂ CO ⊂ BTN monotonically', () => {
  const utgLesson = PHASE_3_LESSONS['lesson-3-2-2'];
  const hjLesson = PHASE_3_LESSONS['lesson-3-2-3'];
  const lateLesson = PHASE_3_LESSONS['lesson-3-2-4'];

  const utgText = bullet(utgLesson, 0, '6-Max UTG RFI Core');
  const utg = handsIn(utgText.slice(utgText.indexOf('):') + 2));

  // HJ bullets name ONLY newly added hands (excluding parenthetical notes like "(expanding down ... from 55+; add 22 in Cutoff ...)").
  const hjAdded = new Set();
  for (const b of hjLesson.sections[0].bullets) {
    const withoutParens = b.replace(/\([^)]*\)/g, '');
    const unlockedPart = withoutParens.split(/still keeping/i)[0];
    for (const h of handsIn(unlockedPart)) {
      assert.ok(!utg.has(h), `${h} in lesson-3-2-3 must be newly unlocked in HJ, not already in UTG`);
      hjAdded.add(h);
    }
  }
  const hj = new Set([...utg, ...hjAdded]);
  const [hjLow, hjHigh] = printedRange(hjLesson.sections[0].tableHighlight.label);
  const hjPct = pctOf(hj);
  assert.ok(hjPct >= hjLow && hjPct <= hjHigh, `HJ counts to ${hjPct.toFixed(2)}%, expected within ${hjLow}%-${hjHigh}%`);

  const coText = bullet(lateLesson, 0, 'Cutoff (CO) RFI');
  const btnText = bullet(lateLesson, 0, 'Button (BTN) RFI');
  const co = handsIn(coText.slice(coText.indexOf('):') + 2));
  const btn = handsIn(btnText.slice(btnText.indexOf('):') + 2));

  const [coLow, coHigh] = printedRange(coText);
  const [btnLow, btnHigh] = printedRange(btnText);
  assert.ok(pctOf(co) >= coLow && pctOf(co) <= coHigh, `CO counts to ${pctOf(co).toFixed(2)}%`);
  assert.ok(pctOf(btn) >= btnLow && pctOf(btn) <= btnHigh, `BTN counts to ${pctOf(btn).toFixed(2)}%`);

  // Strict proper subset chain: UTG ⊂ HJ ⊂ CO ⊂ BTN
  for (const h of utg) assert.ok(hj.has(h), `UTG hand ${h} stays in HJ`);
  assert.ok(hj.size > utg.size, 'HJ is strictly wider than UTG');
  for (const h of hj) assert.ok(co.has(h), `HJ hand ${h} stays in CO`);
  assert.ok(co.size > hj.size, 'CO is strictly wider than HJ');
  for (const h of co) assert.ok(btn.has(h), `CO hand ${h} stays in BTN`);
  assert.ok(btn.size > co.size, 'BTN is strictly wider than CO');
});

test('lesson-5-2-3: each push/fold list counts inside its printed band and to its anchor', () => {
  const lesson = PHASE_5_LESSONS['lesson-5-2-3'];
  const note = lesson.sections[1].tableHighlight.note;
  const seats = [
    ['Early Position', /UTG about (\d+)%/],
    ['Hijack / Cutoff', /CO about (\d+)%/],
    ['Button', /BTN about (\d+)%/],
  ];
  let previous = null;
  for (const [startsWith, anchorPattern] of seats) {
    const text = bullet(lesson, 1, startsWith);
    const [low, high] = printedRange(text);
    const hands = handsIn(text.slice(text.indexOf('%) - ') + 5));
    const actual = pctOf(hands);
    assert.ok(
      actual >= low && actual <= high,
      `${startsWith}: the listed hands count to ${actual.toFixed(1)}%, outside the printed ${low}%-${high}%`
    );
    assertNear(actual, Number(note.match(anchorPattern)[1]), `${startsWith} anchor`);
    if (previous) {
      for (const h of previous) assert.ok(hands.has(h), `${h} is shoved from a later seat too (${startsWith})`);
    }
    previous = hands;
  }
});
