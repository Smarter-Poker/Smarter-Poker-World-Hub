/**
 * POKER ACADEMY LESSON VIDEO PLAYER: PURE LOGIC
 * ===========================================================================
 * Everything the reader's video player decides without touching the DOM, so
 * node --test can prove it:
 *
 *   - which media URLs may load (same-origin Academy folders or the
 *     configured Academy clips CDN only);
 *   - which caption language shows (it follows the course language);
 *   - whether a video may start on its own (muted, and never over narration
 *     that is already speaking);
 *   - transcript lines from a WebVTT file when no transcript file exists;
 *   - the player's interface text in English and Spanish.
 *
 * The media coordinator (academyMediaCoordinator.mjs) decides which medium
 * owns the audio and the lock-screen controls.
 * ===========================================================================
 */

import { foundationHasSpanishCaptions } from '../../content/academy/englishOnlyClips.mjs';
import { foundationMediaFilename } from '../../content/academy/videoEdition.mjs';

/** Same-origin folders that hold Academy lesson media. */
export const ACADEMY_MEDIA_PREFIXES = Object.freeze(['/academy/openers/', '/academy/foundations/', '/academy/clips/', '/academy/course2/']);

export const PLAYBACK_RATES = Object.freeze([0.75, 1, 1.25, 1.5, 2]);

const MEDIA_EXTENSION = /\.(?:mp4|webp|vtt|json)$/i;

function configuredCdnBase() {
  try {
    // Written out in full so Next.js inlines it in the browser bundle.
    const raw = process.env.NEXT_PUBLIC_ACADEMY_CLIPS_CDN_URL;
    return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
  } catch {
    return '';
  }
}

/**
 * The URL to load, or null when it is not approved. Accepted:
 *   - a same-origin path under ACADEMY_MEDIA_PREFIXES ending in a media
 *     extension, with an optional ?v= revision query;
 *   - an https URL under the configured Academy clips CDN base.
 * Rejected: other origins, other schemes (javascript:, data:, blob:),
 * protocol-relative URLs, credentials, backslashes, encoded or literal dot
 * segments, fragments and any other query.
 */
export function safeAcademyMediaUrl(raw, { origin = 'https://smarter.poker', cdnBase = configuredCdnBase() } = {}) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.length > 512 || /[\\\s\u0000-\u001f]/.test(value) || value.startsWith('//')) return null;
  if (/%2e|%2f|%5c/i.test(value) || /(?:^|\/)\.{1,2}(?:\/|$)/.test(value)) return null;
  let url;
  let base;
  try {
    base = new URL(origin);
    url = new URL(value, base);
  } catch {
    return null;
  }
  if (url.username || url.password || url.hash) return null;
  const params = [...url.searchParams.keys()];
  if (params.some((key) => key !== 'v') || (url.searchParams.get('v') ?? '0').search(/^\w{1,32}$/) !== 0) return null;
  if (!MEDIA_EXTENSION.test(url.pathname)) return null;
  const relative = !/^[a-z][a-z\d+.-]*:/i.test(value);
  if (relative || url.origin === base.origin) {
    if (!relative && url.protocol !== base.protocol) return null;
    if (!ACADEMY_MEDIA_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return null;
    return relative ? url.pathname + url.search : url.href;
  }
  if (!cdnBase || url.protocol !== 'https:') return null;
  let cdn;
  try {
    cdn = new URL(cdnBase + '/');
  } catch {
    return null;
  }
  if (cdn.protocol !== 'https:' || url.origin !== cdn.origin || !url.pathname.startsWith(cdn.pathname)) return null;
  return url.href;
}

/** A media descriptor with every URL checked, or null when the video itself is not approved. */
export function sanitizeLessonMedia(media, options) {
  if (!media || typeof media !== 'object') return null;
  const src = safeAcademyMediaUrl(media.src, options);
  if (!src) return null;
  const captions = {};
  for (const lang of ['en', 'es']) {
    const url = safeAcademyMediaUrl(media.captions?.[lang], options);
    if (url) captions[lang] = url;
  }
  return {
    ...media,
    src,
    poster: safeAcademyMediaUrl(media.poster, options) || undefined,
    captions,
    transcriptUrl: safeAcademyMediaUrl(media.transcriptUrl, options) || undefined,
  };
}

/** Captions follow the course language: Spanish for 'es', English otherwise. */
export function captionLanguageFor(courseLang) {
  const value = String(courseLang || '').toLowerCase();
  return value === 'es' || value.startsWith('es-') ? 'es' : 'en';
}

/**
 * The caption track to show. The course language wins when that track exists;
 * otherwise the other language is offered rather than no captions at all.
 */
export function selectCaptionTrack(media, courseLang) {
  const wanted = captionLanguageFor(courseLang);
  const captions = media?.captions || {};
  const lang = captions[wanted] ? wanted : captions.en ? 'en' : captions.es ? 'es' : null;
  if (!lang) return null;
  return { lang, src: captions[lang], srcLang: lang, label: lang === 'es' ? 'Español' : 'English' };
}

/** A caption retry reloads the track for the language the course uses now. */
export function captionRetryTrack(media, courseLang, attempt) {
  const track = selectCaptionTrack(media, courseLang);
  return track ? { ...track, key: `${track.lang}:${Math.max(0, attempt | 0)}` } : null;
}

/**
 * Whether the player may start the video by itself. It starts muted (browsers
 * allow muted autoplay), only once, never when the learner asked for reduced
 * motion, and never while narration is speaking: a slow video that becomes
 * ready after narration began must wait for the learner.
 */
export function autoplayDecision({ enabled = true, alreadyStarted = false, narrationActive = false, reducedMotion = false, hidden = false } = {}) {
  if (!enabled) return { autoplay: false, reason: 'disabled' };
  if (alreadyStarted) return { autoplay: false, reason: 'already-started' };
  if (reducedMotion) return { autoplay: false, reason: 'reduced-motion' };
  if (hidden) return { autoplay: false, reason: 'hidden' };
  if (narrationActive) return { autoplay: false, reason: 'narration' };
  return { autoplay: true, muted: true, reason: 'muted-autoplay' };
}

/** What a rejected play() promise means for the interface. */
export function playRejection(error) {
  const name = error && typeof error === 'object' ? error.name : '';
  if (name === 'NotAllowedError') return 'blocked';
  if (name === 'AbortError') return 'interrupted';
  return 'failed';
}

export function clampPlaybackRate(value) {
  const rate = Number(value);
  return PLAYBACK_RATES.includes(rate) ? rate : 1;
}

function vttSeconds(stamp) {
  const parts = stamp.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return NaN;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

/** Cues of a WebVTT file: [{ start, end, text }], markup removed. */
export function parseVtt(text) {
  if (typeof text !== 'string' || !/^﻿?WEBVTT/.test(text)) return [];
  const cues = [];
  for (const block of text.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n');
    const timing = lines.findIndex((line) => line.includes('-->'));
    if (timing < 0) continue;
    const [from, to] = lines[timing].split('-->');
    const start = vttSeconds(from);
    const end = vttSeconds(to.trim().split(/\s+/)[0]);
    const body = lines.slice(timing + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (Number.isFinite(start) && Number.isFinite(end) && body) cues.push({ start, end, text: body });
  }
  return cues;
}

/** Transcript lines: sentence-joined caption cues (cues split mid-sentence join back). */
export function transcriptFromCues(cues) {
  const lines = [];
  for (const cue of cues || []) {
    const text = String(cue?.text || '').trim();
    if (!text) continue;
    if (lines.length && !/[.!?…:"”)]$/.test(lines[lines.length - 1])) lines[lines.length - 1] += ' ' + text;
    else lines.push(text);
  }
  return lines;
}

/** The transcript lines for one language from a transcript JSON file. */
export function transcriptFromJson(json, lang) {
  const lines = json && Array.isArray(json[lang]) ? json[lang] : null;
  return lines && lines.every((line) => typeof line === 'string' && line.trim()) ? lines : null;
}

const COPY = {
  en: {
    play: 'Play', pause: 'Pause', replay: 'Replay', speed: 'Speed',
    captionsOn: 'Captions On', captionsOff: 'Captions Off',
    soundOn: 'Sound On', soundOff: 'Sound Off', silent: 'Silent Demonstration',
    transcript: 'Transcript', retry: 'Try Again', retryCaptions: 'Reload Captions',
    loadFailed: 'The Video Could Not Load. Read The Transcript Or Try Again.',
    captionsFailed: 'Captions Could Not Load.',
    autoplayBlocked: 'Select Play To Start The Video.',
    waitingForNarration: 'Narration Is Playing. Select Play To Watch Instead.',
    transcriptLoading: 'Loading The Transcript',
    transcriptMissing: 'The Transcript Is Not Available Right Now.',
    watched: 'Watched',
    player: (title) => `${title}, Lesson Video`,
  },
  es: {
    play: 'Reproducir', pause: 'Pausa', replay: 'Repetir', speed: 'Velocidad',
    captionsOn: 'Subtítulos Activados', captionsOff: 'Subtítulos Desactivados',
    soundOn: 'Sonido Activado', soundOff: 'Sonido Desactivado', silent: 'Demostración Sin Sonido',
    transcript: 'Transcripción', retry: 'Reintentar', retryCaptions: 'Recargar Subtítulos',
    loadFailed: 'El Video No Se Pudo Cargar. Lee La Transcripción O Reinténtalo.',
    captionsFailed: 'Los Subtítulos No Se Pudieron Cargar.',
    autoplayBlocked: 'Selecciona Reproducir Para Ver El Video.',
    waitingForNarration: 'La Narración Está Sonando. Selecciona Reproducir Para Ver El Video.',
    transcriptLoading: 'Cargando La Transcripción',
    transcriptMissing: 'La Transcripción No Está Disponible Ahora.',
    watched: 'Visto',
    player: (title) => `${title}, Video De La Lección`,
  },
};

export function playerCopy(courseLang) {
  return COPY[captionLanguageFor(courseLang)];
}

/** The title in the course language when the media carries both. */
export function mediaTitle(media, courseLang) {
  const title = media?.title;
  if (title && typeof title === 'object') return title[captionLanguageFor(courseLang)] || title.en || title.es || '';
  return typeof title === 'string' ? title : '';
}

/** A foundation card clip (public/academy/foundations) as a player descriptor. */
export function foundationClipMedia(videoId, title) {
  if (typeof videoId !== 'string' || !/^[a-z0-9-]{1,64}$/.test(videoId)) return null;
  const file = (ext) => '/academy/foundations/' + foundationMediaFilename(videoId, ext);
  return {
    id: 'foundation:' + videoId,
    kind: 'foundation',
    title: title || '',
    src: file('mp4'),
    // A re-made card clip has English captions only (englishOnlyClips.mjs).
    captions: foundationHasSpanishCaptions(videoId) ? { en: file('vtt'), es: file('es.vtt') } : { en: file('vtt') },
  };
}
