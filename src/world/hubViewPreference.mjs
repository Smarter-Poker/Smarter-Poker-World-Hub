// Carousel, Grid or Simple, remembered on this device. Storage is optional: a browser
// that refuses it still switches views for the current visit.
const KEY = 'sp:hub-view:v1';
const VIEWS = ['carousel', 'grid', 'simple'];
const clean = view => VIEWS.includes(view) ? view : 'carousel';
export const HUB_VIEW_CHANGED = 'sp:hub-view-changed';
const SCROLL = 'sp:hub-grid-scroll:';

// The 3D cards ask more of a phone than anything else on the Hub. Where the
// browser itself reports little memory, or the player asked to save data, the
// same cards open as a plain grid. A view the player picked always wins.
export function slowDevice(nav = globalThis.window?.navigator) {
    return (nav?.deviceMemory > 0 && nav.deviceMemory <= 2) || nav?.connection?.saveData === true
        || /(^|-)2g$/.test(nav?.connection?.effectiveType || '');
}

export function readHubView(storage = globalThis.window?.localStorage, nav = globalThis.window?.navigator) {
    let saved = null;
    try { saved = storage?.getItem(KEY); } catch { /* No storage: this device decides. */ }
    return saved == null && slowDevice(nav) ? 'grid' : clean(saved);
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
