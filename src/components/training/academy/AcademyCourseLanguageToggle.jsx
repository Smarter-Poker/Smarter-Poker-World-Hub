import { Languages } from 'lucide-react';
import { academyUi } from '../../../content/academy/es/readerUi.mjs';
import styles from './AcademyCourseLanguageToggle.module.css';

// English / Spanish switch for the course text (lessons, practice, quizzes).
// Labels are expressions, never JSX text: each name is written in its own
// language and marked with lang so screen readers pronounce it correctly.
export default function AcademyCourseLanguageToggle({ lang = 'en', onChange }) {
  const ui = academyUi(lang);
  const choices = [['en', ui.english], ['es', ui.spanish]];
  return (
    <div className={styles.group} role="group" aria-label={ui.languageGroup} data-academy-course-lang={lang}>
      <Languages aria-hidden="true" size={16} className={styles.icon} />
      {choices.map(([code, label]) => (
        <button key={code} type="button" lang={code} className={styles.choice}
          data-training-raw-control="true" aria-pressed={lang === code}
          onClick={() => { if (lang !== code) onChange?.(code); }}>
          {label}
        </button>
      ))}
    </div>
  );
}
