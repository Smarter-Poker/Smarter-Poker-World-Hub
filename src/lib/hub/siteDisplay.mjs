// The player's text size, contrast and motion choices on every World Hub page.
// Poker Arena and Club Commander are separate apps and keep their own settings.
import { DISPLAY_CHANGED, readDisplay } from './display.mjs';

export function applySiteDisplay(display, root = globalThis.document?.documentElement) {
  if (!root) return;
  const set = (name, value) => { if (value) root.dataset[name] = value; else delete root.dataset[name]; };
  set('spText', display.text === 'normal' ? '' : display.text);
  set('spContrast', display.contrast ? 'on' : '');
  set('spStill', display.still ? 'on' : '');
}

/** Applies now and on every change. Returns the function that stops it. */
export function followSiteDisplay(browser = globalThis.window) {
  const sync = () => applySiteDisplay(readDisplay(browser.localStorage), browser.document.documentElement);
  sync();
  browser.addEventListener(DISPLAY_CHANGED, sync);
  browser.addEventListener('storage', sync);
  return () => { browser.removeEventListener(DISPLAY_CHANGED, sync); browser.removeEventListener('storage', sync); };
}
