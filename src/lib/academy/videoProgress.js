/**
 * ZERO-TO-HERO POKER ACADEMY - VIDEO PROGRESS, CDN BASE & SPANISH VTT HELPER
 * ===========================================================================
 * - Configurable CDN base URL via NEXT_PUBLIC_ACADEMY_CLIPS_CDN_URL
 * - Per-user / guest localStorage persistence of watched video slugs
 * - Live cross-component 'sp-academy-video-watched' window event
 * - Best-effort authenticated telemetry POST when access token is present
 * - Spanish transcripts for the authored WebVTT tracks
 * ===========================================================================
 */

import { academyMediaFilename } from '../../content/academy/videoEdition.mjs';
import { storedAcademySessionUserId } from './storedSession.mjs';

export const ACADEMY_CLIPS_BASE_URL = (
  process.env.NEXT_PUBLIC_ACADEMY_CLIPS_CDN_URL || '/academy/clips'
).replace(/\/$/, '');

export const WATCHED_VIDEOS_STORAGE_KEY = 'sp_academy_watched_videos_v1';
export const TOTAL_ACADEMY_VIDEOS = 54;

export function getClipAssetUrl(slug, ext) {
  const cleanSlug = typeof slug === 'string' ? slug.trim() : '';
  const cleanExt = typeof ext === 'string' ? ext.trim().replace(/^\./, '') : '';
  if (!cleanSlug || !cleanExt) return '';
  return `${ACADEMY_CLIPS_BASE_URL}/${academyMediaFilename(cleanSlug, cleanExt)}`;
}

function resolveWatchedStorageKey() {
  const uid = storedAcademySessionUserId();
  return uid ? `${WATCHED_VIDEOS_STORAGE_KEY}:${uid}` : WATCHED_VIDEOS_STORAGE_KEY;
}

export function getWatchedVideoSlugs() {
  const result = new Set();
  if (typeof window === 'undefined') return result;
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

  if (typeof window !== 'undefined') {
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
