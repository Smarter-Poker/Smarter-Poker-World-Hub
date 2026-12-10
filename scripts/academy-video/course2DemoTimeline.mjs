/**
 * Timing, WebVTT captions and transcripts for the Course 2 demonstrations.
 * Pure functions shared by the renderer and the contract tests: each frame of
 * a script holds for `dur` seconds and carries one caption cue per language,
 * and its English narration starts NARRATION_OFFSET seconds into the frame.
 */

const LEAD = 0.1;
/** Seconds from a frame's start to the start of its narration (inside the cue). */
export const NARRATION_OFFSET = 0.2;
/** Quiet time kept after the narration before the frame changes. */
const NARRATION_TAIL = 0.4;

function stamp(seconds) {
  const ms = Math.round(seconds * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  return `${h}:${m}:${s}.${String(ms % 1000).padStart(3, '0')}`;
}

/**
 * Lengthen a frame, in whole seconds, when its narration would not fit inside
 * its caption cue. `spoken` is the spoken length of each English cue.
 */
export function fitFramesToNarration(frames, spoken) {
  if (!Array.isArray(spoken) || spoken.length !== frames.length) {
    throw new Error('narration timings do not match the frames; run narrateCourse2Demos.py');
  }
  return frames.map((frame, i) => ({ ...frame, dur: Math.max(frame.dur, Math.ceil(NARRATION_OFFSET + spoken[i] + NARRATION_TAIL)) }));
}

export function buildDemoTimeline(script) {
  let at = 0;
  const cues = script.map((frame) => {
    const cue = { start: at + LEAD, end: at + frame.dur - LEAD, en: frame.cue.en, es: frame.cue.es };
    at += frame.dur;
    return cue;
  });
  return { seconds: at, cues };
}

export function demoVtt(timeline, lang) {
  const body = timeline.cues.map((cue, i) => `${i + 1}\n${stamp(cue.start)} --> ${stamp(cue.end)}\n${cue[lang]}`).join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}

export function demoTranscript(entry, timeline) {
  return {
    slug: entry.slug,
    lessonId: entry.lessonId,
    title: entry.title,
    seconds: timeline.seconds,
    en: timeline.cues.map((cue) => cue.en),
    es: timeline.cues.map((cue) => cue.es),
  };
}
