// How the Hub, its directory and its help look for one player. Kept on this
// device at once and saved to the account, so it follows them to a new phone.
const KEY = 'sp:hub-display:v1';
export const DISPLAY_CHANGED = 'sp:hub-display-changed';
export const LANGUAGES = Object.freeze([
  { id: 'en', label: 'English' }, { id: 'es', label: 'Español' }, { id: 'pt', label: 'Português' },
  { id: 'fr', label: 'Français' }, { id: 'de', label: 'Deutsch' },
]);
export const TEXT_SIZES = Object.freeze(['normal', 'large', 'largest']);
export const DEFAULT_DISPLAY = Object.freeze({ language: 'en', text: 'normal', contrast: false, still: false });

export function cleanDisplay(value) {
  const saved = value && typeof value === 'object' ? value : {};
  return {
    language: LANGUAGES.some(item => item.id === saved.language) ? saved.language : 'en',
    text: TEXT_SIZES.includes(saved.text) ? saved.text : 'normal',
    contrast: saved.contrast === true,
    still: saved.still === true,
  };
}
export function readDisplay(storage = globalThis.window?.localStorage) {
  try { return cleanDisplay(JSON.parse(storage?.getItem(KEY) || 'null')); } catch { return { ...DEFAULT_DISPLAY }; }
}
export function saveDisplay(patch, storage = globalThis.window?.localStorage) {
  const next = cleanDisplay({ ...readDisplay(storage), ...patch });
  try { storage?.setItem(KEY, JSON.stringify(next)); } catch { /* This visit only. */ }
  globalThis.window?.dispatchEvent?.(new CustomEvent(DISPLAY_CHANGED, { detail: next }));
  return next;
}
// Spread on a container: its stylesheet reads these.
export function displayAttributes({ text, contrast, still }) {
  return {
    'data-hub-text': text, 'data-hub-contrast': contrast || undefined, 'data-hub-still': still || undefined,
  };
}
const loaders = {
  es: () => import('./translations/es.mjs'), pt: () => import('./translations/pt.mjs'),
  fr: () => import('./translations/fr.mjs'), de: () => import('./translations/de.mjs'),
};
export async function loadTranslation(language) {
  return loaders[language] ? (await loaders[language]()).default : null;
}
