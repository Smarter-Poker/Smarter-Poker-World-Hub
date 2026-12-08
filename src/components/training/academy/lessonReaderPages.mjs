import { introIllustration } from '../../../content/academy/readerIntroIllustrations.mjs';
import { getTransferExample } from '../../../content/academy/transferExamples.js';

// Table situations without an illustrated board use the actual decision or
// sequence from the authored worked example.
const tableSituations = {
  'lesson-1-1-4': [['Cash game', 'Leave between hands'], ['Tournament', 'Play until you finish or the event ends']],
  'lesson-1-3-3': [['No bet to you', 'Check for 0'], ['Facing 6 chips', 'Call 6 to match']],
  'lesson-2-1-3': [['Before the flop', 'You raise'], ['On the flop', 'The caller checks. You bet again.']],
  'lesson-2-1-5': [['At the table', '“Into the muck”'], ['What it means', 'Into the pile of discarded cards']],
  'lesson-2-2-2': [['Say it', '“Twelve”'], ['Move it', 'Place the 12-chip bet']],
  'lesson-2-2-3': [['Ask first', '“How much is the bet?”'], ['Then decide', 'Say “call” to match that amount']],
  'lesson-2-2-4': [['Player before you', 'Still counting chips'], ['Your turn', 'Act after their decision']],
  'lesson-2-3-1': [['You folded', 'A seven'], ['Another seven appears', 'Keep your folded card private']],
  'lesson-2-3-2': [['The bet', '10 chips'], ['Your call', 'Place one visible stack worth 10']],
  'lesson-2-3-3': [['Action is unclear', 'Leave your cards and chips in place'], ['Next', 'Ask the dealer to confirm the action']],
  'lesson-2-3-4': [['A player asks', '“How much to call?”'], ['At the table', 'Let the dealer give the price']],
  'lesson-2-3-5': [['Highlighted seat', 'Your turn'], ['Call 4', 'Match the 4-chip price']],
  'lesson-2-4-1': [['Before leaving', 'Check the game and waiting list'], ['At the room', 'Follow the check-in instructions']],
  'lesson-2-4-2': [['The floor', 'Shows you your seat'], ['The dealer', 'Explains when to post your blind']],
  'lesson-2-4-4': [['The request', '“Run it twice?”'], ['Your response', 'Ask the dealer how the rule works']],
  'lesson-2-4-5': [['Find', 'Your cards and the button'], ['Read', 'The amount to call']],
  'lesson-5-1-1': [['Observation 1', 'Joins many pots'], ['Observation 2', 'Rarely raises']],
  'lesson-5-2-1': [['At 50 / 100 blinds', '2,000 chips = 20 big blinds'], ['At 100 / 200 blinds', '2,000 chips = 10 big blinds']],
  'lesson-5-3-3': [['Turn decision', 'Call at a good price'], ['River result', 'The draw misses']],
  'lesson-5-3-4': [['Notice', 'Wanting to win back the last pot'], ['Respond', 'Sit out before the next decision']],
  'lesson-5-3-5': [['Before play', 'Pick one habit to practice'], ['After play', 'Find one hand where you used it']],
  'lesson-5-4-1': [['On the flop', 'Position, hand, price'], ['On the turn', 'Update all three before acting']],
};

function firstCardPages(lesson) {
  return [
    {
      title: lesson.headline, kind: 'teaching', diagram: 'card-anatomy',
      copy: 'Every card has a rank and a suit. On the ace of hearts, the letter A is the rank and the heart shape is the suit.',
    },
    {
      title: 'The Four Suits', kind: 'teaching',
      copy: 'A deck has 52 cards. Each of its four suits has the same thirteen ranks, from two through ace. All four aces have equal rank.',
      cards: ['As', 'Ah', 'Ad', 'Ac'], cardLabels: ['Spades', 'Hearts', 'Diamonds', 'Clubs'],
    },
    {
      title: 'Compare Two Cards', kind: 'teaching',
      copy: 'Read the number or letter first. A king ranks above a queen. These kings are equal in rank even though their suits differ. A ten may appear as 10 or T.',
      cards: ['Kh', 'Kc'], cardLabels: ['King of hearts', 'King of clubs'],
    },
  ];
}

function illustrations(section) {
  return ['cards', 'chips', 'tableHighlight', 'mathBox']
    .filter(key => section[key] && (!Array.isArray(section[key]) || section[key].length))
    .map(key => ({ [key]: section[key] }));
}

function pagesForSection(section) {
  const text = [
    ...(section.paragraphs || []).map(value => ({ type: 'paragraph', text: value })),
    ...(section.bullets || []).map(value => ({ type: 'bullet', text: value })),
  ];
  const topics = [];
  let size = 0;
  for (const block of text) {
    // Preserve authored paragraphs and individual list items. Combine adjacent
    // small passages while keeping each phone screen readable.
    if (!topics.length || size + block.text.length > 280 || topics.at(-1).blocks.length >= 3) {
      topics.push({ kind: 'teaching', title: section.heading, blocks: [] });
      size = 0;
    }
    topics.at(-1).blocks.push(block);
    size += block.text.length;
  }
  const visuals = illustrations(section);
  for (const [index, visual] of visuals.entries()) {
    if (!topics[index]) topics.push({ kind: 'teaching', title: section.heading, blocks: [] });
    Object.assign(topics[index], visual);
  }
  if (topics.length > 1) {
    for (const [index, topic] of topics.entries()) {
      const opening = topic.blocks[0]?.text.match(/^([^:]{3,65}):\s/)?.[1];
      topic.topicHeading = opening || `${section.heading} · ${index + 1} Of ${topics.length}`;
    }
  }
  return topics;
}

export function buildLessonReaderPages(lesson) {
  if (!lesson) return [];
  const sections = lesson.sections || [];
  const pages = lesson.id === 'lesson-1-1-1' ? firstCardPages(lesson) : [
    {
      kind: 'teaching', title: lesson.headline, copy: lesson.summary,
      ...(introIllustration(lesson.id) || { situation: tableSituations[lesson.id] }),
    },
    ...sections.flatMap(pagesForSection),
    ...(lesson.workedExample ? [{ kind: 'teaching', title: 'At the Table', copy: lesson.workedExample }] : []),
  ];
  const practice = getTransferExample(lesson.id);
  if (practice) pages.push({
    kind: 'practice', title: practice.prompt, question: practice,
    ...(lesson.id === 'lesson-1-1-1' ? { cards: ['Qs', 'Qd'] } : {}),
  });
  if (lesson.quickCheck) pages.push({
    kind: 'check', title: lesson.quickCheck.prompt, question: lesson.quickCheck,
  });
  return pages;
}

export function resolveLessonReaderPage(raw, count) {
  if (raw === 'last') return Math.max(1, count);
  const number = typeof raw === 'number' ? raw : /^\d+$/.test(raw || '') ? Number(raw) : 1;
  return Number.isSafeInteger(number) ? Math.max(1, Math.min(count, number)) : 1;
}

const seatNames = { BTN: 'button', SB: 'small blind', BB: 'big blind', CO: 'cutoff', UTG: 'under the gun',
  'UTG+1': 'one seat after under the gun', 'UTG+2': 'two seats after under the gun', LJ: 'lojack', HJ: 'hijack', MP: 'middle position' };
const rankNames = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten' };
const suitNames = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
function sayCard(code) {
  const rank = code.slice(0, -1);
  return (rankNames[rank] || rank) + ' of ' + suitNames[code.slice(-1)];
}

export function readerPageNarration(page) {
  const parts = [page.topicHeading || page.title, page.copy, ...(page.blocks || []).map(block => block.text)];
  if (page.diagram === 'card-anatomy') parts.push('Rank: ace. Suit: hearts.');
  const groups = Array.isArray(page.cards) ? [['Cards shown', page.cards]]
    : [['Your cards', page.cards?.hero], ['Shared cards', page.cards?.board], ['Opponent’s cards', page.cards?.villain]];
  for (const [label, cards] of groups) {
    if (cards?.length) parts.push(label + ': ' + cards.map(sayCard).join(', '));
  }
  if (page.cards?.caption) parts.push(page.cards.caption);
  for (const chip of page.chips || []) {
    parts.push([chip.label, chip.count == null ? 'denomination ' + chip.denomination : chip.count + ' chips worth ' + chip.denomination + ' each'].filter(Boolean).join(', '));
  }
  if (page.situation) parts.push(...page.situation.flat());
  if (page.tableHighlight) {
    const { label, active, seats, note } = page.tableHighlight;
    const highlighted = (active || seats || []).map(seat => seatNames[seat] || seat);
    parts.push(label, highlighted.length ? 'Highlighted seats: ' + highlighted.join(' and ') : '', note);
  }
  if (page.mathBox) parts.push(page.mathBox.formula, page.mathBox.inputs, page.mathBox.result, page.mathBox.ruleOf4And2);
  if (page.question) parts.push(...page.question.options);
  return parts.filter(Boolean).join('. ');
}
