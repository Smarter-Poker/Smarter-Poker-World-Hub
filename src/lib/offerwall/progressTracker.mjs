/**
 * Progress of every Micro Task the player started: reachable milestones,
 * what has been credited, and time left on a published deadline.
 */
import { deadlineAtMs, publishedDeadlineDays, timeLeftMs, timeLeftWords } from './offerDeadline.mjs';

function creditedOf(milestones) {
  return (Array.isArray(milestones) ? milestones : []).reduce((sum, step) => {
    if (!step?.paid) return sum;
    return sum + Math.max(0, Math.floor(Number(step.payoutDiamonds) || 0));
  }, 0);
}

/**
 * Enrich one in-progress row. Hidden unreachable milestones stay off the card
 * unless that step already paid (the feed already appended those).
 */
export function progressOf(item, offer = null, now = Date.now()) {
  const source = offer || item || {};
  const milestones = Array.isArray(item?.milestones) && item.milestones.length
    ? item.milestones
    : (Array.isArray(source.milestones) ? source.milestones : []);
  const startedAt = item?.startedAt || '';
  const deadlineDays = publishedDeadlineDays({ ...source, milestones, requirements: source.requirements || item?.requirements, description: source.description || item?.description });
  const deadlineAt = deadlineAtMs({ ...source, milestones, requirements: source.requirements || item?.requirements, description: source.description || item?.description }, startedAt);
  const creditedDiamonds = creditedOf(milestones);
  const paidMilestones = milestones.filter((step) => step?.paid).length;
  return {
    creditedDiamonds,
    paidMilestones,
    milestoneCount: milestones.length,
    deadlineDays: deadlineDays || null,
    deadlineAt: deadlineAt ? new Date(deadlineAt).toISOString() : null,
    timeLeftMs: deadlineAt ? timeLeftMs(deadlineAt, now) : null,
    timeLeftWords: deadlineAt ? timeLeftWords(deadlineAt, now) : '',
    deadlineListed: Boolean(deadlineAt),
  };
}

export function withProgress(item, offer, now = Date.now()) {
  return { ...item, ...progressOf(item, offer, now) };
}
