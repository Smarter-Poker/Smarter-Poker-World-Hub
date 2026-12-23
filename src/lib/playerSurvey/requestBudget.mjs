/**
 * Player survey request caps.
 * One signed-in player saves one answer at a time. The read floor is 1.5 seconds,
 * so an honest pace stays under 40 saves a minute. The cap leaves room for a retry.
 */

import { MIN_READ_FLOOR_MS } from './constants.mjs';

export const SURVEY_ANSWER_MIN_GAP_MS = MIN_READ_FLOOR_MS;

export const SURVEY_ANSWER_LIMIT = Object.freeze({
  max: 60,
  windowMs: 60_000,
  scope: 'player-survey-answer',
});
