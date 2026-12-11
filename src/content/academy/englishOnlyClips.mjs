// Poker Academy clips that carry English captions only.
//
// Every Course 1 clip is drawn and narrated by the in-house pipeline
// (scripts/academy-video/course1ClipScripts.mjs): fourteen were re-made on
// 2026-12-10 (.agent/audits/2026-12-10-academy-video-page-audit.md, R1 to R14)
// and the other fifty-four were moved onto it on 2026-12-11
// (.agent/audits/2026-12-11-academy-clip-pipeline-inventory.md).
//
// On 2026-12-11 meet-the-cards, suits and flush were re-worded to teach the
// four-colour deck the Academy shows (they had said hearts and diamonds are
// both red), so they joined this list.
//
// A clip whose English words changed when it was re-made is listed here: its
// Spanish caption track was written for the older words, so serving it would
// show Spanish that no longer matches what is said or shown. The owner has
// paused Spanish work, so those tracks were removed and these clips offer
// English captions only: no player, offline cache, SEO entry or prefetch asks
// for a .es.vtt file for them, and the players fall back to English captions
// (selectCaptionTrack in src/lib/academy/lessonVideoPlayer.mjs). When a new
// Spanish track is recorded for one of them, remove it from this list.
//
// A clip that kept its published English words cue for cue (`spanish: true`
// in its script) is NOT listed: its Spanish track still translates it, and the
// renderer only moves that track's cues onto the new recording's timing.
//
// Pinned by __tests__/academy-course1-clips.test.mjs: these lists must equal
// the scripted clips without `spanish: true`, and none of them may have a
// .es.vtt file or a videoCaptionsEs.json entry.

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
  'table-talk-decoded',
  'price-a-draw',
  'open-raising-by-position',
  'stack-to-pot-ratio-commitment',
  'tournament-stacks-and-push-fold',
  'icm-money-bubble-and-final-tables',
  'phase-1-intro-absolute-basics',
  'phase-2-intro-lingo-and-live-etiquette',
  'phase-3-intro-preflop-and-math',
  'phase-4-intro-postflop-mastery',
  'phase-5-intro-exploits-tournaments-mindset',
  'graduation-bridge-first-20-hands',
  'live-cam-shielded-peek-and-card-protector',
  'live-cam-oversized-chip-call-vs-raise',
  'live-cam-one-motion-vs-string-bet',
  'live-cam-twenty-chip-barrels-and-big-chips-front',
  'live-cam-burn-and-turn-dealer-procedure',
  'live-cam-prompt-showdown-vs-slowroll',
  'live-cam-calling-floor-calmly',
  'live-cam-cardroom-arrival-to-first-big-blind',
  'lab-demo-felt-lab-training-wheels',
  'lab-demo-showdown-judge-speed-arena',
  'lab-demo-chip-stack-five-second-count',
  'lab-demo-six-max-orbit-simulator',
  'lab-demo-position-radar-drill',
  'lab-demo-lingo-decoder-challenge',
  'lab-demo-hand-matrix-snap-drill',
  'lab-demo-pot-odds-rule-of-4-and-2',
  'reel-challenge-a-friend-five-hand-duel',
  'meet-the-cards',
]);

/** Narrated card clips in public/academy/foundations. */
export const ENGLISH_ONLY_FOUNDATION_CLIPS = Object.freeze(['best-five', 'pair', 'suits', 'flush']);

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
