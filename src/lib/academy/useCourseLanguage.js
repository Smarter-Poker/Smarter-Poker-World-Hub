import { useCallback } from 'react';
import { normalizeCourseLangPref, resolveCourseLang, useAcademyPrefs } from './academyPrefs';
import { syncAcademyExtendedState } from './studyNotesSync';
import { authedFetch, getAccessToken } from '../authUtils';

/**
 * The course language for a reader or exam view, and the setter the language
 * toggle calls. An explicit ?lang=en|es in the URL wins for the view; the
 * saved course language preference (per device, and per account through the
 * existing study notes sync) comes next; English is the default. Server
 * rendering only knows the URL, and the first client render matches it
 * because the preference loads after mount.
 */
export function useCourseLanguage(router) {
  const [prefs, updatePrefs] = useAcademyPrefs();
  const query = router?.query?.lang;
  const lang = resolveCourseLang(query, prefs);
  const setLang = useCallback((value) => {
    const next = normalizeCourseLangPref(value);
    if (!next) return;
    const nextPrefs = updatePrefs({ courseLang: next });
    syncAcademyExtendedState({ prefs: nextPrefs }, { authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken });
    if (router && normalizeCourseLangPref(Array.isArray(query) ? query[0] : query) && typeof router.replace === 'function') {
      router.replace({ pathname: router.pathname, query: { ...router.query, lang: next } }, undefined,
        { shallow: true, scroll: false });
    }
  }, [router, query, updatePrefs]);
  return [lang, setLang];
}
