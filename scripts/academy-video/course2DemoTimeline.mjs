/**
 * Timing, WebVTT captions and transcripts for the Course 2 demonstrations.
 * Pure functions shared by the renderer and the contract tests: each frame of
 * a script holds for `dur` seconds and carries one caption cue per language.
 */

const LEAD = 0.1;

function stamp(seconds) {
  const ms = Math.round(seconds * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  return `${h}:${m}:${s}.${String(ms % 1000).padStart(3, '0')}`;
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
