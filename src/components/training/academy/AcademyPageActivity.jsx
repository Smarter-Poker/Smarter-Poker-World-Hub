import { useId, useRef, useState } from 'react';
import AcademyLessonCard from './AcademyLessonCard';
import { cardAccessibleName } from './cardAccessibleName.mjs';
import { activityAnswerIds, activityCardContext, activityCopy, isActivityAnswer, isActivitySolution } from './teachingPageActivities.mjs';
import styles from './AcademyActivities.module.css';

// The interactive activity under every Poker Academy teaching page.
// teachingPageActivities.mjs gives each page a hand-authored activity
// (src/content/academy/activities) or a generated one. Kinds:
//   - single answer (generated kinds, 'choice', 'truefalse', 'scenario'):
//     tap an option, it is checked at once and explained;
//   - 'multi': tap to toggle every answer that applies, then Check Answer;
//   - 'order': tap the options in sequence, Undo, then Check Answer; the
//     correct order is shown after the check;
//   - 'scenario' also draws the spot: position, cards, pot, amount to call
//     and stack.
// A wrong answer gets targeted feedback and Try Again; Reset starts over.
// Ungraded: it never blocks Next. The lesson score line lives only in the
// reader's component state (LessonCanvas), never stored.
const CHECKED_KINDS = new Set(['multi', 'order']);

// Every card in the activity is named with where it sits ("queen of spades,
// Your Hand", "queen of spades, Quick Activity", "queen of spades, Answer 2"),
// so a screen reader never hears the same card twice on one page without
// knowing which is which: the teaching figure above often shows the very same
// card, and two answers can show the same card (activityCardContext).
function Cards({ codes, lang, deckPrefs, className, context }) {
  if (!codes?.length) return null;
  return (
    <span className={className || styles.activityCardRow}>
      {codes.map(code => <AcademyLessonCard key={code} rank={code[0]} suit={code[1]} lang={lang} context={context} {...deckPrefs} />)}
    </span>
  );
}

function formatAmount(value, lang) {
  return Number(value).toLocaleString(lang === 'es' ? 'es-MX' : 'en-US', { maximumFractionDigits: 2 });
}

function ScenarioPanel({ scenario, lang, deckPrefs, copy, labelId }) {
  if (!scenario) return null;
  const words = copy.scenario;
  const figures = [
    ['position', scenario.position],
    ['pot', scenario.pot],
    ['toCall', scenario.toCall],
    ['stack', scenario.stack],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');
  return (
    <div className={styles.scenarioPanel} role="group" aria-labelledby={labelId} data-activity-scenario="true">
      <p id={labelId} className={styles.scenarioTitle}>{copy.scenarioLabel}</p>
      {figures.length > 0 && <dl className={styles.scenarioFigures}>
        {figures.map(([key, value]) => (
          <div key={key} className={styles.scenarioFigure}>
            <dt>{words[key]}</dt>
            <dd>{typeof value === 'number' ? formatAmount(value, lang) : value}</dd>
          </div>
        ))}
      </dl>}
      <div className={styles.scenarioCards}>
        {scenario.heroCards?.length > 0 && <div className={styles.scenarioHand}>
          <span className={styles.scenarioLabel}>{words.hero}</span>
          <Cards codes={scenario.heroCards} lang={lang} deckPrefs={deckPrefs} context={activityCardContext(copy, 'hero')} />
        </div>}
        {(scenario.board?.length > 0 || scenario.heroCards?.length > 0) && <div className={styles.scenarioHand}>
          <span className={styles.scenarioLabel}>{words.board}</span>
          {scenario.board?.length
            ? <Cards codes={scenario.board} lang={lang} deckPrefs={deckPrefs} context={activityCardContext(copy, 'board')} />
            : <span className={styles.scenarioEmpty}>{copy.noBoard}</span>}
        </div>}
        {scenario.villainCards?.length > 0 && <div className={styles.scenarioHand}>
          <span className={styles.scenarioLabel}>{words.villain}</span>
          <Cards codes={scenario.villainCards} lang={lang} deckPrefs={deckPrefs} context={activityCardContext(copy, 'villain')} />
        </div>}
      </div>
      {scenario.note && <p className={styles.scenarioNote}>{scenario.note}</p>}
    </div>
  );
}

export default function AcademyPageActivity({ activity, deckPrefs = {}, score = null, onResult }) {
  const [choice, setChoice] = useState(null);
  const [picked, setPicked] = useState([]);
  const [checked, setChecked] = useState(false);
  const reported = useRef(false);
  const baseId = useId();
  if (!activity) return null;
  const copy = activityCopy(activity.lang);
  const titleId = baseId + '-title';
  const promptId = baseId + '-prompt';
  const kind = activity.kind;
  const needsCheck = CHECKED_KINDS.has(kind);
  const answerIds = activityAnswerIds(activity);
  const optionById = Object.fromEntries(activity.options.map(option => [option.id, option]));

  const report = correct => {
    if (reported.current) return;
    reported.current = true;
    onResult?.(activity.id, correct);
  };

  // Single answer: tapping checks at once.
  const answered = needsCheck ? checked : choice !== null;
  const correct = needsCheck ? checked && isActivitySolution(activity, picked) : choice !== null && isActivityAnswer(activity, choice);

  const pickSingle = id => {
    setChoice(id);
    report(isActivityAnswer(activity, id));
  };
  const toggleMulti = id => {
    if (checked) return;
    setPicked(list => (list.includes(id) ? list.filter(item => item !== id) : [...list, id]));
  };
  const placeOrder = id => {
    if (checked) return;
    setPicked(list => (list.includes(id) ? list : [...list, id]));
  };
  const check = () => {
    setChecked(true);
    report(isActivitySolution(activity, picked));
  };
  const tryAgain = () => {
    setChoice(null);
    setPicked([]);
    setChecked(false);
  };
  const reset = tryAgain;

  const shownCards = kind === 'tap-card' ? [] : activity.cards || [];
  const groupClass = kind === 'tap-card' ? styles.activityCardOptions
    : kind === 'truefalse' ? styles.activityTrueFalse : styles.activityOptions;

  // Targeted feedback for a wrong answer, when the author wrote one.
  let targeted = '';
  if (answered && !correct) {
    if (!needsCheck) targeted = activity.wrong?.[choice] || '';
    else if (kind === 'multi') {
      const extra = picked.filter(id => !answerIds.includes(id));
      const missed = answerIds.filter(id => !picked.includes(id));
      targeted = [extra.map(id => activity.wrong?.[id]).filter(Boolean).join(' '),
        extra.length ? copy.multiExtra : '', missed.length ? copy.multiMissed : ''].filter(Boolean).join(' ');
    }
  }
  const lead = correct ? copy.correctLead : kind === 'order' ? copy.orderWrongLead : copy.retryLead;
  const canCheck = kind === 'order' ? picked.length === activity.options.length : picked.length > 0;
  const touched = choice !== null || picked.length > 0 || checked;

  return (
    <section className={styles.pageActivity} aria-labelledby={titleId} data-academy-activity={kind}
      data-activity-id={activity.id} data-activity-authored={activity.authored ? 'true' : undefined} lang={activity.lang}>
      <div className={styles.activityHead}>
        <h2 id={titleId} className={styles.activityTitle}>{copy.title}</h2>
        {score && score.tried > 0 && <p className={styles.activityScore} data-activity-score="true">
          {copy.streak(score.right, score.tried, score.streak)}
        </p>}
      </div>
      <p id={promptId} className={styles.activityPrompt}>{activity.prompt}</p>
      {kind === 'multi' && <p className={styles.activityHint}>{copy.multiHint}</p>}
      {kind === 'order' && <p className={styles.activityHint}>{copy.orderHint}</p>}
      <ScenarioPanel scenario={activity.scenario} lang={activity.lang} deckPrefs={deckPrefs} copy={copy} labelId={baseId + '-spot'} />
      {shownCards.length > 0 && <div className={styles.activityCards}>
        {shownCards.map(code => <AcademyLessonCard key={code} rank={code[0]} suit={code[1]} lang={activity.lang} context={copy.title} {...deckPrefs} />)}
      </div>}

      {kind === 'order' && <ol className={styles.orderSlots} aria-label={copy.yourOrder} data-activity-order="mine">
        {picked.length === 0 && <li className={styles.orderEmpty}>{copy.orderEmpty}</li>}
        {picked.map((id, index) => {
          const outcome = checked ? (answerIds[index] === id ? 'correct' : 'retry') : undefined;
          return (
            <li key={id} className={styles.orderSlot} data-outcome={outcome}>
              <span className={styles.orderStep} aria-hidden="true">{index + 1}</span>
              <span className={styles.activityOptionText}>{optionById[id]?.label}</span>
              {outcome && <span className={styles.activityVerdict}>{outcome === 'correct' ? copy.correct : copy.notThisOne}</span>}
            </li>
          );
        })}
      </ol>}

      <div role="group" aria-labelledby={promptId} className={groupClass} data-activity-options={kind}>
        {activity.options.map((option, optionIndex) => {
          let selected;
          let outcome;
          let verdict = '';
          if (kind === 'multi') {
            selected = picked.includes(option.id);
            if (checked) {
              const right = answerIds.includes(option.id);
              outcome = selected ? (right ? 'correct' : 'retry') : (right ? 'missed' : undefined);
              verdict = outcome === 'correct' ? copy.correct : outcome === 'retry' ? copy.notThisOne : '';
            }
          } else if (kind === 'order') {
            selected = picked.includes(option.id);
            verdict = selected ? copy.placed(picked.indexOf(option.id) + 1) : '';
          } else {
            selected = option.id === choice;
            outcome = selected ? (isActivityAnswer(activity, option.id) ? 'correct' : 'retry') : undefined;
            verdict = outcome ? (outcome === 'correct' ? copy.correct : copy.notThisOne) : '';
          }
          const onClick = kind === 'multi' ? () => toggleMulti(option.id)
            : kind === 'order' ? () => placeOrder(option.id) : () => pickSingle(option.id);
          return (
            <button key={option.id} type="button" className={styles.activityOption} data-option-id={option.id}
              data-outcome={outcome} aria-pressed={selected}
              aria-label={option.card ? cardAccessibleName(option.card, undefined, activity.lang) + (verdict ? ', ' + verdict : '') : undefined}
              disabled={(kind === 'order' && (selected || checked)) || (kind === 'multi' && checked) ? true : undefined}
              data-kind={kind === 'multi' ? 'check' : kind === 'order' ? 'step' : undefined}
              onClick={onClick}>
              {option.card
                ? <span aria-hidden="true" className={styles.activityCardFace}>
                  <AcademyLessonCard rank={option.card[0]} suit={option.card[1]} lang={activity.lang} {...deckPrefs} />
                </span>
                : <span className={styles.activityOptionBody}>
                  <span className={styles.activityOptionText}>{option.label}</span>
                  <Cards codes={option.cards} lang={activity.lang} deckPrefs={deckPrefs} context={activityCardContext(copy, 'answer', optionIndex + 1)} />
                </span>}
              {verdict && <span className={styles.activityVerdict} aria-hidden={option.card ? 'true' : undefined}>{verdict}</span>}
            </button>
          );
        })}
      </div>

      {needsCheck && <div className={styles.activityActions}>
        {kind === 'order' && <button type="button" className={styles.activityReset} data-activity-action="undo"
          disabled={checked || picked.length === 0} onClick={() => setPicked(list => list.slice(0, -1))}>
          {copy.undo}
        </button>}
        <button type="button" className={styles.activityCheck} data-activity-action="check"
          disabled={checked || !canCheck} onClick={check}>
          {copy.checkAnswer}
        </button>
      </div>}

      {answered && <div role="status" aria-live="polite" className={styles.activityFeedback} data-outcome={correct ? 'correct' : 'retry'}>
        <p><strong>{lead}</strong>{targeted ? targeted + ' ' : ''}{activity.explanation}</p>
        {kind === 'order' && !correct && <div className={styles.orderAnswer}>
          <p className={styles.orderAnswerTitle}>{copy.correctOrder}</p>
          <ol data-activity-order="correct">
            {answerIds.map(id => <li key={id}>{optionById[id]?.label}</li>)}
          </ol>
        </div>}
      </div>}

      <div className={styles.activityActions}>
        {answered && !correct && <button type="button" className={styles.activityCheck} data-activity-action="try-again" onClick={tryAgain}>
          {copy.tryAgain}
        </button>}
        <button type="button" className={styles.activityReset} aria-label={copy.resetLabel}
          disabled={!touched} onClick={reset}>
          {copy.reset}
        </button>
      </div>
    </section>
  );
}
