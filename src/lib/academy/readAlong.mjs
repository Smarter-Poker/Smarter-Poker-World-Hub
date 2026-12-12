/**
 * POKER ACADEMY READ-ALONG: which sentence the recorded voice is saying now.
 * ===========================================================================
 * Each page recording is rendered by scripts/academy-voice/renderNarration.py
 * from narrationTextForPage(page): 0.25 s of silence, then every sentence
 * (split by the same rule as split_sentences below) followed by the silence
 * VOICE.pauses gives its last mark, and the final pause replaced by another
 * 0.25 s. There is no per-sentence timestamp file, so the timeline is
 * rebuilt from what is known exactly (the edges and every pause) and what is
 * not (how long each sentence is spoken) is shared out by its spoken letters,
 * scaled to the file's real duration.
 *
 * Nothing is guessed about the text: a plan is made only when the page's
 * narration hashes to the very file that is playing (narrationHash), so a
 * stale manifest or an edited lesson yields no plan and no highlight.
 * Sentences that read page text aloud (the title, the copy, each block, the
 * question and its options) carry a target in the page; spoken descriptions of
 * figures (cards, chips, seats, math) have none and highlight nothing.
 *
 * Pure: no DOM. readAlongDom.mjs applies a plan to the reader page.
 * ===========================================================================
 */

import { VOICE, narrationHash, narrationPartsForPage } from './narrationScript.mjs';

/** Silence before the first and after the last sentence of every recording (renderNarration.py EDGE_SILENCE_S). */
export const READ_ALONG_EDGE_S = 0.25;
/** renderNarration.py MAX_SENTENCE_CHARS: a longer sentence is split at a comma. */
export const MAX_SENTENCE_CHARS = 380;

// renderNarration.py SENTENCE_END: a sentence ends at . ? ! : ; followed by
// whitespace and then a quote, an opening ¿ or ¡, or a letter.
const SENTENCE_END = /([.?!:;])(\s+)(?=["¿¡A-Za-zÁÉÍÓÚÑáéíóúñ])/g;
const PYTHON_SPACE = /^\s+|\s+$/g;

/**
 * The sentences the renderer speaks, in order, each with its character range
 * in `text`. A port of renderNarration.py split_sentences().
 */
export function renderedSentences(text) {
  const source = String(text || '');
  const pieces = [];
  let last = 0;
  SENTENCE_END.lastIndex = 0;
  for (let match = SENTENCE_END.exec(source); match; match = SENTENCE_END.exec(source)) {
    const cut = match.index + 1;
    pieces.push([last, cut]);
    last = cut + match[2].length;
  }
  pieces.push([last, source.length]);
  const sentences = [];
  for (let [start, end] of pieces) {
    const raw = source.slice(start, end);
    const lead = raw.length - raw.replace(/^\s+/, '').length;
    const trail = raw.length - raw.replace(/\s+$/, '').length;
    start += lead;
    end -= trail;
    if (end <= start) continue;
    while (end - start > MAX_SENTENCE_CHARS) {
      const cut = source.slice(start, start + MAX_SENTENCE_CHARS).lastIndexOf(', ');
      if (cut < 80) break;
      sentences.push({ text: source.slice(start, start + cut + 1), start, end: start + cut + 1 });
      start += cut + 2;
      while (start < end && /\s/.test(source[start])) start += 1;
    }
    sentences.push({ text: source.slice(start, end), start, end });
  }
  return sentences.filter((sentence) => sentence.text.replace(PYTHON_SPACE, ''));
}

/** Seconds of silence after a sentence, by its last mark (renderNarration.py pause_after). */
export function pauseAfter(sentence, pauses = VOICE.pauses) {
  const mark = String(sentence || '').trimEnd().slice(-1);
  return Number(pauses[mark] ?? pauses[','] ?? 0.22);
}

/**
 * How long a sentence takes to say, in relative units: its letters and
 * digits, plus a short breath for each comma, colon or dash inside it (the
 * voice model pauses there on its own).
 */
export function sentenceWeight(sentence) {
  const text = String(sentence || '');
  const letters = (text.match(/[\p{L}\p{N}]/gu) || []).length;
  const breaths = (text.slice(0, -1).match(/[,;:–—]/g) || []).length;
  return letters + breaths * 3;
}

// Plausible speaking speeds, in letters per second at the recorded pace. A
// duration outside this range means the file is not the expected recording.
const MIN_LETTERS_PER_SECOND = 5;
const MAX_LETTERS_PER_SECOND = 40;

// Bounded tolerance (ms) for cross-browser AAC decoder padding differences
// (e.g. Safari/WebKit CoreAudio vs Chromium/ffprobe) so exact timings never
// silently fall back to character estimation over a minor container rounding delta.
const EXACT_TIMING_PADDING_TOLERANCE_MS = 120;

function exactTimelineFromMs(exactTimings, count, durationSec) {
  if (!Array.isArray(exactTimings) || exactTimings.length !== count) return null;
  const durationMs = durationSec * 1000;
  const maxMs = durationMs + EXACT_TIMING_PADDING_TOLERANCE_MS;
  const timeline = [];
  let prevEnd = 0;
  for (let i = 0; i < count; i++) {
    const span = exactTimings[i];
    if (!Array.isArray(span) || span.length !== 2) return null;
    const startMs = span[0];
    const endMs = span[1];
    if (typeof startMs !== 'number' || typeof endMs !== 'number') return null;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
    if (startMs < 0 || endMs <= startMs || endMs > maxMs) return null;
    if (i > 0 && startMs < prevEnd) return null;
    const clampedEndMs = Math.min(endMs, durationMs);
    if (clampedEndMs <= startMs) return null;
    timeline.push({ start: startMs / 1000, end: clampedEndMs / 1000 });
    prevEnd = endMs;
  }
  return timeline;
}

/**
 * Start and end time (seconds into the file) of every sentence. When valid
 * exact millisecond [startMs, endMs] spans from the renderer are available
 * and match sentences.length (monotonic, finite, within duration), those
 * exact spans are used with zero drift. Otherwise falls back smoothly to the
 * weighted-pause estimate where each window runs until the next sentence
 * starts, so the highlight holds through the pause instead of blinking off.
 * Null when the duration cannot be this recording.
 */
export function sentenceTimeline(sentences, duration, pauses = VOICE.pauses, exactTimings = null) {
  const list = Array.isArray(sentences) ? sentences.map((s) => (typeof s === 'string' ? s : s?.text || '')) : [];
  const total = Number(duration);
  if (!list.length || !Number.isFinite(total) || total <= 0) return null;
  if (exactTimings) {
    const exact = exactTimelineFromMs(exactTimings, list.length, total);
    if (exact) return exact;
  }
  const gaps = list.map((text, index) => (index === list.length - 1 ? READ_ALONG_EDGE_S : pauseAfter(text, pauses)));
  const silence = READ_ALONG_EDGE_S + gaps.reduce((sum, gap) => sum + gap, 0);
  const speech = total - silence;
  const weights = list.map(sentenceWeight);
  const weight = weights.reduce((sum, value) => sum + value, 0);
  if (speech <= 0 || weight <= 0) return null;
  const rate = weight / speech;
  if (rate < MIN_LETTERS_PER_SECOND || rate > MAX_LETTERS_PER_SECOND) return null;
  const timeline = [];
  let at = READ_ALONG_EDGE_S;
  list.forEach((text, index) => {
    const spoken = weights[index] / rate;
    const start = index === 0 ? 0 : at;
    at += spoken + gaps[index];
    timeline.push({ start, end: index === list.length - 1 ? total : at });
  });
  return timeline;
}

/** The index of the sentence being said at `time`, or -1 outside the file. */
export function sentenceAtTime(timeline, time) {
  const t = Number(time);
  if (!Array.isArray(timeline) || !timeline.length || !Number.isFinite(t) || t < 0) return -1;
  if (t >= timeline[timeline.length - 1].end) return -1;
  let low = 0;
  let high = timeline.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (timeline[mid].start <= t) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** The recording hash in a voice file URL (.../en/<hash>.m4a), or null. */
export function voiceHashFromUrl(url) {
  return /\/(?:en|es)\/([0-9a-f]{64})\.m4a$/.exec(String(url || ''))?.[1] || null;
}

/**
 * The read-along plan of one reader page for the recording `expectedHash`:
 *   { hash, sentences: [{ text, target }] }
 * where target is { field, index, of } (sentence `index` of the `of`
 * sentences the voice reads from the page text marked data-narration=field)
 * or null. Null when the page's narration is not that recording.
 */
export function readAlongPlan(page, lang, expectedHash) {
  const language = lang === 'es' ? 'es' : 'en';
  const { text, parts } = narrationPartsForPage(page, { lang: language });
  if (!text) return null;
  const hash = narrationHash(text, language);
  if (!expectedHash || hash !== expectedHash) return null;
  const sentences = renderedSentences(text).map((sentence) => ({ ...sentence, target: null }));
  for (const part of parts) {
    if (!part.field) continue;
    const inside = sentences.filter((sentence) => sentence.start >= part.start && sentence.end <= part.end);
    if (!inside.length) continue;
    if (part.field === 'options') {
      // "Choose one: A; B; or C." is said as the lead-in, then one sentence per option.
      const optionCount = Array.isArray(page?.question?.options) ? page.question.options.length : 0;
      const spokenOptions = inside.slice(1);
      if (optionCount && spokenOptions.length === optionCount) {
        spokenOptions.forEach((sentence, index) => { sentence.target = { field: 'option-' + index, index: 0, of: 1 }; });
      }
      continue;
    }
    inside.forEach((sentence, index) => { sentence.target = { field: part.field, index, of: inside.length }; });
  }
  return { hash, sentences: sentences.map(({ text: said, target }) => ({ text: said, target })) };
}

/**
 * Character ranges of the sentences in text shown on the page, split the
 * way a reader sees them: after . ? ! : ; and any closing quote or bracket,
 * before the next word, number or card. Used to find sentence `index` of
 * `of` inside a page element; when the counts differ the whole element is
 * highlighted instead.
 */
export function displaySentenceRanges(text) {
  const source = String(text || '');
  const ranges = [];
  const boundary = /[.?!:;]["'”’)\]]*(\s+)(?=\S)/g;
  let start = 0;
  for (let match = boundary.exec(source); match; match = boundary.exec(source)) {
    const end = match.index + match[0].length - match[1].length;
    ranges.push([start, end]);
    start = end + match[1].length;
  }
  ranges.push([start, source.length]);
  return ranges
    .map(([from, to]) => {
      const slice = source.slice(from, to);
      const lead = slice.length - slice.replace(/^\s+/, '').length;
      const trail = slice.length - slice.replace(/\s+$/, '').length;
      return [from + lead, to - trail];
    })
    .filter(([from, to]) => to > from);
}

/**
 * Where in an element's text to highlight for a target: [start, end] for the
 * one sentence when the element shows exactly `of` sentences, else the whole
 * text. Null when there is no text.
 */
export function targetTextRange(text, target) {
  const source = String(text || '');
  const whole = displaySentenceRanges(source);
  if (!whole.length) return null;
  const all = [whole[0][0], whole[whole.length - 1][1]];
  if (!target || target.of <= 1) return all;
  return whole.length === target.of ? whole[target.index] || all : all;
}
