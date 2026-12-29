import { createRequire } from 'node:module';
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

const lobby = new URL('../src/components/training/lobby/', import.meta.url);
const answers = JSON.parse(readFileSync(new URL('TrainingFilmAnswers.json', lobby)));

test('the answer timeline matches every localized drill recording, never a related clip', () => {
  // For these SHA-verified masters, scripts/training-films/film.py renders a
  // 900 px rail over 1.8 s. Recover each answer boundary as the median of
  // frame / 24 + remainingPixels / 500 at (90,786), across 39+ countdown frames.
  assert.equal(createHash('sha256').update(JSON.stringify(answers)).digest('hex'),
    'a6ac20818fa71ea7f8756c65c0f5334ae100b28dc5c97478a80f1c25a8071671');
  assert.equal(Object.keys(answers).length, games.length * 2);
  for (const [id, [hash, seconds]] of Object.entries(films)) {
    if (id.startsWith('related-')) assert.equal(answers[hash], undefined);
    else assert.ok(answers[hash] > 1.8 && answers[hash] < seconds - 1, id);
  }
});

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const { outputText } = ts.transpileModule(readFileSync(new URL('TrainingFilm.jsx', lobby), 'utf8'), {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022, esModuleInterop: true },
});
const compiled = {};
new Function('require', 'exports', outputText)(name => {
  if (name.endsWith('.css')) return {};
  if (name.endsWith('trainingFilm.mjs')) return { trainingFilm };
  if (name.endsWith('trainingFilms.json')) return films;
  if (name.endsWith('TrainingFilmAnswers.json')) return answers;
  return require(name);
}, compiled);

function mountFilm(id, lang, sample) {
  const events = [];
  const node = {
    readyState: 4, currentTime: 0, duration: trainingFilm(films, id, lang).seconds,
    play: async () => { events.push('play'); },
    pause: () => events.push('pause'),
  };
  const props = { id, lang, sample, active: id, transcript: ['Spoken text'],
    onEnded: () => events.push('ended'), onAnswer: value => events.push(value) };
  let view;
  act(() => {
    view = create(React.createElement(compiled.default, props), {
      createNodeMock: element => element.type === 'video' ? node : null,
    });
  });
  const fire = (name, time) => act(() => {
    if (time !== undefined) node.currentTime = time;
    view.root.findByType('video').props[name]({ currentTarget: node });
  });
  const click = label => act(() => {
    view.root.findAllByType('button').find(button => button.children[0] === label).props.onClick();
  });
  return { events, node, view, fire, click };
}

for (const lang of ['en', 'es']) {
  test(lang + ' video pauses during the question, resumes on answer and rearms on replay', () => {
    const es = lang === 'es';
    const sample = es ? trainingSampleSpanish('cash-003') : trainingSampleLesson('cash-003');
    const { view, fire, events, node, click } = mountFilm('cash-003', lang, sample);
    const boundary = answers[films['cash-003-' + lang][0]];
    fire('onTimeUpdate', boundary - 1.5);
    assert.deepEqual(events, []);
    fire('onTimeUpdate', boundary - 1);
    fire('onTimeUpdate', boundary - 0.9);
    assert.deepEqual(events, ['pause']);
    assert.equal(view.root.findByProps({role: 'group'}).props['aria-label'], sample.question);
    click(sample.answer);
    fire('onTimeUpdate', boundary + 1);
    assert.deepEqual(events, ['pause', sample.answer, 'play']);
    assert.equal(view.root.findAllByProps({role: 'group'}).length, 0);
    click(es ? 'Repetir video' : 'Replay Video');
    assert.equal(node.currentTime, 0);
    fire('onSeeked', boundary + 2);
    assert.ok(node.currentTime < boundary);
    const wrong = sample.choices.find(value => value !== sample.answer);
    click(wrong);
    assert.deepEqual(events.slice(3), ['play', 'pause', wrong, 'play']);
    assert.ok(view.root.findByProps({role: 'status'}).children.join('').includes(sample.answer));
    act(() => view.unmount());
  });
}

test('network recovery retains position, slow playback and the transcript without awarding completion', () => {
  const { view, fire, events, node, click } = mountFilm('cash-003', 'en', trainingSampleLesson('cash-003'));
  fire('onTimeUpdate', 3);
  click('Slow 0.75×');
  assert.equal(node.playbackRate, 0.75);
  fire('onStalled');
  assert.equal(view.root.findAllByProps({role: 'alert'}).length, 1);
  fire('onPlaying');
  assert.equal(view.root.findAllByProps({role: 'alert'}).length, 0);
  fire('onError');
  assert.equal(view.root.findAllByType('video').length, 0);
  assert.equal(view.root.findAllByType('summary').at(-1).children[0], 'Transcript');
  node.playbackRate = 1;
  node.currentTime = 0;
  click('Retry Video');
  fire('onLoadedMetadata');
  assert.equal(node.currentTime, 3);
  assert.equal(node.playbackRate, 0.75);
  click('Slow 0.75×');
  assert.equal(node.playbackRate, 1);
  assert.deepEqual(events, []);
  act(() => view.unmount());
});

test('supplementary Spanish films stay linear and report only native completion', () => {
  const id = 'related-' + Object.keys(relatedSpanish)[0];
  const { view, fire, events, node } = mountFilm(id, 'es');
  fire('onTimeUpdate', node.duration - 1);
  assert.deepEqual(events, []);
  fire('onEnded');
  assert.deepEqual(events, ['ended']);
  act(() => view.unmount());
});
