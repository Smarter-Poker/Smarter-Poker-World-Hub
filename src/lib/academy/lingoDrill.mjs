/**
 * Deterministic English Audio Lingo Flashcard Drill State Machine.
 *
 * Pure ES module with zero runtime imports so /hub/poker-academy/lingo stays
 * fast and self-contained while reusing recorded Kokoro phrase keys.
 */

const VALID_PHRASE_PREFIXES = new Set(['lingo', 'lingo-term', 'lingo-es']);
const VALID_SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Build a validated phrase voice key matching public/academy/voice/phrases.json
 * (e.g. "lingo-term:dealer-button" or "lingo:dealer-button").
 */
export function phraseKey(prefix, slug) {
  const kind = String(prefix || '').trim();
  const safeSlug = String(slug || '').trim().toLowerCase();
  if (!VALID_PHRASE_PREFIXES.has(kind) || !VALID_SLUG_RE.test(safeSlug)) {
    return null;
  }
  return `${kind}:${safeSlug}`;
}

function normalizeLookupToken(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function buildLessonLookupMap(lessons) {
  const map = new Map();
  if (!Array.isArray(lessons)) return map;
  for (const lesson of lessons) {
    if (!lesson || typeof lesson !== 'object') continue;
    if (!lesson.id || !lesson.phaseId || !lesson.courseId) continue;
    const href = `/hub/training/academy/${lesson.phaseId}/${lesson.courseId}?lesson=${lesson.id}`;
    const info = { href, title: String(lesson.title || '').trim() };
    const rawTerms = typeof lesson.searchTerms === 'string' ? lesson.searchTerms.split(',') : [];
    for (const rawTerm of rawTerms) {
      const token = normalizeLookupToken(rawTerm);
      if (token && !map.has(token)) {
        map.set(token, info);
      }
    }
  }
  return map;
}

function resolveLessonLink(entry, lessonMap) {
  if (typeof entry.lessonHref === 'string' && entry.lessonHref.startsWith('/')) {
    return {
      lessonHref: entry.lessonHref,
      lessonTitle: String(entry.lessonTitle || '').trim(),
    };
  }
  if (!lessonMap || lessonMap.size === 0) {
    return { lessonHref: null, lessonTitle: '' };
  }
  const slugToken = normalizeLookupToken(entry.slug);
  const baseTerm = String(entry.term || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const termToken = normalizeLookupToken(baseTerm);
  const match =
    (slugToken && lessonMap.get(slugToken)) ||
    (termToken && lessonMap.get(termToken)) ||
    null;
  return match
    ? { lessonHref: match.href, lessonTitle: match.title }
    : { lessonHref: null, lessonTitle: '' };
}

/**
 * Build a deterministic flashcard deck from ACADEMY_LINGO entries filtered by
 * category ("All" includes every category). Optionally resolves teaching lesson
 * deep-links when `options.lessons` (ALL_LESSONS) is supplied.
 */
export function buildLingoDrillDeck(terms, category = 'All', options = {}) {
  if (!Array.isArray(terms)) return [];
  const selectedCategory =
    typeof category === 'string' && category.trim() ? category.trim() : 'All';
  const lessonMap = buildLessonLookupMap(options?.lessons);

  const deck = [];
  for (const item of terms) {
    if (!item || typeof item !== 'object') continue;
    if (selectedCategory !== 'All' && item.category !== selectedCategory) continue;
    const slug = String(item.slug || '').trim();
    const term = String(item.term || '').trim();
    const shortDef = String(item.shortDef || '').trim();
    if (!slug || !term || !shortDef) continue;
    const { lessonHref, lessonTitle } = resolveLessonLink(item, lessonMap);
    deck.push({
      slug,
      term,
      category: String(item.category || '').trim(),
      shortDef,
      example: typeof item.example === 'string' ? item.example.trim() : '',
      glossarySlug: typeof item.glossarySlug === 'string' && item.glossarySlug.trim() ? item.glossarySlug.trim() : null,
      lessonHref,
      lessonTitle,
    });
  }
  return deck;
}

/**
 * Create the initial state for an active Audio Lingo Flashcard Drill session.
 */
export function createDrillState(deck) {
  const queue = Array.isArray(deck) ? deck.filter((card) => card && typeof card === 'object') : [];
  const total = queue.length;
  return {
    queue,
    total,
    revealed: false,
    knownSlugs: [],
    againSlugs: [],
    knownCount: 0,
    reviewedCount: 0,
    masteryPct: 0,
    currentCard: queue[0] || null,
    done: total === 0,
  };
}

/**
 * Flip the current flashcard to reveal its definition and audio controls.
 */
export function revealDrillCard(state) {
  if (!state || state.done || !state.currentCard) return state;
  if (state.revealed) return state;
  return {
    ...state,
    revealed: true,
  };
}

/**
 * Grade the active card as 'known' (mastered & removed from queue) or 'again'
 * (re-queued cleanly behind upcoming cards so missed terms return for mastery).
 */
export function gradeDrillCard(state, rating) {
  if (!state || state.done || !state.currentCard) return state;
  if (rating !== 'known' && rating !== 'again') return state;
  if (!Array.isArray(state.queue) || state.queue.length === 0) return state;

  const [current, ...rest] = state.queue;
  const reviewedCount = Number(state.reviewedCount || 0) + 1;

  let nextQueue;
  let knownSlugs = Array.isArray(state.knownSlugs) ? state.knownSlugs : [];
  let againSlugs = Array.isArray(state.againSlugs) ? state.againSlugs : [];

  if (rating === 'known') {
    nextQueue = rest;
    if (!knownSlugs.includes(current.slug)) {
      knownSlugs = [...knownSlugs, current.slug];
    }
  } else {
    // Re-queue behind upcoming cards (up to 3 ahead when queue allows)
    const insertAt = rest.length <= 2 ? rest.length : Math.min(rest.length, 3);
    nextQueue = [...rest.slice(0, insertAt), current, ...rest.slice(insertAt)];
    if (!againSlugs.includes(current.slug)) {
      againSlugs = [...againSlugs, current.slug];
    }
  }

  const knownCount = knownSlugs.length;
  const total = Number(state.total || 0);
  const done = nextQueue.length === 0;
  const masteryPct = total > 0 ? Math.min(100, Math.round((knownCount / total) * 100)) : 0;

  return {
    ...state,
    queue: nextQueue,
    revealed: false,
    knownSlugs,
    againSlugs,
    knownCount,
    reviewedCount,
    masteryPct,
    currentCard: nextQueue[0] || null,
    done,
  };
}
