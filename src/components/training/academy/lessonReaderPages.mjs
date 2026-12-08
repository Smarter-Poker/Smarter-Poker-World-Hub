import { foundationPages } from '../../../content/academy/cardFoundations.mjs';
import { introIllustration } from '../../../content/academy/readerIntroIllustrations.mjs';
import { topicForLessonId } from '../../../content/academy/lessonRegistry.mjs';

// Table situations without an illustrated board use the actual decision or
// sequence from the authored worked example. Keyed by lesson topic.
const tableSituations = {
  'choose-a-game-format': [['Cash game', 'Leave between hands'], ['Tournament', 'Play until you finish or the event ends']],
  'the-five-actions': [['No bet to you', 'Check for 0'], ['Facing 6 chips', 'Call 6 to match']],
  'name-bets-after-the-flop': [['Before the flop', 'You raise'], ['On the flop', 'The caller checks. You bet again.']],
  'table-talk': [['At the table', '“Into the muck”'], ['What it means', 'Into the pile of discarded cards']],
  'bet-in-one-motion': [['Say it', '“Twelve”'], ['Move it', 'Place the 12-chip bet']],
  'say-what-you-mean': [['Ask first', '“How much is the bet?”'], ['Then decide', 'Say “call” to match that amount']],
  'protect-your-cards': [['Player before you', 'Still counting chips'], ['Your turn', 'Act after their decision']],
  'let-each-player-decide': [['You folded', 'A seven'], ['Another seven appears', 'Keep your folded card private']],
  'move-chips-clearly': [['The bet', '10 chips'], ['Your call', 'Place one visible stack worth 10']],
  'ask-for-a-ruling': [['Action is unclear', 'Leave your cards and chips in place'], ['Next', 'Ask the dealer to confirm the action']],
  'keep-the-game-moving': [['A player asks', '“How much to call?”'], ['At the table', 'Let the dealer give the price']],
  'take-your-seat-online': [['Highlighted seat', 'Your turn'], ['Call 4', 'Match the 4-chip price']],
  'before-your-first-visit': [['Before leaving', 'Check the game and waiting list'], ['At the room', 'Follow the check-in instructions']],
  'join-a-live-table': [['The floor', 'Shows you your seat'], ['The dealer', 'Explains when to post your blind']],
  'optional-rules': [['The request', '“Run it twice?”'], ['Your response', 'Ask the dealer how the rule works']],
  'rehearse-first-session': [['Find', 'Your cards and the button'], ['Read', 'The amount to call']],
  'playing-patterns': [['Observation 1', 'Joins many pots'], ['Observation 2', 'Rarely raises']],
  'cash-games-and-tournaments': [['At 50 / 100 blinds', '2,000 chips = 20 big blinds'], ['At 100 / 200 blinds', '2,000 chips = 10 big blinds']],
  'review-the-decision': [['Turn decision', 'Call at a good price'], ['River result', 'The draw misses']],
  'know-when-to-pause': [['Notice', 'Wanting to win back the last pot'], ['Respond', 'Sit out before the next decision']],
  'prepare-and-reflect': [['Before play', 'Pick one habit to practice'], ['After play', 'Find one hand where you used it']],
  'hand-checklist': [['On the flop', 'Position, hand, price'], ['On the turn', 'Update all three before acting']],
};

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
  // Narrated card clips (public/academy/foundations) open on the page that
  // teaches them: the page holding the authored block that starts with `at`.
  for (const clip of section.clips || []) {
    const topic = topics.find(page => page.blocks.some(block => block.text.startsWith(clip.at)));
    if (topic && !topic.videoId) Object.assign(topic, { id: 'clip-' + clip.videoId, videoId: clip.videoId });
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
  const topic = topicForLessonId(lesson.id);
  const pages = topic === 'meet-the-cards' ? foundationPages.map(topic => ({
    kind: 'teaching', id: topic.id, title: topic.title, copy: topic.body,
    examples: topic.examples, videoId: topic.videoId,
  })) : [
    {
      kind: 'teaching', title: lesson.headline, copy: lesson.summary,
      ...(introIllustration(lesson.id) || { situation: topic && Object.hasOwn(tableSituations, topic) ? tableSituations[topic] : undefined }),
    },
    ...sections.flatMap(pagesForSection),
    ...(lesson.workedExample ? [{ kind: 'teaching', title: 'At the Table', copy: lesson.workedExample }] : []),
  ];
  const practice = lesson.transferExample;
  if (practice) pages.push({
    kind: 'practice', title: practice.prompt, question: practice,
    ...(practice.cards ? { cards: practice.cards } : {}),
  });
  if (lesson.quickCheck) pages.push({
    kind: 'check', title: lesson.quickCheck.prompt, question: lesson.quickCheck,
    ...(lesson.quickCheck.cards ? { cards: lesson.quickCheck.cards } : {}),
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
  for (const example of page.examples || []) {
    parts.push(example.label, example.cards.map(sayCard).join(', '), example.note);
  }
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
