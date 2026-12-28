// The Poker Academy voice-over: what the voice says on every reader page
// (src/lib/academy/narrationScript.mjs), the six committed manifests that
// address each recording (scripts/academy-voice/exportNarrationManifest.mjs)
// and the workflow that renders and publishes them
// (.github/workflows/academy-voice.yml).
//
// Proves:
//   - spoken text expands cards, hand notation, abbreviations, numbers,
//     stakes, fractions and symbols in English and Spanish;
//   - practice and check pages read the question and options, never the
//     answer, explanation or retry example;
//   - every reader page in both courses and both languages has a hash in the
//     manifests, and the manifests are current;
//   - hashes are deterministic, match node:crypto, and change with the text,
//     the language and the voice;
//   - the workflow plans, renders in at most 12 shards, uploads only with
//     secrets and verifies every file.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  NARRATION_BASE, NARRATION_GROUPS, VOICE, narrationAudioUrl, narrationGroupFor, narrationHash, narrationKeyForPage,
  narrationManifestUrl, narrationTextForPage, numberWords, phraseKey, sha256Hex, speakable,
} from '../src/lib/academy/narrationScript.mjs';
import { ACADEMY_LINGO } from '../src/content/academy/lingo.js';
import { DEALER_SHOT_CLOCK_CALLOUTS } from '../src/content/academy/dealerCallouts.mjs';
import {
  buildNarrationCatalog, buildPhraseCatalog, manifestFiles, phraseManifestFile, staleManifests, uniqueRecordings,
} from '../scripts/academy-voice/exportNarrationManifest.mjs';
import { shardRecordings } from '../scripts/academy-voice/planNarration.mjs';
import { authoredKeyFor } from '../src/content/academy/activities/authoredKey.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let CATALOG;
const catalog = async () => (CATALOG ||= await buildNarrationCatalog());

test('card codes and suit symbols are read as words in both languages', () => {
  assert.equal(speakable('You hold A♠ K♦ on Q♣ 10♥ 2♠.'), 'You hold ace of spades, king of diamonds on queen of clubs, ten of hearts, two of spades.');
  assert.equal(speakable('Tienes A♠ K♦.', 'es'), 'Tienes as de picas, rey de diamantes.');
  assert.equal(speakable('A♠K♠ plays like T♥9♥'), 'ace of spades, king of spades plays like ten of hearts, nine of hearts');
  assert.match(speakable('♠ means spades'), /^the spade symbol means spades$/);
  const page = { kind: 'teaching', title: 'Read the Board', cards: { hero: ['As', 'Kd'], board: ['Qs', '8c', '4h'] } };
  assert.match(narrationTextForPage(page), /Your cards: ace of spades, king of diamonds\. Shared cards: queen of spades, eight of clubs, four of hearts\./);
  assert.match(narrationTextForPage(page, { lang: 'es' }), /Tus cartas: as de picas, rey de diamantes\./);
});

test('hand notation, ranges and board runs are read the way players say them', () => {
  assert.equal(speakable('AKs, AKo and QQ'), 'ace king suited, ace king offsuit and pocket queens');
  assert.equal(speakable('TT+ and A7s+'), 'pocket tens or better and ace seven suited or better');
  assert.equal(speakable('AQs-ATs and 55-22'), 'ace queen suited through ace ten suited and pocket fives through pocket twos');
  assert.equal(speakable('a K-7-2 flop'), 'a king, seven, two flop');
  assert.equal(speakable('hands like 8-7 or Q-J'), 'hands like eight seven or queen jack');
  assert.equal(speakable('about 3-4 outs'), 'about three to four outs');
  assert.equal(speakable('With pairs, TT-88 means TT, 99 and 88.'), 'With pairs, pocket tens through pocket eights means pocket tens, pocket nines and pocket eights.');
  assert.equal(speakable('a range of 88 combos'), 'a range of eighty-eight combos');
  assert.equal(speakable('AKs y TT+', 'es'), 'as rey del mismo palo y pareja de dieces o mejor');
  assert.equal(speakable('AJo', 'es'), 'as jota de distinto palo');
});

test('abbreviations, symbols and numbers are expanded', () => {
  assert.equal(speakable('Open to 2.5BB from the BTN.'), 'Open to two point five big blinds from the button.');
  assert.equal(speakable('1BB'), 'one big blind');
  assert.equal(speakable('Under the gun (UTG) acts first.'), 'Under the gun acts first.');
  assert.equal(speakable('Expected value (EV) matters.'), 'Expected value, E V, matters.');
  assert.equal(speakable('Call 3x the open'), 'Call three times the open');
  assert.equal(speakable('a 1/2 game and a 1/3 pot bet'), 'a one two game and a one third pot bet');
  assert.equal(speakable('Payouts 50/30/20.'), 'Payouts fifty, thirty, twenty.');
  assert.equal(speakable('1,326 hands, 19.6% equity, 20%-24% of hands'), 'one thousand three hundred twenty-six hands, nineteen point six percent equity, twenty to twenty-four percent of hands');
  assert.equal(speakable('Outs × 4 ≈ equity'), 'Outs times four is about equity');
  assert.equal(speakable('+19.9 or -10.9 chips'), 'plus nineteen point nine or minus ten point nine chips');
  assert.equal(speakable('Check/Fold'), 'Check or Fold');
  assert.equal(speakable('A 3-bet or a 4-bet'), 'A three-bet or a four-bet');
  assert.equal(speakable('Lesson 3.3.1'), 'Lesson three three one');
  assert.equal(speakable('**Bold** `code`'), 'Bold code');
  assert.equal(speakable('2.5BB y 1/2', 'es'), 'dos punto cinco ciegas grandes y uno dos');
  assert.equal(speakable('el 15% de las manos', 'es'), 'el quince por ciento de las manos');
  assert.equal(speakable('1 ficha y 21 fichas', 'es'), 'una ficha y veintiuna fichas');
  assert.equal(numberWords('500,000'), 'five hundred thousand');
  assert.equal(numberWords('1,000', 'es'), 'mil');
  assert.equal(numberWords('2,500', 'es'), 'dos mil quinientos');
});

test('every page of both courses in both languages is speakable text', async () => {
  for (const entry of await catalog()) {
    const where = `${entry.lang} ${entry.lessonId} page ${entry.pageIndex}`;
    assert.ok(entry.text.length > 3, where);
    assert.doesNotMatch(entry.text, /[0-9♠♥♦♣%=×÷+/|#*_`()[\]{}<>“”«»"]/, where + ': ' + entry.text);
    assert.doesNotMatch(entry.text, /\b(?:BB|SB|BTN|UTG|VPIP|PFR|SPR|RFI|OOP|EV)\b/, where);
    assert.doesNotMatch(entry.text, /\b[2-9TJQKA]{2}[so]\b/, where);
    assert.match(entry.text, /[.?!:]$/, where);
  }
});

test('practice and check pages read the question and options, never the answer', async () => {
  const page = {
    kind: 'practice', title: 'Which two cards make the pair in Q♣ Q♥ 8♠?',
    question: { prompt: 'Which two cards make the pair in Q♣ Q♥ 8♠?', options: ['The two queens', 'The two clubs'], answerIndex: 0,
      explanation: 'A pair needs two cards of the same rank.', retryExample: 'Look at 5♦ 5♣.' },
  };
  const text = narrationTextForPage(page);
  assert.equal(text, 'Which two cards make the pair in queen of clubs, queen of hearts, eight of spades? Choose one: The two queens; or The two clubs.');
  assert.match(narrationTextForPage({ ...page, kind: 'check' }, { lang: 'es' }), /^.*Elige una opción: The two queens; o The two clubs\.$/);

  let checked = 0;
  for (const lessonEntries of [await catalog()]) {
    for (const entry of lessonEntries) {
      if (!/Choose one:|Elige una opción:/.test(entry.text)) continue;
      checked += 1;
    }
  }
  assert.ok(checked >= 400, 'every practice and check page asks with its options: ' + checked);

  const { ALL_LESSON_CONTENT } = await import('../src/content/academy/lessonsIndex.js');
  const { buildLessonReaderPages } = await import('../src/components/training/academy/lessonReaderPages.mjs');
  for (const lesson of Object.values(ALL_LESSON_CONTENT)) {
    for (const page of buildLessonReaderPages(lesson)) {
      if (!page.question) continue;
      const spoken = narrationTextForPage(page);
      for (const hidden of [page.question.explanation, page.question.retryExample]) {
        if (typeof hidden !== 'string' || hidden.length < 25) continue;
        const said = speakable(hidden).replace(/[.?!]$/, '');
        assert.ok(!spoken.includes(said), `${lesson.id}: the narration reads hidden feedback`);
      }
    }
  }
});

test('narration hashes are deterministic, match node:crypto and change with every input', () => {
  for (const sample of ['', 'abc', 'Elige una opción: ñandú', 'x'.repeat(1000), '\u{1F0A1} card']) {
    assert.equal(sha256Hex(sample), crypto.createHash('sha256').update(sample, 'utf8').digest('hex'));
  }
  const text = 'Meet the cards.';
  const expected = crypto.createHash('sha256').update(JSON.stringify([VOICE.model, VOICE.revision, VOICE.en, VOICE.speed,
    VOICE.pauses, VOICE.format, VOICE.bitrate, 'en', text])).digest('hex');
  assert.equal(narrationHash(text, 'en'), expected);
  assert.equal(narrationHash(text, 'en'), narrationHash(text, 'en'));
  assert.notEqual(narrationHash(text, 'en'), narrationHash(text, 'es'));
  assert.notEqual(narrationHash(text, 'en'), narrationHash(text + ' ', 'en'));
  assert.match(VOICE.revision, /^[0-9a-f]{40}$/);
  assert.deepEqual({ ...VOICE, revision: 'x' }, { model: 'hexgrad/Kokoro-82M', revision: 'x', en: 'af_heart', es: 'ef_dora', speed: 0.92,
    pauses: { '.': 0.48, '?': 0.52, '!': 0.48, ':': 0.34, ';': 0.3, ',': 0.22 }, format: 'm4a', bitrate: '48k' });
  // A beginner's pace: slower than the model's own and a full breath between
  // sentences. Changing any of it re-addresses and re-records every file.
  assert.ok(VOICE.speed >= 0.85 && VOICE.speed < 1, 'a little slower than the model default');
  assert.ok(VOICE.pauses['.'] >= 0.4 && VOICE.pauses['?'] >= VOICE.pauses['.'], 'a full pause after each sentence');
  assert.equal(narrationAudioUrl(NARRATION_BASE, 'es', expected), NARRATION_BASE + '/es/' + expected + '.m4a');
  assert.equal(narrationAudioUrl(NARRATION_BASE, 'fr', expected), null);
  assert.equal(narrationManifestUrl('phase-3'), '/academy/voice/phase-3.json');
  assert.equal(narrationManifestUrl('phase-9'), null);
});

test('every reader page in both courses and languages has a hash in the current manifests', async () => {
  const entries = await catalog();
  const files = { ...manifestFiles(entries), ...phraseManifestFile(buildPhraseCatalog()) };
  assert.deepEqual(Object.keys(files).sort(), [...NARRATION_GROUPS, 'phrases'].map((group) => group + '.json').sort());
  assert.deepEqual(staleManifests(files), [], 'run node scripts/academy-voice/exportNarrationManifest.mjs');
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'public/academy/voice')).sort(), Object.keys(files).sort());

  const manifests = Object.fromEntries(NARRATION_GROUPS.map((group) => [group, JSON.parse(read(`public/academy/voice/${group}.json`))]));
  for (const [group, manifest] of Object.entries(manifests)) {
    assert.equal(manifest.group, group);
    assert.equal(manifest.base, NARRATION_BASE);
  }
  const counts = { en1: 0, es1: 0, en2: 0 };
  for (const entry of entries) {
    const { key, pageIndex } = narrationKeyForPage(entry.lessonId, entry.pageIndex);
    assert.equal(key, authoredKeyFor(entry.lessonId));
    assert.equal(pageIndex, entry.pageIndex);
    const hash = manifests[narrationGroupFor(entry.lessonId)].lessons[key]?.[String(pageIndex)]?.[entry.lang];
    assert.equal(hash, narrationHash(entry.text, entry.lang), `${entry.lessonId} page ${pageIndex} ${entry.lang}`);
    counts[entry.lang + (entry.group === 'course-2' ? '2' : '1')] += 1;
  }
  assert.equal(counts.en1, counts.es1, 'Course 1 has the same pages in English and Spanish');
  assert.ok(counts.en1 >= 1100 && counts.en2 >= 200, JSON.stringify(counts));
  for (const pages of Object.values(manifests['course-2'].lessons)) {
    for (const langs of Object.values(pages)) assert.deepEqual(Object.keys(langs), ['en'], 'Course 2 is English only');
  }
  execFileSync(process.execPath, ['scripts/academy-voice/exportNarrationManifest.mjs', '--check'], { stdio: 'pipe' });
});

test('every glossary term and dealer callout has a recording in phrases.json', () => {
  const manifest = JSON.parse(read('public/academy/voice/phrases.json'));
  assert.equal(manifest.group, 'phrases');
  assert.equal(manifest.base, NARRATION_BASE);
  const hashFor = (kind, id, lang) => manifest.phrases[phraseKey(kind, id)]?.[lang];
  for (const item of ACADEMY_LINGO) {
    assert.equal(hashFor('lingo', item.slug, 'en'), narrationHash(speakable(item.term + '. ' + item.shortDef, 'en'), 'en'), item.slug);
    assert.equal(hashFor('lingo-term', item.slug, 'en'), narrationHash(speakable(item.term, 'en'), 'en'), item.slug);
    assert.ok(hashFor('lingo-es', item.slug, 'es'), item.slug + ' Spanish name');
  }
  for (const callout of DEALER_SHOT_CLOCK_CALLOUTS) {
    assert.equal(hashFor('dealer', callout.id, 'en'), narrationHash(speakable(callout.callout, 'en'), 'en'), callout.id);
  }
  assert.equal(phraseKey('lingo', '../x'), null);
  assert.equal(phraseKey('page', 'nuts'), null);
});

test('missing recordings are split into at most 12 balanced shards', async () => {
  const recordings = uniqueRecordings(await catalog());
  const shards = shardRecordings(recordings);
  assert.equal(shards.length, 12);
  assert.equal(shards.reduce((sum, shard) => sum + shard.items.length, 0), recordings.length);
  const words = shards.map((shard) => shard.words);
  assert.ok(Math.max(...words) - Math.min(...words) <= 320, 'shards are balanced: ' + words.join(', '));
  assert.equal(shardRecordings(recordings.slice(0, 3)).length, 1);
  assert.deepEqual(shardRecordings([]), []);
});

test('the voice workflow plans, renders in shards, uploads only with secrets and verifies', () => {
  const yml = read('.github/workflows/academy-voice.yml');
  for (const trigger of ['pull_request:', 'push:', 'workflow_dispatch:']) assert.ok(yml.includes(trigger), trigger);
  assert.doesNotMatch(yml, /^\s*schedule:/m, 'no scheduled trigger');
  for (const watched of ['public/academy/voice/**', 'scripts/academy-voice/**', 'src/lib/academy/narrationScript.mjs']) {
    assert.ok(yml.split(`'${watched}'`).length >= 3, `both triggers watch ${watched}`);
  }
  assert.match(yml, /permissions:\n {2}contents: read/);
  assert.match(yml, /concurrency:\n {2}group: academy-voice-/);
  for (const job of ['plan:', 'generate:', 'verify:']) assert.match(yml, new RegExp(`\\n  ${job}\\n`));
  assert.equal((yml.match(/timeout-minutes:/g) || []).length, 3, 'every job has a timeout');
  assert.match(yml, /exportNarrationManifest\.mjs --check/);
  assert.match(yml, /planNarration\.mjs --out academy-voice-plan --max-shards 12/);
  assert.match(yml, /max-parallel: 12/);
  assert.match(yml, /fromJSON\(needs\.plan\.outputs\.shards\)/);
  assert.match(yml, /pip install -r scripts\/academy-voice\/requirements\.txt --extra-index-url https:\/\/download\.pytorch\.org\/whl\/cpu/);
  assert.match(yml, /renderNarration\.py/);
  assert.match(yml, /planNarration\.mjs --verify/);
  // Secrets appear only on the upload step, which forks skip, and on the
  // main-only step that removes superseded recordings (pruneNarration.mjs).
  const secretLines = yml.split('\n').filter((line) => line.includes('secrets.'));
  assert.deepEqual(secretLines.map((line) => line.trim().split(':')[0]),
    ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']);
  const prune = yml.slice(yml.indexOf('- name: Remove superseded recordings'));
  assert.match(prune, /^- name: Remove superseded recordings\n\s+if: github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/main'\n\s+run: node scripts\/academy-voice\/pruneNarration\.mjs --apply\n/,
    'the second use of the secrets is the main-only prune step');
  const upload = yml.slice(yml.indexOf('help the others and upload to Supabase Storage'), yml.indexOf('- name: Keep render timings'));
  assert.match(upload, /if: needs\.plan\.outputs\.can_upload == 'true'/);
  assert.match(upload, /uploadNarration\.mjs --dir academy-voice-out --concurrency 8 --watch academy-voice-out\/\.done &/);
  assert.match(upload, /--help-shards academy-voice-plan/);
  const forkRender = yml.slice(yml.indexOf('without uploading (fork pull request)'), yml.indexOf('help the others and upload'));
  assert.match(forkRender, /if: needs\.plan\.outputs\.can_upload != 'true'/);
  assert.doesNotMatch(forkRender, /secrets\.|help-shards/);
  assert.match(yml, /head\.repo\.full_name }}" != "\$\{\{ github\.repository/);
  assert.doesNotMatch(yml, /pull_request_target/);

  const requirements = read('scripts/academy-voice/requirements.txt');
  for (const pin of ['kokoro==0.9.4', 'misaki[en]==0.9.4', 'torch==', 'soundfile==', 'en_core_web_sm @']) assert.ok(requirements.includes(pin), pin);
  const renderer = read('scripts/academy-voice/renderNarration.py');
  for (const needle of ["lang_code=code", "('en', 'a'), ('es', 'e')", "revision=voice['revision']", "'-b:a', '48k'", "'-ar', '48000'",
    "'-ac', '1'", "'+faststart'", 'TARGET_LUFS = -16.0', 'EDGE_SILENCE_S = 0.25', "'aac_low'"]) {
    assert.ok(renderer.includes(needle), needle);
  }
  const uploader = read('scripts/academy-voice/uploadNarration.mjs');
  for (const needle of ["BUCKET = 'academy-voice'", "allowedMimeTypes: ['audio/mp4']", 'public: true',
    "'public, max-age=31536000, immutable'", 'upsert: false', 'createBucket']) {
    assert.ok(uploader.includes(needle), needle);
  }
});

test('Spanish lesson numbers keep uno before a verb while card quantities agree', () => {
  assert.equal(speakable('En la lección 1 viste 1 carta.', 'es'), 'En la lección uno viste una carta.');
});

test('the two-card draw formula speaks both divisors in either language', () => {
  const formula = '1 − ((47 − outs)/47 × (46 − outs)/46)';
  assert.equal(speakable(formula, 'en').match(/divided by/g)?.length, 2);
  assert.equal(speakable(formula, 'es').match(/dividido entre/g)?.length, 2);
});

test('Spanish narration agrees with the noun without changing labels, stakes or decimals', () => {
  assert.equal(speakable('1BB, 21BB, 91BB y 500BB', 'es'),
    'una ciega grande, veintiuna ciegas grandes, noventa y una ciegas grandes y quinientas ciegas grandes');
  assert.equal(speakable('21 años y 1,326 combinaciones', 'es'), 'veintiún años y mil trescientas veintiséis combinaciones');
  assert.equal(speakable('200 fichas, 1,500 fichas y 300 jugadores', 'es'),
    'doscientas fichas, mil quinientas fichas y trescientos jugadores');
  assert.equal(speakable('Lección 1 y 1 ficha', 'es'), 'Lección uno y una ficha');
  assert.equal(speakable('1.5BB y 2.5BB', 'es'), 'uno punto cinco ciegas grandes y dos punto cinco ciegas grandes');
  assert.equal(speakable('1 out', 'es', { loanwords: false }), 'un out');
  assert.equal(speakable('En 1/2, apuesta 1/3 del bote.', 'es'), 'En uno dos, apuesta un tercio del bote.');
  assert.equal(speakable('21BB and 1,326 hands'), 'twenty-one big blinds and one thousand three hundred twenty-six hands');
});

test('the voice encoder checks decoded AAC true peaks before publishing each file', () => {
  // Simulate AAC overshoot without requiring a model, ffmpeg or soundfile in CI.
  execFileSync('python3', ['-B', '-c', String.raw`
import sys
from unittest.mock import Mock, patch
sys.path.insert(0, 'scripts/academy-voice')
import renderNarration as renderer

def check(peaks, should_publish):
    filters = []
    def ffmpeg(args):
        audio_filter = args[args.index('-af') + 1]
        if 'ebur128' in audio_filter:
            assert args[1] == 'demo.part.m4a' and 'peak=true' in audio_filter
            return 'True peak:\n  Peak: %s dBFS' % next(peaks)
        assert args[1].endswith('voice.wav')
        if 'print_format=json' in audio_filter:
            return '{"input_i":"-22","input_tp":"-2","input_lra":"5","input_thresh":"-31","target_offset":"0"}'
        filters.append(audio_filter)
        return ''
    with patch.dict(sys.modules, {'soundfile': Mock()}), patch.object(renderer, 'run_ffmpeg', ffmpeg), \
            patch.object(renderer.os, 'replace') as publish, patch.object(renderer.os, 'remove') as remove:
        try:
            renderer.encode([], 'demo')
        except RuntimeError as error:
            assert not should_publish and 'true peak limit' in str(error)
        if should_publish:
            publish.assert_called_once_with('demo.part.m4a', 'demo')
            assert len(filters) == 2 and filters[0] != filters[1]
        else:
            publish.assert_not_called()
            remove.assert_called_once_with('demo.part.m4a')

check(iter([1.5, -0.5]), True)
check(iter([0.2] * 8), False)
`]);
});
