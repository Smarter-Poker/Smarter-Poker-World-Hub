/**
 * POKER ACADEMY LESSON MEDIA MANIFEST
 * ===========================================================================
 * Every media file a set of lessons can play in the reader, so an offline
 * chapter download (offlineReaderPack.mjs) saves its videos with the pages:
 *
 *   - the narrated card clips on reader pages (public/academy/foundations):
 *     video and English and Spanish captions;
 *   - the Course 2 demonstrations on reader pages (public/academy/course2):
 *     video, poster, both caption files and the transcript;
 *   - each lesson's worked-example clip (public/academy/clips): video,
 *     poster and both caption files. Its English transcript ships in the
 *     reader bundle and its Spanish transcript is read from the Spanish
 *     captions, so the caption files are the transcript offline.
 *
 * Only same-origin Academy media paths are listed (lessonVideoPlayer.mjs
 * decides which are approved). When the clips are served from a CDN they are
 * on another origin, which the service worker cannot answer for, so they are
 * left out and the player falls back to its transcript offline.
 * ===========================================================================
 */

import lessonVideoClips from '../../content/academy/lessonVideos.json' with { type: 'json' };
import { withClipLessonIds } from '../../content/academy/lessonVideoLessons.mjs';
import { buildLessonReaderPages } from '../../components/training/academy/lessonReaderPages.mjs';
import { getClipAssetUrl } from './videoProgress.js';
import { clipHasSpanishCaptions } from '../../content/academy/englishOnlyClips.mjs';
import { foundationClipMedia, safeAcademyMediaUrl } from './lessonVideoPlayer.mjs';

const clipsByLesson = new Map(withClipLessonIds(lessonVideoClips).flatMap((clip) => clip.lessons.map((id) => [id, clip])));

function mediaFiles(media) {
  return [media.src, media.poster, media.captions?.en, media.captions?.es, media.transcriptUrl].filter(Boolean);
}

/** The media entries the given lessons ({ id: lesson }) can play. */
export function lessonMediaEntries(lessons) {
  const entries = new Map();
  const add = (lessonId, media) => {
    if (!media) return;
    const entry = entries.get(media.id) || { id: media.id, kind: media.kind, lessonIds: [], files: mediaFiles(media) };
    if (!entry.lessonIds.includes(lessonId)) entry.lessonIds.push(lessonId);
    entries.set(media.id, entry);
  };
  for (const lesson of Object.values(lessons || {})) {
    if (!lesson?.id) continue;
    for (const page of buildLessonReaderPages(lesson)) {
      if (page.video) add(lesson.id, page.video);
      else if (page.videoId) add(lesson.id, foundationClipMedia(page.videoId, page.title));
    }
    const clip = clipsByLesson.get(lesson.id);
    if (clip) {
      add(lesson.id, {
        id: 'clip:' + clip.slug,
        kind: 'lesson-clip',
        src: getClipAssetUrl(clip.slug, 'mp4'),
        poster: getClipAssetUrl(clip.slug, 'webp'),
        captions: clipHasSpanishCaptions(clip.slug)
          ? { en: getClipAssetUrl(clip.slug, 'vtt'), es: getClipAssetUrl(clip.slug, 'es.vtt') }
          : { en: getClipAssetUrl(clip.slug, 'vtt') },
      });
    }
  }
  return [...entries.values()];
}

/** Unique same-origin paths (with any ?v= revision) of every lesson media file. */
export function lessonMediaFiles(lessons) {
  const files = new Set();
  for (const entry of lessonMediaEntries(lessons)) {
    for (const file of entry.files) {
      const safe = safeAcademyMediaUrl(file, { cdnBase: '' });
      if (safe && safe.startsWith('/')) files.add(safe);
    }
  }
  return [...files].sort();
}

/** The response type each media file must have before it is saved. */
export function mediaTypeFor(path) {
  if (/\.mp4(?:\?|$)/i.test(path)) return /video\/mp4|application\/octet-stream/;
  if (/\.vtt(?:\?|$)/i.test(path)) return /text\/vtt|text\/plain|application\/octet-stream/;
  if (/\.json(?:\?|$)/i.test(path)) return /json/;
  return /image\//;
}
