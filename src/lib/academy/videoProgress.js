/**
 * ZERO-TO-HERO POKER ACADEMY - VIDEO PROGRESS, CDN BASE & SPANISH VTT HELPER
 * ===========================================================================
 * - Configurable CDN base URL via NEXT_PUBLIC_ACADEMY_CLIPS_CDN_URL
 * - Per-user / guest localStorage persistence of watched video slugs
 * - Live cross-component 'sp-academy-video-watched' window event
 * - Best-effort authenticated telemetry POST when access token is present
 * - Zero-file client-side Spanish WebVTT Blob URL generator
 * ===========================================================================
 */

export const ACADEMY_CLIPS_BASE_URL = (
  process.env.NEXT_PUBLIC_ACADEMY_CLIPS_CDN_URL || '/academy/clips'
).replace(/\/$/, '');

export const WATCHED_VIDEOS_STORAGE_KEY = 'sp_academy_watched_videos_v1';
export const TOTAL_ACADEMY_VIDEOS = 52;

export function getClipAssetUrl(slug, ext) {
  const cleanSlug = typeof slug === 'string' ? slug.trim() : '';
  const cleanExt = typeof ext === 'string' ? ext.trim().replace(/^\./, '') : '';
  if (!cleanSlug || !cleanExt) return '';
  return `${ACADEMY_CLIPS_BASE_URL}/${cleanSlug}.${cleanExt}`;
}

function resolveCurrentUserId() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const rawAuth = window.localStorage.getItem('smarter-poker-auth');
    if (rawAuth) {
      const parsed = JSON.parse(rawAuth);
      if (typeof parsed?.user?.id === 'string' && parsed.user.id.trim()) {
        return parsed.user.id.trim();
      }
    }
    const rawHeader = window.localStorage.getItem('sp-cached-header-user');
    if (rawHeader) {
      const parsedHeader = JSON.parse(rawHeader);
      if (typeof parsedHeader?.id === 'string' && parsedHeader.id.trim()) {
        return parsedHeader.id.trim();
      }
    }
  } catch {
    // Ignore storage access or JSON errors
  }
  return null;
}

function resolveWatchedStorageKey() {
  const uid = resolveCurrentUserId();
  return uid ? `${WATCHED_VIDEOS_STORAGE_KEY}:${uid}` : WATCHED_VIDEOS_STORAGE_KEY;
}

export function getWatchedVideoSlugs() {
  const result = new Set();
  if (typeof window === 'undefined' || !window.localStorage) return result;
  try {
    const key = resolveWatchedStorageKey();
    const raw = window.localStorage.getItem(key);
    if (!raw) return result;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (typeof item === 'string' && item.trim()) {
          result.add(item.trim());
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return result;
}

async function sendWatchedVideoTelemetry(slug) {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  try {
    const authMod = await import('../authUtils.js');
    const token = typeof authMod?.getAccessToken === 'function' ? authMod.getAccessToken() : null;
    if (!token) return;
    await window.fetch('/api/training/academy/telemetry', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        eventType: 'video_watched',
        phaseId: slug,
      }),
      keepalive: true,
    });
  } catch {
    // Best-effort telemetry only; never block video UI
  }
}

export function markVideoWatched(slug) {
  const cleanSlug = typeof slug === 'string' ? slug.trim() : '';
  const watched = getWatchedVideoSlugs();
  if (!cleanSlug) return watched;

  const alreadyWatched = watched.has(cleanSlug);
  watched.add(cleanSlug);

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const key = resolveWatchedStorageKey();
      window.localStorage.setItem(key, JSON.stringify(Array.from(watched)));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(
        new CustomEvent('sp-academy-video-watched', {
          detail: { slug: cleanSlug, count: watched.size },
        })
      );
    } catch {
      // Ignore dispatch errors
    }
  }

  if (!alreadyWatched) {
    void sendWatchedVideoTelemetry(cleanSlug);
  }

  return watched;
}

function formatVttTimestamp(totalSeconds) {
  const clamped = Math.max(0, Number.isFinite(totalSeconds) ? totalSeconds : 0);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const millis = Math.round((clamped - Math.floor(clamped)) * 1000);
  const pad2 = (n) => String(n).padStart(2, '0');
  const pad3 = (n) => String(Math.min(999, millis)).padStart(3, '0');
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(secs)}.${pad3(millis)}`;
}

export function buildSpanishVttContent(lines, seconds) {
  const cleanLines = Array.isArray(lines)
    ? lines.map((line) => (typeof line === 'string' ? line.trim() : '')).filter(Boolean)
    : [];
  if (cleanLines.length === 0) return 'WEBVTT\n';

  const totalSec = Number.isFinite(Number(seconds)) && Number(seconds) > 0 ? Number(seconds) : cleanLines.length * 3;
  const step = totalSec / cleanLines.length;
  const cues = ['WEBVTT', ''];

  for (let i = 0; i < cleanLines.length; i += 1) {
    const start = i * step;
    const end = i === cleanLines.length - 1 ? totalSec : (i + 1) * step;
    cues.push(`${formatVttTimestamp(start)} --> ${formatVttTimestamp(end)}`);
    cues.push(cleanLines[i]);
    cues.push('');
  }

  return cues.join('\n');
}

export function buildSpanishVttBlobUrl(lines, seconds) {
  if (
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }
  const vtt = buildSpanishVttContent(lines, seconds);
  return URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
}


let spanishCaptionsPromise = null;

export async function loadSpanishCaptionEntry(slug) {
  if (!slug) return null;
  if (!spanishCaptionsPromise) {
    spanishCaptionsPromise = import('../../content/academy/videoCaptionsEs.json')
      .then((mod) => mod?.default || mod || {})
      .catch(() => ({}));
  }
  const map = await spanishCaptionsPromise;
  return map?.[slug] || null;
}
