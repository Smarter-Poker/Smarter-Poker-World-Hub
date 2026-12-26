/** Player survey constants. Diamonds and chips are play money with no cash value. */

export const SURVEY_VERSION = 1;
export const SURVEY_REWARD_KEY = 'player_profile_survey';
export const SURVEY_REWARD_DIAMONDS = 1000;
/** The survey's length on every screen: real players took 7 minutes (median, December 2026). */
export const SURVEY_MINUTES = 7;
export const SURVEY_PATH = '/hub/player-survey';
export const SURVEY_FEATURED_ID = 'player-survey';
export const SURVEY_PROVIDER = 'smarterpoker';
export const MIN_TOTAL_SECONDS = 90;
export const MEDIAN_FLOOR_SECONDS = 150;
export const SPEED_MEDIAN_FRACTION = 0.4;
export const MS_PER_WORD = 250;
export const MIN_READ_FLOOR_MS = 1500;
export const TOO_FAST_RATIO = 0.5;
export const ATTENTION_MISS_FAIL = 2;
export const RETAKE_WAIT_MS = 24 * 60 * 60 * 1000;
export const MAX_ATTEMPTS = 2;
export const REFERRAL_CHIP_AMOUNT = 10;
export const KINGS_CLUB_UUID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
export const MIDWAY_UNION_UUID = 'fade0000-0000-0000-0000-000000000001';
export const FAKE_POKER_SITE_ID = 'riverbank_poker';
export const QUALITY_FAIL_MESSAGE = "Some answers didn't pass our quality check. You can retake it in 24 hours.";
export const QUALITY_FAIL_FINAL_MESSAGE = "Some answers didn't pass our quality check.";

/** True when the survey has nothing left to give this player: paid, or failed for good. */
export function surveyIsOver(row) {
  if (row?.rewarded_at) return true;
  return row?.status === 'failed' && Number(row.attempt_count || 0) >= MAX_ATTEMPTS;
}
