// Carousel, Grid or Simple, remembered on this device. Storage is optional: a browser
// that refuses it still switches views for the current visit.
const KEY = 'sp:hub-view:v1';
const VIEWS = ['carousel', 'grid', 'simple'];
const clean = view => VIEWS.includes(view) ? view : 'carousel';
export const HUB_VIEW_CHANGED = 'sp:hub-view-changed';
const SCROLL = 'sp:hub-grid-scroll:';

export function readHubView(storage = globalThis.window?.localStorage) {
    try { return clean(storage?.getItem(KEY)); } catch { return 'carousel'; }
}

export function saveHubView(view, storage = globalThis.window?.localStorage) {
    try { storage?.setItem(KEY, clean(view)); } catch { /* This visit only. */ }
    globalThis.window?.dispatchEvent?.(new CustomEvent(HUB_VIEW_CHANGED, { detail: clean(view) }));
}

// Back must return to the same place in a long grid, not to its top.
export function readGridScroll(section, storage = globalThis.window?.sessionStorage) {
    try { return Math.max(0, Number(storage?.getItem(SCROLL + section)) || 0); } catch { return 0; }
}

export function saveGridScroll(section, top, storage = globalThis.window?.sessionStorage) {
    try { storage?.setItem(SCROLL + section, String(Math.round(top))); } catch { /* This visit only. */ }
}
