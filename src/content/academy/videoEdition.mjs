import { CLIP_REVISIONS } from './clipRevisions.mjs';

// Every Course 1 clip is rendered by scripts/academy-video/renderCourse1Clips.mjs,
// and its cache revision is its render hash (clipRevisions.mjs, generated from
// course1ClipRenders.json): a re-render always gets a new URL, so no browser,
// offline pack or CDN keeps serving the older recording.

// The fourteen clips re-made on 2026-12-10 to match their lesson pages.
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

// A worked-example clip that shares its file name with a card clip
// (clips/best-five.mp4 and foundations/best-five.mp4) is scripted under its
// own key, which is also the key of its revision.
const CLIP_REVISION_KEYS = Object.freeze({ 'best-five': 'best-five-lesson' });

// Before a clip's first in-house render is published it has no revision yet.
const UNRENDERED = '20261211';

export function academyMediaFilename(slug, extension) {
  return `${slug}.${extension}?v=${CLIP_REVISIONS[CLIP_REVISION_KEYS[slug] || slug] || UNRENDERED}`;
}

/** A foundation card clip file name with its cache revision. */
export function foundationMediaFilename(videoId, extension) {
  return `${videoId}.${extension}?v=${CLIP_REVISIONS[videoId] || UNRENDERED}`;
}

export function academyVideoUploadDate(slug) {
  // The other clips were moved onto the in-house pipeline and re-recorded on 2026-12-11.
  return remadeClips.has(slug) ? '2026-12-10T00:00:00Z' : '2026-12-11T00:00:00Z';
}
