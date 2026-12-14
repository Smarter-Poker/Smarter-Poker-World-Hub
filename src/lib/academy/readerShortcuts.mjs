/**
 * Poker Academy Reader Keyboard Shortcuts, Spaced-Review Shortcuts &
 * Clean Markdown Study Guide Builder.
 *
 * Pure ES module with zero runtime imports so reader routes stay minimal
 * inside their First-Load JS bundle budgets.
 */

export const READER_SHORTCUT_EVENTS = Object.freeze({
  VOICE: 'sp-academy-shortcut-voice',
  REPLAY: 'sp-academy-shortcut-replay',
  COMMUTE: 'sp-academy-shortcut-commute',
});

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const INTERACTIVE_TAGS = new Set([
  'BUTTON',
  'A',
  'SUMMARY',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'DETAILS',
  'VIDEO',
  'AUDIO',
]);
const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'tab',
  'menuitem',
  'checkbox',
  'radio',
  'switch',
  'slider',
  'combobox',
]);

function tagNameOf(target) {
  return typeof target?.tagName === 'string' ? target.tagName.toUpperCase() : '';
}

function isContentEditableNode(target) {
  if (!target || typeof target !== 'object') return false;
  if (target.isContentEditable === true) return true;
  if (typeof target.getAttribute === 'function') {
    const attr = String(target.getAttribute('contenteditable') || '').toLowerCase();
    if (attr === '' && target.hasAttribute?.('contenteditable')) return true;
    if (attr === 'true' || attr === 'plaintext-only') return true;
  }
  return false;
}

function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  if (EDITABLE_TAGS.has(tagNameOf(target))) return true;
  if (isContentEditableNode(target)) return true;
  if (typeof target.closest === 'function') {
    if (target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) {
      return true;
    }
  }
  return false;
}

/**
 * True when Space should preserve native activation on a focused control
 * (buttons, links, disclosures, inputs, editable regions, or ARIA widgets).
 */
export function isInteractiveShortcutTarget(target) {
  if (!target || typeof target !== 'object') return false;
  if (INTERACTIVE_TAGS.has(tagNameOf(target))) return true;
  if (isContentEditableNode(target)) return true;
  if (typeof target.getAttribute === 'function') {
    const role = String(target.getAttribute('role') || '').trim().toLowerCase();
    if (INTERACTIVE_ROLES.has(role)) return true;
  }
  if (typeof target.closest === 'function') {
    if (
      target.closest(
        'button, a[href], summary, input, textarea, select, [contenteditable="true"], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="radio"], [role="switch"]'
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * True ONLY when a modal dialog is genuinely open and visible on screen.
 *
 * UniversalHeader permanently mounts a closed slide-out command menu
 * (#sp-world-command-menu-global) with role="dialog" aria-modal="true" and
 * visibility: hidden off-screen (left: -400). A naive document.querySelector
 * check matches that closed drawer and silently disables every keyboard
 * shortcut across the Academy.
 */
export function hasOpenModalDialog(
  doc = typeof document !== 'undefined' ? document : null,
  win = typeof window !== 'undefined' ? window : null
) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return false;
  const nodes = doc.querySelectorAll('[role="dialog"][aria-modal="true"], dialog[open]');
  for (const el of nodes) {
    if (!el || el.hidden === true || el.inert === true) continue;
    if (typeof el.getAttribute === 'function') {
      if (el.getAttribute('aria-hidden') === 'true') continue;
      if (el.getAttribute('inert') !== null) continue;
    }
    if (win && typeof win.getComputedStyle === 'function') {
      const cs = win.getComputedStyle(el);
      if (cs) {
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') {
          continue;
        }
        if (cs.pointerEvents === 'none' && Number(cs.opacity) === 0) {
          continue;
        }
      }
    }
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (rect && rect.width === 0 && rect.height === 0) continue;
      const vw = Number(win?.innerWidth || 0);
      const vh = Number(win?.innerHeight || 0);
      if (
        rect &&
        vw > 0 &&
        vh > 0 &&
        (rect.right <= 0 || rect.left >= vw || rect.bottom <= 0 || rect.top >= vh)
      ) {
        continue;
      }
    }
    return true;
  }
  return false;
}

/**
 * Resolve a desktop lesson-reader keyboard shortcut to a canonical action:
 *   - ArrowLeft   -> 'prev' (when canPrev)
 *   - ArrowRight  -> 'next' (when canNext)
 *   - Space (' ') -> 'toggle-voice' (only outside interactive controls)
 *   - 'c' / 'C'   -> 'toggle-commute'
 *   - '?'         -> 'ask'
 *
 * Always returns null when a modal is open, modifier keys are held,
 * event.defaultPrevented is true, or focus is inside an editable field.
 */
export function resolveReaderShortcut(
  event,
  { modalOpen = false, canPrev = false, canNext = false, isInteractiveTarget } = {}
) {
  if (!event || typeof event !== 'object') return null;
  if (modalOpen === true) return null;
  if (event.defaultPrevented === true) return null;
  if (event.repeat === true) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (isEditableTarget(event.target)) return null;

  const key = event.key;
  if (key === 'ArrowLeft') {
    return canPrev ? 'prev' : null;
  }
  if (key === 'ArrowRight') {
    return canNext ? 'next' : null;
  }
  if (key === ' ' || key === 'Spacebar') {
    const interactive =
      typeof isInteractiveTarget === 'boolean'
        ? isInteractiveTarget
        : isInteractiveShortcutTarget(event.target);
    return interactive ? null : 'toggle-voice';
  }
  if (key === 'c' || key === 'C') {
    return 'toggle-commute';
  }
  if (key === 'r' || key === 'R') {
    return 'replay-voice';
  }
  if (key === '?') {
    return 'ask';
  }
  return null;
}

/**
 * Resolve numeric shortcuts 1-4 inside an active, unsubmitted Mistake Vault
 * Warm-Up to select option 1-4 on the currently focused card (or the first
 * unanswered card when no card is focused).
 */
export function resolveWarmupOptionShortcut(
  event,
  questions,
  answers = {},
  { focusedQuestionId = null, modalOpen = false } = {}
) {
  if (!event || typeof event !== 'object') return null;
  if (modalOpen === true) return null;
  if (event.defaultPrevented === true || event.repeat === true) return null;
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null;
  if (isEditableTarget(event.target)) return null;

  const key = String(event.key || '');
  if (!/^[1-4]$/.test(key)) return null;
  if (!Array.isArray(questions) || questions.length === 0) return null;

  const optionIndex = Number(key) - 1;
  const answerMap = answers && typeof answers === 'object' ? answers : {};

  let targetQuestion = null;
  if (focusedQuestionId) {
    targetQuestion = questions.find((q) => q && q.id === focusedQuestionId) || null;
  }
  if (!targetQuestion) {
    targetQuestion = questions.find((q) => q && !answerMap[q.id]) || null;
  }
  if (!targetQuestion || !Array.isArray(targetQuestion.options)) return null;

  const option = targetQuestion.options[optionIndex];
  if (!option || option.id === undefined || option.id === null) return null;

  return {
    questionId: targetQuestion.id,
    optionId: option.id,
  };
}

const BOOKMARK_TYPE_LABELS = Object.freeze({
  trap: 'Beginner Trap',
  proTip: 'Pro Tip',
  takeaway: 'Key Takeaway',
});

function formatIsoDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function cleanStudyText(value) {
  return String(value || '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u2014\u2013]/g, '-')
    .trim();
}

function bookmarkLabelFor(type) {
  const key = String(type || '').trim();
  if (BOOKMARK_TYPE_LABELS[key]) return BOOKMARK_TYPE_LABELS[key];
  if (!key) return 'Saved Highlight';
  return key
    .replace(/([a-z])([A-Z])/g, (_, prev, next) => `${prev} ${next}`)
    .replace(/[_\-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Format saved lesson notes and Beginner Trap / Pro Tip / Key Takeaway
 * bookmarks into a crisp, readable Markdown study guide with clean empty-state
 * handling and zero tokens or personal info.
 */
export function buildAcademyStudyGuideMarkdown({
  notes = [],
  bookmarks = [],
  exportedAt = null,
} = {}) {
  const dateLabel = formatIsoDate(exportedAt);
  const validNotes = (Array.isArray(notes) ? notes : []).filter(
    (item) => item && typeof item === 'object' && cleanStudyText(item.text || item.note)
  );
  const validBookmarks = (Array.isArray(bookmarks) ? bookmarks : []).filter(
    (item) => item && typeof item === 'object' && cleanStudyText(item.text || item.headline || item.title)
  );

  const lines = [
    '# Smarter.Poker Academy Study Guide',
    `Exported: ${dateLabel}`,
    'Source: https://smarter.poker/hub/training/academy',
    '',
    `## Personal Lesson Notes (${validNotes.length})`,
  ];

  if (validNotes.length === 0) {
    lines.push(
      '- No Personal Lesson Notes Saved Yet. Save A 1-Sentence Takeaway Inside Any Academy Lesson To Add It Here.'
    );
  } else {
    for (const note of validNotes) {
      const heading = cleanStudyText(
        note.headline || note.lessonTitle || note.courseTitle || note.lessonId || 'Academy Lesson'
      );
      const body = cleanStudyText(note.text || note.note);
      const savedTs = Number(note.savedAt || 0);
      const dateSuffix =
        savedTs > 0 && Number.isFinite(savedTs) ? ` (${formatIsoDate(savedTs)})` : '';
      lines.push(`- **${heading}**${dateSuffix}: ${body}`);
    }
  }

  lines.push('');
  lines.push(`## Saved Bookmarks (${validBookmarks.length})`);

  if (validBookmarks.length === 0) {
    lines.push(
      '- No Lesson Bookmarks Saved Yet. Bookmark Any Beginner Trap, Pro Tip, Or Key Takeaway Inside A Completed Lesson.'
    );
  } else {
    for (const bookmark of validBookmarks) {
      const label = bookmarkLabelFor(bookmark.type);
      const title = cleanStudyText(
        bookmark.headline || bookmark.lessonTitle || bookmark.title || bookmark.lessonId || 'Academy Lesson'
      );
      const body = cleanStudyText(bookmark.text);
      if (bookmark.type === 'takeaway' && body.includes(' | ')) {
        const parts = body
          .split(' | ')
          .map((part) => part.trim())
          .filter(Boolean);
        lines.push(`- **[${label}] ${title}**`);
        for (const part of parts) {
          lines.push(`  - ${part}`);
        }
      } else if (body) {
        lines.push(`- **[${label}] ${title}**: ${body}`);
      } else {
        lines.push(`- **[${label}] ${title}**`);
      }
    }
  }

  lines.push('');
  lines.push('---');
  lines.push('Smarter.Poker Zero-To-Hero Poker Academy: Free, Play-Credit Only Poker Education.');
  return `${lines.join('\n')}\n`;
}
