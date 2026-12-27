import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { createSpanishLoader, lessonForCourseLang } from '../src/content/academy/es/loadSpanish.mjs';
import { authoredKeyFor } from '../src/content/academy/activities/authoredKey.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { filmPlan, face } from '../src/components/training/academy/filmPlan.mjs';
import { voiceManifestUrl, pageVoiceUrl, pageVoiceTimings } from '../src/lib/academy/lessonVoice.mjs';

test('every reader page has matching film beats, legal artwork and a recorded soundtrack', async () => {
  const loader = createSpanishLoader();
  const topics = {};
  for (let i=1;i<=5;i++) Object.assign(topics,await loader.lessonsForPhase('phase-'+i));
  const first = Object.values(ALL_LESSON_CONTENT);
  const lessons = [...first,...first.map(l => lessonForCourseLang(l,'es',topics)),...Object.values(COURSE2_LESSON_CONTENT)];
  const scenes = JSON.parse(readFileSync('src/content/academy/openerScenes.json','utf8'));
  const cache = new Map();
  let pages = 0;
  for (const lesson of lessons) {
    const id = lesson.id;
    const lang = lesson.lang === 'es' ? 'es' : 'en';
    const path = 'public'+voiceManifestUrl(id);
    if (!cache.has(path)) cache.set(path,JSON.parse(readFileSync(path,'utf8')));
    const manifest = cache.get(path);
    assert.ok(scenes[authoredKeyFor(id)],id);
    buildLessonReaderPages(lesson).forEach((page,i) => {
      const url = pageVoiceUrl(manifest,id,i,lang);
      const timings = pageVoiceTimings(manifest,id,i,lang);
      const duration = timings ? timings.at(-1)[1]/1000+.25 : 24;
      const { beats } = filmPlan(page,lang,url,duration,timings);
      assert.ok(beats.length);
      for (const [j,b] of beats.entries()) {
        assert.ok(b.text && b.start >= 0 && b.start < duration && (!j || b.start>beats[j-1].start));
        assert.equal(new Set(b.cards).size,b.cards.length);
        for (const code of b.cards) assert.match(face(code),/4color\/(hearts|diamonds|spades|clubs)_(10|[2-9ajkq])\.webp$/);
      }
      pages++;
    });
  }
  assert.equal(pages,2497);
});

test('the deal matches each spoken street in both languages and starts with two private cards', async () => {
  const original = Object.values(ALL_LESSON_CONTENT).find(l => l.id === 'lesson-1-1-1');
  const topics = await createSpanishLoader().lessonsForPhase('phase-1');
  const manifest = JSON.parse(readFileSync('public'+voiceManifestUrl(original.id),'utf8'));
  for (const lang of ['en','es']) {
    const lesson = lang === 'en' ? original : lessonForCourseLang(original,lang,topics);
    const pages = buildLessonReaderPages(lesson);
    const i = pages.findIndex(p=>p.id==='deal');
    const page = pages[i];
    const url = pageVoiceUrl(manifest,lesson.id,i,lang);
    const {beats} = filmPlan(page,lang,url,50,null);
    assert.equal(beats[0].cards.length,2);
    for (const [j,example] of page.examples.entries()) {
      const cue = beats.find(b=>b.label===example.label);
      assert.deepEqual(cue.cards,example.cards);
      assert.equal(cue.cards.length,j+2);
    }
    assert.equal(beats.find(b=>/flop/i.test(b.text)).cards.length,3);
    assert.equal(beats.at(-1).cards.length,5);
    assert.throws(()=>filmPlan(page,lang,null,50,null),/Recording mismatch/);
  }
});

test('button, burn and betting explanations preserve the exceptions being taught', () => {
  const read = id => JSON.stringify(buildLessonReaderPages(Object.values(ALL_LESSON_CONTENT).find(l=>l.id===id)));
  const position = read('lesson-1-1-3');
  assert.match(position,/first card goes to the first player clockwise from the button/i);
  assert.match(position,/with two players, the button posts the small blind/i);
  const streets = read('lesson-1-1-4');
  assert.doesNotMatch(streets,/Each new card starts a new betting round|dealt one at a time from the small blind|makes that knowledge useless/);
  assert.match(streets,/all-in for less/i);
  assert.match(read('lesson-1-1-5'),/If you have less, you can bet all your remaining chips/i);
});
