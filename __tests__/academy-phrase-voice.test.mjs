// The glossary terms and the First Night dealer callouts play the same
// recorded voice as the lessons (public/academy/voice/phrases.json), and fall
// back to the browser's speech only for a line with no recording.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PHRASE_MANIFEST_URL, PHRASE_VOICE_BASE, cachedPhraseManifest, loadPhraseManifest, phraseVoiceUrl, playPhrase, stopPhrase,
} from '../src/lib/academy/phraseVoice.mjs';
import { VOICE_BASE } from '../src/lib/academy/lessonVoice.mjs';

const manifest = JSON.parse(fs.readFileSync('public/academy/voice/phrases.json', 'utf8'));
const read = (file) => fs.readFileSync(file, 'utf8');

test('phrase URLs are exact contract files and nothing else', () => {
  assert.equal(PHRASE_VOICE_BASE, VOICE_BASE);
  const key = Object.keys(manifest.phrases).find((name) => name.startsWith('dealer:'));
  assert.match(phraseVoiceUrl(manifest, key, 'en'), /^https:\/\/kuklfnapbkmacvwxktbh\.supabase\.co\/storage\/v1\/object\/public\/academy-voice\/en\/[0-9a-f]{64}\.m4a$/);
  assert.equal(phraseVoiceUrl(manifest, key, 'es'), null);
  assert.equal(phraseVoiceUrl(manifest, 'lingo:../../x', 'en'), null);
  assert.equal(phraseVoiceUrl({ ...manifest, base: 'https://evil.example/academy-voice' }, key, 'en'), null);
  assert.equal(phraseVoiceUrl({ ...manifest, phrases: { [key]: { en: 'not-a-hash' } } }, key, 'en'), null);
});

test('a line plays its recording, and speaks only when there is none', async () => {
  const played = [];
  const spoken = [];
  class FakeAudio { play() { played.push(this.src); return Promise.resolve(); } pause() {} }
  globalThis.window = {
    Audio: FakeAudio,
    speechSynthesis: { cancel() {}, speak(utterance) { spoken.push([utterance.text, utterance.lang]); } },
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
  };
  try {
    await loadPhraseManifest(async (url) => {
      assert.equal(url, PHRASE_MANIFEST_URL);
      return { ok: true, json: async () => manifest };
    });
    assert.ok(cachedPhraseManifest());
    const key = Object.keys(manifest.phrases).find((name) => name.startsWith('lingo-es:'));
    playPhrase({ key, lang: 'es', text: 'el texto' });
    assert.deepEqual(played, [phraseVoiceUrl(manifest, key, 'es')]);
    assert.deepEqual(spoken, []);
    playPhrase({ key: 'lingo:not-a-term', lang: 'en', text: 'A new term.' });
    assert.deepEqual(spoken, [['A new term.', 'en-US']]);
    stopPhrase();
  } finally {
    delete globalThis.window;
  }
});

test('the Lingo Vault, the Lingo page and the dealer callouts use the recorded voice', () => {
  assert.match(read('src/components/training/academy/LingoEncyclopediaModal.jsx'), /key: 'lingo:' \+ slug/);
  const page = read('pages/hub/poker-academy/lingo.js');
  assert.match(page, /speakTerm\('lingo-term:' \+ entry\.slug/);
  assert.match(page, /speakTerm\('lingo-es:' \+ entry\.slug/);
  assert.match(read('src/components/training/academy/FirstNightCasinoWalkthrough.jsx'), /playPhrase\(\{ key: 'dealer:' \+ callout\.id/);
});
