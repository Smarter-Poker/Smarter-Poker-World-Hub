export const REELS_FEED_MODES = Object.freeze([
  Object.freeze({ id: 'for-you', label: 'For You', category: 'for-you', sort: 'popular' }),
  Object.freeze({ id: 'following', label: 'Following', category: 'following', sort: 'recent', requiresAccount: true }),
  Object.freeze({ id: 'latest', label: 'Latest', category: 'for-you', sort: 'recent' }),
  Object.freeze({ id: 'learning', label: 'Learning', category: 'poker', sort: 'learning' }),
  Object.freeze({ id: 'shorts', label: 'Shorts', category: 'for-you', sort: 'recent' }),
]);

export const REELS_MOBILE_BUDGETS = Object.freeze({
  startupMs: 2500,
  maxMountedPlayers: 3,
  maxActiveYouTubeIframes: 1,
  maxActiveNativePlayers: 1,
  maxFeedItemsInMemory: 180,
  maxTelemetryEventsPerSession: 120,
});

// Reels delivery telemetry: how many reports a viewer's page sends, and how
// many the server must therefore accept. One source for both sides.
//
// 2026-12-20 root cause (startup and stall measurements went missing for
// anyone swiping quickly): every reel sends REELS_TELEMETRY_EVENTS_PER_REEL
// reports (one when it starts playing, one summary when it is left), so a
// swipe every two seconds is 60 a minute, while /api/reels/delivery-metrics
// used the generic 30-a-minute write cap and refused the rest without a
// trace. The page already stops itself at maxTelemetryEventsPerSession
// reports per page load, so the server accepts exactly that many in one
// window: a page can never be refused, and the cap is still a cap.
//
// REELS-TELEMETRY-BUDGET-1: __tests__/social-reels-table-request-caps.law.test.mjs
// fails if the page starts sending more per reel or the route stops using this.
export const REELS_TELEMETRY_EVENTS_PER_REEL = 2;
export const REELS_TELEMETRY_WINDOW_MS = 60_000;
export const REELS_TELEMETRY_LIMIT = Object.freeze({
  max: REELS_MOBILE_BUDGETS.maxTelemetryEventsPerSession,
  windowMs: REELS_TELEMETRY_WINDOW_MS,
  scope: ':reels-telemetry',
});
// Signed-out viewers share an address in a room (sharedAddressRoom.mjs): a
// caller that is not a proven account is counted by address at this cap, a
// proven account at REELS_TELEMETRY_LIMIT. The route applies it through
// countedCaller(req, REELS_TELEMETRY_CAPS, verifiedAccountId(req)).
// The room is SIGNED_OUT_ROOM_PEOPLE (requestPace/sharedAddressRoom.mjs). It is
// written out here because this file must import nothing (tests load it as a
// lone data: module); __tests__/public-routes-fit-a-shared-room.law.test.mjs
// fails if the two numbers ever differ.
export const REELS_TELEMETRY_ROOM_PEOPLE = 10;
export const REELS_TELEMETRY_CAPS = Object.freeze({
  limit: REELS_TELEMETRY_LIMIT,
  room: REELS_TELEMETRY_ROOM_PEOPLE,
  roomLimit: Object.freeze({ ...REELS_TELEMETRY_LIMIT, max: REELS_TELEMETRY_LIMIT.max * REELS_TELEMETRY_ROOM_PEOPLE }),
});

const MODE_IDS = new Set(REELS_FEED_MODES.map((mode) => mode.id));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeReelsFeedMode(value, fallback = 'for-you') {
  const mode = String(value || '').trim().toLowerCase();
  return MODE_IDS.has(mode) ? mode : fallback;
}

export function reelsFeedModeForQuery(query = {}) {
  const first = (value) => Array.isArray(value) ? value[0] : value;
  const explicit = normalizeReelsFeedMode(first(query.mode), null);
  if (explicit) return explicit;
  const category = String(first(query.category) || '').toLowerCase();
  const legacy = String(first(query.feed) || '').toLowerCase();
  if (category === 'following' || legacy === 'following') return 'following';
  if (legacy === 'trending') return 'for-you';
  return category === 'poker' ? 'learning' : 'for-you';
}

export function reelsFeedModeContract(value, { signedIn = false } = {}) {
  const requested = normalizeReelsFeedMode(value);
  const mode = REELS_FEED_MODES.find((entry) => entry.id === requested) || REELS_FEED_MODES[0];
  if (mode.requiresAccount && !signedIn) return REELS_FEED_MODES[0];
  return mode;
}

export function boundedReelWindow(rows, activeIndex, radius = 1) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return [];
  const index = Math.max(0, Math.min(list.length - 1, Number(activeIndex) || 0));
  const safeRadius = Math.max(0, Math.min(2, Number(radius) || 0));
  return list.slice(Math.max(0, index - safeRadius), Math.min(list.length, index + safeRadius + 1));
}

export function restoreReelsPosition(raw, rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!raw || typeof raw !== 'object' || !UUID_RE.test(String(raw.reelId || ''))) return 0;
  const index = list.findIndex((row) => row?.id === raw.reelId || row?.source_post_id === raw.reelId);
  return index >= 0 ? index : 0;
}

export function dataSaverEnabled({ connection, persisted } = {}) {
  if (persisted === true || persisted === '1') return true;
  return Boolean(connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType));
}

export function capReelsInMemory(rows, activeId, cap = REELS_MOBILE_BUDGETS.maxFeedItemsInMemory) {
  const list = Array.isArray(rows) ? rows : [];
  const boundedCap = Math.max(3, Math.min(REELS_MOBILE_BUDGETS.maxFeedItemsInMemory, Number(cap) || 3));
  if (list.length <= boundedCap) return list;
  const activeIndex = Math.max(0, list.findIndex((row) => row?.id === activeId));
  const before = Math.floor((boundedCap - 1) / 2);
  const start = Math.max(0, Math.min(list.length - boundedCap, activeIndex - before));
  return list.slice(start, start + boundedCap);
}

/** Adapt only delivery effort; this never invents a rendition or widens rights. */
export function nativeDeliveryPolicy({ connection, dataSaver, observedBytes = 0 } = {}) {
  const saver = dataSaverEnabled({ connection, persisted: dataSaver });
  const downlink = Number(connection?.downlink);
  const constrained = connection?.effectiveType === '3g' || (Number.isFinite(downlink) && downlink > 0 && downlink < 2);
  const exhausted = Number.isFinite(observedBytes) && observedBytes >= 6_000_000;
  return Object.freeze({
    prefetchBytes: saver || exhausted ? 0 : constrained ? 300_000 : 1_500_000,
    preload: saver || constrained || exhausted ? 'metadata' : 'auto',
    dataBudgetBytes: 6_000_000,
    quality: saver || constrained ? 'constrained' : 'standard',
  });
}
