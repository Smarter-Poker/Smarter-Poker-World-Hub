// Signed upload addresses: how many a person's own actions ask for, and how
// many the server must therefore hand out. One source for both sides.
//
// 2026-12-20 root cause (a post with several videos, or a run of messenger
// photos, was answered "Too many requests"):
//   /api/social/upload-url used the generic 10-a-minute upload cap, but one
//   post may carry MAX_MEDIA_PER_POST items and every video asks this route
//   for up to UPLOAD_URL_CALLS_PER_VIDEO addresses (the video itself, its
//   generated thumbnail, its custom cover). The same route and the same
//   counter also serve messenger attachments, wallpapers, Stories and the
//   notice board, so those spent the post's allowance and the post spent
//   theirs. The page was built to ask for more than the server would give.
//
// SOCIAL-UPLOAD-URL-BUDGET-1: the cap below is computed from the composer's
// own limits. Change a limit and the cap follows;
// __tests__/social-reels-table-request-caps.law.test.mjs fails if a caller
// stops matching these numbers.

/** The most photos and videos one post may carry (the composer enforces it). */
export const MAX_MEDIA_PER_POST = 10;

/**
 * Addresses one video in a post asks for at most:
 *   1. the video file            (src/lib/backgroundVideoUpload.js)
 *   2. its generated thumbnail   (src/lib/thumbnailUploader.js uploadThumbnail)
 *   3. its custom cover          (src/lib/thumbnailUploader.js uploadVideoCover)
 */
export const UPLOAD_URL_CALLS_PER_VIDEO = 3;

export const UPLOAD_URL_WINDOW_MS = 60_000;

/** One full post: every item a video with a thumbnail and a custom cover. */
export const POST_UPLOAD_CEILING = MAX_MEDIA_PER_POST * UPLOAD_URL_CALLS_PER_VIDEO;

/**
 * Uploads a person starts one at a time in the same minute, each from its
 * own file pick: messenger attachments and voice notes, a chat wallpaper, a
 * Story, a notice-board file, a profile picture, and a fresh address for an
 * upload whose first address expired. One every two seconds, sustained.
 */
export const SINGLE_UPLOAD_ALLOWANCE = 30;

export const UPLOAD_URL_LIMIT = Object.freeze({
    max: POST_UPLOAD_CEILING + SINGLE_UPLOAD_ALLOWANCE,
    windowMs: UPLOAD_URL_WINDOW_MS,
    scope: ':signed-upload',
});
