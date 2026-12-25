/**
 * Goals of a multi-step task the catalog does not have yet.
 *
 * The partner lists goals one task at a time, 60 calls a minute, and the daily
 * sync has room for 55. On 2026-12-25 that left 249 Offerwall.GG tasks with no
 * goals, so a card could not say what to do. While players read the list, the
 * page asks for a few of the missing ones after it has answered, and stores
 * them for everybody.
 */
import { waitUntil } from '@vercel/functions';
import { fetchOfferwallGgSteps, OFFERWALLGG_ID } from '../adapters/offerwallgg.mjs';

export const STEPS_PER_READ = 20;
const PAUSE_MS = 60_000;
const ASK_AGAIN_MS = 12 * 60 * 60 * 1000;
const PROMISES_STEPS = /\bcomplete all (?:the\s+)?steps listed\b/i;

let nextAt = 0;
const askedAt = new Map();

export function resetMissingSteps() {
  nextAt = 0;
  askedAt.clear();
}

const partnerIdOf = (row) => String(row?.offer_id || row?.id || '').replace(/^offerwallgg:/, '').trim();

/** Tasks that promise steps and have none, not asked about lately. */
export function tasksMissingSteps(rows, now = Date.now()) {
  return (Array.isArray(rows) ? rows : []).filter((row) => row?.provider === OFFERWALLGG_ID
    && !(Array.isArray(row.milestones) && row.milestones.length)
    && PROMISES_STEPS.test(String(row.description || ''))
    && partnerIdOf(row)
    && now - (askedAt.get(row.id) ?? -Infinity) > ASK_AGAIN_MS);
}

/** Never throws. One batch a minute from each server. */
export async function fillMissingSteps(supabase, rows, { env = process.env, fetchImpl = fetch, now = Date.now(), fetchSteps = fetchOfferwallGgSteps } = {}) {
  if (now < nextAt) return 0;
  const batch = tasksMissingSteps(rows, now)
    // Servers start at different places, so two of them rarely ask for the same task.
    .sort((a, b) => ((askedAt.get(a.id) ?? 0) - (askedAt.get(b.id) ?? 0)) || (Math.random() - 0.5))
    .slice(0, STEPS_PER_READ);
  if (!batch.length) return 0;
  nextAt = now + PAUSE_MS;
  try {
    const found = await fetchSteps(batch.map(partnerIdOf), { env, fetchImpl, budgetMs: 15_000 });
    let stored = 0;
    for (const row of batch) {
      const steps = found.get(partnerIdOf(row));
      // No answer is not "no goals": it is asked again next time.
      if (!steps) continue;
      askedAt.set(row.id, now);
      if (!steps.length) continue;
      const { error } = await supabase.from('micro_task_offers').update({ milestones: steps }).eq('id', row.id);
      if (error) throw error;
      row.milestones = steps;
      stored += 1;
    }
    return stored;
  } catch (error) {
    console.error('[offerwall] missing steps were not stored', error?.message || error);
    return 0;
  }
}

/** Runs after the page has its answer, so no player waits for it. */
export function fillMissingStepsLater(supabase, rows) {
  waitUntil(fillMissingSteps(supabase, rows));
}
