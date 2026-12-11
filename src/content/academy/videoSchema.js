/**
 * Google Video SEO (VideoObject JSON-LD & Video Sitemap) builders for Poker Academy clips.
 *
 * Aggregates all 54 Club Arena instructional clips from lessonVideos.json (28)
 * and academyBonusVideos.json (26), honoring NEXT_PUBLIC_ACADEMY_CLIPS_CDN_URL
 * when configured and defaulting to /academy/clips on the given origin.
 */

import { academyMediaFilename, academyVideoUploadDate } from './videoEdition.mjs';
import lessonVideoClips from './lessonVideos.json' with { type: 'json' };
import { withClipLessonIds } from './lessonVideoLessons.mjs';
import { clipHasSpanishCaptions } from './englishOnlyClips.mjs';
import bonusVideos from './academyBonusVideos.json' with { type: 'json' };

// Clips name their lessons by topic; `lessons` carries the resolved slot ids.
const lessonVideos = withClipLessonIds(lessonVideoClips);

const DEFAULT_ORIGIN = 'https://smarter.poker';
export const ACADEMY_VIDEO_UPLOAD_DATE = '2026-12-06T00:00:00Z';

function normalizeOrigin(origin) {
  return String(origin || DEFAULT_ORIGIN).trim().replace(/\/+$/, '') || DEFAULT_ORIGIN;
}

export function resolveClipsBaseUrl(origin) {
  const cleanOrigin = normalizeOrigin(origin);
  const configured =
    typeof process !== 'undefined' && process.env && typeof process.env.NEXT_PUBLIC_ACADEMY_CLIPS_CDN_URL === 'string'
      ? process.env.NEXT_PUBLIC_ACADEMY_CLIPS_CDN_URL.trim()
      : '';
  const base = (configured || '/academy/clips').replace(/\/+$/, '');
  if (/^https?:\/\//i.test(base)) {
    return base;
  }
  return `${cleanOrigin}${base.startsWith('/') ? base : `/${base}`}`;
}

function resolveOwningAcademyPath(clip) {
  const firstLesson = Array.isArray(clip?.lessons) && clip.lessons[0] ? String(clip.lessons[0]) : '';
  const match = firstLesson.match(/^lesson-([1-5])-([1-4])-/);
  if (match) {
    const phaseId = `phase-${match[1]}`;
    const courseId = `course-${match[1]}-${match[2]}`;
    return `/hub/training/academy/${phaseId}/${courseId}`;
  }
  return '/hub/poker-academy';
}

function buildKeyMomentClips(clip, pageUrl, seconds) {
  if (seconds < 18) return undefined;
  const t1 = Math.max(5, Math.floor(seconds * 0.3));
  const t2 = Math.max(t1 + 5, Math.floor(seconds * 0.7));
  return [
    {
      '@type': 'Clip',
      name: 'Table Setup & Scenario',
      startOffset: 0,
      endOffset: t1,
      url: `${pageUrl}#t=0`,
    },
    {
      '@type': 'Clip',
      name: 'Core Decision Rule',
      startOffset: t1,
      endOffset: t2,
      url: `${pageUrl}#t=${t1}`,
    },
    {
      '@type': 'Clip',
      name: 'Actionable Takeaway',
      startOffset: t2,
      endOffset: seconds,
      url: `${pageUrl}#t=${t2}`,
    },
  ];
}

function buildVideoObject(clip, origin, options = {}) {
  const cleanOrigin = normalizeOrigin(origin);
  const clipsBase = resolveClipsBaseUrl(cleanOrigin);
  const seconds = Math.max(1, Math.round(Number(clip?.seconds) || 0));
  const transcript = Array.isArray(clip?.transcript)
    ? clip.transcript.join(' ').trim()
    : String(clip?.transcript || '').trim();
  const description = clip?.subtitle
    ? options.compactTranscript
      ? clip.subtitle
      : `${clip.title}: ${clip.subtitle}`
    : transcript.slice(0, options.compactTranscript ? 140 : 220) || clip.title;
  const owningPath = options.pagePath || resolveOwningAcademyPath(clip);
  const pageUrl = `${cleanOrigin}${owningPath}`;
  const keyMoments = buildKeyMomentClips(clip, pageUrl, seconds);

  const node = {
    '@type': 'VideoObject',
    name: clip.title,
    description,
    thumbnailUrl: `${clipsBase}/${academyMediaFilename(clip.slug, 'webp')}`,
    contentUrl: `${clipsBase}/${academyMediaFilename(clip.slug, 'mp4')}`,
    embedUrl: `${pageUrl}#video-${clip.slug}`,
    duration: `PT${seconds}S`,
    uploadDate: academyVideoUploadDate(clip.slug, ACADEMY_VIDEO_UPLOAD_DATE),
    // A re-made clip has English captions only (englishOnlyClips.mjs).
    inLanguage: clipHasSpanishCaptions(clip.slug) ? ['en-US', 'es'] : ['en-US'],
    isAccessibleForFree: true,
    caption: [
      {
        '@type': 'MediaObject',
        contentUrl: `${clipsBase}/${academyMediaFilename(clip.slug, 'vtt')}`,
        encodingFormat: 'text/vtt',
        inLanguage: 'en-US',
        ...(options.compactTranscript ? {} : { name: `${clip.title} (English Captions)` }),
      },
      ...(clipHasSpanishCaptions(clip.slug) ? [{
        '@type': 'MediaObject',
        contentUrl: `${clipsBase}/${academyMediaFilename(clip.slug, 'es.vtt')}`,
        encodingFormat: 'text/vtt',
        inLanguage: 'es',
        ...(options.compactTranscript ? {} : { name: `${clip.title} (Spanish Captions)` }),
      }] : []),
    ],
    ...(!options.compactTranscript && keyMoments ? { hasPart: keyMoments } : {}),
    ...(!options.compactTranscript && transcript ? { transcript } : {}),
    publisher: options.compactTranscript
      ? { '@id': `${cleanOrigin}/#organization` }
      : {
          '@type': 'Organization',
          name: 'Smarter.Poker',
          url: cleanOrigin,
        },
  };

  return node;
}

function uniqueClips(clips) {
  const seen = new Set();
  const out = [];
  for (const clip of clips) {
    if (!clip?.slug || seen.has(clip.slug)) continue;
    seen.add(clip.slug);
    out.push(clip);
  }
  return out;
}

/**
 * Return all 54 unique first-party Academy video clips with resolved URLs for
 * /sitemap-videos.xml and structured-data auditing.
 */
export function listAllAcademyClips(origin = DEFAULT_ORIGIN) {
  const cleanOrigin = normalizeOrigin(origin);
  const clipsBase = resolveClipsBaseUrl(cleanOrigin);
  return uniqueClips([...lessonVideos, ...bonusVideos]).map((clip) => {
    const seconds = Math.max(1, Math.round(Number(clip?.seconds) || 0));
    const transcript = Array.isArray(clip?.transcript)
      ? clip.transcript.join(' ').trim()
      : String(clip?.transcript || '').trim();
    const description = clip?.subtitle
      ? `${clip.title}: ${clip.subtitle}`
      : transcript.slice(0, 220) || clip.title;
    const owningPath = resolveOwningAcademyPath(clip);
    return {
      slug: clip.slug,
      title: clip.title,
      description,
      seconds,
      uploadDate: academyVideoUploadDate(clip.slug, ACADEMY_VIDEO_UPLOAD_DATE),
      loc: `${cleanOrigin}${owningPath}`,
      thumbnailLoc: `${clipsBase}/${academyMediaFilename(clip.slug, 'webp')}`,
      contentLoc: `${clipsBase}/${academyMediaFilename(clip.slug, 'mp4')}`,
      vttEnLoc: `${clipsBase}/${academyMediaFilename(clip.slug, 'vtt')}`,
      ...(clipHasSpanishCaptions(clip.slug) ? { vttEsLoc: `${clipsBase}/${academyMediaFilename(clip.slug, 'es.vtt')}` } : {}),
    };
  });
}

/**
 * Build an ItemList JSON-LD schema containing VideoObject entries for all 54
 * Poker Academy clips (28 lesson clips + 26 bonus clips).
 * Defaults to compactTranscript=true on the 54-clip hub list to cut /hub/poker-academy
 * initial SSR HTML size roughly in half while keeping full verbatim transcripts on
 * every individual course page and Markdown mirror.
 */
export function buildAcademyVideoListSchema(origin = DEFAULT_ORIGIN, options = {}) {
  const compactTranscript = options.compactTranscript !== false;
  const allClips = uniqueClips([...lessonVideos, ...bonusVideos]);
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Smarter.Poker Academy Video Library',
    numberOfItems: allClips.length,
    itemListElement: allClips.map((clip, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: buildVideoObject(clip, origin, {
        compactTranscript,
        pagePath: '/hub/poker-academy',
      }),
    })),
  };
}

/**
 * Build an ItemList JSON-LD schema containing VideoObject entries for the
 * lesson clips mapped to the supplied lessonIds. Returns null when no clips match.
 */
export function buildCourseVideoSchema(lessonIds, origin = DEFAULT_ORIGIN, options = {}) {
  const wanted = new Set(
    Array.isArray(lessonIds) || lessonIds instanceof Set
      ? [...lessonIds].filter((id) => typeof id === 'string' && id.trim())
      : []
  );
  if (wanted.size === 0) return null;

  const matched = uniqueClips(
    lessonVideos.filter(
      (clip) => Array.isArray(clip.lessons) && clip.lessons.some((lessonId) => wanted.has(lessonId))
    )
  );
  if (matched.length === 0) return null;

  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Smarter.Poker Academy Course Videos',
    numberOfItems: matched.length,
    itemListElement: matched.map((clip, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: buildVideoObject(clip, origin, {
        compactTranscript: false,
        pagePath: options.pagePath || resolveOwningAcademyPath(clip),
      }),
    })),
  };
}
