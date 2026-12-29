const languageKey = 'sp_training_language_v1';
export const languageEvent = 'sp-training-language-changed';
const isLanguage = value => ['en', 'es', 'pt'].includes(value);
export function savedLanguage() {
  try {
    const value = window.localStorage.getItem(languageKey);
    if (isLanguage(value)) return value;
  } catch { /* Device language can still be used without storage. */ }
  return typeof navigator !== 'undefined' && /^pt(?:-|$)/i.test(navigator.language) ? 'pt' : null;
}

export function selectLanguage(value) {
  if (!isLanguage(value)) return false;
  try { window.localStorage.setItem(languageKey, value); }
  catch { /* Keep the tab usable with storage disabled. */ }
  window.dispatchEvent(new CustomEvent(languageEvent, { detail: value }));
  return true;
}

export function watchLanguage(update) {
  const refresh = () => update(savedLanguage() || 'en');
  const external = event => {
    if (event.key === languageKey || event.key === null) refresh();
  };
  const local = event => { if (isLanguage(event.detail)) update(event.detail); };
  window.addEventListener(languageEvent, local);
  window.addEventListener('storage', external);
  refresh();
  return () => {
    window.removeEventListener(languageEvent, local);
    window.removeEventListener('storage', external);
  };
}
