/**
 * Server-side survey quality scoring. The client never decides a pass.
 */

import {
  ATTENTION_MISS_FAIL,
  FAKE_POKER_SITE_ID,
  MEDIAN_FLOOR_SECONDS,
  MIN_TOTAL_SECONDS,
  QUALITY_FAIL_FINAL_MESSAGE,
  QUALITY_FAIL_MESSAGE,
  SPEED_MEDIAN_FRACTION,
  TOO_FAST_RATIO,
} from './constants.mjs';
import { ATTENTION_QUESTIONS, QUESTION_BY_ID } from './questions.mjs';
import { minReadMs } from './readingFloor.mjs';
import { zipAgreesWithState } from './zipState.mjs';

const AGE_BIRTH = {
  '18_24': '2002_2008',
  '25_34': '1992_2001',
  '35_44': '1982_1991',
  '45_54': '1972_1981',
  '55_64': '1962_1971',
  '65_plus': '1961_earlier',
};

const AGE_MAX_YEARS = {
  '18_24': 8,
  '25_34': 18,
  '35_44': 28,
  '45_54': 38,
  '55_64': 48,
  '65_plus': 70,
};

const YEARS_MIN = {
  under_1: 0,
  '1_3': 1,
  '4_7': 4,
  '8_15': 8,
  '16_plus': 16,
};

const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890'];

export { minReadMs };

export function medianFloorSeconds(observedMedianSeconds) {
  const observed = Number(observedMedianSeconds);
  if (Number.isFinite(observed) && observed > 0) return Math.max(MEDIAN_FLOOR_SECONDS, observed);
  return MEDIAN_FLOOR_SECONDS;
}

export function totalTimeFloorSeconds(observedMedianSeconds) {
  const median = medianFloorSeconds(observedMedianSeconds);
  return Math.max(MIN_TOTAL_SECONDS, Math.round(median * SPEED_MEDIAN_FRACTION));
}

function asList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item));
  if (value == null || value === '') return [];
  return [String(value)];
}

function realWords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 2 && /[aeiouy]/.test(word));
}

export function openEndedIssue(text, prompt) {
  const raw = String(text || '').trim();
  if (raw.length < 8) return 'too_short';
  if (/(.)\1{4,}/.test(raw)) return 'repeated_characters';
  const compact = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (KEYBOARD_ROWS.some((row) => compact.includes(row.slice(0, 5)) || compact === row)) {
    return 'keyboard_mash';
  }
  const promptNorm = String(prompt || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const answerNorm = raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (promptNorm && (answerNorm === promptNorm || answerNorm.includes(promptNorm))) return 'copied_prompt';
  if (realWords(raw).length < 3) return 'too_few_words';
  const letters = compact.length;
  const vowels = (compact.match(/[aeiouy]/g) || []).length;
  if (letters >= 8 && vowels / letters < 0.15) return 'gibberish';
  return null;
}

function gridValues(answer) {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return [];
  return Object.values(answer).map((value) => String(value));
}

function isStraightLine(answer) {
  const values = gridValues(answer);
  if (values.length < 2) return false;
  return values.every((value) => value === values[0]);
}

export function consistencyFlags(answers) {
  const flags = [];
  const age = answers.age_range;
  const birth = answers.birth_year;
  if (age && birth && AGE_BIRTH[age] && AGE_BIRTH[age] !== birth) {
    flags.push('age_birth_mismatch');
  }
  const years = answers.years_playing;
  if (age && years && AGE_MAX_YEARS[age] != null && YEARS_MIN[years] != null) {
    if (YEARS_MIN[years] > AGE_MAX_YEARS[age]) flags.push('years_exceed_age');
  }
  const stakes = answers.stakes_range;
  const bankroll = answers.bankroll_range;
  if ((stakes === 'high' || stakes === 'mid') && bankroll === 'under_200') {
    flags.push('stakes_bankroll_mismatch');
  }
  if (answers.country === 'US' && !zipAgreesWithState(answers.postal_code, answers.region)) {
    flags.push('zip_state_mismatch');
  }
  return flags;
}

function isMissing(question, value) {
  if (question.required === false || question.optional) return false;
  if (question.type === 'multi') return !Array.isArray(value) || value.length === 0;
  if (question.type === 'grid') {
    return !value || typeof value !== 'object' || (question.rows || []).some((row) => !value[row.id]);
  }
  if (question.type === 'slider') {
    const n = Number(value ?? NaN);
    return !Number.isFinite(n) || n < question.min || n > question.max;
  }
  return value == null || String(value).trim() === '';
}

export function missingRequired(answers) {
  return Object.values(QUESTION_BY_ID)
    .filter((question) => isMissing(question, answers[question.id]))
    .map((question) => question.id);
}

const OPEN_IDS = ['open_play_more', 'open_improve'];

function sameText(a, b) {
  const left = String(a || '').trim().toLowerCase();
  return left !== '' && left === String(b || '').trim().toLowerCase();
}

/**
 * What the player must change in one answer, or null when it can be saved.
 * Told while the question is on screen, so it never costs an attempt.
 */
export function answerIssue(question, value, answers = {}) {
  if (isMissing(question, value)) {
    if (question.type === 'grid') return 'Choose One Answer In Every Row.';
    if (question.type === 'multi') return 'Select At Least One Answer.';
    return 'Please Answer This Question.';
  }
  if (question.type !== 'open') return null;
  const issue = openEndedIssue(value, question.prompt);
  if (issue === 'too_short' || issue === 'too_few_words') return 'Please Write A Little More. Use At Least Three Words.';
  if (issue === 'copied_prompt') return 'Please Answer In Your Own Words Instead Of Repeating The Question.';
  if (issue) return 'Please Write Your Answer In Real Words.';
  if (OPEN_IDS.some((id) => id !== question.id && sameText(value, answers[id]))) {
    return 'This Matches Your Other Written Answer. Please Give A Different One.';
  }
  return null;
}

/** The first saved answer that still needs the player, in the order they see them. */
export function firstAnswerToFix(answers = {}, order = Object.keys(QUESTION_BY_ID)) {
  for (const id of [...new Set([...order, ...Object.keys(QUESTION_BY_ID)])]) {
    const question = QUESTION_BY_ID[id];
    const message = question ? answerIssue(question, answers[id], answers) : null;
    if (message) return { questionId: id, message };
  }
  return null;
}

/**
 * @param {object} input
 * @param {Record<string, unknown>} input.answers
 * @param {Record<string, number>} input.timingsMs questionId -> elapsed ms
 * @param {number} input.totalSeconds
 * @param {number} [input.medianSeconds]
 */
export function scoreSurveyQuality({ answers = {}, timingsMs = {}, totalSeconds = 0, medianSeconds = null }) {
  const flags = [];
  let score = 100;

  const missing = missingRequired(answers);
  if (missing.length) {
    flags.push('missing_required');
    score -= 40;
  }

  let attentionMisses = 0;
  for (const question of ATTENTION_QUESTIONS) {
    if (String(answers[question.id] || '') !== question.correct) {
      attentionMisses += 1;
      flags.push(`attention_miss:${question.id}`);
    }
  }
  const sites = asList(answers.sites_apps);
  if (sites.includes(FAKE_POKER_SITE_ID)) {
    attentionMisses += 1;
    flags.push('red_herring_site');
  }
  if (attentionMisses) score -= attentionMisses * 15;

  const contradictions = consistencyFlags(answers);
  flags.push(...contradictions);
  score -= contradictions.length * 12;

  const habitStraight = isStraightLine(answers.habit_grid);
  const interestStraight = isStraightLine(answers.interest_grid);
  if (habitStraight) flags.push('straight_line_habit_grid');
  if (interestStraight) flags.push('straight_line_interest_grid');
  if (habitStraight || interestStraight) score -= 20;
  if (habitStraight && interestStraight) {
    flags.push('zero_variance_grids');
    score -= 10;
  }

  const openA = openEndedIssue(answers.open_play_more, QUESTION_BY_ID.open_play_more.prompt);
  const openB = openEndedIssue(answers.open_improve, QUESTION_BY_ID.open_improve.prompt);
  if (openA) flags.push(`open_play_more:${openA}`);
  if (openB) flags.push(`open_improve:${openB}`);
  const sameOpen = sameText(answers.open_play_more, answers.open_improve);
  if (sameOpen) flags.push('open_answers_identical');
  if (openA || openB || sameOpen) score -= 25;

  let timed = 0;
  let tooFast = 0;
  for (const [id, question] of Object.entries(QUESTION_BY_ID)) {
    const elapsed = Number(timingsMs[id]);
    if (!Number.isFinite(elapsed)) continue;
    timed += 1;
    if (elapsed < minReadMs(question)) tooFast += 1;
  }
  if (timed > 0 && tooFast / timed > TOO_FAST_RATIO) flags.push('speeder_questions');

  const floor = totalTimeFloorSeconds(medianSeconds);
  if (Number(totalSeconds) < floor) {
    flags.push('speeder_total');
  }
  // Speed is recorded for review and is never a reason on its own. It rejects
  // only answers that also missed a reading check or contradict each other.
  const speeding = flags.includes('speeder_questions') || flags.includes('speeder_total');

  score = Math.max(0, Math.min(100, score));

  const hardFail = missing.length > 0
    || attentionMisses >= ATTENTION_MISS_FAIL
    || contradictions.length >= 2
    || (habitStraight && interestStraight)
    || Boolean(openA || openB || sameOpen)
    || (speeding && (attentionMisses > 0 || contradictions.length > 0));

  const passed = !hardFail && score >= 70;
  return {
    passed,
    score,
    flags,
    attentionMisses,
    missing,
    failMessage: passed ? null : QUALITY_FAIL_MESSAGE,
    finalFailMessage: QUALITY_FAIL_FINAL_MESSAGE,
  };
}

/** Sanitize one player survey answer against its question schema. */
export function sanitizeValue(question, value) {
  if (!question || typeof question !== 'object') return null;
  if (question.type === 'multi') {
    const allowed = new Set((question.options || []).map((item) => item.id));
    return (Array.isArray(value) ? value : []).map(String).filter((id) => allowed.has(id));
  }
  if (question.type === 'grid') {
    const rows = new Set((question.rows || []).map((item) => item.id));
    const cols = new Set((question.columns || []).map((item) => item.id));
    const out = {};
    if (value && typeof value === 'object') {
      for (const [row, col] of Object.entries(value)) {
        if (rows.has(row) && cols.has(String(col))) out[row] = String(col);
      }
    }
    return out;
  }
  if (question.type === 'slider') {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return Math.max(question.min, Math.min(question.max, Math.round(n)));
  }
  if (question.type === 'text' || question.type === 'open') {
    return String(value || '').trim().slice(0, question.maxLength || 280);
  }
  const allowed = new Set((question.options || []).map((item) => item.id));
  const id = String(value || '');
  return allowed.has(id) ? id : null;
}

/** True when a value is an answer this question can hold as it was sent. sanitizeValue only drops what is not. */
export function isWholeAnswer(question, value) {
  const kept = sanitizeValue(question, value);
  if (kept === null) return false;
  if (question.type === 'multi') return Array.isArray(value) && kept.length === value.length;
  if (question.type === 'grid') {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(kept).length === Object.keys(value).length;
  }
  return question.type === 'slider' ? kept === Number(value) : typeof value === 'string';
}

export function typedColumnsFromAnswers(answers = {}) {
  return {
    age_range: answers.age_range || null,
    birth_year: answers.birth_year || null,
    gender: answers.gender || null,
    country: answers.country || null,
    region: answers.region || null,
    postal_code: answers.postal_code || null,
    education: answers.education || null,
    employment: answers.employment || null,
    industry: answers.industry || null,
    household_income: answers.household_income || null,
    household_size: answers.household_size || null,
    marital_status: answers.marital_status || null,
    has_kids: answers.has_kids || null,
    home_ownership: answers.home_ownership || null,
    phone_os: answers.phone_os || null,
    years_playing: answers.years_playing || null,
    skill_rating: answers.skill_rating == null ? null : Number(answers.skill_rating),
    stakes_range: answers.stakes_range || null,
    bankroll_range: answers.bankroll_range || null,
    live_play_frequency: answers.live_frequency || null,
    heard_about: answers.heard_about || null,
    email_opt_in: answers.email_opt_in === 'yes',
    sms_opt_in: answers.sms_opt_in === 'yes',
    push_opt_in: answers.push_opt_in === 'yes',
  };
}
