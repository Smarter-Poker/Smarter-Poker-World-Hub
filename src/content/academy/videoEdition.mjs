// Revised recordings, posters and captions share a cache revision.
const revisedClips = new Set([
  'best-five',
  'chips-and-side-pots',
  'deal-to-pot',
  'facing-raises-3bets-and-squeezes',
  'first-live-table',
  'first-real-session',
  'four-step-hand-checklist-and-logging',
  'hand-rankings-ladder',
  'icm-money-bubble-and-final-tables',
  'meet-the-cards',
  'play-budget-variance-and-ev-review',
  'player-archetypes-and-exploits',
  'starting-hand-chart-and-dominance',
  'ten-graduation-spot-rehearsals',
]);

// Clips re-made on 2026-12-10 to match their lesson pages (englishOnlyClips.mjs,
// scripts/academy-video/course1ClipScripts.mjs): a new revision so no browser,
// offline cache or CDN keeps serving the older recording.
const remadeClips = new Set([
  'academy-welcome-zero-to-hero',
  'continuation-betting-and-multiway',
  'etiquette-and-floor-safety',
  'flop-textures-and-range-advantage',
  'lab-demo-floor-director-ruling-quiz',
  'omaha-two-cards',
  'poker-formats-and-goals',
  'semi-bluffs-blockers-and-river-reads',
  'six-max-positions',
  'tilt-reset-and-session-ritual',
  'value-betting-pot-control-and-raises',
  'your-turn',
]);

// Clips moved into the in-repo pipeline on 2026-12-11 (batch 2 of
// course1ClipScripts.mjs): their own revision, for the same reason.
const remadeClipsBatch2 = new Set([
  'chips-and-side-pots',
  'deal-to-pot',
  'hand-rankings-ladder',
  'meet-the-cards',
  'phase-1-intro-absolute-basics',
]);

/** Narrated card clips (public/academy/foundations) re-made on 2026-12-10. */
const remadeFoundationClips = new Set(['best-five', 'pair']);

export function academyMediaFilename(slug, extension) {
  const filename = `${slug}.${extension}`;
  if (remadeClipsBatch2.has(slug)) return `${filename}?v=20261211`;
  if (remadeClips.has(slug)) return `${filename}?v=20261210`;
  return revisedClips.has(slug) ? `${filename}?v=20261209` : filename;
}

/** A foundation card clip file name with its cache revision. */
export function foundationMediaFilename(videoId, extension) {
  const filename = `${videoId}.${extension}`;
  return remadeFoundationClips.has(videoId) ? `${filename}?v=20261210` : filename;
}

export function academyVideoUploadDate(slug, initialDate) {
  if (remadeClipsBatch2.has(slug)) return '2026-12-11T00:00:00Z';
  if (remadeClips.has(slug)) return '2026-12-10T00:00:00Z';
  return revisedClips.has(slug) ? '2026-12-09T00:00:00Z' : initialDate;
}
