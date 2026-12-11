/**
 * Timing, WebVTT captions and narration bookkeeping for the re-made Course 1
 * clips (course1ClipScripts.mjs). Pure functions shared by the renderer, the
 * narration recorder and the contract test
 * __tests__/academy-course1-clips.test.mjs.
 *
 * Every cue is one recording. A cue's caption starts when its voice starts
 * and ends CUE_TAIL seconds after it stops; the next cue follows after
 * CUE_GAP seconds (FRAME_GAP when the picture changes). A clip lasts a whole
 * number of seconds, rounded up after the last cue and END_HOLD, so the
 * `seconds` in lessonVideos.json / academyBonusVideos.json is the MP4 length.
 *
 * Without recordings (a silent render for frame checks) every cue is
 * estimated at ESTIMATED_WORDS_PER_SECOND, the pace of the published clips.
 */
import { createHash } from 'node:crypto';
import { clipCues } from './course1ClipScripts.mjs';

export const LEAD_IN = 0.45;
export const CUE_TAIL = 0.2;
export const CUE_GAP = 0.35;
export const FRAME_GAP = 0.6;
export const END_HOLD = 0.7;
export const ESTIMATED_WORDS_PER_SECOND = 2.6;
/** Seconds of crossfade between two pictures. */
export const CROSSFADE = 0.35;

/** The narration voice: the Academy reader voice model at its pinned revision, voice af_heart. */
export const CLIP_VOICE = Object.freeze({
  model: 'hexgrad/Kokoro-82M',
  revision: 'f3ff3571791e39611d31c381e3a41a3af07b4987',
  voice: 'af_heart',
  speed: 1,
  sampleRate: 24000,
});

/** Identifies the exact words and voice a recording was made from. */
export function scriptHash(script) {
  return createHash('sha256').update(JSON.stringify({ cues: clipCues(script), voice: CLIP_VOICE })).digest('hex').slice(0, 16);
}

export function estimateSpoken(text) {
  return text.split(/\s+/).filter(Boolean).length / ESTIMATED_WORDS_PER_SECOND;
}

const round3 = (n) => Math.round(n * 1000) / 1000;

/**
 * { seconds, cues: [{ start, end, text, frame, index }], frames: [{ start, end }] }
 * `spoken` is the recorded length of every cue in order, or null to estimate.
 */
export function buildClipTimeline(script, spoken = null) {
  const texts = clipCues(script);
  if (spoken && spoken.length !== texts.length) throw new Error('narration timings do not match the cues; re-record the clip');
  const cues = [];
  let at = LEAD_IN;
  let index = 0;
  script.frames.forEach((frame, f) => {
    frame.cues.forEach((text, c) => {
      if (index > 0) at += c === 0 ? FRAME_GAP : CUE_GAP;
      const length = spoken ? spoken[index] : estimateSpoken(text);
      const start = round3(at);
      const end = round3(at + length + CUE_TAIL);
      cues.push({ start, end, text, frame: f, index });
      at = end;
      index += 1;
    });
  });
  const seconds = Math.ceil(at + END_HOLD);
  const frames = script.frames.map((_, f) => {
    const first = cues.find((cue) => cue.frame === f);
    const next = cues.find((cue) => cue.frame === f + 1);
    return { start: f === 0 ? 0 : round3(first.start - FRAME_GAP / 2), end: next ? round3(next.start - FRAME_GAP / 2) : seconds };
  });
  return { seconds, cues, frames };
}

function stamp(seconds) {
  const ms = Math.round(seconds * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  return `${h}:${m}:${s}.${String(ms % 1000).padStart(3, '0')}`;
}

/**
 * Break a caption at spaces into at most two lines: one line when it fits in
 * `width` characters, otherwise two lines split at the space nearest the middle.
 */
export function wrapCaption(text, width = 44) {
  const words = text.split(/\s+/).filter(Boolean);
  const whole = words.join(' ');
  if (whole.length <= width) return [whole];
  let best = 1;
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    const a = words.slice(0, i).join(' ').length;
    const b = words.slice(i).join(' ').length;
    const score = Math.max(a, b);
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

export function clipVtt(timeline) {
  const body = timeline.cues.map((cue) => `${stamp(cue.start)} --> ${stamp(cue.end)}\n${wrapCaption(cue.text).join('\n')}`).join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}

/**
 * A published caption track moved onto a new recording: every cue keeps its
 * words and line breaks exactly and takes the timing of the same cue in
 * `timeline`. Used for a clip whose English words did not change when it was
 * moved in-house, so its Spanish track still translates it cue for cue; no
 * Spanish word is written or edited here. Throws when the cue counts differ.
 */
export function retimeVtt(vtt, timeline) {
  const blocks = String(vtt).trim().split(/\r?\n\s*\r?\n/).slice(1)
    .map((block) => block.split(/\r?\n/).filter((line) => !/-->/.test(line) && !/^\d+$/.test(line.trim())))
    .filter((lines) => lines.join('').trim());
  if (blocks.length !== timeline.cues.length) throw new Error(`the track has ${blocks.length} cues but the recording has ${timeline.cues.length}`);
  const body = timeline.cues.map((cue, i) => `${stamp(cue.start)} --> ${stamp(cue.end)}\n${blocks[i].join('\n')}`).join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}

/** The words of a WebVTT file, cue by cue (wrapped lines joined with a space). */
export function vttCueTexts(vtt) {
  return String(vtt).trim().split(/\r?\n\s*\r?\n/).slice(1)
    .map((block) => block.split(/\r?\n/).filter((line) => !/-->/.test(line) && !/^\d+$/.test(line.trim())).join(' ').trim())
    .filter(Boolean);
}

/** Duration in seconds of an MP4 file from its movie header (mvhd), without ffprobe. */
export function mp4Duration(buffer) {
  const find = (start, end, type) => {
    let at = start;
    while (at + 8 <= end) {
      let size = buffer.readUInt32BE(at);
      const name = buffer.toString('latin1', at + 4, at + 8);
      let header = 8;
      if (size === 1) { size = Number(buffer.readBigUInt64BE(at + 8)); header = 16; }
      if (size === 0) size = end - at;
      if (name === type) return { start: at + header, end: at + size };
      at += size;
    }
    return null;
  };
  const moov = find(0, buffer.length, 'moov');
  if (!moov) throw new Error('no moov box');
  const mvhd = find(moov.start, moov.end, 'mvhd');
  if (!mvhd) throw new Error('no mvhd box');
  const version = buffer[mvhd.start];
  if (version === 1) {
    const timescale = buffer.readUInt32BE(mvhd.start + 20);
    return Number(buffer.readBigUInt64BE(mvhd.start + 24)) / timescale;
  }
  const timescale = buffer.readUInt32BE(mvhd.start + 12);
  return buffer.readUInt32BE(mvhd.start + 16) / timescale;
}

/** The whole seconds a clip's metadata states for an MP4 of this length (published clips round up). */
export function statedSeconds(duration) {
  return Math.ceil(duration - 0.001);
}
