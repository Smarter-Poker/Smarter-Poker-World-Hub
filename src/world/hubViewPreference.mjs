// Carousel or Grid, remembered on this device. Storage is optional: a browser
// that refuses it still switches views for the current visit.
const KEY = 'sp:hub-view:v1';
const SCROLL = 'sp:hub-grid-scroll:';

export function readHubView(storage = globalThis.window?.localStorage) {
    try { return storage?.getItem(KEY) === 'grid' ? 'grid' : 'carousel'; } catch { return 'carousel'; }
}

export function saveHubView(view, storage = globalThis.window?.localStorage) {
    try { storage?.setItem(KEY, view === 'grid' ? 'grid' : 'carousel'); } catch { /* This visit only. */ }
}

// Back must return to the same place in a long grid, not to its top.
export function readGridScroll(section, storage = globalThis.window?.sessionStorage) {
    try { return Math.max(0, Number(storage?.getItem(SCROLL + section)) || 0); } catch { return 0; }
}

export function saveGridScroll(section, top, storage = globalThis.window?.sessionStorage) {
    try { storage?.setItem(SCROLL + section, String(Math.round(top))); } catch { /* This visit only. */ }
}
