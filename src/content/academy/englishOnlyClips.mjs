// Poker Academy clips that carry English captions only.
//
// These clips were re-made on 2026-12-10 (.agent/audits/2026-12-10-academy-
// video-page-audit.md, R1 to R14) so their pictures, narration and English
// captions match the lesson pages they play on. Their Spanish caption tracks
// were written for the older recordings, so serving them would show Spanish
// words that no longer match what is said or shown. The owner has paused
// Spanish work, so the old tracks were removed and these clips offer English
// captions only: no player, offline cache, SEO entry or prefetch asks for a
// .es.vtt file for them, and the players fall back to English captions
// (selectCaptionTrack in src/lib/academy/lessonVideoPlayer.mjs). When a new
// Spanish track is recorded for one of them, remove it from this list.
//
// Pinned by __tests__/academy-course1-clips.test.mjs: this list must equal the
// clips scripted in scripts/academy-video/course1ClipScripts.mjs, and none of
// them may have a .es.vtt file or a videoCaptionsEs.json entry.

/** Worked-example and library clips in public/academy/clips. */
export const ENGLISH_ONLY_CLIP_SLUGS = Object.freeze([
  'your-turn',
  'poker-formats-and-goals',
  'six-max-positions',
  'etiquette-and-floor-safety',
  'flop-textures-and-range-advantage',
  'value-betting-pot-control-and-raises',
  'continuation-betting-and-multiway',
  'semi-bluffs-blockers-and-river-reads',
  'tilt-reset-and-session-ritual',
  'lab-demo-floor-director-ruling-quiz',
  'omaha-two-cards',
  'academy-welcome-zero-to-hero',
  // Batch 2 (2026-12-11), moved into the in-repo pipeline.
  'meet-the-cards',
  'deal-to-pot',
  'chips-and-side-pots',
  'hand-rankings-ladder',
  'phase-1-intro-absolute-basics',
]);

/** Narrated card clips in public/academy/foundations. */
export const ENGLISH_ONLY_FOUNDATION_CLIPS = Object.freeze(['best-five', 'pair']);

const CLIPS = new Set(ENGLISH_ONLY_CLIP_SLUGS);
const FOUNDATIONS = new Set(ENGLISH_ONLY_FOUNDATION_CLIPS);

/** Whether a clip in public/academy/clips has a Spanish caption track. */
export function clipHasSpanishCaptions(slug) {
  return !CLIPS.has(slug);
}

/** Whether a narrated card clip in public/academy/foundations has a Spanish caption track. */
export function foundationHasSpanishCaptions(videoId) {
  return !FOUNDATIONS.has(videoId);
}
