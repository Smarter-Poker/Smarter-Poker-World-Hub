import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL_LESSONS } from '../src/content/academy/curriculum.js';
import { COURSE2_LESSONS } from '../src/content/academy/course2/course2Curriculum.mjs';
import { getCourse2LessonContent } from '../src/content/academy/course2/course2Lessons.mjs';
import { lessonForCourseLang, loadSpanishLessonsForPhase } from '../src/content/academy/es/loadSpanish.mjs';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import { authoredKeyFor } from '../src/content/academy/activities/authoredKey.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { masterUrl } from '../src/components/training/academy/masterUrl.mjs';
import { pageVoiceTimings, pageVoiceUrl, voiceManifestUrl } from '../src/lib/academy/lessonVoice.mjs';
import { filmCues, filmSpot, timeLabel } from '../src/lib/academy/filmStudy.mjs';
import { makeSpotReport, reportedSpotLink } from '../src/lib/academy/reportedSpot.mjs';

test('All reader editions have a matching film and timed, seekable sentences', async () => {
  const manifests = new Map();
  const translations = new Map();
  const files = new Set();
  for (const {id} of [...ALL_LESSONS, ...COURSE2_LESSONS]) {
    const topic = authoredKeyFor(id);
    const path = voiceManifestUrl(id);
    if (!manifests.has(path)) manifests.set(path, JSON.parse(readFileSync('public' + path)));
    const manifest = manifests.get(path);
    const films = JSON.parse(readFileSync('public/academy/films/' + topic + '.json'));
    const advanced = id.startsWith('lesson-c2-');
    const original = advanced ? getCourse2LessonContent(id) : getLessonContent(id);
    for (const language of advanced ? ['en'] : ['en', 'es']) {
      const phase = 'phase-' + id.split('-')[1];
      if (language === 'es' && !translations.has(phase)) translations.set(phase, await loadSpanishLessonsForPhase(phase));
      const lesson = language === 'es' ? lessonForCourseLang(original,language,translations.get(phase)) : original;
      const pages = buildLessonReaderPages(lesson);
      assert.equal(pages.length, films.length, topic);
      for (const [index,page] of pages.entries()) {
        const at = [topic,language,index].join('/');
        const voice = pageVoiceUrl(manifest,id,index,language);
        const file = masterUrl(films,index,language,voice);
        assert.ok(file && !files.has(file), at);
        files.add(file);
        const timings = pageVoiceTimings(manifest,id,index,language);
        assert.ok(timings?.length,at);
        const cues = filmCues(page,language,voice,timings.at(-1)[1]/1000 + 0.25,timings);
        assert.equal(cues.length,timings.length,at);
        assert.ok(cues.every((cue,i) => cue.text.trim() && cue.start === timings[i][0]/1000 && cue.end === timings[i][1]/1000), at);
      }
    }
  }
  assert.equal(files.size,2497);
});

test('An edited script never gets stale captions and film feedback fits the help inbox', () => {
  assert.deepEqual(filmCues({title:'Changed'},'en','bad',10,[]),[]);
  assert.equal(timeLabel(61.8),'1:01');
  const spot = filmSpot('meet-the-cards',2,'es',61.8,'¿Por qué? '.repeat(95),'Audio');
  const report = makeSpotReport(spot.label,'/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1&lang=es&step=3&token=secret',spot.excerpt);
  assert.ok(report.currentPage.length <= 300);
  assert.match(reportedSpotLink(report.currentPage),/lang=es&step=3#spot=/);
  assert.ok(!report.currentPage.includes('secret'));
  assert.ok(report.description.includes(spot.excerpt.trim()));
});

import { scanFilmInventory } from '../src/lib/academy/filmInventory.mjs';

test('Admin media audit verifies every index and identifies partial delivery and duplication',async () => {
  const load = async url => JSON.parse(readFileSync('public'+url));
  const run = read => scanFilmInventory(read,new AbortController().signal,()=>{});
  const clean = await run(load);
  assert.equal(clean.length,120);
  assert.deepEqual(clean.filter(row=>row.issues.length),[]);
  assert.equal(clean.reduce((sum,row)=>row.checked+sum,0),2497);
  const broken = await run(async url => {
    if (url.endsWith('/best-five-cards.json')) throw Error('Missing');
    const index = await load(url);
    if (url.endsWith('/meet-the-cards.json')) {
      index[0].en.file = index[0].es.file;
      index[1].es.voice = index[0].en.voice;
      index.pop();
    }
    return index;
  });
  const issues = broken.filter(row=>row.issues.length);
  assert.equal(issues.length,2);
  assert.match(issues.flatMap(row=>row.issues).join(' '), /Duplicate Of/);
  assert.ok(issues[0].issues.length >= 4);
  const controller = new AbortController();
  controller.abort();
  assert.deepEqual(await scanFilmInventory(load,controller.signal,()=>assert.fail()),[]);
});

import renderer, { act } from 'react-test-renderer';
import { createElement, loadJsx } from './helpers/render-jsx.mjs';

test('film actions seek the recorded sentence and preserve the reported moment after playback resumes', async () => {
  const {default:Study} = await loadJsx('src/components/training/academy/FilmStudy.jsx',{
    authUtils: { getAuthUser: () => ({id:'test'}) },
    AcademySpotReport: { default: props => createElement('output',{},props.excerpt) },
  });
  for (const language of ['en','es']) {
    const player = Object.assign(new EventTarget(),{
      currentTime: 0,playbackRate:1,paused:true,
      async play(){this.paused=false;this.dispatchEvent(new Event('timeupdate'));},
      pause(){this.paused=true;},
    });
    const props = {language,media:{current:player},index:2,topic:'meet-the-cards',
      cues:[{start:0,end:1,text:'Q'},{start:1.4,end:3,text:'A'}]};
    let view;
    await act(async()=>{view=renderer.create(createElement(Study,props));});
    const buttons=view.root.findAllByType('button');
    const [rate,issue]=view.root.findAllByType('select');
    await act(async()=>rate.props.onChange({target:{value:'1.25'}}));
    assert.equal(player.playbackRate,1.25);
    await act(async()=>buttons.at(-1).props.onClick());
    assert.equal(player.currentTime,1.4);
    assert.equal(buttons.at(-1).props['aria-current'],'time');
    player.currentTime=2.2;
    await act(async()=>issue.props.onChange({target:{value:'Audio'}}));
    assert.equal(player.paused,true);
    await act(async()=>buttons[0].props.onClick());
    assert.equal(player.currentTime,1.4);
    assert.match(view.root.findByType('output').children.join(''),/0:02\nA/);
    await act(async()=>view.unmount());
  }
});
