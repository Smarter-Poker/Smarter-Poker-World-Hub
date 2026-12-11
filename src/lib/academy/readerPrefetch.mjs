/**
 * POKER ACADEMY READER PREFETCH: the next page, quietly, one page ahead.
 * ===========================================================================
 * While a learner reads a page, the next page's recorded voice and its card
 * artwork are fetched at idle, low priority, into the ordinary HTTP cache, so
 * Next starts the voice and draws the cards at once. Never more than one page
 * ahead, never on Save-Data or a 2G connection, never offline, and every URL
 * is requested at most once per page view.
 *
 * Prefetching never plays anything: it is a <link rel="prefetch"> (or a
 * low-priority fetch whose body is discarded), not an <audio> element. The
 * voice and card requests are the same CORS / same-origin GETs the reader
 * makes, and the root service worker answers both NetworkOnly online
 * (next.config.js runtimeCaching), so nothing is written into a saved
 * chapter's offline cache (offlineWorker.js serves voice only from those).
 * ===========================================================================
 */

const SUIT_NAMES = Object.freeze({ s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' });
const RANK_NAMES = Object.freeze({
  A: 'a', K: 'k', Q: 'q', J: 'j', T: '10', 10: '10', 9: '9', 8: '8', 7: '7', 6: '6', 5: '5', 4: '4', 3: '3', 2: '2',
});
const SLOW = new Set(['slow-2g', '2g']);

/**
 * May the reader prefetch on this connection? `nav` is the browser's
 * navigator (or a stand-in in tests).
 */
export function prefetchAllowed(nav) {
  if (!nav || typeof nav !== 'object') return false;
  if (nav.onLine === false) return false;
  const connection = nav.connection || nav.mozConnection || nav.webkitConnection;
  if (connection?.saveData === true) return false;
  if (SLOW.has(String(connection?.effectiveType || '').toLowerCase())) return false;
  return true;
}

/** The artwork URL TableCard draws first for a card code, or null (the colour-blind deck draws no image). */
export function cardArtUrl(code, deckStyle = '4color') {
  if (deckStyle === 'colorblind') return null;
  const raw = String(code || '').trim();
  const suit = SUIT_NAMES[raw.slice(-1).toLowerCase()];
  const rank = RANK_NAMES[raw.slice(0, -1).toUpperCase()];
  if (!suit || !rank) return null;
  return deckStyle === '2color'
    ? '/cards/' + suit + '_' + rank + '.png'
    : '/hub/club-arena/cards/4color/' + suit + '_' + rank + '.webp';
}

/** Every card code a reader page (and its Quick Activity) draws, in order, without repeats. */
export function pageCardCodes(page, activity) {
  const codes = [];
  const add = (list) => {
    for (const code of Array.isArray(list) ? list : []) {
      if (typeof code === 'string' && code && !codes.includes(code)) codes.push(code);
    }
  };
  if (page && typeof page === 'object') {
    for (const example of page.examples || []) add(example?.cards);
    if (Array.isArray(page.cards)) add(page.cards);
    else if (page.cards && typeof page.cards === 'object') {
      add(page.cards.hero); add(page.cards.board); add(page.cards.villain);
    }
    add(page.question?.cards);
  }
  if (activity && typeof activity === 'object') {
    add(activity.cards);
    add(activity.scenario?.heroCards); add(activity.scenario?.board); add(activity.scenario?.villainCards);
    for (const option of activity.options || []) {
      if (typeof option?.card === 'string') add([option.card]);
      add(option?.cards);
    }
  }
  return codes;
}

/**
 * What to fetch for the next page: its voice file (or nothing) and its card
 * artwork in the learner's deck. Pure.
 */
export function nextPagePrefetchPlan({ voiceUrl = null, page = null, activity = null, deckStyle = '4color' } = {}) {
  const urls = [];
  if (typeof voiceUrl === 'string' && voiceUrl) urls.push({ url: voiceUrl, kind: 'audio' });
  for (const code of pageCardCodes(page, activity)) {
    const url = cardArtUrl(code, deckStyle);
    if (url && !urls.some((item) => item.url === url)) urls.push({ url, kind: 'image' });
  }
  return urls;
}

const requested = new Set();

export function resetReaderPrefetch() {
  requested.clear();
}

function linkPrefetchSupported(doc) {
  try {
    return Boolean(doc.createElement('link').relList?.supports?.('prefetch'));
  } catch {
    return false;
  }
}

/**
 * Fetch every planned URL once, at idle and low priority. Returns a cancel
 * function that stops anything not yet started (a page turn cancels the
 * previous page's prefetch, so the reader is never more than one page ahead).
 */
export function prefetchReaderUrls(items, env = typeof window !== 'undefined' ? window : null) {
  if (!env || !Array.isArray(items) || !items.length || !prefetchAllowed(env.navigator)) return () => {};
  const doc = env.document;
  let cancelled = false;
  const run = () => {
    if (cancelled) return;
    const useLink = doc && linkPrefetchSupported(doc);
    for (const { url, kind } of items) {
      if (cancelled || requested.has(url)) continue;
      requested.add(url);
      try {
        const crossOrigin = /^https?:\/\//.test(url) && !url.startsWith(env.location?.origin + '/');
        if (useLink) {
          const link = doc.createElement('link');
          link.rel = 'prefetch';
          link.href = url;
          link.as = kind === 'audio' ? 'audio' : 'image';
          // The <audio> element asks with CORS (crossOrigin="anonymous"); the
          // prefetch must match it for the cached copy to be reused.
          if (crossOrigin) link.crossOrigin = 'anonymous';
          link.setAttribute('data-academy-prefetch', kind);
          link.onload = link.onerror = () => { link.remove(); };
          doc.head.appendChild(link);
        } else if (typeof env.fetch === 'function') {
          env.fetch(url, { priority: 'low', mode: crossOrigin ? 'cors' : 'same-origin', credentials: crossOrigin ? 'omit' : 'same-origin' })
            .then((response) => response?.arrayBuffer?.())
            .catch(() => {});
        }
      } catch {}
    }
  };
  let handle = null;
  let timer = null;
  if (typeof env.requestIdleCallback === 'function') handle = env.requestIdleCallback(run, { timeout: 4000 });
  else timer = env.setTimeout(run, 1200);
  return () => {
    cancelled = true;
    try {
      if (handle !== null) env.cancelIdleCallback?.(handle);
      if (timer !== null) env.clearTimeout(timer);
    } catch {}
  };
}
