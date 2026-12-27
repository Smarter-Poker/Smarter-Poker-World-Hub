/**
 * COURSE 2 DEMONSTRATIONS LOOK LIKE SMARTER.POKER (law, 2026-12-11)
 *
 * Owner rules this pins for the twenty Course 2 demonstrations
 * (scripts/academy-video/renderCourse2Demos.mjs):
 *   1. Cards are the house four-colour deck: the card art of public/cards
 *      (spades black, hearts red, diamonds blue, clubs green), never a card
 *      drawn in the traditional two colours.
 *   2. No green and no yellow, gold or amber anywhere in a frame (Dan: "we
 *      don't use green or yellow anywhere on smarter.poker"). The only green
 *      a frame may show is the club suit inside the card art.
 *   3. The first letter of every word on screen is a capital, and so is every
 *      word of the English captions and transcript.
 *   4. Every published demonstration is the render of its current pictures,
 *      and players request it under that render's revision.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { COURSE2_DEMOS, course2DemoFiles } from '../src/content/academy/course2/course2Demos.mjs';
import { COURSE2_DEMO_REVISIONS } from '../src/content/academy/course2/course2DemoRevisions.mjs';
import { COURSE2_LESSONS } from '../src/content/academy/course2/course2Curriculum.mjs';
import { COURSE2_DEMO_SCRIPTS } from '../scripts/academy-video/course2DemoScripts.mjs';
import {
  TONE_NAMES, readDemoLoudness, demoPictureHash, demoRevisionsSource, frameSvg, readDemoRenders, staleDemos,
} from '../scripts/academy-video/renderCourse2Demos.mjs';
import { TONES, paletteColours, refusedHue } from '../scripts/academy-video/clipPalette.mjs';

/** Every colour literal in an SVG or a source file, card art data URIs left out. */
const colourLiterals = (text) => [...String(text).replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g, '')
  .matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\([^)]*\)/gi)].map((m) => m[0]);
import { FOUR_COLOUR_SUITS, cardArtBytes, cardArtFile } from '../scripts/academy-video/cardArt.mjs';
import { titleCase } from '../src/lib/learn/titleCase.js';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const diskPath = (url) => join(ROOT, 'public', url.split('?')[0]);
const unescape = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

function everyFrame() {
  const frames = [];
  for (const entry of COURSE2_DEMOS) {
    const lesson = COURSE2_LESSONS.find((item) => item.id === entry.lessonId);
    const script = COURSE2_DEMO_SCRIPTS[entry.slug];
    script.forEach((frame, index) => {
      frames.push({ slug: entry.slug, index, frame, svg: frameSvg({ entry, lesson, frame, index, count: script.length }) });
    });
  }
  return frames;
}
const FRAMES = everyFrame();

test('every card is the four-colour card art, never a card drawn in two colours', () => {
  assert.deepEqual(FOUR_COLOUR_SUITS, { s: 'black', h: 'red', d: 'blue', c: 'green' });
  assert.equal(cardArtFile('Td'), 'cards/diamonds_10.png');
  assert.equal(cardArtFile('Ac'), 'cards/clubs_a.png');
  const renderer = read('scripts/academy-video/renderCourse2Demos.mjs');
  assert.doesNotMatch(renderer, /[♠♥♦♣]/, 'the renderer draws no suit glyph of its own');
  assert.match(renderer, /from '\.\/cardArt\.mjs'/, 'cards come from the shared four-colour art');
  assert.match(read('scripts/academy-video/renderCourse1Clips.mjs'), /from '\.\/cardArt\.mjs'/, 'Course 1 draws from the same art');
  let shown = 0;
  for (const { slug, frame, svg } of FRAMES) {
    const cards = frame.visuals.flatMap((v) => (v.type === 'cards' ? v.groups.flatMap((g) => g.cards) : []));
    for (const code of cards) {
      assert.ok(svg.includes(cardArtBytes(code).toString('base64')), `${slug}: ${code} is drawn from ${cardArtFile(code)}`);
      shown++;
    }
  }
  assert.ok(shown >= 20, `cards are on screen (${shown})`);
  assert.ok(FRAMES.some(({ frame }) => JSON.stringify(frame.visuals).match(/"[2-9TJQKA]d"/)), 'a diamond is shown');
  assert.ok(FRAMES.some(({ frame }) => JSON.stringify(frame.visuals).match(/"[2-9TJQKA]c"/)), 'a club is shown');
});

test('no green, yellow, gold or amber is drawn anywhere in a frame', () => {
  for (const value of paletteColours()) assert.equal(refusedHue(value), null, `palette ${value}`);
  // The renderer and the scripts write no colour of their own: every colour comes from clipPalette.mjs.
  for (const file of ['scripts/academy-video/renderCourse2Demos.mjs', 'scripts/academy-video/course2DemoScripts.mjs']) {
    assert.deepEqual(colourLiterals(read(file)), [], `${file} has no colour literal`);
  }
  for (const { slug, index, svg } of FRAMES) {
    for (const colour of colourLiterals(svg)) {
      assert.ok(!colour.startsWith('rgb'), `${slug} frame ${index + 1}: ${colour}`);
      assert.equal(refusedHue(colour), null, `${slug} frame ${index + 1}: ${colour}`);
    }
  }
  // The check itself catches the colours the owner named.
  for (const bad of ['#0E4D3A', '#1F7A5C', '#4ADE80', '#E8C872', '#FBBF24', '#F59E0B']) assert.ok(refusedHue(bad), bad);
  assert.deepEqual([...TONE_NAMES].sort(), Object.keys(TONES).sort(), 'the tones are the shared palette tones');
  const scripts = read('scripts/academy-video/course2DemoScripts.mjs');
  for (const m of scripts.matchAll(/tone: '([a-z]+)'/g)) assert.ok(TONE_NAMES.includes(m[1]), m[1]);
});

test('every word drawn on screen and every English caption starts with a capital', () => {
  let strings = 0;
  for (const { slug, index, svg } of FRAMES) {
    for (const m of svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)) {
      const text = unescape(m[1]);
      assert.equal(text, titleCase(text), `${slug} frame ${index + 1}: "${text}"`);
      strings++;
    }
  }
  assert.ok(strings > 200, `on-screen strings checked (${strings})`);
  for (const entry of COURSE2_DEMOS) {
    for (const frame of COURSE2_DEMO_SCRIPTS[entry.slug]) assert.equal(frame.cue.en, titleCase(frame.cue.en), `${entry.slug}: ${frame.cue.en}`);
    const transcript = JSON.parse(readFileSync(diskPath(course2DemoFiles(entry.slug).transcript), 'utf8'));
    for (const line of transcript.en) assert.equal(line, titleCase(line), `${entry.slug} transcript: ${line}`);
    assert.equal(entry.title.en, titleCase(entry.title.en), entry.slug);
  }
});

test('every demonstration is the render of its current pictures and is requested under that revision', () => {
  const renders = readDemoRenders().demos || {};
  assert.deepEqual(staleDemos(), [], 're-render the listed demonstrations (academy-course2-demos.yml)');
  for (const entry of COURSE2_DEMOS) {
    assert.equal(renders[entry.slug], demoPictureHash(entry.slug), entry.slug);
    const v = COURSE2_DEMO_REVISIONS[entry.slug];
    assert.match(v, /^[0-9a-f]{10}$/, entry.slug);
    const files = course2DemoFiles(entry.slug);
    for (const url of [files.video, files.poster, files.captions.en, files.captions.es, files.transcript]) {
      assert.ok(url.endsWith(`?v=${v}`), url);
    }
  }
  assert.equal(read('src/content/academy/course2/course2DemoRevisions.mjs'), demoRevisionsSource(), 'course2DemoRevisions.mjs is generated');
  // A change to a picture alone (a label, a card) changes the hash, so the plan re-renders it.
  const slug = COURSE2_DEMOS[0].slug;
  const changed = JSON.parse(JSON.stringify(COURSE2_DEMO_SCRIPTS[slug]));
  changed[0].heading += ' Again';
  assert.notEqual(demoPictureHash(slug, changed), demoPictureHash(slug));
});

test('the demonstration workflow renders on GitHub, commits only to a same-repository pull request, and never deploys', () => {
  const wf = read('.github/workflows/academy-course2-demos.yml');
  assert.doesNotMatch(wf, /^\s*schedule:/m, 'no scheduled trigger');
  assert.match(wf, /^\s*pull_request:/m);
  assert.match(wf, /^\s*workflow_dispatch:/m);
  for (const part of ['course2DemoScripts', 'course2DemoTimeline', 'renderCourse2Demos', 'cardArt', 'clipPalette']) {
    assert.match(wf, new RegExp(`- 'scripts/academy-video/${part}\\.mjs'`), `runs when ${part}.mjs changes`);
  }
  assert.match(wf, /renderCourse2Demos\.mjs --plan/);
  assert.match(wf, /--keep-audio/, 'keeps the recorded narration when only pictures change');
  assert.match(wf, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/, 'never commits for a fork');
  assert.match(wf, /refs\/heads\/main/, 'never commits on main');
  assert.match(wf, /github-actions\[bot\]/);
  assert.match(wf, /src\/content\/academy\/course2\/course2DemoRevisions\.mjs/, 'commits the new revisions');
  assert.doesNotMatch(wf, /vercel|deploy|supabase/i, 'renders and commits only; deploys nothing');
  const gate = read('.github/workflows/academy-regression-gate.yml');
  assert.match(gate, /__tests__\/academy-course2-demo-look\.law\.test\.mjs/, 'this law runs in the Academy gate');
});

test('Course 2 isolates loudnorm measurements from trailing FFmpeg stream stats', () => {
  const report = { input_i: '-20.53', input_tp: '-4.12' };
  const log = '[Parsed_loudnorm_0]\n' + JSON.stringify(report, null, 2);
  assert.deepEqual(readDemoLoudness(log), report);
  assert.deepEqual(readDemoLoudness(log + '\n[out#0/null] audio:8625KiB'), report);
  assert.throws(() => readDemoLoudness('missing report'), SyntaxError);
});
