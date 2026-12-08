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
import { resolveShowdown } from '../src/lib/academy/showdownEvaluator.js';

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
  assert.equal(catalog.slice(1).flat().length, 1127);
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
        if (chip.count != null) assert.ok(narration.includes(chip.count + ' chips worth'));
      }
    }
  }
  const sixSeats = { tableHighlight: { seats: ['CO', 'BTN'], label: 'Six seats', note: 'The cutoff acts before the button.' } };
  assert.match(readerPageNarration(sixSeats), /Highlighted seats: cutoff and button/);
  const kicker = catalog[8][0].cards;
  const result = resolveShowdown(kicker.hero, kicker.villain, kicker.board);
  assert.deepEqual([result.winner, result.playerA.categoryName, result.playerB.categoryName], ['A','One Pair','One Pair']);
});

test('the opening demonstrations have real MP4 media and synchronized bilingual captions', () => {
  const pages = buildLessonReaderPages(ALL_LESSON_CONTENT['lesson-1-1-1']);
  const clips = [...new Set(pages.map(page => page.videoId).filter(Boolean))];
  assert.equal(clips.length, 14);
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
    assert.deepEqual(timings('.vtt'), timings('.es.vtt'), id);
  }
});

test('all three players activate authored Spanish cue times and every clip has valid matching tracks', () => {
  const paths = ['AcademyVideoLibrarySection','AcademyInlineVideoButton','AcademyWorkedExample'];
  for (const path of paths) {
    const player = read('src/components/training/academy/' + path + '.jsx');
    assert.match(player, /captionLang === 'es' \? staticEsVttUrl : enVttUrl/);
    assert.match(player, /track\.mode = 'showing'/);
    assert.doesNotMatch(player, /buildSpanishVttBlobUrl/);
  }
  const dir = new URL('../public/academy/clips/', import.meta.url);
  const tracks = readdirSync(dir).filter(name => name.endsWith('.es.vtt'));
  assert.equal(tracks.length, 52);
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
