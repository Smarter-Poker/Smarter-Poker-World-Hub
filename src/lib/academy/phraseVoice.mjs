/**
 * POKER ACADEMY PHRASE VOICE: the recorded voice of short lines outside the
 * reader pages (glossary terms, the First Night dealer callouts and the
 * pages of Play Within Your Limits).
 * ===========================================================================
 * public/academy/voice/phrases.json lists one recording per line:
 *
 *   { "group": "phrases",
 *     "base": "https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice",
 *     "phrases": { "lingo:<slug>": { "en": "<hash>" }, "lingo-es:<slug>": { "es": "<hash>" },
 *                  "dealer:<callout id>": { "en": "<hash>" } } }
 *
 * playPhrase plays the recording through one shared Audio element, the same
 * Kokoro voice as the lessons. When a line has no recording yet, the manifest
 * has not loaded, or the file fails, it speaks the text with the browser's
 * speech synthesis instead, so a button never goes silent.
 *
 * Kept free of the lesson modules so the glossary pages stay light.
 * ===========================================================================
 */

export const PHRASE_VOICE_BASE = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice';
export const PHRASE_MANIFEST_URL = '/academy/voice/phrases.json';
const FILE = /^https:\/\/kuklfnapbkmacvwxktbh\.supabase\.co\/storage\/v1\/object\/public\/academy-voice\/(en|es)\/[0-9a-f]{8,128}\.m4a$/;
const HASH = /^[0-9a-f]{8,128}$/;
const KEY = /^(lingo|lingo-term|lingo-es|dealer|limits):[a-z0-9][a-z0-9-]*$/;

let cached = null;
let loading = null;
let audio = null;
let turn = 0;

/** The manifest when it has the contract shape, otherwise null. */
export function validPhraseManifest(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (data.group !== 'phrases' || data.base !== PHRASE_VOICE_BASE) return null;
  if (!data.phrases || typeof data.phrases !== 'object' || Array.isArray(data.phrases)) return null;
  return data;
}

/** The recording URL of one line in one language, or null. */
export function phraseVoiceUrl(manifest, key, lang = 'en') {
  if (!validPhraseManifest(manifest) || !KEY.test(String(key || '')) || (lang !== 'en' && lang !== 'es')) return null;
  const hash = manifest.phrases[key]?.[lang];
  if (typeof hash !== 'string' || !HASH.test(hash)) return null;
  const url = manifest.base + '/' + lang + '/' + hash + '.m4a';
  return FILE.test(url) ? url : null;
}

/** Loads the manifest once (same origin, cached by the browser). Never throws. */
export function loadPhraseManifest(fetchImpl = typeof fetch === 'function' ? fetch : null) {
  if (cached) return Promise.resolve(cached);
  if (!fetchImpl) return Promise.resolve(null);
  if (!loading) {
    loading = Promise.resolve()
      .then(() => fetchImpl(PHRASE_MANIFEST_URL))
      .then((response) => (response && response.ok ? response.json() : null))
      .then((data) => { cached = validPhraseManifest(data); if (!cached) loading = null; return cached; })
      .catch(() => { loading = null; return null; });
  }
  return loading;
}

export function cachedPhraseManifest() {
  return cached;
}

/** Stops whatever line is playing or being spoken. */
export function stopPhrase() {
  turn += 1;
  if (audio) {
    audio.onended = null;
    audio.onerror = null;
    try { audio.pause(); } catch { /* ignore */ }
  }
  try {
    if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
  } catch { /* ignore */ }
}

/** True when the browser can play a recording or speak a line. */
export function phraseVoiceSupported() {
  try {
    return typeof window !== 'undefined'
      && (typeof window.Audio === 'function' || (Boolean(window.speechSynthesis) && typeof window.SpeechSynthesisUtterance === 'function'));
  } catch {
    return false;
  }
}

/**
 * Plays one line: { key, lang, text, speechLang, rate, onEnd }. Its recording
 * when there is one, else the text spoken. onEnd runs once when this line
 * finishes or fails, never after another line has started.
 */
export function playPhrase({ key, lang = 'en', text, speechLang, rate = 1, onEnd } = {}) {
  stopPhrase();
  const mine = turn;
  let ended = false;
  const done = () => {
    if (ended || mine !== turn) return;
    ended = true;
    if (typeof onEnd === 'function') onEnd();
  };
  const speak = () => {
    if (mine !== turn) return;
    try {
      if (!text || typeof window === 'undefined' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') {
        done();
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.lang = speechLang || (lang === 'es' ? 'es-ES' : 'en-US');
      utterance.rate = 0.95 * rate;
      utterance.onend = done;
      utterance.onerror = done;
      window.speechSynthesis.speak(utterance);
    } catch {
      done();
    }
  };
  const url = phraseVoiceUrl(cached, key, lang);
  if (!url || typeof window === 'undefined' || typeof window.Audio !== 'function') {
    if (!cached) loadPhraseManifest();
    speak();
    return;
  }
  try {
    audio ||= new window.Audio();
    audio.onended = done;
    audio.onerror = speak;
    audio.playbackRate = rate;
    audio.src = url;
    const playing = audio.play();
    if (playing && typeof playing.catch === 'function') playing.catch(() => { if (mine === turn) speak(); });
  } catch {
    speak();
  }
}
