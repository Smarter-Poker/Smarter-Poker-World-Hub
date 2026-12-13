/**
 * Adaptive 1920x1080 Desktop TV Stage Fit, Query Option Parsing & Offline Snapshot Cache
 *
 * Pure ESM helpers shared by pages/display/[slug].js and unit/law regression tests.
 * Uses zero DOM globals at module evaluation time so SSR and node:test import cleanly.
 */

export const TV_LOGICAL_WIDTH = 1920;
export const TV_LOGICAL_HEIGHT = 1080;
export const TV_SNAPSHOT_STORAGE_PREFIX = 'sp_tv_display_snapshot_';
export const TV_SNAPSHOT_VERSION = 1;
export const TV_SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Compute adaptive always-desktop 1920x1080 TV stage geometry for any viewport.
 *
 * On landscape screens (width >= height), scales a logical >=1920x1080 desktop
 * canvas edge-to-edge to fill 100% of the viewport with zero horizontal scroll,
 * zero vertical clipping, and zero black letterbox gutters.
 * Native 1920x1080 renders at scale(1) without CSS transform.
 * On portrait screens (width < height), returns portrait mode so narrow phones
 * stack vertically without horizontal overflow.
 */
export function computeTvViewportFit({
  viewportWidth,
  viewportHeight,
  logicalWidth = TV_LOGICAL_WIDTH,
  logicalHeight = TV_LOGICAL_HEIGHT,
} = {}) {
  const vw = Number(viewportWidth);
  const vh = Number(viewportHeight);
  const lw = Number(logicalWidth) > 0 ? Number(logicalWidth) : TV_LOGICAL_WIDTH;
  const lh = Number(logicalHeight) > 0 ? Number(logicalHeight) : TV_LOGICAL_HEIGHT;

  if (!Number.isFinite(vw) || !Number.isFinite(vh) || vw <= 0 || vh <= 0) {
    return {
      mode: 'native',
      scale: 1,
      canvasWidth: lw,
      canvasHeight: lh,
      scaledWidth: lw,
      scaledHeight: lh,
      isLandscape: true,
    };
  }

  const isLandscape = vw >= vh;
  if (!isLandscape) {
    return {
      mode: 'portrait',
      scale: 1,
      canvasWidth: vw,
      canvasHeight: vh,
      scaledWidth: vw,
      scaledHeight: vh,
      isLandscape: false,
    };
  }

  const isNative1080p = Math.abs(vw - lw) <= 2 && Math.abs(vh - lh) <= 2;
  if (isNative1080p) {
    return {
      mode: 'native',
      scale: 1,
      canvasWidth: vw,
      canvasHeight: vh,
      scaledWidth: vw,
      scaledHeight: vh,
      isLandscape: true,
    };
  }

  const scaleX = vw / lw;
  const scaleY = vh / lh;
  const scale = Math.min(scaleX, scaleY);

  // Derive exact logical canvas dimensions so canvasWidth * scale === vw and
  // canvasHeight * scale === vh while keeping canvasWidth >= lw and canvasHeight >= lh.
  const canvasWidth = Math.max(lw, Number((vw / scale).toFixed(2)));
  const canvasHeight = Math.max(lh, Number((vh / scale).toFixed(2)));

  return {
    mode: 'scaled',
    scale,
    canvasWidth,
    canvasHeight,
    scaledWidth: Number((canvasWidth * scale).toFixed(2)),
    scaledHeight: Number((canvasHeight * scale).toFixed(2)),
    isLandscape: true,
  };
}

function readQueryValue(query, key, asPath) {
  const direct = query && query[key];
  if (typeof direct === 'string' && direct.length > 0) return direct;
  if (Array.isArray(direct) && typeof direct[0] === 'string') return direct[0];
  if (typeof asPath === 'string' && asPath.includes('?')) {
    const qs = asPath.split('?')[1]?.split('#')[0] || '';
    const params = new URLSearchParams(qs);
    const val = params.get(key);
    if (val !== null) return val;
  }
  return '';
}

function isTruthyFlag(value) {
  const norm = String(value || '').trim().toLowerCase();
  return norm === '1' || norm === 'true' || norm === 'yes' || norm === 'on';
}

export function parseTvDisplayOptions(query = {}, asPath = '') {
  const previewVal = readQueryValue(query, 'preview', asPath);
  const controlsVal = readQueryValue(query, 'controls', asPath);
  const voiceVal = readQueryValue(query, 'voice', asPath);
  const contrastVal = readQueryValue(query, 'contrast', asPath).trim().toLowerCase();

  const isPreview = isTruthyFlag(previewVal);
  const showControls = isPreview || isTruthyFlag(controlsVal);
  const initialVoice = isTruthyFlag(voiceVal);
  const initialHighContrast = contrastVal === 'high' || isTruthyFlag(contrastVal);

  return {
    isPreview,
    showControls,
    initialVoice,
    initialHighContrast,
  };
}

export function getTvSnapshotStorageKey(slug) {
  const normalized = String(slug || '').trim().toLowerCase();
  if (!normalized) return null;
  return `${TV_SNAPSHOT_STORAGE_PREFIX}${encodeURIComponent(normalized)}`;
}

function sanitizePromoList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item === 'object')
    .slice(0, 12)
    .map((p) => ({
      id: p.id != null ? String(p.id) : null,
      name: typeof p.name === 'string' ? p.name : typeof p.title === 'string' ? p.title : '',
      description: typeof p.description === 'string' ? p.description : '',
      promotion_type: typeof p.promotion_type === 'string' ? p.promotion_type : typeof p.promo_type === 'string' ? p.promo_type : null,
      start_time: p.start_time != null ? String(p.start_time) : null,
      end_time: p.end_time != null ? String(p.end_time) : null,
      days_active: Array.isArray(p.days_active) ? p.days_active.slice(0, 7).map(String) : typeof p.days_active === 'string' ? p.days_active : null,
      is_active: p.is_active !== false,
    }));
}

function sanitizeAnnouncementList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item === 'object')
    .slice(0, 10)
    .map((a) => ({
      id: a.id != null ? String(a.id) : null,
      title: typeof a.title === 'string' ? a.title : typeof a.headline === 'string' ? a.headline : '',
      content: typeof a.content === 'string' ? a.content : typeof a.message === 'string' ? a.message : '',
      expires_at: typeof a.expires_at === 'string' ? a.expires_at : null,
      is_active: a.is_active !== false,
    }));
}

function sanitizeDailyScheduleList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item === 'object')
    .slice(0, 8)
    .map((ds) => ({
      id: ds.id != null ? String(ds.id) : null,
      tournament_name: typeof ds.tournament_name === 'string' ? ds.tournament_name : typeof ds.name === 'string' ? ds.name : '',
      day_of_week: typeof ds.day_of_week === 'string' ? ds.day_of_week : null,
      start_time: ds.start_time != null ? String(ds.start_time) : null,
      buy_in: Number.isFinite(Number(ds.buy_in ?? ds.buyin_amount)) ? Number(ds.buy_in ?? ds.buyin_amount) : null,
      guaranteed: Number.isFinite(Number(ds.guaranteed ?? ds.guaranteed_pool)) ? Number(ds.guaranteed ?? ds.guaranteed_pool) : null,
      is_active: ds.is_active !== false,
      is_suppressed: ds.is_suppressed === true,
    }));
}

export function sanitizeTvSnapshot(club, floor, savedAtMs = Date.now()) {
  const safeSavedAt = Number.isFinite(Number(savedAtMs)) ? Number(savedAtMs) : Date.now();
  const safeClub = club && typeof club === 'object'
    ? {
        id: club.id != null ? String(club.id) : null,
        name: typeof club.name === 'string' && club.name.trim() ? club.name : 'Live Poker Floor',
        slug: club.slug != null ? String(club.slug) : null,
        city: typeof club.city === 'string' ? club.city : null,
        state: typeof club.state === 'string' ? club.state : null,
        venue_id: club.venue_id != null ? club.venue_id : null,
      }
    : null;

  const safeFloor = floor && typeof floor === 'object'
    ? {
        games: Array.isArray(floor.games) ? floor.games : [],
        waitlists: Array.isArray(floor.waitlists) ? floor.waitlists : [],
        summary: floor.summary && typeof floor.summary === 'object' ? floor.summary : null,
        high_hands: Array.isArray(floor.high_hands) ? floor.high_hands : [],
        high_hand_ticker: floor.high_hand_ticker && typeof floor.high_hand_ticker === 'object' ? floor.high_hand_ticker : null,
        progressive_jackpots: Array.isArray(floor.progressive_jackpots) ? floor.progressive_jackpots : [],
        active_tournaments: Array.isArray(floor.active_tournaments) ? floor.active_tournaments : [],
        upcoming_tournaments: Array.isArray(floor.upcoming_tournaments) ? floor.upcoming_tournaments : [],
        promotions: sanitizePromoList(floor.promotions),
        announcements: sanitizeAnnouncementList(floor.announcements),
        venue_news: sanitizeAnnouncementList(floor.venue_news),
        daily_schedule: sanitizeDailyScheduleList(floor.daily_schedule),
        timezone: typeof floor.timezone === 'string' && floor.timezone.trim() ? floor.timezone.trim() : null,
        interest_signals: Array.isArray(floor.interest_signals) ? floor.interest_signals : [],
        room_open: floor.room_open === true,
        venue_id: floor.venue_id != null ? floor.venue_id : null,
      }
    : null;

  return {
    version: TV_SNAPSHOT_VERSION,
    savedAt: safeSavedAt,
    club: safeClub,
    floor: safeFloor,
  };
}

export function saveTvDisplaySnapshot(slug, club, floor, storage = null, nowMs = Date.now()) {
  const key = getTvSnapshotStorageKey(slug);
  if (!key || !club || !floor) return false;
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store || typeof store.setItem !== 'function') return false;
  try {
    const payload = sanitizeTvSnapshot(club, floor, nowMs);
    store.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadTvDisplaySnapshot(
  slug,
  storage = null,
  nowMs = Date.now(),
  maxAgeMs = TV_SNAPSHOT_MAX_AGE_MS
) {
  const key = getTvSnapshotStorageKey(slug);
  if (!key) return null;
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store || typeof store.getItem !== 'function') return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== TV_SNAPSHOT_VERSION) return null;
    if (!parsed.club || !parsed.floor || !Number.isFinite(Number(parsed.savedAt))) return null;
    const savedAt = Number(parsed.savedAt);
    const ageMs = nowMs - savedAt;
    if (ageMs < -5 * 60 * 1000) return null;
    if (Number.isFinite(maxAgeMs) && maxAgeMs > 0 && ageMs > maxAgeMs) return null;
    return {
      club: parsed.club,
      floor: parsed.floor,
      savedAt,
      ageMs: Math.max(0, ageMs),
    };
  } catch {
    return null;
  }
}

export function formatTvFreshnessLabel(savedAtMs, nowMs = Date.now(), { offline = false } = {}) {
  if (!Number.isFinite(Number(savedAtMs))) {
    return offline ? 'Offline' : '';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - Number(savedAtMs)) / 1000));
  const mins = Math.floor(diffSec / 60);
  const hrs = Math.floor(mins / 60);

  let base;
  if (mins < 1) {
    base = 'Updated Just Now';
  } else if (mins < 60) {
    base = `Updated ${mins} Min Ago`;
  } else {
    base = `Updated ${hrs} Hr Ago`;
  }
  return offline ? `${base} · Offline` : base;
}
