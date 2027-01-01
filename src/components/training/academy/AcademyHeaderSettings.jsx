import { useCallback } from 'react';
import { useRouter } from 'next/router';
import { useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { useCourseLanguage } from '../../../lib/academy/useCourseLanguage';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';
import {
  ACADEMY_COURSES,
  ACADEMY_TEXT_SIZE_CHOICES,
  academyHeaderSettingsCopy,
  courseSwitchHref,
  normalizeActiveCourse,
  normalizeFontSize,
  resolveActiveCourse,
} from '../../../lib/academy/academyHeaderSettings.mjs';

/**
 * Poker Academy settings inside the shared global header menu (the
 * hamburger drawer), shown only on Academy pages: the course language
 * (English / Español), the course (Course 1 / Course 2) and the lesson Text
 * Size (Standard / Large / Extra Large, the reader's saved `fontSize`).
 *
 * Both read and write the saved Academy preferences, the same store the
 * reader header's language toggle and the lesson text use, so every control
 * agrees in this tab and in every other open tab. Changing the language keeps
 * the current page, lesson, reader page and anything being written; choosing
 * the course the page already belongs to keeps the learner where they are.
 */

const SEGMENT_MIN_HEIGHT = 44;

function SegmentGroup({ id, label, hint, choices, value, onSelect, colors }) {
  const labelId = `${id}-label`;
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div style={{ padding: '0 16px 12px' }}>
      <p id={labelId} style={{ margin: '0 0 2px', fontSize: 14, fontWeight: 700, color: colors.text }}>{label}</p>
      {hint ? <p id={hintId} style={{ margin: '0 0 8px', fontSize: 12, color: colors.textSec }}>{hint}</p> : null}
      <div role="group" aria-labelledby={labelId} aria-describedby={hintId} data-academy-setting={id}
        style={{ display: 'grid', gridTemplateColumns: `repeat(${choices.length}, minmax(0, 1fr))`, gap: 8, marginTop: hint ? 0 : 8 }}>
        {choices.map((choice) => {
          const selected = choice.value === value;
          return (
            <button key={choice.value} type="button" lang={choice.lang} aria-pressed={selected}
              data-academy-choice={choice.value}
              onClick={() => { if (!selected) onSelect(choice.value); }}
              style={{
                minHeight: SEGMENT_MIN_HEIGHT, minWidth: 0, padding: '0 10px', borderRadius: 8,
                border: `1px solid ${selected ? colors.blue : colors.border}`,
                background: selected ? colors.hoverBg : 'transparent',
                color: colors.text, fontSize: 15, fontWeight: selected ? 800 : 600,
                fontFamily: 'inherit', cursor: selected ? 'default' : 'pointer',
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>
              {choice.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const FALLBACK_COLORS = Object.freeze({
  text: '#edf4fb', textSec: '#8b9aaa', border: 'rgba(174, 194, 212, 0.24)', blue: '#6BCFFF', hoverBg: '#6BCFFF18',
});

/** Presentational panel: rendered on its own by the render tests. */
export function AcademyHeaderSettingsPanel({ lang = 'en', course = 'course-1', textSize = 'md', onLangChange, onCourseChange, onTextSizeChange,
  colors = FALLBACK_COLORS }) {
  const copy = academyHeaderSettingsCopy(lang);
  return (
    <section aria-labelledby="sp-academy-header-settings-title" data-academy-header-settings="" data-academy-course-lang={lang}
      lang={lang === 'es' ? 'es' : 'en'}>
      <h2 id="sp-academy-header-settings-title" style={{
        padding: '16px 16px 8px', margin: 0, fontSize: 13, fontWeight: 700, color: colors.textSec,
        textTransform: 'uppercase', letterSpacing: '0.6px',
      }}>
        {copy.section}
      </h2>
      <SegmentGroup id="sp-academy-course-language" label={copy.language} hint={copy.languageHint} colors={colors}
        value={lang} onSelect={(value) => onLangChange?.(value)}
        choices={[
          { value: 'en', lang: 'en', label: copy.english },
          { value: 'es', lang: 'es', label: copy.spanish },
        ]} />
      <SegmentGroup id="sp-academy-course" label={copy.course} colors={colors}
        value={course} onSelect={(value) => onCourseChange?.(value)}
        choices={ACADEMY_COURSES.map((item) => ({ value: item.id, label: copy.courseName(item.number) }))} />
      <SegmentGroup id="sp-academy-text-size" label={copy.textSize} hint={copy.textSizeHint} colors={colors}
        value={textSize} onSelect={(value) => onTextSizeChange?.(value)}
        choices={ACADEMY_TEXT_SIZE_CHOICES.map((value) => ({ value, lang: 'en', label: copy.textSizes[value] }))} />
    </section>
  );
}

export default function AcademyHeaderSettings({ colors }) {
  const router = useRouter();
  const [prefs, updatePrefs] = useAcademyPrefs();
  const [lang, setLang] = useCourseLanguage(router);
  const asPath = router?.asPath || '';
  const course = resolveActiveCourse(asPath, prefs);
  const chooseCourse = useCallback((value) => {
    const next = normalizeActiveCourse(value);
    if (!next) return;
    const nextPrefs = updatePrefs({ activeCourse: next });
    void import('../../../lib/academy/studyNotesSync')
      .then((mod) => mod.syncAcademyExtendedState({ prefs: nextPrefs }, { authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken }))
      .catch(() => {});
    const href = courseSwitchHref(asPath, next);
    if (href && typeof router?.push === 'function') router.push(href);
  }, [asPath, router, updatePrefs]);
  const chooseTextSize = useCallback((value) => {
    const next = normalizeFontSize(value);
    if (!next) return;
    const nextPrefs = updatePrefs({ fontSize: next });
    void import('../../../lib/academy/studyNotesSync')
      .then((mod) => mod.syncAcademyExtendedState({ prefs: nextPrefs }, { authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken }))
      .catch(() => {});
  }, [updatePrefs]);
  return (
    <AcademyHeaderSettingsPanel lang={lang} course={course} textSize={prefs.fontSize} colors={colors || FALLBACK_COLORS}
      onLangChange={setLang} onCourseChange={chooseCourse} onTextSizeChange={chooseTextSize} />
  );
}
