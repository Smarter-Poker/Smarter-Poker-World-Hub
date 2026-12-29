const origin = 'https://smarter.poker';
const coursePath = /^\/hub\/(?:poker-academy|training\/academy(?:\/[a-zA-Z0-9_/-]+)?)$/;
const allowedQuery = new Set(['lesson', 'tab', 'lab', 'tier', 'drill', 'step', 'answer', 'path', 'mode', 'question', 'lang']);

export function academySpotPath(href) {
  try {
    const url = new URL(href, origin);
    if (url.origin !== origin || !coursePath.test(url.pathname)) return null;
    const query = new URLSearchParams();
    for (const [key, value] of url.searchParams) {
      if (allowedQuery.has(key) && /^[a-zA-Z0-9_-]{1,80}$/.test(value)) query.set(key, value);
    }
    return url.pathname + (query.size ? '?' + query : '');
  } catch { return null; }
}

export function makeSpotReport(label, href, excerpt = '') {
  const path = academySpotPath(href);
  if (!path) return null;
  const title = String(label || 'Poker Academy').trim().slice(0, 120);
  const text = String(excerpt).trim().slice(0, 1250);
  // The help endpoint bounds currentPage at 300 characters. Keep a valid
  // fragment even when the full example needs to travel in the description.
  const base = origin + path + '#';
  const fragment = new URLSearchParams({ spot: title, ...(text ? { example: text } : {}) });
  if (base.length + fragment.toString().length > 300) fragment.delete('example');
  if (base.length + fragment.toString().length > 300) fragment.set('spot', 'Academy');
  if (base.length + fragment.toString().length > 300) return null;
  return {
    subject: 'Poker Academy · ' + title,
    description: 'This spot was confusing.' + (text ? '\n\n' + text : ''),
    priority: 'low',
    currentPage: base + fragment,
  };
}

// Reporter-supplied links are shown in the staff inbox only for Academy routes.
export function reportedSpotLink(value) {
  if (typeof value !== 'string' || value.length > 12000) return null;
  try {
    const url = new URL(value);
    const path = academySpotPath(value);
    if (!path || !new URLSearchParams(url.hash.slice(1)).has('spot')) return null;
    return path + url.hash;
  } catch { return null; }
}
