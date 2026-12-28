import { useCallback, useEffect, useRef } from 'react';
import { loadAcademyPrefs, normalizeCourseLangPref, resolveCourseLang, subscribeAcademyPrefs, useAcademyPrefs } from './academyPrefs';
import { courseLangQueryRewrite } from './academyHeaderSettings.mjs';
import { authedFetch, getAccessToken } from '../authUtils';

// One address rewrite per language change, however many controls (the global
// header's Academy settings, the reader header) are mounted on the page.
let pendingLangRewrite = null;

function followCourseLang(router, nextLang) {
  if (!router || typeof router.replace !== 'function') return;
  const query = courseLangQueryRewrite(router.query, nextLang);
  if (!query || pendingLangRewrite === nextLang) return;
  pendingLangRewrite = nextLang;
  // Shallow and without scrolling: the same lesson, page (`step`) and any
  // answer or note being written stay exactly where they are.
  Promise.resolve(router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false }))
    .catch(() => {})
    .finally(() => { if (pendingLangRewrite === nextLang) pendingLangRewrite = null; });
}

/**
 * The course language for a reader or exam view, and the setter the language
 * controls call (the global header's Academy settings and the reader header
 * toggle). An explicit ?lang=en|es in the URL wins for the view; the saved
 * course language preference (per device, and per account through the
 * existing study notes sync) comes next; English is the default. Server
 * rendering only knows the URL, and the first client render matches it
 * because the preference loads after mount.
 *
 * Every control reads and writes the same saved preference, so a change made
 * in one control, in this tab or another, reaches every other control and the
 * lesson text. A view pinned by ?lang= follows the change too.
 */
export function useCourseLanguage(router) {
  const [prefs, updatePrefs] = useAcademyPrefs();
  const query = router?.query?.lang;
  const lang = resolveCourseLang(query, prefs);
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    // Follow only a real change of the saved course language. A deck, font or
    // glossary change must not move a view that a ?lang= link pinned.
    let savedLang = loadAcademyPrefs().courseLang;
    return subscribeAcademyPrefs((next) => {
      const nextLang = normalizeCourseLangPref(next?.courseLang);
      if (!nextLang || nextLang === savedLang) return;
      savedLang = nextLang;
      followCourseLang(routerRef.current, nextLang);
    });
  }, []);

  const setLang = useCallback((value) => {
    const next = normalizeCourseLangPref(value);
    if (!next) return;
    const nextPrefs = updatePrefs({ courseLang: next });
    void import('./studyNotesSync')
      .then((mod) => mod.syncAcademyExtendedState({ prefs: nextPrefs }, { authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken }))
      .catch(() => {});
    followCourseLang(router, next);
  }, [router, updatePrefs]);
  return [lang, setLang];
}
