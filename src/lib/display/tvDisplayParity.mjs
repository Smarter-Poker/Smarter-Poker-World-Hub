/**
 * World Hub /display/[slug] TV Display Parity Pure Helpers
 *
 * Pure ESM helpers shared by pages/display/[slug].js and unit/law regression tests.
 * Uses zero DOM globals at module evaluation time so SSR and node:test import cleanly.
 *
 * Capabilities:
 *  1. Portrait 1080x1920 wall TV stage scaling + Landscape 1920x1080 desktop scaling.
 *  2. Symmetric bezel overscan safe-area inset (?overscan=0..5 in 0.5% steps).
 *  3. Day / Late-Night ambient luminance curve (?ambient=auto|day|night|off).
 *  4. Sponsor / Room promo rotation strip extraction & 12-second index scheduling.
 *  5. Opt-in live high-hand new-leader detection & Web Audio soft casino chime.
 */
import { TV_LOGICAL_WIDTH, TV_LOGICAL_HEIGHT } from './tvViewportFit.mjs';

export const TV_PORTRAIT_LOGICAL_WIDTH = 1080;
export const TV_PORTRAIT_LOGICAL_HEIGHT = 1920;

export const OVERSCAN_MIN_PCT = 0;
export const OVERSCAN_MAX_PCT = 5;
export const OVERSCAN_STEP_PCT = 0.5;

export const PROMO_ROTATION_INTERVAL_MS = 12000;

export const AMBIENT_PALETTES = Object.freeze({
  off: Object.freeze({
    bgMain: '#060D1A',
    bgCard: '#0F172A',
    bgSubcard: '#1E293B',
    borderCard: '1px solid #334155',
    borderSubcard: '1px solid #334155',
    textPrimary: '#FFFFFF',
    textBody: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    qrSurface: '#FFFFFF',
    canvasFilter: 'none',
    promoBg: '#0B1528',
  }),
  day: Object.freeze({
    bgMain: '#081224',
    bgCard: '#111C33',
    bgSubcard: '#1E293B',
    borderCard: '1px solid #475569',
    borderSubcard: '1px solid #475569',
    textPrimary: '#FFFFFF',
    textBody: '#F8FAFC',
    textSecondary: '#E2E8F0',
    textMuted: '#CBD5E1',
    qrSurface: '#FFFFFF',
    canvasFilter: 'contrast(1.04) brightness(1.03)',
    promoBg: '#0F1D36',
  }),
  night: Object.freeze({
    bgMain: '#02060D',
    bgCard: '#0A1120',
    bgSubcard: '#111B2E',
    borderCard: '1px solid #1E293B',
    borderSubcard: '1px solid #1E293B',
    textPrimary: '#E2E8F0',
    textBody: '#CBD5E1',
    textSecondary: '#94A3B8',
    textMuted: '#64748B',
    qrSurface: '#E2E8F0',
    canvasFilter: 'brightness(0.86) contrast(0.96)',
    promoBg: '#070E1A',
  }),
});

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

function cleanTvText(value, maxLen = 96) {
  const raw = String(value ?? '')
    .replace(/\u2014/g, ' - ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!raw) return '';
  if (raw.length <= maxLen) return raw;
  return `${raw.slice(0, Math.max(1, maxLen - 3)).trim()}...`;
}

/**
 * Normalize ?orientation= query parameter.
 * Accepts 'portrait' (or vertical/9:16/1080x1920), 'landscape' (or horizontal/16:9/1920x1080),
 * or falls back to 'auto'.
 */
export function normalizeTvOrientation(rawValue) {
  const norm = String(rawValue || '').trim().toLowerCase();
  if (norm === 'portrait' || norm === 'vertical' || norm === '9:16' || norm === '1080x1920') {
    return 'portrait';
  }
  if (norm === 'landscape' || norm === 'horizontal' || norm === '16:9' || norm === '1920x1080') {
    return 'landscape';
  }
  return 'auto';
}

/**
 * Normalize ?overscan= percentage to [0, 5] in 0.5% increments.
 */
export function normalizeOverscanPct(rawValue) {
  if (rawValue === null || rawValue === undefined) return 0;
  const cleaned = typeof rawValue === 'string' ? rawValue.trim().replace(/%$/, '') : rawValue;
  if (cleaned === '') return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  const clamped = Math.min(OVERSCAN_MAX_PCT, Math.max(OVERSCAN_MIN_PCT, num));
  const stepped = Math.round(clamped / OVERSCAN_STEP_PCT) * OVERSCAN_STEP_PCT;
  return stepped === 0 ? 0 : Number(stepped.toFixed(1));
}

/**
 * Parse TV Display Parity query flags without altering parseTvDisplayOptions contract.
 */
export function parseTvParityOptions(query = {}, asPath = '') {
  const orientationVal = readQueryValue(query, 'orientation', asPath);
  const overscanVal = readQueryValue(query, 'overscan', asPath);
  const ambientVal = readQueryValue(query, 'ambient', asPath).trim().toLowerCase();
  const chimeVal = readQueryValue(query, 'chime', asPath);

  const validAmbient = new Set(['auto', 'day', 'night', 'off']);
  const ambient = validAmbient.has(ambientVal) ? ambientVal : 'auto';

  return {
    orientation: normalizeTvOrientation(orientationVal),
    overscanPct: normalizeOverscanPct(overscanVal),
    ambient,
    initialChime: isTruthyFlag(chimeVal),
  };
}

function buildStageTransform(offsetX, offsetY, scale) {
  const hasOffset = Math.abs(offsetX) > 0.001 || Math.abs(offsetY) > 0.001;
  const hasScale = Math.abs(scale - 1) > 1e-6;
  if (!hasOffset && !hasScale) return '';
  if (!hasOffset) return `scale(${scale})`;
  return `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
}

/**
 * Compute adaptive TV stage geometry supporting:
 *  - Default landscape 1920x1080 edge-to-edge desktop mode
 *  - Explicit vertical portrait 1080x1920 wall TV mode (?orientation=portrait)
 *  - Responsive phone portrait stack when orientation='auto' and viewportWidth < viewportHeight
 *  - Symmetric bezel overscan safe-area inset (?overscan=0..5 in 0.5% steps)
 */
export function computeTvStageFit({
  viewportWidth,
  viewportHeight,
  orientation = 'auto',
  overscanPct = 0,
  logicalWidth = TV_LOGICAL_WIDTH,
  logicalHeight = TV_LOGICAL_HEIGHT,
  portraitLogicalWidth = TV_PORTRAIT_LOGICAL_WIDTH,
  portraitLogicalHeight = TV_PORTRAIT_LOGICAL_HEIGHT,
} = {}) {
  const vw = Number(viewportWidth);
  const vh = Number(viewportHeight);
  const normOrientation = normalizeTvOrientation(orientation);
  const overscan = normalizeOverscanPct(overscanPct);

  const lw = Number(logicalWidth) > 0 ? Number(logicalWidth) : TV_LOGICAL_WIDTH;
  const lh = Number(logicalHeight) > 0 ? Number(logicalHeight) : TV_LOGICAL_HEIGHT;
  const plw = Number(portraitLogicalWidth) > 0 ? Number(portraitLogicalWidth) : TV_PORTRAIT_LOGICAL_WIDTH;
  const plh = Number(portraitLogicalHeight) > 0 ? Number(portraitLogicalHeight) : TV_PORTRAIT_LOGICAL_HEIGHT;

  if (!Number.isFinite(vw) || !Number.isFinite(vh) || vw <= 0 || vh <= 0) {
    const isExplicitPortrait = normOrientation === 'portrait';
    const fallbackW = isExplicitPortrait ? plw : lw;
    const fallbackH = isExplicitPortrait ? plh : lh;
    return {
      mode: isExplicitPortrait ? 'portrait-native' : 'native',
      orientation: isExplicitPortrait ? 'portrait' : 'landscape',
      isPortraitWall: isExplicitPortrait,
      isLandscape: !isExplicitPortrait,
      scale: 1,
      canvasWidth: fallbackW,
      canvasHeight: fallbackH,
      scaledWidth: fallbackW,
      scaledHeight: fallbackH,
      overscanPct: overscan,
      insetX: 0,
      insetY: 0,
      offsetX: 0,
      offsetY: 0,
      safeWidth: fallbackW,
      safeHeight: fallbackH,
      transform: '',
    };
  }

  const insetX = Number(((vw * overscan) / 100).toFixed(2));
  const insetY = Number(((vh * overscan) / 100).toFixed(2));
  const safeWidth = Math.max(1, Number((vw - 2 * insetX).toFixed(2)));
  const safeHeight = Math.max(1, Number((vh - 2 * insetY).toFixed(2)));

  // Explicit 1080x1920 vertical portrait wall TV mode
  if (normOrientation === 'portrait') {
    const isNativePortrait =
      overscan === 0 && Math.abs(vw - plw) <= 2 && Math.abs(vh - plh) <= 2;

    if (isNativePortrait) {
      return {
        mode: 'portrait-native',
        orientation: 'portrait',
        isPortraitWall: true,
        isLandscape: false,
        scale: 1,
        canvasWidth: vw,
        canvasHeight: vh,
        scaledWidth: vw,
        scaledHeight: vh,
        overscanPct: 0,
        insetX: 0,
        insetY: 0,
        offsetX: 0,
        offsetY: 0,
        safeWidth: vw,
        safeHeight: vh,
        transform: '',
      };
    }

    const scaleX = safeWidth / plw;
    const scaleY = safeHeight / plh;
    const scale = Math.min(scaleX, scaleY);

    // On a true portrait viewport (vw <= vh), expand logical canvas edge-to-edge inside safe area
    // so there are zero black gutters while staying >= 1080x1920. On a wide landscape preview
    // monitor forcing ?orientation=portrait, preserve 1080x1920 aspect ratio centered horizontally.
    const isViewportPortrait = vw <= vh;
    const canvasWidth = isViewportPortrait
      ? Math.max(plw, Number((safeWidth / scale).toFixed(2)))
      : plw;
    const canvasHeight = isViewportPortrait
      ? Math.max(plh, Number((safeHeight / scale).toFixed(2)))
      : plh;
    const scaledWidth = Number((canvasWidth * scale).toFixed(2));
    const scaledHeight = Number((canvasHeight * scale).toFixed(2));
    const offsetX = isViewportPortrait
      ? insetX
      : Number((insetX + Math.max(0, (safeWidth - scaledWidth) / 2)).toFixed(2));
    const offsetY = isViewportPortrait
      ? insetY
      : Number((insetY + Math.max(0, (safeHeight - scaledHeight) / 2)).toFixed(2));

    return {
      mode: 'portrait-scaled',
      orientation: 'portrait',
      isPortraitWall: true,
      isLandscape: false,
      scale,
      canvasWidth,
      canvasHeight,
      scaledWidth,
      scaledHeight,
      overscanPct: overscan,
      insetX,
      insetY,
      offsetX,
      offsetY,
      safeWidth,
      safeHeight,
      transform: buildStageTransform(offsetX, offsetY, scale),
    };
  }

  // Responsive portrait phone fallback when orientation='auto' and viewport is taller than wide
  const isViewportLandscape = vw >= vh;
  if (normOrientation === 'auto' && !isViewportLandscape) {
    return {
      mode: 'portrait',
      orientation: 'portrait',
      isPortraitWall: false,
      isLandscape: false,
      scale: 1,
      canvasWidth: safeWidth,
      canvasHeight: safeHeight,
      scaledWidth: safeWidth,
      scaledHeight: safeHeight,
      overscanPct: overscan,
      insetX,
      insetY,
      offsetX: insetX,
      offsetY: insetY,
      safeWidth,
      safeHeight,
      transform: '',
    };
  }

  // Default / explicit 1920x1080 landscape wall TV mode
  const isNative1080p =
    overscan === 0 && Math.abs(vw - lw) <= 2 && Math.abs(vh - lh) <= 2;

  if (isNative1080p) {
    return {
      mode: 'native',
      orientation: 'landscape',
      isPortraitWall: false,
      isLandscape: true,
      scale: 1,
      canvasWidth: vw,
      canvasHeight: vh,
      scaledWidth: vw,
      scaledHeight: vh,
      overscanPct: 0,
      insetX: 0,
      insetY: 0,
      offsetX: 0,
      offsetY: 0,
      safeWidth: vw,
      safeHeight: vh,
      transform: '',
    };
  }

  const scaleX = safeWidth / lw;
  const scaleY = safeHeight / lh;
  const scale = Math.min(scaleX, scaleY);

  const canvasWidth = isViewportLandscape
    ? Math.max(lw, Number((safeWidth / scale).toFixed(2)))
    : lw;
  const canvasHeight = isViewportLandscape
    ? Math.max(lh, Number((safeHeight / scale).toFixed(2)))
    : lh;
  const scaledWidth = Number((canvasWidth * scale).toFixed(2));
  const scaledHeight = Number((canvasHeight * scale).toFixed(2));
  const offsetX = isViewportLandscape
    ? insetX
    : Number((insetX + Math.max(0, (safeWidth - scaledWidth) / 2)).toFixed(2));
  const offsetY = isViewportLandscape
    ? insetY
    : Number((insetY + Math.max(0, (safeHeight - scaledHeight) / 2)).toFixed(2));

  return {
    mode: 'scaled',
    orientation: 'landscape',
    isPortraitWall: false,
    isLandscape: true,
    scale,
    canvasWidth,
    canvasHeight,
    scaledWidth,
    scaledHeight,
    overscanPct: overscan,
    insetX,
    insetY,
    offsetX,
    offsetY,
    safeWidth,
    safeHeight,
    transform: buildStageTransform(offsetX, offsetY, scale),
  };
}

function extractHourForTimeZone(date, timeZone) {
  if (timeZone && typeof timeZone === 'string' && timeZone.trim()) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        hourCycle: 'h23',
        timeZone: timeZone.trim(),
      }).formatToParts(date);
      const hourPart = parts.find((p) => p.type === 'hour');
      if (hourPart) {
        const parsed = Number(hourPart.value);
        if (Number.isFinite(parsed)) return parsed === 24 ? 0 : parsed;
      }
    } catch {
      // Invalid IANA timezone string: fall through to local wall clock
    }
  }
  return date.getHours();
}

/**
 * Resolve day / late-night ambient luminance curve.
 *  - ?ambient=day   -> 'day'
 *  - ?ambient=night -> 'night'
 *  - ?ambient=off   -> 'off'
 *  - ?ambient=auto  -> 'day' for 07:00-19:59, 'night' for 20:00-06:59
 */
export function resolveAmbientMode(queryAmbient = 'auto', now = new Date(), timeZone = null) {
  const raw = String(queryAmbient || '').trim().toLowerCase();

  if (raw === 'off' || raw === 'none' || raw === '0' || raw === 'false') {
    return {
      mode: 'off',
      requested: 'off',
      hour: null,
      palette: AMBIENT_PALETTES.off,
    };
  }
  if (raw === 'day' || raw === 'daytime') {
    return {
      mode: 'day',
      requested: 'day',
      hour: null,
      palette: AMBIENT_PALETTES.day,
    };
  }
  if (raw === 'night' || raw === 'dim' || raw === 'late') {
    return {
      mode: 'night',
      requested: 'night',
      hour: null,
      palette: AMBIENT_PALETTES.night,
    };
  }

  let date;
  if (now instanceof Date && Number.isFinite(now.getTime())) {
    date = now;
  } else if (typeof now === 'number' && Number.isFinite(now)) {
    date = new Date(now);
  } else if (typeof now === 'string' && now.trim()) {
    const parsed = new Date(now);
    date = Number.isFinite(parsed.getTime()) ? parsed : new Date();
  } else {
    date = new Date();
  }

  const hour = extractHourForTimeZone(date, timeZone);
  const mode = hour >= 7 && hour <= 19 ? 'day' : 'night';

  return {
    mode,
    requested: 'auto',
    hour,
    palette: AMBIENT_PALETTES[mode],
  };
}

/**
 * Extract active venue promotions, room announcements, tournaments, daily schedule,
 * and jackpots into a clean deduplicated array for the 12-second bottom rotation strip.
 * Returns [] when none exist so the strip hides cleanly with zero empty box.
 */
export function buildPromoRotationItems(floor, nowMs = Date.now()) {
  if (!floor || typeof floor !== 'object') return [];

  const items = [];
  const seen = new Set();
  const pushUnique = (item) => {
    const title = cleanTvText(item.title, 76);
    if (!title) return;
    const badge = cleanTvText(item.badge, 24).toUpperCase() || 'ROOM UPDATE';
    const detail = cleanTvText(item.detail, 110);
    const dedupeKey = `${badge}|${title.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    items.push({
      id: item.id != null ? String(item.id) : `promo-${items.length}`,
      badge,
      title,
      detail,
      accent: item.accent || 'sky',
    });
  };

  // 1. Active venue promotions
  const promotions = Array.isArray(floor.promotions) ? floor.promotions : [];
  for (const p of promotions) {
    if (!p || typeof p !== 'object') continue;
    if (p.is_active === false) continue;
    const title = p.name || p.title || '';
    const scheduleBits = [];
    if (Array.isArray(p.days_active) && p.days_active.length > 0) {
      scheduleBits.push(p.days_active.slice(0, 3).join('/'));
    } else if (typeof p.days_active === 'string' && p.days_active.trim()) {
      scheduleBits.push(p.days_active.trim());
    }
    if (p.start_time && p.end_time) {
      scheduleBits.push(`${p.start_time} to ${p.end_time}`);
    } else if (p.start_time) {
      scheduleBits.push(String(p.start_time));
    }
    const detailParts = [p.description, scheduleBits.join(' · ')].filter(Boolean);
    pushUnique({
      id: p.id ? `promo-${p.id}` : null,
      badge: 'ROOM PROMO',
      title,
      detail: detailParts.join(' · '),
      accent: 'emerald',
    });
  }

  // 2. Room announcements & venue news
  const announcements = [
    ...(Array.isArray(floor.announcements) ? floor.announcements : []),
    ...(Array.isArray(floor.venue_news) ? floor.venue_news : []),
  ];
  for (const a of announcements) {
    if (!a || typeof a !== 'object') continue;
    if (a.is_active === false) continue;
    if (a.expires_at) {
      const exp = Date.parse(a.expires_at);
      if (Number.isFinite(exp) && exp < nowMs) continue;
    }
    const title = a.title || a.headline || a.message || a.content || '';
    const detail = a.title ? (a.content || a.message || '') : '';
    pushUnique({
      id: a.id ? `ann-${a.id}` : null,
      badge: 'ANNOUNCEMENT',
      title,
      detail,
      accent: 'cyan',
    });
  }

  // 3. Active & upcoming tournaments
  const tournaments = [
    ...(Array.isArray(floor.active_tournaments) ? floor.active_tournaments : []),
    ...(Array.isArray(floor.upcoming_tournaments) ? floor.upcoming_tournaments : []),
  ];
  for (const t of tournaments.slice(0, 6)) {
    if (!t || typeof t !== 'object') continue;
    const title = t.name || t.tournament_name || '';
    const detailParts = [];
    const buyin = Number(t.buyin_amount ?? t.buy_in ?? 0);
    if (Number.isFinite(buyin) && buyin > 0) detailParts.push(`$${buyin.toLocaleString()} Buy-In`);
    const gtd = Number(t.guaranteed_pool ?? t.guaranteed ?? 0);
    if (Number.isFinite(gtd) && gtd > 0) detailParts.push(`$${gtd.toLocaleString()} GTD`);
    if (Number(t.overlay_amount || 0) > 0) {
      detailParts.push(`$${Number(t.overlay_amount).toLocaleString()} Overlay`);
    } else if (t.current_level) {
      detailParts.push(`Level ${t.current_level}`);
    } else if (t.status) {
      detailParts.push(String(t.status).replace(/_/g, ' '));
    }
    pushUnique({
      id: t.id ? `tourney-${t.id}` : null,
      badge: 'TOURNAMENT',
      title,
      detail: detailParts.join(' · '),
      accent: 'sky',
    });
  }

  // 4. Daily tournament schedule entries (capped for concise rotation)
  const dailySchedule = Array.isArray(floor.daily_schedule) ? floor.daily_schedule : [];
  for (const ds of dailySchedule.slice(0, 6)) {
    if (!ds || typeof ds !== 'object') continue;
    if (ds.is_active === false || ds.is_suppressed === true) continue;
    const title = ds.tournament_name || ds.name || '';
    const detailParts = [];
    if (ds.day_of_week) detailParts.push(String(ds.day_of_week));
    if (ds.start_time) detailParts.push(String(ds.start_time));
    const buyin = Number(ds.buy_in ?? ds.buyin_amount ?? 0);
    if (Number.isFinite(buyin) && buyin > 0) detailParts.push(`$${buyin.toLocaleString()} Buy-In`);
    const gtd = Number(ds.guaranteed ?? ds.guaranteed_pool ?? 0);
    if (Number.isFinite(gtd) && gtd > 0) detailParts.push(`$${gtd.toLocaleString()} GTD`);
    pushUnique({
      id: ds.id ? `daily-${ds.id}` : null,
      badge: 'SCHEDULE',
      title,
      detail: detailParts.join(' · '),
      accent: 'sky',
    });
  }

  // 5. Active progressive jackpots
  const jackpots = Array.isArray(floor.progressive_jackpots) ? floor.progressive_jackpots : [];
  for (const jp of jackpots) {
    if (!jp || typeof jp !== 'object') continue;
    const amt = Number(jp.current_amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    pushUnique({
      id: jp.id ? `jp-${jp.id}` : null,
      badge: 'JACKPOT',
      title: jp.name || 'Bad Beat Jackpot',
      detail: `$${amt.toLocaleString()} Live Pool`,
      accent: 'emerald',
    });
  }

  return items;
}

export function getPromoRotationIndex(itemCount, tick = 0) {
  const n = Number(itemCount);
  if (!Number.isFinite(n) || n <= 0) return -1;
  const t = Number.isFinite(Number(tick)) ? Math.trunc(Number(tick)) : 0;
  return ((t % n) + n) % n;
}

/**
 * Stable high-hand leader signature excluding ephemeral payout countdown timestamps
 * so 30-minute boundary rollovers never false-trigger the high-hand chime.
 */
export function getHighHandLeaderSignature(floor) {
  if (!floor || typeof floor !== 'object') return null;

  const ticker = floor.high_hand_ticker || floor.summary?.high_hand_ticker || null;
  let leader = ticker && typeof ticker === 'object' ? ticker : null;
  if (!leader && Array.isArray(floor.high_hands)) {
    leader =
      floor.high_hands.find(
        (h) => h && typeof h === 'object' && h.status !== 'voided' && h.status !== 'cancelled'
      ) || null;
  }
  if (!leader) return null;
  if (leader.status === 'voided' || leader.status === 'cancelled') return null;

  const handDesc = String(leader.hand_description || leader.notes || leader.hand_rank || '').trim();
  const player = String(leader.player_name || '').trim();
  const idPart = leader.id != null && String(leader.id).trim() ? String(leader.id).trim() : '';

  if (idPart) {
    return `id:${idPart}|${handDesc}|${player}`;
  }
  if (!handDesc && !player) return null;
  const created = String(leader.created_at || '').trim();
  const prize = leader.prize_amount != null ? String(leader.prize_amount) : '';
  return `anon:${handDesc}|${player}|${created}|${prize}`;
}

/**
 * Determine whether a genuinely new high hand has arrived since initial board load.
 * Never chimes on initial page load or on unchanged/voided updates.
 */
export function detectNewHighHandLeader({
  initialized = false,
  previousSignature = null,
  nextFloor = null,
} = {}) {
  const nextSignature = getHighHandLeaderSignature(nextFloor);

  if (!initialized) {
    return {
      shouldChime: false,
      nextSignature,
      initialized: nextFloor != null,
    };
  }

  if (!nextSignature) {
    return {
      shouldChime: false,
      nextSignature: null,
      initialized: true,
    };
  }

  if (previousSignature === nextSignature) {
    return {
      shouldChime: false,
      nextSignature,
      initialized: true,
    };
  }

  return {
    shouldChime: true,
    nextSignature,
    initialized: true,
  };
}

/**
 * Play a soft, non-intrusive 3-note ascending casino bell triad via Web Audio API.
 * Strictly defensive: never throws if AudioContext is unavailable, suspended, or closed.
 */
export function playSoftCasinoChime(audioContext) {
  if (
    !audioContext ||
    typeof audioContext.createOscillator !== 'function' ||
    typeof audioContext.createGain !== 'function'
  ) {
    return { played: false, reason: 'unavailable' };
  }

  if (audioContext.state === 'closed') {
    return { played: false, reason: 'closed' };
  }

  if (audioContext.state === 'suspended') {
    try {
      const p = audioContext.resume?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // Ignore autoplay unlock rejection
    }
    return { played: false, reason: 'suspended' };
  }

  try {
    const baseTime = Number.isFinite(Number(audioContext.currentTime))
      ? Number(audioContext.currentTime)
      : 0;
    const notes = [
      { freq: 523.25, offset: 0, duration: 0.24, type: 'sine', gain: 0.08 },
      { freq: 659.25, offset: 0.11, duration: 0.26, type: 'sine', gain: 0.09 },
      { freq: 783.99, offset: 0.22, duration: 0.42, type: 'triangle', gain: 0.075 },
    ];

    for (const note of notes) {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const startAt = baseTime + note.offset;
      const stopAt = startAt + note.duration;

      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freq, startAt);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(note.gain, startAt + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, stopAt);

      osc.connect(gain);
      gain.connect(audioContext.destination);

      osc.start(startAt);
      osc.stop(stopAt + 0.01);
    }

    return { played: true, reason: 'ok' };
  } catch {
    return { played: false, reason: 'error' };
  }
}
