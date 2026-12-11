/**
 * Poker Academy entry first-screen A/B test (2026-12-11).
 *
 * WHO. A visitor whose Academy home shows "Your First Lesson" (no lesson
 * progress yet): new signups, paid visitors and guests. A learner already in
 * the course is never enrolled.
 *
 * VARIANTS. Both are the same #SmarterDesign course card with the same Start
 * button and the same true facts; only the headline block differs.
 *   a  Lesson:   names the first lesson, its page and its minutes (the card
 *                as it was before the test).
 *   b  Promise:  says what the course is: free, short lessons, five
 *                chapters, and how long Lesson 1 takes.
 * No urgency, no invented numbers: every figure is read from the curriculum.
 *
 * STICKY. The variant is drawn once and kept in localStorage
 * (ENTRY_EXPERIMENT_KEY), so a visitor sees the same first screen on every
 * visit. Both headline blocks are always in the page, stacked in one grid
 * cell, so the card is the same height whichever is shown: no layout shift.
 *
 * MEASURED through the existing anonymous Academy telemetry
 * (recordAcademyFunnelEvent -> academy_funnel_events), once per visitor each:
 *   academy_entry_exposure  the first screen was shown   result entry-<v>[-paid]
 *   academy_entry_start     Start was pressed            result entry-<v>[-paid]
 * "-paid" marks a visitor whose first touch was a paid campaign. The admin
 * report (buildEntryExperimentReport) shows starts over exposures per
 * variant and audience.
 */

export const ENTRY_EXPERIMENT_KEY = 'sp_academy_entry_ab_v1';
export const ENTRY_VARIANTS = Object.freeze(['a', 'b']);
export const ENTRY_VARIANT_NAMES = Object.freeze({ a: 'Lesson', b: 'Promise' });
export const ENTRY_EXPOSURE_EVENT = 'academy_entry_exposure';
export const ENTRY_START_EVENT = 'academy_entry_start';
export const ENTRY_EVENTS = Object.freeze([ENTRY_EXPOSURE_EVENT, ENTRY_START_EVENT]);
export const ENTRY_RESULT_RE = /^entry-(a|b)(-paid)?$/;

const PAID_MEDIUMS = ['cpc', 'ppc', 'paid', 'paid_search', 'paid_social', 'display', 'banner', 'cpm', 'ad', 'ads', 'sponsored', 'affiliate'];

function localStore() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readState(storage) {
  try {
    const parsed = JSON.parse(storage?.getItem(ENTRY_EXPERIMENT_KEY) || 'null');
    if (parsed && ENTRY_VARIANTS.includes(parsed.variant)) {
      return { variant: parsed.variant, exposed: parsed.exposed === true, started: parsed.started === true };
    }
  } catch { /* unreadable: draw again */ }
  return null;
}

function writeState(storage, state) {
  try {
    storage?.setItem(ENTRY_EXPERIMENT_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * The visitor's variant: the stored one, or a fair draw that is stored.
 * When storage is blocked the draw holds for this page only and nothing is
 * recorded (recordEntryStep needs a stored state), so an unstable visitor
 * never counts twice.
 */
export function assignEntryVariant({ storage = localStore(), random = Math.random } = {}) {
  const stored = readState(storage);
  if (stored) return { ...stored, persisted: true };
  const variant = random() < 0.5 ? 'a' : 'b';
  const state = { variant, exposed: false, started: false };
  return { ...state, persisted: writeState(storage, state) };
}

/** 'paid' when the stored first touch came from a paid campaign, else 'organic'. */
export function entryAudience(firstTouch) {
  if (!firstTouch || typeof firstTouch !== 'object') return 'organic';
  const medium = String(firstTouch.utm_medium || firstTouch.acquisition_utm_medium || '').trim().toLowerCase();
  const gclid = String(firstTouch.gclid || firstTouch.acquisition_gclid || '').trim();
  return PAID_MEDIUMS.includes(medium) || gclid ? 'paid' : 'organic';
}

export function entryResult(variant, audience) {
  return ENTRY_VARIANTS.includes(variant) ? `entry-${variant}${audience === 'paid' ? '-paid' : ''}` : null;
}

/**
 * Record exposure or start once per visitor. `record` is
 * recordAcademyFunnelEvent. A start is recorded only after an exposure, so
 * a variant's conversion rate can never pass 100%.
 */
export function recordEntryStep(step, { record, audience = 'organic', storage = localStore() } = {}) {
  if (!ENTRY_EVENTS.includes(step) || typeof record !== 'function') return false;
  const state = readState(storage);
  if (!state) return false;
  const field = step === ENTRY_EXPOSURE_EVENT ? 'exposed' : 'started';
  if (state[field]) return false;
  if (step === ENTRY_START_EVENT && !state.exposed) return false;
  if (!writeState(storage, { ...state, [field]: true })) return false;
  try {
    record({ eventType: step, result: entryResult(state.variant, audience) });
    return true;
  } catch {
    return false;
  }
}

/** The facts both variants print, all from the curriculum. */
export function entryFacts({ lessons = [], chapters = 0, firstLessonMinutes } = {}) {
  const minutes = Number(firstLessonMinutes);
  return {
    lessonCount: Array.isArray(lessons) ? lessons.length : 0,
    chapterCount: Math.max(0, Math.floor(Number(chapters)) || 0),
    firstLessonMinutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 4,
  };
}

function pct(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

/**
 * Admin view from academy_funnel_events rows (event_type, result). One row
 * per variant with all, organic and paid exposures, starts and start rates.
 */
export function buildEntryExperimentReport(events) {
  const blank = () => ({ exposures: 0, starts: 0 });
  const tally = Object.fromEntries(ENTRY_VARIANTS.map((v) => [v, { organic: blank(), paid: blank() }]));
  for (const row of Array.isArray(events) ? events : []) {
    const type = String(row?.event_type || '');
    if (!ENTRY_EVENTS.includes(type)) continue;
    const match = ENTRY_RESULT_RE.exec(String(row?.result || ''));
    if (!match) continue;
    const bucket = tally[match[1]][match[2] ? 'paid' : 'organic'];
    if (type === ENTRY_EXPOSURE_EVENT) bucket.exposures += 1;
    else bucket.starts += 1;
  }
  const variants = ENTRY_VARIANTS.map((variant) => {
    const { organic, paid } = tally[variant];
    const exposures = organic.exposures + paid.exposures;
    const starts = organic.starts + paid.starts;
    return {
      variant,
      name: ENTRY_VARIANT_NAMES[variant],
      exposures,
      starts,
      startRatePct: pct(starts, exposures),
      organic: { ...organic, startRatePct: pct(organic.starts, organic.exposures) },
      paid: { ...paid, startRatePct: pct(paid.starts, paid.exposures) },
    };
  });
  return { variants, totalExposures: variants.reduce((s, v) => s + v.exposures, 0) };
}
