// Revised recordings, posters and captions share a cache revision.
const revisedClips = new Set([
  'best-five',
  'chips-and-side-pots',
  'deal-to-pot',
  'facing-raises-3bets-and-squeezes',
  'first-live-table',
  'first-real-session',
  'flop-textures-and-range-advantage',
  'four-step-hand-checklist-and-logging',
  'hand-rankings-ladder',
  'icm-money-bubble-and-final-tables',
  'meet-the-cards',
  'play-budget-variance-and-ev-review',
  'player-archetypes-and-exploits',
  'starting-hand-chart-and-dominance',
  'ten-graduation-spot-rehearsals',
]);

export function academyMediaFilename(slug, extension) {
  const filename = `${slug}.${extension}`;
  return revisedClips.has(slug) ? `${filename}?v=20261209` : filename;
}

export function academyVideoUploadDate(slug, initialDate) {
  return revisedClips.has(slug) ? '2026-12-09T00:00:00Z' : initialDate;
}
