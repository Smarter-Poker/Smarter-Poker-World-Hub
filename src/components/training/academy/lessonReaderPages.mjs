import { foundationPages } from '../../../content/academy/cardFoundations.mjs';
import { introIllustration } from '../../../content/academy/readerIntroIllustrations.mjs';
import { topicForLessonId } from '../../../content/academy/lessonRegistry.mjs';
import { cardAccessibleName } from './cardAccessibleName.mjs';
import { overlayStrings } from '../../../content/academy/es/overlay.mjs';
import { academyUi } from '../../../content/academy/es/readerUi.mjs';
import { course2DemoForLesson, course2DemoMedia } from '../../../content/academy/course2/course2Demos.mjs';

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

const PAGE_TEXT_LIMIT = 280;

function sectionBlocks(section) {
  return [
    ...(section.paragraphs || []).map(value => ({ type: 'paragraph', text: value })),
    ...(section.bullets || []).map(value => ({ type: 'bullet', text: value })),
  ];
}

// How many authored blocks each page of a section holds. Measured on the
// English text, which is the reader authority on the server
// (readerCheckpoint.server.mjs): a translated lesson reuses this layout so it
// has the same pages, and the same question pages, in the same order.
export function sectionPageLayout(section) {
  const layout = [];
  let size = 0;
  for (const block of sectionBlocks(section)) {
    // Preserve authored paragraphs and individual list items. Combine adjacent
    // small passages while keeping each phone screen readable.
    if (!layout.length || size + block.text.length > PAGE_TEXT_LIMIT || layout.at(-1) >= 3) {
      layout.push(0);
      size = 0;
    }
    layout[layout.length - 1] += 1;
    size += block.text.length;
  }
  return layout;
}

export function lessonReaderLayout(lesson) {
  return (lesson?.sections || []).map(sectionPageLayout);
}

function usableLayout(layout, blockCount) {
  return Array.isArray(layout) && layout.every(n => Number.isInteger(n) && n > 0) &&
    layout.reduce((sum, n) => sum + n, 0) === blockCount;
}

// `section` is the authored section's position: the same in every language,
// so page activities (teachingPageActivities.mjs) can tell sections apart
// without comparing translated headings.
function pagesForSection(section, layout, ui, sectionIndex) {
  const text = sectionBlocks(section);
  const counts = usableLayout(layout, text.length) ? layout : sectionPageLayout(section);
  const topics = [];
  let next = 0;
  for (const count of counts) {
    topics.push({ kind: 'teaching', section: sectionIndex, title: section.heading, blocks: text.slice(next, next + count) });
    next += count;
  }
  const visuals = illustrations(section);
  for (const [index, visual] of visuals.entries()) {
    if (!topics[index]) topics.push({ kind: 'teaching', section: sectionIndex, title: section.heading, blocks: [] });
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
      topic.topicHeading = opening || ui.pageOf(section.heading, index + 1, topics.length);
    }
  }
  return topics;
}

// The opening page illustration, with the Spanish reader extras applied when
// the lesson carries them (es/readerExtras.es.mjs). Cards and seats stay.
function openingIllustration(lesson, topic) {
  const base = introIllustration(lesson.id) ||
    { situation: topic && Object.hasOwn(tableSituations, topic) ? tableSituations[topic] : undefined };
  const extras = lesson.reader;
  if (!extras) return base;
  const out = { ...base };
  if (out.cards && typeof extras.introCaption === 'string' && extras.introCaption.trim()) {
    out.cards = { ...out.cards, caption: extras.introCaption };
  }
  if (out.situation && Array.isArray(extras.situation)) out.situation = overlayStrings(out.situation, extras.situation);
  if (out.tableHighlight && extras.introTableHighlight) {
    out.tableHighlight = overlayStrings(out.tableHighlight, extras.introTableHighlight, 'tableHighlight');
  }
  return out;
}

// A Course 2 demonstration opens on the first page of the section it shows
// (course2Demos.mjs). It adds a player to that page; the page count, order
// and questions stay exactly as the server checkpoint counts them.
function withSectionDemo(lessonId, sectionIndex, topics) {
  const demo = course2DemoForLesson(lessonId);
  if (demo && demo.section === sectionIndex && topics[0] && !topics[0].video && !topics[0].videoId) {
    topics[0].video = course2DemoMedia(demo);
  }
  return topics;
}

export function buildLessonReaderPages(lesson) {
  if (!lesson) return [];
  const sections = lesson.sections || [];
  const topic = topicForLessonId(lesson.id);
  const ui = academyUi(lesson.lang);
  const foundations = lesson.reader?.foundationPages
    ? overlayStrings(foundationPages, lesson.reader.foundationPages) : foundationPages;
  const pages = topic === 'meet-the-cards' ? foundations.map((topic, index) => ({
    kind: 'teaching', section: index, id: topic.id, title: topic.title, copy: topic.body,
    examples: topic.examples, videoId: topic.videoId,
  })) : [
    {
      kind: 'teaching', section: -1, title: lesson.headline, copy: lesson.summary,
      ...openingIllustration(lesson, topic),
    },
    ...sections.flatMap((section, index) => withSectionDemo(lesson.id, index,
      pagesForSection(section, lesson.readerLayout?.[index], ui, index))),
    ...(lesson.workedExample ? [{ kind: 'teaching', section: sections.length, title: ui.atTheTable, copy: lesson.workedExample }] : []),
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

// The heading a page is read under, without its "· 2 Of 4" page counter.
function spokenHeading(page) {
  return String(page.topicHeading || page.title || '').replace(/\s+·\s+\d+\s+(?:Of|De)\s+\d+$/i, '').trim();
}

// A heading is not read when the page's first sentence already starts with
// it ("Dealer button (BTN). Dealer button (BTN): marks the dealer seat").
function headingRepeats(heading, next) {
  const fold = value => String(value || '').toLowerCase().replace(/[^a-z0-9áéíóúñü]+/g, ' ').trim();
  const core = fold(heading.split(/[(:]/)[0]);
  return Boolean(core) && fold(next).startsWith(core);
}

export function readerPageNarration(page, lang = 'en') {
  const ui = academyUi(lang);
  const sayCard = code => cardAccessibleName(code, undefined, lang === 'es' ? 'es' : 'en');
  const heading = spokenHeading(page);
  const body = [page.copy, ...(page.blocks || []).map(block => block.text)];
  const parts = [headingRepeats(heading, body.find(Boolean)) ? '' : heading, ...body];
  for (const example of page.examples || []) {
    parts.push(example.label, example.cards.map(sayCard).join(', '), example.note);
  }
  const groups = Array.isArray(page.cards) ? [[ui.cardsShown, page.cards]]
    : [[ui.yourCards, page.cards?.hero], [ui.sharedCards, page.cards?.board], [ui.opponentCards, page.cards?.villain]];
  for (const [label, cards] of groups) {
    if (cards?.length) parts.push(label + ': ' + cards.map(sayCard).join(', '));
  }
  if (page.cards?.caption) parts.push(page.cards.caption);
  for (const chip of page.chips || []) {
    parts.push([chip.label, chip.count == null ? ui.chipDenomination(chip.denomination) : ui.chipCount(chip.count, chip.denomination)].filter(Boolean).join(', '));
  }
  if (page.situation) parts.push(...page.situation.flat());
  if (page.tableHighlight) {
    const { label, active, seats, note } = page.tableHighlight;
    const highlighted = (active || seats || []).map(seat => ui.seatNames[seat] || seat);
    parts.push(label, highlighted.length ? ui.highlightedSeats + highlighted.join(lang === 'es' ? ' y ' : ' and ') : '', note);
  }
  if (page.mathBox) parts.push(page.mathBox.formula, page.mathBox.inputs, page.mathBox.result, page.mathBox.ruleOf4And2);
  if (page.question) parts.push(...page.question.options);
  // Join with a full stop only where a part does not already end a sentence,
  // so the voice never reads "first.. Next".
  return parts.map(part => String(part ?? '').trim()).filter(Boolean)
    .reduce((text, part) => (text ? text + (/[.!?:;]$/.test(text) ? ' ' : '. ') : '') + part, '');
}

/**
 * The written pieces the reader narrates, in order: the open page while the
 * lesson is being worked through, every teaching page and the closing myth,
 * trap and habit once it is complete. LessonCanvas speaks these and the
 * narration recorder (scripts/academy-video/exportReaderNarration.mjs)
 * records exactly these, so a recording always matches what the reader says.
 */
export function readerSpeechSegments(lesson, pages, { completed = false, page = null, lang = 'en' } = {}) {
  if (!completed) return page ? [readerPageNarration(page, lang)] : [];
  const ui = academyUi(lang);
  const segments = (pages || []).filter(topic => topic.kind === 'teaching').map(topic => readerPageNarration(topic, lang));
  if (lesson?.mythBuster) segments.push(ui.mythSpeech(lesson.mythBuster.myth, lesson.mythBuster.truth));
  if (lesson?.beginnerTrap) segments.push(ui.trapSpeech(lesson.beginnerTrap));
  if (lesson?.proTip) segments.push(ui.habitSpeech(lesson.proTip));
  return segments.filter(Boolean);
}
