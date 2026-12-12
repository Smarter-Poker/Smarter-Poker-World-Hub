/**
 * PUBLIC SEO LESSON QUICK-CHECK HELPER
 * ===========================================================================
 * Pure helper for deriving and evaluating one beginner multiple-choice quick
 * check for each public SEO Poker Academy lesson page
 * (/hub/poker-academy/lessons/<topic>).
 *
 * SECURITY BOUNDARY:
 *   - Uses ONLY public lesson teaching content and public teaching activities
 *     (never imports or reads any *.server.js / *.server.mjs private
 *     assessment bank, grader, or attempt signer).
 *   - Outputs plain JSON safe for Next.js getStaticProps serialization and
 *     deterministic SSR/client hydration.
 * ===========================================================================
 */

export const OPTION_LETTERS = Object.freeze(['A', 'B', 'C', 'D', 'E', 'F']);

const CARD_CODE_RE = /^(?:10|[2-9TJQKA])[shdc]$/i;

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function cleanCardArray(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((code) => CARD_CODE_RE.test(code));
}

/**
 * Normalizes public lesson card specs into the plain-JSON shape rendered by
 * AcademyPublicLessonParts <CardRows /> ({ rows: [{ label, cards }], caption }).
 */
export function normalizeSeoQuickCheckCardList(cards) {
  if (!cards) return null;

  // Already normalized { rows, caption } shape
  if (typeof cards === 'object' && !Array.isArray(cards) && Array.isArray(cards.rows)) {
    const rows = cards.rows
      .map((row) => ({
        label: cleanText(row?.label),
        cards: cleanCardArray(row?.cards),
      }))
      .filter((row) => row.cards.length > 0);
    if (rows.length === 0) return null;
    return {
      rows,
      caption: cleanText(cards.caption),
    };
  }

  // Bare array of card codes
  if (Array.isArray(cards)) {
    const cleaned = cleanCardArray(cards);
    return cleaned.length > 0 ? { rows: [{ label: '', cards: cleaned }], caption: '' } : null;
  }

  // Structured scenario / hand object ({ hero/heroCards, board, villain/villainCards, caption/note })
  if (typeof cards === 'object') {
    const rows = [];
    const hero = cleanCardArray(cards.hero || cards.heroCards);
    const board = cleanCardArray(cards.board);
    const villain = cleanCardArray(cards.villain || cards.villainCards);
    if (hero.length > 0) rows.push({ label: 'Your Cards', cards: hero });
    if (board.length > 0) rows.push({ label: 'Board', cards: board });
    if (villain.length > 0) rows.push({ label: 'Opponent', cards: villain });
    if (rows.length === 0) return null;
    return {
      rows,
      caption: cleanText(cards.caption || cards.note),
    };
  }

  return null;
}

function deriveFromAuthoredActivities(authoredActivities, topic) {
  if (!authoredActivities || typeof authoredActivities !== 'object') return null;
  const pageKeys = Object.keys(authoredActivities).sort((a, b) => Number(a) - Number(b));
  for (const key of pageKeys) {
    const entry = authoredActivities[key];
    const activity = entry?.en || entry;
    if (!activity || typeof activity !== 'object') continue;
    if (!['choice', 'scenario', 'truefalse'].includes(activity.type)) continue;
    if (typeof activity.answer !== 'string' || !Array.isArray(activity.options)) continue;

    const validOptions = activity.options
      .map((opt) => ({
        id: cleanText(opt?.id),
        label: cleanText(opt?.label),
      }))
      .filter((opt) => opt.id && opt.label);
    if (validOptions.length < 2) continue;

    const answerIndex = validOptions.findIndex((opt) => opt.id === activity.answer);
    if (answerIndex < 0) continue;

    const prompt = cleanText(activity.prompt);
    if (!prompt) continue;

    const choiceExplanations = {};
    if (activity.wrong && typeof activity.wrong === 'object') {
      validOptions.forEach((opt, idx) => {
        const wrongText = cleanText(activity.wrong[opt.id]);
        if (wrongText) choiceExplanations[String(idx)] = wrongText;
      });
    }

    return {
      topic: cleanText(topic),
      prompt,
      options: validOptions.map((opt) => opt.label),
      answerIndex,
      answer: validOptions[answerIndex].label,
      feedback: cleanText(activity.explain),
      cards: normalizeSeoQuickCheckCardList(activity.scenario),
      choiceExplanations: Object.keys(choiceExplanations).length > 0 ? choiceExplanations : null,
      source: 'public_authored_activity',
    };
  }
  return null;
}

/**
 * Derives one public quick-check question for an SEO lesson page from public
 * lesson teaching content (lesson.quickCheck) with an optional fallback to
 * public authored teaching activities. Never reads any private assessment bank.
 */
export function deriveSeoQuickCheckFromLesson(lesson, { topic = '', authoredActivities = null } = {}) {
  const safeTopic = cleanText(topic);
  const raw = lesson?.quickCheck;

  if (raw && typeof raw === 'object' && Array.isArray(raw.options)) {
    const prompt = cleanText(raw.prompt);
    const options = raw.options.map((item) => cleanText(String(item ?? ''))).filter(Boolean);
    const answerIndex = Number.isInteger(raw.answerIndex) ? raw.answerIndex : -1;
    if (prompt && options.length >= 2 && answerIndex >= 0 && answerIndex < options.length) {
      return {
        topic: safeTopic,
        prompt,
        options,
        answerIndex,
        answer: options[answerIndex],
        feedback: cleanText(raw.feedback),
        cards: normalizeSeoQuickCheckCardList(raw.cards),
        choiceExplanations: null,
        source: 'public_lesson_quick_check',
      };
    }
  }

  return deriveFromAuthoredActivities(authoredActivities, safeTopic);
}

/**
 * Validates and normalizes a serialized quick-check prop on the client or server.
 * Supports both modern props (with answerIndex) and legacy props (with answer string).
 */
export function normalizeSeoQuickCheck(quickCheck, fallbackTopic = '') {
  if (!quickCheck || typeof quickCheck !== 'object') return null;
  const prompt = cleanText(quickCheck.prompt);
  const options = Array.isArray(quickCheck.options)
    ? quickCheck.options.map((item) => cleanText(String(item ?? ''))).filter(Boolean)
    : [];
  if (!prompt || options.length < 2) return null;

  let answerIndex = Number.isInteger(quickCheck.answerIndex) ? quickCheck.answerIndex : -1;
  if (answerIndex < 0 || answerIndex >= options.length) {
    const answerText = cleanText(quickCheck.answer);
    answerIndex = answerText ? options.findIndex((opt) => opt === answerText) : -1;
  }
  if (answerIndex < 0 || answerIndex >= options.length) return null;

  const choiceExplanations =
    quickCheck.choiceExplanations && typeof quickCheck.choiceExplanations === 'object'
      ? Object.fromEntries(
          Object.entries(quickCheck.choiceExplanations)
            .filter(([k, v]) => /^\d+$/.test(k) && typeof v === 'string' && v.trim())
            .map(([k, v]) => [k, v.trim()])
        )
      : null;

  return {
    topic: cleanText(quickCheck.topic) || cleanText(fallbackTopic),
    prompt,
    options,
    answerIndex,
    answer: options[answerIndex],
    feedback: cleanText(quickCheck.feedback),
    cards: normalizeSeoQuickCheckCardList(quickCheck.cards),
    choiceExplanations:
      choiceExplanations && Object.keys(choiceExplanations).length > 0 ? choiceExplanations : null,
    source: cleanText(quickCheck.source) || 'public_lesson_quick_check',
  };
}

/**
 * Evaluates a learner's selected option index against a public quick check.
 */
export function evaluateSeoQuickCheckAnswer(quickCheck, selectedIndex) {
  const normalized = normalizeSeoQuickCheck(quickCheck);
  if (!normalized) {
    return {
      valid: false,
      isCorrect: false,
      selectedIndex: null,
      answerIndex: null,
      selectedOption: '',
      correctAnswer: '',
      verdictLabel: '',
      explanation: '',
    };
  }
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= normalized.options.length) {
    return {
      valid: false,
      isCorrect: false,
      selectedIndex: null,
      answerIndex: normalized.answerIndex,
      selectedOption: '',
      correctAnswer: normalized.answer,
      verdictLabel: '',
      explanation: '',
    };
  }

  const isCorrect = selectedIndex === normalized.answerIndex;
  const choiceWhy = !isCorrect && normalized.choiceExplanations
    ? normalized.choiceExplanations[String(selectedIndex)] || ''
    : '';
  const explanation = choiceWhy || normalized.feedback;

  return {
    valid: true,
    isCorrect,
    selectedIndex,
    answerIndex: normalized.answerIndex,
    selectedOption: normalized.options[selectedIndex],
    correctAnswer: normalized.answer,
    verdictLabel: isCorrect ? 'Correct' : 'Not Quite',
    explanation,
  };
}

/**
 * Loads one public quick check for a public SEO lesson topic using ONLY public
 * Course 1 lesson content (never any *.server.* private assessment bank).
 * Returns null for unknown or non-public topics.
 */
export async function getSeoQuickCheckForTopic(topic, { lessonsById = null } = {}) {
  const safeTopic = cleanText(topic);
  if (!safeTopic) return null;

  const [{ isPublicLessonTopic }, { lessonIdForTopic }] = await Promise.all([
    import('../../content/academy/lessonSeo.mjs'),
    import('../../content/academy/lessonRegistry.mjs'),
  ]);

  if (!isPublicLessonTopic(safeTopic)) return null;
  const slotId = lessonIdForTopic(safeTopic);
  if (!slotId) return null;

  let lesson = lessonsById ? (lessonsById[slotId] || lessonsById[safeTopic]) : null;
  if (!lesson) {
    const { PHASE_1_LESSONS } = await import('../../content/academy/phases/phase1.js');
    lesson = PHASE_1_LESSONS?.[slotId] || PHASE_1_LESSONS?.[safeTopic] || null;
  }
  if (!lesson) return null;

  const direct = deriveSeoQuickCheckFromLesson(lesson, { topic: safeTopic });
  if (direct) return direct;

  const authoredMod = await import('../../content/academy/activities/authored-phase-1.mjs');
  const authoredMap = authoredMod?.AUTHORED_ACTIVITIES || authoredMod?.default || {};
  const authored = authoredMap?.[safeTopic] || authoredMap?.[slotId] || null;
  return deriveSeoQuickCheckFromLesson(lesson, { topic: safeTopic, authoredActivities: authored });
}
