import { narrationPartsForPage } from './narrationScript.mjs';
import { readAlongPlan, renderedSentences, sentenceTimeline, voiceHashFromUrl } from './readAlong.mjs';

export function filmCues(page, language, voice, duration, timings) {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const plan = readAlongPlan(page, language, voiceHashFromUrl(voice));
  if (!plan?.sentences.length) return [];
  // The spoken Spanish script uses phonetic spellings for the voice model.
  // Keep the original poker vocabulary on screen and the recorded clock.
  const lines = language === 'es'
    ? renderedSentences(narrationPartsForPage(page, { lang: language, loanwords: false }).text)
    : plan.sentences;
  if (lines.length !== plan.sentences.length) return [];
  const timeline = sentenceTimeline(plan.sentences, duration, undefined, timings);
  return (timeline || []).map((span, i) => ({ ...span, text: lines[i].text }));
}

export function timeLabel(seconds) {
  const t = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}

export function filmSpot(topic, index, language, seconds, cue, issue) {
  const time = timeLabel(seconds);
  return {
    label: [topic, index + 1, language, time].join(' · '),
    excerpt: [issue, topic, 'Page ' + (index + 1), language, time, cue].filter(Boolean).join('\n'),
  };
}
