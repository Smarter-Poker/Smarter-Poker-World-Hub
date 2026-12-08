import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { ACADEMY_LINGO, rankLingoResults } from '../src/content/academy/lingo.js';
import { BILINGUAL_LINGO_MAP, getBilingualLingo } from '../src/content/academy/lingoBilingual.js';
import { getTransferExample, orderedPracticeOptions } from '../src/content/academy/transferExamples.js';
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

test('all introductions are illustrated, all dealt cards are legal, and narration includes every group and quantity', () => {
  const catalog = lessons.map(buildLessonReaderPages);
  assert.equal(catalog.flat().length, 1135);
  for (const [opening, ...rest] of catalog) {
    assert.ok(opening.diagram || opening.situation || opening.cards || opening.chips);
    for (const page of [opening, ...rest]) {
      const narration = readerPageNarration(page);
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
  const kicker = catalog[8][0].cards;
  const result = resolveShowdown(kicker.hero, kicker.villain, kicker.board);
  assert.deepEqual([result.winner, result.playerA.categoryName, result.playerB.categoryName], ['A','One Pair','One Pair']);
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
  for (const name of tracks) {
    const spanish = marks(readFileSync(new URL(name, dir),'utf8'));
    const english = marks(readFileSync(new URL(name.replace('.es.vtt','.vtt'), dir),'utf8'));
    assert.ok(spanish.length, name);
    assert.ok(english.length, name);
    assert.ok(spanish.every(([start, end], i) => start < end && (!i || spanish[i-1][1] <= start)), name);
    assert.equal(spanish.at(-1)[1], english.at(-1)[1], name);
  }
});
