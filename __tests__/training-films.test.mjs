import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import games from '../src/data/TRAINING_LIBRARY.js';
import { trainingFilm } from '../src/lib/training/trainingFilm.mjs';
import { trainingSampleLesson } from '../src/lib/training/trainingSampleLessons.mjs';
import { trainingSampleSpanish } from '../src/lib/training/trainingSampleSpanish.mjs';
import { relatedSpanish } from '../src/lib/training/trainingRelatedSpanish.mjs';
import { clipHasSpanishCaptions } from '../src/content/academy/englishOnlyClips.mjs';
import { mobileWarmup } from '../src/lib/training/mobileWarmup.mjs';

const films = JSON.parse(readFileSync(new URL('../src/lib/training/trainingFilms.json', import.meta.url)));
const clips = JSON.parse(readFileSync(new URL('../src/content/academy/lessonVideos.json', import.meta.url)));

test('every drill has distinct English and Spanish movies and a localized related clip', () => {
  const urls = new Set();
  const used = new Set();
  function check(id, lang) {
    const film = trainingFilm(films, id, lang);
    assert.ok(film?.seconds > 5, id);
    assert.match(film.src, /^https:\/\/kuklfnapbkmacvwxktbh\.supabase\.co\/storage\/v1\/object\/public\/academy-films\/training\/[a-f0-9]{64}\.mp4$/);
    assert.ok(!urls.has(film.src));
    urls.add(film.src);
  }
  for (const {id} of games) {
    check(id, 'en');
    check(id, 'es');
    const slug = trainingSampleLesson(id).clipSlug;
    if (!clipHasSpanishCaptions(slug)) used.add(slug);
  }
  assert.deepEqual(used, new Set(Object.keys(relatedSpanish)));
  for (const slug of used) {
    const localized = relatedSpanish[slug];
    assert.ok(localized.title && localized.transcript.every(line => line.trim()));
    assert.equal(localized.transcript.length, clips.find(clip => clip.slug === slug).transcript.length);
    check('related-' + slug, 'es');
  }
  assert.equal(urls.size, Object.keys(films).length);
});

test('a changed example or recording requires review of the paired film edition', () => {
  const script = games.map(({id, name}) => [id, name, ...[trainingSampleLesson(id), trainingSampleSpanish(id)]
    .map(({principle, facts, question, answer, choices, why}) => [principle, facts, question, answer, choices, why])]);
  const digest = createHash('sha256').update(JSON.stringify([script, relatedSpanish, films])).digest('hex');
  assert.equal(digest, '37dcc9f1161dd3653d1941e60800f79e2f40dbd6cf983c6c980f5d09a47676c6');
});

test('invalid media records cannot supply a foreign path or language', () => {
  assert.equal(trainingFilm(films, 'cash-002', 'fr'), null);
  for (const value of [null, ['../bad', 30], ['a'.repeat(64), 0], ['a'.repeat(64), Infinity]]) {
    assert.equal(trainingFilm({ 'game-es': value }, 'game', 'es'), null);
  }
});

test('home offers a spaced review and only uses accessible games', () => {
  const sessions = [{ id: 'past', game_id: 'cash-002', correct_count: 10, hands_played: 10, created_at: '2020-01-01T12:00:00Z' }];
  const review = mobileWarmup(games, sessions);
  assert.equal(review.game.id, 'cash-002');
  assert.equal(review.subtitle, 'Ready For Review');
  assert.notEqual(mobileWarmup(games.filter(g => g.id !== 'cash-002'), sessions).game.id, 'cash-002');
});
