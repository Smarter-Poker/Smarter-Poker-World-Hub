// Opens the one Smarter.Poker search from any page. The Hub shows its own copy,
// which also knows its cards; everywhere else the app shell shows it.
export const OPEN_SEARCH = 'sp:open-search';

export function openSearch(query = '', browser = globalThis.window) {
  browser?.dispatchEvent(new CustomEvent(OPEN_SEARCH, { detail: { query: String(query).slice(0, 256) } }));
}

export const hubOwnsSearch = path => String(path || '').split(/[?#]/)[0].replace(/\/+$/, '') === '/hub';
