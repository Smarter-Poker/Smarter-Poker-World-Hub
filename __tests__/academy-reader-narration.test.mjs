// The Academy reader narrates every page. A learner who is listening must
// hear what a person at the table would say, in the course language: "ten of
// clubs", "a one two game", "ace king suited", "42 times 5 equals 210", never
// a symbol, a code or "one half" for 1/2 stakes. This law reads every page
// of both courses the way the reader speaks it, pins the voice choice and
// the sentence-sized pieces that keep browsers from stopping mid-page, and
// checks that every recorded narration still matches the page it speaks.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  narrationHash,
  pickNarrationVoice,
  recordedNarrationUrl,
  speakableNarration,
  splitNarrationChunks,
} from '../src/lib/academy/readerNarrationSpeech.mjs';
import { readerPageNarration } from '../src/components/training/academy/lessonReaderPages.mjs';
import { readerNarrationSegments } from '../scripts/academy-video/readerNarrationSegments.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const segmentsPromise = readerNarrationSegments();

test('poker shorthand is read as words in English', () => {
  const say = text => speakableNarration(text, 'en');
  assert.equal(say('T♣ means the ten of clubs.'), 'ten of clubs means the ten of clubs.');
  assert.equal(say('Read A♠ K♦ J♣ left to right.'), 'Read ace of spades, king of diamonds, jack of clubs left to right.');
  assert.equal(say('♠ means spades.'), 'the spade symbol means spades.');
  assert.equal(say('In a 1/2 game the big blind posts 2.'), 'In a 1 2 game the big blind posts 2.');
  assert.equal(say('At blinds of 500/1,000 with an ante.'), 'At blinds of 500 1,000 with an ante.');
  assert.equal(say('Chance = 1 − (38/47 × 37/46).'), 'Chance equals 1 minus (38 over 47 times 37 over 46).');
  assert.equal(say('40 chips ÷ a 2-chip big blind = 20 big blinds.'), '40 chips divided by a 2-chip big blind equals 20 big blinds.');
  assert.equal(say('Open to 2.5BB to win the 1.5BB. Stay above 80BB+.'), 'Open to 2.5 big blinds to win the 1.5 big blinds. Stay above 80 big blinds or more.');
  assert.equal(say('Call 1BB.'), 'Call 1 big blind.');
  assert.equal(say('Raise AKs, KQo, 76s and QQ+.'), 'Raise ace king suited, king queen offsuit, seven six suited and pocket queens or better.');
  assert.equal(say('TT-88 means TT, 99 and 88.'), 'pocket tens through pocket eights means pocket tens, pocket nines and pocket eights.');
  assert.equal(say('AQs-ATs and A2s+.'), 'ace queen suited through ace ten suited and ace two suited or better.');
  assert.equal(say('4 green (25s) = 100. What is it worth? 22.'), '4 green (25s) equals 100. What is it worth? 22.');
  assert.equal(say('See Lesson 3.4.3 and Course 1.2.'), 'See Lesson 3 4 3 and Course 1 2.');
  assert.equal(say('Payouts 50/30/20. Bet 1/3 pot.'), 'Payouts 50, 30, 20. Bet one third pot.');
  assert.equal(say('Tier 1 - Premium & Strong | Next.'), 'Tier 1, Premium and Strong. Next.');
  assert.equal(say('Win rate ≈ rate ± 1.96 × sd ÷ √(hands ÷ 100), sd².'),
    'Win rate is about rate plus or minus 1.96 times sd divided by the square root of (hands divided by 100), sd squared.');
  assert.equal(say('Say it first.. Then act.'), 'Say it first. Then act.');
});

test('poker shorthand is read as words in Spanish', () => {
  const say = text => speakableNarration(text, 'es');
  assert.equal(say('Las K♣ J♦ de tu rival.'), 'Las rey de tréboles, jota de diamantes de tu rival.');
  assert.equal(say('♥ significa corazones.'), 'el símbolo de corazones significa corazones.');
  assert.equal(say('Sube 2.5BB con AKs y 77-22.'), 'Sube 2.5 ciegas grandes con as rey del mismo palo y pareja de sietes hasta pareja de doses.');
  assert.equal(say('En un juego 1/2, 3 × 2 = 6.'), 'En un juego 1 2, 3 por 2 es igual a 6.');
});

test('the reader narration uses Spanish card names in the Spanish course and never repeats a heading', () => {
  const page = { title: 'Dealer button (BTN) · 1 Of 2', blocks: [{ text: 'Dealer button (BTN): marks the dealer seat.' }], cards: ['Qs', 'Td'] };
  assert.equal(readerPageNarration(page), 'Dealer button (BTN): marks the dealer seat. Cards shown: queen of spades, ten of diamonds');
  assert.match(readerPageNarration(page, 'es'), /reina de picas, diez de diamantes/);
  const titled = { title: 'Pot Odds · 2 Of 3', blocks: [{ text: 'Compare the price to your chance.' }] };
  assert.equal(readerPageNarration(titled), 'Pot Odds. Compare the price to your chance.');
});

test('every page of both courses is spoken without symbols or hand codes', async () => {
  const segments = await segmentsPromise;
  assert.ok(segments.filter(item => item.lang === 'en').length > 1200);
  assert.ok(segments.filter(item => item.lang === 'es').length > 1000);
  for (const { lang, lessonId, text } of segments) {
    assert.doesNotMatch(text, /[♠♥♦♣×÷−±≈√²|=]/, `${lang} ${lessonId}: ${text.slice(0, 120)}`);
    // A hand code names the higher rank first ("76s"); "25s" is a stack of 25-chip chips.
    const order = 'AKQJT98765432';
    const handCodes = [...text.matchAll(/(?:^|[^\w])([AKQJT2-9])([AKQJT2-9])[so](?![\w])/g)]
      .filter(([, high, low]) => order.indexOf(high) <= order.indexOf(low));
    assert.deepEqual(handCodes.map(match => match[0].trim()), [], `${lang} ${lessonId}: hand code in ${text.slice(0, 120)}`);
    assert.doesNotMatch(text, /\d\s?BB\b/, `${lang} ${lessonId}: stack code in ${text.slice(0, 120)}`);
    assert.doesNotMatch(text, /\b\d+\.\d+\.\d+\b/, `${lang} ${lessonId}: dotted lesson number`);
    assert.doesNotMatch(text, /\.\s*\./, `${lang} ${lessonId}: doubled full stop`);
    if (lang === 'es') assert.doesNotMatch(text, /\b(?:of|de) (?:spades|hearts|diamonds|clubs)\b/, `${lessonId}: English card name in Spanish`);
  }
});

test('narration is spoken in sentence-sized pieces that keep every word', async () => {
  const segments = await segmentsPromise;
  const squash = value => value.replace(/\s+/g, '');
  for (const { lang, lessonId, text } of segments) {
    const chunks = splitNarrationChunks(text);
    assert.ok(chunks.length > 0, `${lang} ${lessonId}`);
    assert.ok(chunks.every(chunk => chunk.length <= 221), `${lang} ${lessonId}: piece too long`);
    assert.equal(squash(chunks.join(' ')), squash(text), `${lang} ${lessonId}: words lost`);
  }
});

test('the reader picks the most natural installed voice for the course language', () => {
  const voices = [
    { name: 'eSpeak English', lang: 'en-US', localService: true },
    { name: 'Microsoft David Desktop - English (United States)', lang: 'en-US', localService: true },
    { name: 'Fred', lang: 'en-US', localService: true },
    { name: 'Google US English', lang: 'en-US', localService: false },
    { name: 'Microsoft Aria Online (Natural) - English (United States)', lang: 'en-US', localService: false },
    { name: 'Google español de Estados Unidos', lang: 'es-US', localService: false },
    { name: 'Mónica', lang: 'es-ES', localService: true },
  ];
  assert.match(pickNarrationVoice(voices, 'en-US').name, /Aria Online \(Natural\)/);
  assert.equal(pickNarrationVoice(voices.slice(0, 4), 'en-US').name, 'Google US English');
  assert.equal(pickNarrationVoice(voices, 'es-US').name, 'Google español de Estados Unidos');
  assert.equal(pickNarrationVoice([{ name: 'Samantha (Enhanced)', lang: 'en_US' }, { name: 'Samantha', lang: 'en-US' }], 'en-US').name, 'Samantha (Enhanced)');
  assert.equal(pickNarrationVoice([{ name: 'Thomas', lang: 'fr-FR' }], 'en-US'), null);
  assert.equal(pickNarrationVoice([], 'en-US'), null);
});

test('a recording is used only while its page still says exactly what was recorded', () => {
  assert.equal(narrationHash('Hello'), narrationHash('Hello'));
  assert.notEqual(narrationHash('Hello'), narrationHash('Hello.'));
  assert.match(narrationHash('Hello'), /^[0-9a-f]{16}$/);
  const manifest = { ext: 'm4a', en: [narrationHash('Hello')], es: [] };
  assert.equal(recordedNarrationUrl(manifest, 'Hello', 'en'), `/academy/narration/en/${narrationHash('Hello')}.m4a`);
  assert.equal(recordedNarrationUrl(manifest, 'Hello there', 'en'), null);
  assert.equal(recordedNarrationUrl(manifest, 'Hello', 'es'), null);
  assert.equal(recordedNarrationUrl(null, 'Hello', 'en'), null);
});

test('every recorded narration exists and matches a page the reader still speaks', async () => {
  const manifest = JSON.parse(read('public/academy/narration/manifest.json'));
  assert.equal(manifest.ext, 'm4a');
  const current = new Set((await segmentsPromise).map(item => item.lang + ':' + item.hash));
  for (const lang of ['en', 'es']) {
    assert.ok(Array.isArray(manifest[lang]), lang);
    for (const hash of manifest[lang]) {
      assert.match(hash, /^[0-9a-f]{16}$/);
      assert.ok(fs.existsSync(path.join(ROOT, 'public/academy/narration', lang, hash + '.m4a')), `${lang}/${hash}.m4a is missing`);
      assert.ok(current.has(lang + ':' + hash), `${lang}/${hash}.m4a no longer matches any page; record again`);
    }
  }
});

test('the reader speaks through the shared narration helpers', () => {
  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
  assert.match(canvas, /readerSpeechSegments\(lesson, pages, \{ completed: progress\.completed, page, lang: narrationLang \}\)/);
  assert.match(canvas, /speakableNarration\(text, narrationLang\)/);
  assert.match(canvas, /splitNarrationChunks\(text\)/);
  assert.match(canvas, /pickNarrationVoice\(synth\.getVoices\(\), speechLang\)/);
  assert.match(canvas, /recordedNarrationUrl\(narrationManifestRef\.current, text, narrationLang\)/);
  assert.doesNotMatch(canvas, /new SpeechSynthesisUtterance\(buildLessonSpeechText\(\)\)/, 'one long utterance stops part way in some browsers');
});
