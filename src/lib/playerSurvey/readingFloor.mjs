/**
 * How long a question takes to read. The score and the screen use this one rule.
 * It knows nothing about which questions are reading checks, so the page may
 * load it.
 */
import { MIN_READ_FLOOR_MS, MS_PER_WORD } from './constants.mjs';

export const SLOW_DOWN_PROMPT = 'Take A Moment To Read This One';

export function wordCount(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length;
}

/** Time to read the question itself. Nobody reads fifty states to find their own. */
export function minReadMs(question) {
  return Math.max(MIN_READ_FLOOR_MS, wordCount(question?.prompt) * MS_PER_WORD);
}

/**
 * True when a first answer came faster than its question can be read. Asked once
 * for a question, and the same way for every question.
 */
export function answeredTooFast(question, { shownAt, now, alreadyAnswered = false, alreadyAsked = false } = {}) {
  if (!question || alreadyAnswered || alreadyAsked || !Number.isFinite(shownAt)) return false;
  return now - shownAt < minReadMs(question);
}
