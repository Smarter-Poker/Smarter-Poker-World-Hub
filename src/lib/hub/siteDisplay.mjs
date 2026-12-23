// The player's text size, contrast and motion choices on every World Hub page.
// Poker Arena and Club Commander are separate apps and keep their own settings.
import { DISPLAY_CHANGED, readDisplay } from './display.mjs';

// Phones scale the words themselves, so fixed layouts keep their shape. The
// header, footers, the Hub stage and its panels size their own words. Added to
// the page only when a choice is on: everyone else loads nothing for it.
const STYLE_ID = 'sp-site-display';
export const SITE_DISPLAY_CSS = `
html[data-sp-text='large'] { -webkit-text-size-adjust: 112% !important; text-size-adjust: 112% !important; }
html[data-sp-text='largest'] { -webkit-text-size-adjust: 125% !important; text-size-adjust: 125% !important; }
html[data-sp-text] :is(header, nav, [data-hub-world-shell], [data-hub-directory], canvas, table) { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }

html[data-sp-contrast] {
  --world-text-secondary: #fff !important;
  --world-text-muted: #e8f2fb !important;
  --sp-text-secondary: #fff !important;
  --sp-text-tertiary: #f1f5f9 !important;
  --sp-text-muted: #e2e8f0 !important;
}
html[data-sp-contrast] :is(a, button, input, select, textarea, summary):focus-visible { outline: 3px solid #fff !important; outline-offset: 2px; }

/* Ends still arrive, so anything waiting for an animation to finish still runs. */
html[data-sp-still] *,
html[data-sp-still] *::before,
html[data-sp-still] *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
`;

export function applySiteDisplay(display, root = globalThis.document?.documentElement) {
  if (!root) return;
  const set = (name, value) => { if (value) root.dataset[name] = value; else delete root.dataset[name]; };
  set('spText', display.text === 'normal' ? '' : display.text);
  set('spContrast', display.contrast ? 'on' : '');
  set('spStill', display.still ? 'on' : '');
  const page = root.ownerDocument;
  const chosen = display.text !== 'normal' || display.contrast || display.still;
  if (!chosen || !page || page.getElementById(STYLE_ID)) return;
  const style = page.createElement('style');
  style.id = STYLE_ID;
  style.textContent = SITE_DISPLAY_CSS;
  page.head.append(style);
}

/** Applies now and on every change. Returns the function that stops it. */
export function followSiteDisplay(browser = globalThis.window) {
  const sync = () => applySiteDisplay(readDisplay(browser.localStorage), browser.document.documentElement);
  sync();
  browser.addEventListener(DISPLAY_CHANGED, sync);
  browser.addEventListener('storage', sync);
  return () => { browser.removeEventListener(DISPLAY_CHANGED, sync); browser.removeEventListener('storage', sync); };
}
