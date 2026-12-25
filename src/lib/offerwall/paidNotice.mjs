/**
 * Placeholder with the agreed signature. Lane B owns this file and replaces it
 * with the one that tells the player through the platform's notifications.
 */
export async function notifyTaskPaid(_supabase, { userId, title, diamonds } = {}) {
  void userId; void title; void diamonds;
  return { ok: false, skipped: true };
}
