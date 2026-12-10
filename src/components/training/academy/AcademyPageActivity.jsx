import { useId, useState } from 'react';
import AcademyLessonCard from './AcademyLessonCard';
import { cardAccessibleName } from './cardAccessibleName.mjs';
import { activityCopy, isActivityAnswer } from './teachingPageActivities.mjs';
import styles from './AcademyActivities.module.css';

// The interactive activity under every Poker Academy teaching page
// (teachingPageActivities.mjs builds it from the page). Tap a card or a
// choice: the answer is checked at once and explained, a wrong answer can be
// changed, and Reset starts the activity again. Ungraded: it never blocks
// Next and nothing is stored.
export default function AcademyPageActivity({ activity, deckPrefs = {} }) {
  const [choice, setChoice] = useState(null);
  const baseId = useId();
  if (!activity) return null;
  const copy = activityCopy(activity.lang);
  const titleId = baseId + '-title';
  const promptId = baseId + '-prompt';
  const correct = choice !== null && isActivityAnswer(activity, choice);
  const shownCards = activity.kind === 'tap-card' ? [] : activity.cards || [];
  return (
    <section className={styles.pageActivity} aria-labelledby={titleId} data-academy-activity={activity.kind}
      data-activity-id={activity.id} lang={activity.lang}>
      <h2 id={titleId} className={styles.activityTitle}>{copy.title}</h2>
      <p id={promptId} className={styles.activityPrompt}>{activity.prompt}</p>
      {shownCards.length > 0 && <div className={styles.activityCards}>
        {shownCards.map(code => <AcademyLessonCard key={code} rank={code[0]} suit={code[1]} lang={activity.lang} {...deckPrefs} />)}
      </div>}
      <div role="group" aria-labelledby={promptId}
        className={activity.kind === 'tap-card' ? styles.activityCardOptions : styles.activityOptions}>
        {activity.options.map(option => {
          const selected = option.id === choice;
          const outcome = selected ? (isActivityAnswer(activity, option.id) ? 'correct' : 'retry') : undefined;
          const verdict = outcome ? (outcome === 'correct' ? copy.correct : copy.notThisOne) : '';
          return (
            <button key={option.id} type="button" className={styles.activityOption} data-option-id={option.id}
              data-outcome={outcome} aria-pressed={selected}
              aria-label={option.card ? cardAccessibleName(option.card, undefined, activity.lang) + (verdict ? ', ' + verdict : '') : undefined}
              onClick={() => setChoice(option.id)}>
              {option.card
                ? <span aria-hidden="true" className={styles.activityCardFace}>
                  <AcademyLessonCard rank={option.card[0]} suit={option.card[1]} lang={activity.lang} {...deckPrefs} />
                </span>
                : <span className={styles.activityOptionText}>{option.label}</span>}
              {verdict && <span className={styles.activityVerdict} aria-hidden={option.card ? 'true' : undefined}>{verdict}</span>}
            </button>
          );
        })}
      </div>
      {choice !== null && <p role="status" aria-live="polite" className={styles.activityFeedback} data-outcome={correct ? 'correct' : 'retry'}>
        <strong>{correct ? copy.correctLead : copy.retryLead}</strong>{activity.explanation}
      </p>}
      <button type="button" className={styles.activityReset} aria-label={copy.resetLabel}
        disabled={choice === null} onClick={() => setChoice(null)}>
        {copy.reset}
      </button>
    </section>
  );
}
