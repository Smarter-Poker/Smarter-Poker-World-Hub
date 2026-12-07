/**
 * Google Video SEO (VideoObject JSON-LD) builders for Poker Academy clips.
 *
 * Aggregates all 52 Club Arena instructional clips from lessonVideos.json (27)
 * and academyBonusVideos.json (25), honoring NEXT_PUBLIC_ACADEMY_CLIPS_CDN_URL
 * when configured and defaulting to /academy/clips on the given origin.
 */

import lessonVideos from './lessonVideos.json' with { type: 'json' };
import bonusVideos from './academyBonusVideos.json' with { type: 'json' };

const DEFAULT_ORIGIN = 'https://smarter.poker';
const DEFAULT_UPLOAD_DATE = '2026-12-06';

function normalizeOrigin(origin) {
  return String(origin || DEFAULT_ORIGIN).trim().replace(/\/+$/, '') || DEFAULT_ORIGIN;
}

function resolveClipsBaseUrl(origin) {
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

function buildVideoObject(clip, origin) {
  const cleanOrigin = normalizeOrigin(origin);
  const clipsBase = resolveClipsBaseUrl(cleanOrigin);
  const seconds = Math.max(1, Math.round(Number(clip?.seconds) || 0));
  const transcript = Array.isArray(clip?.transcript)
    ? clip.transcript.join(' ').trim()
    : String(clip?.transcript || '').trim();
  const description = clip?.subtitle
    ? `${clip.title} - ${clip.subtitle}`
    : transcript.slice(0, 220) || clip.title;

  return {
    '@type': 'VideoObject',
    name: clip.title,
    description,
    thumbnailUrl: `${clipsBase}/${clip.slug}.webp`,
    contentUrl: `${clipsBase}/${clip.slug}.mp4`,
    duration: `PT${seconds}S`,
    transcript,
    uploadDate: DEFAULT_UPLOAD_DATE,
    publisher: {
      '@type': 'Organization',
      name: 'Smarter.Poker',
      url: cleanOrigin,
    },
  };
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
 * Build an ItemList JSON-LD schema containing VideoObject entries for all 52
 * Poker Academy clips (27 lesson clips + 25 bonus clips).
 */
export function buildAcademyVideoListSchema(origin = DEFAULT_ORIGIN) {
  const allClips = uniqueClips([...lessonVideos, ...bonusVideos]);
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Smarter.Poker Academy Video Library',
    numberOfItems: allClips.length,
    itemListElement: allClips.map((clip, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: buildVideoObject(clip, origin),
    })),
  };
}

/**
 * Build an ItemList JSON-LD schema containing VideoObject entries for the
 * lesson clips mapped to the supplied lessonIds. Returns null when no clips match.
 */
export function buildCourseVideoSchema(lessonIds, origin = DEFAULT_ORIGIN) {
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
      item: buildVideoObject(clip, origin),
    })),
  };
}
