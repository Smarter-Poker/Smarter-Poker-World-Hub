// Optional self-ratings belong to this device, never the graded review queue.
// A topic survives changes to the core lesson order. Keep its two questions separate.
import { lessonIdForAuthoredKey } from '../../content/academy/activities/authoredKey.mjs';
import { lessonHrefForId } from '../../content/academy/lessonRegistry.mjs';
import { course2LessonHref } from '../../content/academy/course2/course2Curriculum.mjs';

const DAY = 86400000;
export const RECALL_DAYS = Object.freeze([1, 3, 7, 14, 30]);
export function confidenceKey(owner) {
  return typeof owner === 'string' && owner.trim() ? 'sp_academy_recall_v1:' + owner : null;
}

function locationFor(topic) {
  const id = lessonIdForAuthoredKey(topic);
  if (!id) return null;
  const href = id.startsWith('lesson-c2-') ? course2LessonHref(id) : lessonHrefForId(id);
  return href ? { href, id } : null;
}

function valid(row) {
  return row && typeof row.topic === 'string' && ['practice', 'check'].includes(row.kind) &&
    ['sure', 'unsure'].includes(row.rating) && typeof row.right === 'boolean' &&
    Number.isInteger(row.level) && row.level >= 0 && row.level < RECALL_DAYS.length &&
    Number.isSafeInteger(row.at) && row.at > 0 && row.at < 8640000000000000 - 30 * DAY &&
    Number.isInteger(row.page) && row.page > 0 && row.page <= 100 && locationFor(row.topic);
}

export function readRecall(key, storage) {
  if (!key) return [];
  try {
    const rows = JSON.parse((storage || window.localStorage).getItem(key));
    return Array.isArray(rows) ? rows.filter(valid) : [];
  } catch { return []; }
}

export function dueAt(row) {
  return row.at + RECALL_DAYS[row.level] * DAY;
}

export function recordRecall(key, item, now, storage) {
  const row = { ...item, level: 0, at: now };
  if (!key || !valid(row)) return null;
  const rows = readRecall(key, storage);
  const same = r => r.topic === row.topic && r.kind === row.kind;
  const prior = rows.find(same);
  // An immediate correction, reload or early successful rehearsal cannot
  // erase a miss or postpone a scheduled review. A new miss resets spacing.
  if (prior && now < dueAt(prior) && (row.right || now - prior.at < DAY)) return prior;
  if (prior && row.right && row.rating === 'sure') {
    row.level = Math.min(prior.level + 1, RECALL_DAYS.length - 1);
  }
  try {
    (storage || window.localStorage).setItem(key, JSON.stringify([...rows.filter(r => !same(r)), row]));
    return row;
  } catch { return null; }
}

export function recallPlan(rows, now, lang) {
  const sure = rows.filter(r => r.rating === 'sure');
  const priority = r => !r.right && r.rating === 'sure' ? 0 : !r.right ? 1 : 2;
  const due = rows.filter(r => dueAt(r) <= now)
    .sort((a, b) => priority(a) - priority(b) || dueAt(a) - dueAt(b));
  const first = due[0];
  const plan = { sure: sure.length, right: sure.filter(r => r.right).length, due: due.length };
  if (!first) return plan;
  const { id, href } = locationFor(first.topic);
  const graduate = id.startsWith('lesson-c2-');
  // Course 2 starts at its lesson. Course 1 also honors a page deep link.
  const target = graduate ? href : href + '&step=' + first.page + (lang === 'es' ? '&lang=es' : '');
  return { ...plan, target, lesson: id.slice(7).toUpperCase().replaceAll('-', '.') };
}

// A rating describes the first response at the most recent scheduled review.
// Always show the sample size, including when a confidence group is empty.
export function calibration(rows, now, lang) {
  const plan = recallPlan(rows,now,lang);
  const unsure = rows.filter(row => row.rating === 'unsure');
  return {
    ...plan,
    unsure: unsure.length,
    unsureRight: unsure.filter(row => row.right).length,
    confidentMisses: plan.sure - plan.right,
    nextAt: rows.length ? Math.min(...rows.map(dueAt)) : null,
  };
}
