import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { ACADEMY_LINGO, rankLingoResults } from '../src/content/academy/lingo.js';
import { BILINGUAL_LINGO_MAP, getBilingualLingo } from '../src/content/academy/lingoBilingual.js';
import { getTransferExample } from '../src/content/academy/transferExamples.js';
import { orderedPracticeOptions } from '../src/components/training/academy/practiceOrder.mjs';
import { buildLessonReaderPages, readerPageNarration } from '../src/components/training/academy/lessonReaderPages.mjs';
import { cardAccessibleName } from '../src/components/training/academy/cardAccessibleName.mjs';
import { resolveShowdown } from '../src/lib/academy/showdownEvaluator.js';
import { ENGLISH_ONLY_CLIP_SLUGS, foundationHasSpanishCaptions } from '../src/content/academy/englishOnlyClips.mjs';

const lessons = Object.values(ALL_LESSON_CONTENT);
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('the catalog, glossary search and Spanish definitions agree for every published term', () => {
  execFileSync(process.execPath, ['scripts/generate-academy-public-counts.mjs', '--check']);
  for (const term of ACADEMY_LINGO) {
    assert.equal(rankLingoResults(ACADEMY_LINGO, term.term)[0]?.slug, term.slug);
    for (const alias of term.aliases || []) {
      assert.ok(rankLingoResults(ACADEMY_LINGO, alias).slice(0, 6).some(hit => hit.slug === term.slug), alias);
    }
    const translation = getBilingualLingo(term.slug, 'es');
    assert.equal(translation.lang, 'es', term.slug);
    assert.ok(translation.shortDef.length > 24, term.slug);
    assert.ok(rankLingoResults(ACADEMY_LINGO, translation.label, BILINGUAL_LINGO_MAP)
      .slice(0, 6).some(result => result.slug === term.slug), term.slug);
  }
  assert.equal(rankLingoResults(ACADEMY_LINGO, 'flop')[0].slug, 'flop');
});

test('every practice order preserves original grader IDs and varies beyond alternating answers', () => {
  const positions = lessons.map(lesson => {
    const q = getTransferExample(lesson.id);
    const display = orderedPracticeOptions(lesson.id, q);
    assert.deepEqual(display, orderedPracticeOptions(lesson.id, q));
    assert.deepEqual(display.map(({id, label}) => q.options[id] === label), [true, true]);
    return display.findIndex(({id}) => id === q.answerIndex);
  });
  assert.ok(positions.filter(x => x === 1).length >= 35 && positions.filter(x => x === 1).length <= 65);
  const alternation = positions.filter((value, index) => value === index % 2).length;
  assert.ok(alternation >= 35 && alternation <= 65);
});

test('all one hundred transfer questions have different worked retries in both practice surfaces', () => {
  const retries = new Set();
  for (const lesson of lessons) {
    const question = getTransferExample(lesson.id);
    assert.ok(question.retryExample.length > 55, lesson.id);
    assert.ok(![question.prompt, question.explanation, lesson.workedExample].includes(question.retryExample), lesson.id);
    assert.ok(!retries.has(question.retryExample), lesson.id);
    retries.add(question.retryExample);
    const practice = buildLessonReaderPages(lesson).find(page => page.kind === 'practice');
    assert.equal(practice.question.retryExample, question.retryExample);
  }
  assert.equal(retries.size, 100);
  assert.match(getTransferExample('lesson-1-1-5').retryExample, /bets 9/);
  assert.match(getTransferExample('lesson-1-2-3').retryExample, /four nines and ace/);
  assert.match(getTransferExample('lesson-4-4-5').retryExample, /30%/);
  for (const name of ['LessonCanvas', 'AcademyTransferCheck']) {
    assert.match(read('src/components/training/academy/' + name + '.jsx'), /\.retryExample/);
  }
  assert.match(read('src/components/training/academy/AcademyBeginnerPractice.jsx'), /orderedPracticeOptions\(lessonId \+ ':' \+ roundIndex, round\)/);
});

test('all introductions are illustrated, all dealt cards are legal, and narration includes every group and quantity', () => {
  const catalog = lessons.map(buildLessonReaderPages);
  // Pinned page count; recomputed whenever lesson content deliberately changes (2026-12-09: lesson 1 slimmed, range shorthand and age rule added;
  // wave 3 style sweep of Phase 3 prose re-split five lessons' pages, net one fewer).
  assert.equal(catalog.slice(1).flat().length, 1132);
  for (const [opening, ...rest] of catalog) {
    assert.ok(opening.examples?.length || opening.situation || opening.cards || opening.chips || opening.tableHighlight || opening.mathBox);
    for (const page of [opening, ...rest]) {
      const narration = readerPageNarration(page);
      for (const example of page.examples || []) {
        assert.equal(new Set(example.cards).size, example.cards.length, example.label);
        assert.ok(example.cards.every(code => /^[2-9TJQKA][cdhs]$/.test(code)), example.label);
        assert.ok(example.highlight.every(index => Number.isInteger(index) && index >= 0 && index < example.cards.length), example.label);
        assert.ok(narration.includes(example.label), example.label);
      }
      if (page.tableHighlight?.label) assert.ok(narration.includes(page.tableHighlight.label));
      if (page.tableHighlight?.note) assert.ok(narration.includes(page.tableHighlight.note));
      const cards = Array.isArray(page.cards) ? page.cards : [
        ...(page.cards?.hero || []), ...(page.cards?.board || []), ...(page.cards?.villain || []),
      ];
      assert.equal(cards.length, new Set(cards).size, page.title);
      for (const code of cards) assert.match(code, /^(?:[2-9TJQKA]|10)[cdhs]$/);
      for (const [key, label] of [['hero','Your cards'],['board','Shared cards'],['villain','Opponent’s cards']]) {
        if (page.cards?.[key]?.length) assert.ok(narration.includes(label));
      }
      if (page.cards?.caption) assert.ok(narration.includes(page.cards.caption));
      for (const chip of page.chips || []) {
        assert.ok(narration.includes(String(chip.denomination)));
        if (chip.count != null) assert.ok(narration.includes(chip.count + (chip.count === 1 ? ' chip worth' : ' chips worth')));
      }
    }
  }
  const sixSeats = { tableHighlight: { seats: ['CO', 'BTN'], label: 'Six seats', note: 'The cutoff acts before the button.' } };
  assert.match(readerPageNarration(sixSeats), /Highlighted seats: cutoff and button/);
  const kicker = catalog[8][0].cards;
  const result = resolveShowdown(kicker.hero, kicker.villain, kicker.board);
  assert.deepEqual([result.winner, result.playerA.categoryName, result.playerB.categoryName], ['A','One Pair','One Pair']);
});

// The 14 narrated card clips: six open lesson 1 (cards, deal, best five and the
// pair preview); the eight hand-ranking clips open on the course 1.2 pages that
// teach those hands.
const CARD_CLIP_LESSONS = ['lesson-1-1-1', 'lesson-1-2-1', 'lesson-1-2-2', 'lesson-1-2-3', 'lesson-1-2-4', 'lesson-1-2-5'];
const cardClipPages = () => CARD_CLIP_LESSONS.flatMap(id =>
  buildLessonReaderPages(ALL_LESSON_CONTENT[id]).filter(page => page.videoId).map(page => ({ lessonId: id, page })));

test('the opening demonstrations have real MP4 media and synchronized bilingual captions', () => {
  const clips = [...new Set(cardClipPages().map(({ page }) => page.videoId))];
  assert.equal(clips.length, 14);
  const onDisk = readdirSync(new URL('../public/academy/foundations/', import.meta.url))
    .filter(name => name.endsWith('.mp4')).map(name => name.slice(0, -4));
  assert.deepEqual([...onDisk].sort(), [...clips].sort(), 'every narrated card clip is wired to a reader page');
  for (const id of clips) {
    const base = '../public/academy/foundations/' + id;
    const mp4 = readFileSync(new URL(base + '.mp4', import.meta.url));
    assert.equal(mp4.toString('ascii', 4, 8), 'ftyp', id);
    const timings = suffix => {
      const track = readFileSync(new URL(base + suffix, import.meta.url), 'utf8');
      assert.match(track, /^WEBVTT/);
      const cues = [...track.matchAll(/^(\d{2}:\d{2}:\d{2}\.\d{3}) --> (\d{2}:\d{2}:\d{2}\.\d{3})\r?\n([^\r\n]+)/gm)];
      assert.ok(cues.length && cues.every(([, start, end, line], i) =>
        line.trim() && start < end && (i === 0 || cues[i - 1][2] <= start)), id);
      return cues.map(cue => cue.slice(1, 3));
    };
    timings('.vtt');
    // A card clip re-made English-only (englishOnlyClips.mjs) has no Spanish track to fall out of sync.
    if (!foundationHasSpanishCaptions(id)) {
      assert.ok(!onDisk.includes(id) || !readdirSync(new URL('../public/academy/foundations/', import.meta.url)).includes(id + '.es.vtt'), `${id} has no out-of-date Spanish track`);
      continue;
    }
    assert.deepEqual(timings('.vtt'), timings('.es.vtt'), id);
  }
});

test('all three players activate authored Spanish cue times and every clip has valid matching tracks', () => {
  const paths = ['AcademyVideoLibrarySection','AcademyInlineVideoButton'];
  for (const path of paths) {
    const player = read('src/components/training/academy/' + path + '.jsx');
    assert.match(player, /captionLang === 'es' \? staticEsVttUrl : enVttUrl/);
    assert.match(player, /track\.mode = 'showing'/);
    assert.doesNotMatch(player, /buildSpanishVttBlobUrl/);
  }
  // The worked example plays through the shared lesson player: the authored
  // track for the course language, shown when captions are on.
  const worked = read('src/components/training/academy/AcademyWorkedExample.jsx');
  assert.match(worked, /es: getClipAssetUrl\(clip\.slug, 'es\.vtt'\)/);
  const shared = read('src/components/training/academy/AcademyLessonVideoPlayer.jsx');
  assert.match(shared, /captionRetryTrack\(safe, lang, captionAttempt\)/);
  assert.match(shared, /textTrack\.mode = captionsOn \? 'showing' : 'hidden'/);
  assert.match(shared, /element\.track\.mode = captionsOnRef\.current \? 'showing' : 'hidden'/);
  assert.doesNotMatch(shared + worked, /buildSpanishVttBlobUrl/);
  const dir = new URL('../public/academy/clips/', import.meta.url);
  const tracks = readdirSync(dir).filter(name => name.endsWith('.es.vtt'));
  // 54 clips, less the 42 whose words changed when they were re-made in-house (englishOnlyClips.mjs).
  assert.equal(tracks.length, 54 - ENGLISH_ONLY_CLIP_SLUGS.length);
  assert.equal(tracks.length, 12);
  for (const slug of ENGLISH_ONLY_CLIP_SLUGS) assert.ok(!tracks.includes(slug + '.es.vtt'), `${slug} has no out-of-date Spanish track`);
  const marks = source => [...source.matchAll(/^(\d\d:\d\d:\d\d\.\d{3}) --> (\d\d:\d\d:\d\d\.\d{3})$/gm)].map(m => m.slice(1,3));
  const transcripts = JSON.parse(read('src/content/academy/videoCaptionsEs.json'));
  for (const name of tracks) {
    const subtitleFile = readFileSync(new URL(name, dir), 'utf8');
    const spokenLines = subtitleFile.trim().split(/\r?\n\s*\r?\n/).slice(1).map(block =>
      block.split(/\r?\n/).slice(1).join(' ').trim());
    assert.deepEqual(spokenLines, transcripts[name.replace('.es.vtt', '')].transcriptEs, name);
    const text = spokenLines.join(' ');
    assert.equal((text.match(/¿/g) || []).length, (text.match(/\?/g) || []).length, name);
    assert.doesNotMatch(text, /\b(?:boton|pequena|posicion|accion|despues|ensenanza|proximos|treboles)\b/i, name);
    assert.doesNotMatch(text, /Smarter\.Póker|Póker Near Me/i, name);
    const spanish = marks(readFileSync(new URL(name, dir),'utf8'));
    const english = marks(readFileSync(new URL(name.replace('.es.vtt','.vtt'), dir),'utf8'));
    assert.ok(spanish.length, name);
    assert.ok(english.length, name);
    assert.ok(spanish.every(([start, end], i) => start < end && (!i || spanish[i-1][1] <= start)), name);
    assert.equal(spanish.at(-1)[1], english.at(-1)[1], name);
  }
});

test('lesson 1 teaches only the deck, the deal and the best five, and course 1.2 owns every hand ranking', () => {
  const lesson = ALL_LESSON_CONTENT['lesson-1-1-1'];
  const pages = buildLessonReaderPages(lesson);
  assert.ok(pages.length >= 6 && pages.length <= 9, `lesson 1 has ${pages.length} reader pages`);
  assert.ok(lesson.durationMin >= 4 && lesson.durationMin <= 7, `lesson 1 lasts ${lesson.durationMin} minutes`);
  const lessonOne = pages.map(page => [page.title, page.copy, ...(page.examples || []).map(example => example.note)].join(' ')).join(' ').toLowerCase();
  for (const later of ['two pair', 'three of a kind', 'straight', 'flush', 'full house', 'four of a kind', 'quads', 'royal', ' set ', 'trips', 'kicker']) {
    assert.ok(!lessonOne.includes(later) || (later === 'flush' && /five cards of one suit/.test(lessonOne)), `lesson 1 must leave ${later.trim()} to course 1.2`);
  }
  for (const needed of ['52 cards', '13 ranks', 'ten is written as t', 'lowest card', 'no suit ranks above another', 'two private cards', 'five shared cards', 'five-card', 'pair', 'course 1.2']) {
    assert.ok(lessonOne.includes(needed), `lesson 1 must still teach: ${needed}`);
  }
  const check = lesson.quickCheck;
  assert.ok(check.options[check.answerIndex] && check.cards.hero.length === 2 && check.cards.board.length === 5);
  const courseTwo = ['lesson-1-2-1', 'lesson-1-2-2', 'lesson-1-2-3', 'lesson-1-2-4', 'lesson-1-2-5']
    .map(id => JSON.stringify(ALL_LESSON_CONTENT[id].sections)).join(' ').toLowerCase();
  for (const hand of ['high card', 'one pair', 'two pair', 'three of a kind', 'set', 'trips', 'straight', 'flush', 'full house',
    'four of a kind', 'straight flush', 'royal flush', 'wheel', 'playing the board', 'match the suit symbol', 'traditional deck', 'rank of the three first']) {
    assert.ok(courseTwo.includes(hand), `course 1.2 must teach ${hand}`);
  }
  const placed = cardClipPages().filter(({ lessonId }) => lessonId !== 'lesson-1-1-1');
  assert.deepEqual(placed.map(({ page }) => page.videoId).sort(),
    ['flush', 'full-house', 'high-card', 'quads', 'straight', 'straight-flush', 'three-kind', 'two-pair']);
  const labels = { 'high-card': 'high card', 'two-pair': 'two pair', 'three-kind': 'pocket pair', straight: 'straight:',
    flush: 'flush:', 'full-house': 'full house:', quads: 'four of a kind', 'straight-flush': 'straight flush:' };
  for (const { page } of placed) {
    assert.ok(page.blocks.some(block => block.text.toLowerCase().includes(labels[page.videoId])), `${page.videoId} opens on the page that teaches it`);
  }
  for (const id of CARD_CLIP_LESSONS.slice(1)) for (const section of ALL_LESSON_CONTENT[id].sections) for (const clip of section.clips || []) {
    assert.ok(buildLessonReaderPages(ALL_LESSON_CONTENT[id]).some(page => page.videoId === clip.videoId), `${id}: clip ${clip.videoId} lost its page`);
  }
});

// Hardening for the Academy audit (Dec 2026): the page text the voice reads,
// and the compact activity card index that keeps the lesson page in budget.
test('page narration reads card names in the course language, once per heading, with no doubled stops', async () => {
  for (const lesson of lessons) {
    for (const page of buildLessonReaderPages(lesson)) {
      const en = readerPageNarration(page, 'en');
      const es = readerPageNarration(page, 'es');
      for (const text of [en, es]) assert.doesNotMatch(text, /\.\s*\./, `${lesson.id}: doubled stop in "${text.slice(0, 80)}"`);
      const example = (page.examples || []).find(item => item.cards?.length);
      if (example) {
        assert.ok(en.includes(cardAccessibleName(example.cards[0])), `${lesson.id}: English card names`);
        assert.ok(es.includes(cardAccessibleName(example.cards[0], undefined, 'es')), `${lesson.id}: Spanish card names in Spanish narration`);
      }
      const heading = String(page.topicHeading || page.title || '').replace(/\s+·\s+\d+\s+(?:Of|De)\s+\d+$/i, '').trim();
      const core = heading.split(/[(:]/)[0].trim();
      if (core.length > 3) {
        const occurrences = en.toLowerCase().split(core.toLowerCase()).length - 1;
        assert.ok(!en.toLowerCase().startsWith(core.toLowerCase() + '. ' + core.toLowerCase()), `${lesson.id}: heading read twice (${occurrences})`);
      }
      assert.doesNotMatch(en, /·\s*\d+\s+Of\s+\d+/, `${lesson.id}: page counter read aloud`);
    }
  }
});

test('the authored activity index stores each lesson\'s cards as one sorted string of valid codes', async () => {
  const { AUTHORED_ACTIVITY_INDEX } = await import('../src/content/academy/activities/authoredActivityCards.mjs');
  const entries = Object.entries(AUTHORED_ACTIVITY_INDEX);
  assert.ok(entries.length >= 100, 'every Course 1 and Course 2 lesson is indexed');
  for (const [key, entry] of entries) {
    assert.equal(typeof entry.cards, 'string', `${key}: cards must be one string, not an array`);
    assert.match(entry.cards, /^(?:[2-9TJQKA][cdhs])*$/, `${key}: invalid card code`);
    const codes = entry.cards.match(/../g) || [];
    assert.deepEqual(codes, [...new Set(codes)].sort(), `${key}: cards must be unique and sorted`);
  }
});

test('the first deal builds the board in order and a pair beats high card', () => {
  const pages = buildLessonReaderPages(ALL_LESSON_CONTENT['lesson-1-1-1']);
  const deal = pages.find(page => page.id === 'deal');
  const [, flop, turn, river] = deal.examples;
  assert.deepEqual([flop.cards.length, turn.cards.length, river.cards.length], [3, 4, 5]);
  assert.deepEqual(turn.cards.slice(0, 3), flop.cards);
  assert.deepEqual(river.cards.slice(0, 4), turn.cards);
  assert.match(deal.copy, /flop brings three board cards/i);
  assert.match(pages.find(page => page.id === 'hand-ladder').copy, /one pair beats high card/i);
  for (const path of ['cardFoundations.mjs', 'phases/phase1.js', 'activities/authored-phase-1.mjs', 'es/readerExtras.es.mjs', 'es/lessons.phase1.es.mjs']) {
    assert.doesNotMatch(read('src/content/academy/' + path), /beats (a|every) hand with no pair|le gana a (una|toda) mano sin par|five cards on the flop/i);
  }
});

test('every opening film has a unique scene and follows the current recording cue for cue', async () => {
  const { buildNarrationCatalog } = await import('../scripts/academy-voice/exportNarrationManifest.mjs');
  const { renderedSentences } = await import('../src/lib/academy/readAlong.mjs');
  const { parseVtt, safeAcademyMediaUrl } = await import('../src/lib/academy/lessonVideoPlayer.mjs');
  const scenes = JSON.parse(read('src/content/academy/openerScenes.json'));
  const timings = JSON.parse(read('scripts/academy-voice/voiceTimings.json'));
  const openings = (await buildNarrationCatalog()).filter(row => row.lang === 'en' && row.pageIndex === 0);
  assert.equal(openings.length, 120);
  assert.equal(new Set(Object.values(scenes)).size, openings.length);
  for (const {key, hash, text} of openings) {
    const url = '/academy/openers/' + key;
    assert.ok(safeAcademyMediaUrl(url + '.mp4'), key);
    const bytes = readFileSync(new URL('../public' + url + '.mp4', import.meta.url));
    assert.ok(bytes.includes('avc1') && bytes.includes('mp4a') && bytes.indexOf('moov') < bytes.indexOf('mdat'), key);
    const cues = parseVtt(read('public' + url + '.vtt'));
    assert.deepEqual(cues.map(cue => cue.text), renderedSentences(text).map(s => s.text), key);
    assert.deepEqual(cues.map(cue => [Math.round(cue.start * 1000), Math.round(cue.end * 1000)]), timings[hash], key);
    assert.ok(readFileSync(new URL('../public/images/smarterdesign/headers/' + scenes[key] + '-scene.webp', import.meta.url)).length > 1000, key);
  }
});

test('the glossary separates odds from required equity and distinguishes an opening bet from a call', async () => {
  const { getLingoBySlug } = await import('../src/content/academy/lingo.js');
  const odds = getLingoBySlug('pot-odds');
  assert.match(odds.example, /3 to 1.*25%/);
  assert.match(getLingoBySlug('equity').example, /split equally.*45%/);
  assert.match(getLingoBySlug('one-chip-rule').shortDef, /facing a bet or blind/);
  assert.match(BILINGUAL_LINGO_MAP['one-chip-rule'].es.shortDef, /ante una apuesta o ciega/);
  assert.match(BILINGUAL_LINGO_MAP['one-chip-rule'].pt.shortDef, /diante de uma aposta ou blind/);
});
