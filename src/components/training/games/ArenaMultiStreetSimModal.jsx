import React, { useEffect, useId, useRef, useState } from 'react';
import TrainingLobbyDialog from '../lobby/TrainingLobbyDialog';
import QuestionCardText, { QuestionCards } from './QuestionCardText';
import { trainingQuestionParagraphs } from '../../../lib/training/questionPresentation.mjs';
import { reviewedHandPresentation } from '../../../lib/training/reviewedHandPresentation.mjs';
import { getClubArenaTheme, onClubArenaThemeChange } from '../../../lib/clubArenaTheme';
import styles from './ArenaReviewedHand.module.css';

const STREETS = ['flop', 'turn', 'river'];
const streetLabel = (street) => street ? street[0].toUpperCase() + street.slice(1) : '';
const formatBB = (value) => value === null ? 'Unavailable' : `${Number(value.toFixed(2))} BB`;

/** A guided view of the current signed attempt, never a locally generated solve. */
export default function ArenaMultiStreetSimModal({
  isOpen = true,
  onClose,
  question,
  onAnswer,
  onRetrySave,
  canRetrySave = false,
  onContinue,
  showFeedback = false,
  feedbackResult,
  explanation = '',
  isMultiStreetActive = false,
  busy = false,
  error = '',
}) {
  const titleId = useId();
  const [chosen, setChosen] = useState(null);
  const [localBusy, setLocalBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const [arenaTheme, setArenaTheme] = useState(null);
  const actionLock = useRef(false);
  const view = reviewedHandPresentation(question, { showFeedback, multiStreetActive: isMultiStreetActive });
  const decisionKey = `${question?._gradingContext?.snapshotKey || question?.id || ''}:${question?._retryCount || 0}`;
  const activeDecision = useRef(decisionKey);
  activeDecision.current = decisionKey;

  useEffect(() => {
    setChosen(null);
    setLocalError('');
    setLocalBusy(false);
    actionLock.current = false;
  }, [decisionKey]);

  useEffect(() => {
    setArenaTheme(getClubArenaTheme());
    return onClubArenaThemeChange(setArenaTheme);
  }, []);

  const chooseAnswer = async (option) => {
    if (actionLock.current || busy || showFeedback || !view.playable || typeof onAnswer !== 'function') return;
    actionLock.current = true;
    setLocalBusy(true);
    setChosen(option.id);
    setLocalError('');
    const submittedDecision = decisionKey;
    try {
      const result = await onAnswer(option.id);
      if (result?.ok === false) throw new Error(result.error || 'Your Answer Could Not Be Saved. Try Again.');
    } catch (caught) {
      if (activeDecision.current === submittedDecision) {
        setLocalError(caught?.message || 'Your Answer Could Not Be Saved. Try Again.');
      }
    } finally {
      if (activeDecision.current === submittedDecision) {
        actionLock.current = false;
        setLocalBusy(false);
      }
    }
  };

  const retrySave = async () => {
    if (actionLock.current || busy || !canRetrySave || typeof onRetrySave !== 'function') return;
    actionLock.current = true;
    setLocalBusy(true);
    setLocalError('');
    const submittedDecision = decisionKey;
    try {
      const saved = await onRetrySave();
      if (!saved && activeDecision.current === submittedDecision) {
        setLocalError('Your Answer Has Not Been Saved Yet. Try Again.');
      }
    } catch (caught) {
      if (activeDecision.current === submittedDecision) {
        setLocalError(caught?.message || 'Your Answer Could Not Be Saved.');
      }
    } finally {
      if (activeDecision.current === submittedDecision) {
        actionLock.current = false;
        setLocalBusy(false);
      }
    }
  };

  const continueHand = async () => {
    if (actionLock.current || busy || !view.canContinue || typeof onContinue !== 'function') return;
    actionLock.current = true;
    setLocalBusy(true);
    setLocalError('');
    const submittedDecision = decisionKey;
    try {
      await onContinue();
    } catch (caught) {
      if (activeDecision.current === submittedDecision) {
        setLocalError(caught?.message || 'The Next Reviewed Decision Could Not Be Loaded.');
      }
    } finally {
      if (activeDecision.current === submittedDecision) {
        actionLock.current = false;
        setLocalBusy(false);
      }
    }
  };

  if (!isOpen) return null;
  const pending = busy || localBusy;
  const selectedOption = question?.options?.find((option) => option.id === (question?.selectedAnswer || chosen));
  const correct = feedbackResult === 'correct';
  const paragraphs = trainingQuestionParagraphs(question);
  const status = view.complete ? 'Hand Complete' : showFeedback ? 'Review Your Decision' : 'Your Decision';

  return (
    <TrainingLobbyDialog open={isOpen} onClose={onClose} labelledBy={titleId} data-reviewed-hand-dialog="true">
      <div className={styles.surface}>
        <header className={styles.header}>
          <div>
            <span className={styles.eyebrow}>Guided Hand Practice</span>
            <h2 id={titleId}>Play Through This Hand</h2>
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close Hand Practice">Close</button>
        </header>
        {!view.playable ? (
          <section className={styles.empty} role="status">
            <h3>Hand Review Required</h3>
            <p>This Hand Needs A Complete Reviewed Decision Before You Can Play Through It.</p>
            <button type="button" className={styles.primary} onClick={onClose}>Return To Table</button>
          </section>
        ) : (
          <>
            <p className={styles.intro}>Choose An Answer. Review The Result. Continue To The Next Reviewed Decision.</p>
            <ol className={styles.steps} aria-label="Hand Progress">
              {STREETS.map((street, index) => (
                <li key={street} aria-current={view.street === street ? 'step' : undefined}
                  data-complete={index < STREETS.indexOf(view.street) ? 'true' : undefined}>
                  <span>{index + 1}</span>{streetLabel(street)}
                </li>
              ))}
            </ol>
            <section className={styles.table} aria-label="Current Hand"
              style={arenaTheme ? { background: arenaTheme.backgroundLayers } : undefined}>
              <div className={styles.felt} style={arenaTheme ? { background: arenaTheme.feltLayers } : undefined}>
                <div className={styles.seat}><span>{view.villainPosition}</span><strong>{formatBB(view.villainRemaining)}</strong></div>
                <div className={styles.board} aria-label="Board Cards"><QuestionCards cards={view.board} /></div>
                <div className={styles.pot}>Pot <strong>{formatBB(view.livePot)}</strong></div>
                <div className={styles.hero} aria-label="Your Cards"><QuestionCards cards={view.hero} /></div>
                <div className={styles.seat}><span>You · {view.heroPosition}</span><strong>{formatBB(view.heroRemaining)}</strong></div>
              </div>
            </section>
            <section className={styles.decision} aria-label={status}>
              <div className={styles.decisionHeading}>
                <h3>{status}</h3>
                {!showFeedback && view.toCall > 0 && <span>{formatBB(view.toCall)} To Call</span>}
              </div>
              {!showFeedback ? (
                <>
                  <div className={styles.prompt}>
                    {paragraphs.slice(-2).map((paragraph, index) => <p key={index}><QuestionCardText text={paragraph} /></p>)}
                  </div>
                  <div className={styles.options}>
                    {view.options.map((option, index) => (
                      <button type="button" key={option.id} className={styles.option}
                        disabled={pending || chosen !== null}
                        aria-pressed={chosen === option.id}
                        onClick={() => chooseAnswer(option)}>
                        <span className={styles.optionNumber}>{index + 1}</span>
                        <QuestionCardText text={option.text} titleCase />
                      </button>
                    ))}
                  </div>
                  {paragraphs.length > 2 && <details className={styles.history}>
                    <summary>View Earlier Action</summary>
                    {paragraphs.slice(0, -2).map((paragraph, index) => <p key={index}><QuestionCardText text={paragraph} /></p>)}
                  </details>}
                </>
              ) : (
                <div className={styles.feedback} data-verdict={correct ? 'correct' : 'incorrect'}>
                  <strong>{correct ? 'Correct' : 'Review This Play'}</strong>
                  {selectedOption && <p>Your Play: <QuestionCardText text={selectedOption.text} titleCase /></p>}
                  {explanation && <p><QuestionCardText text={explanation} /></p>}
                </div>
              )}
            </section>
            {(error || localError) && <p className={styles.error} role="alert">{error || localError}</p>}
            {(error || localError) && canRetrySave && (
              <button type="button" className={styles.primary} onClick={retrySave} disabled={pending}>Retry Save</button>
            )}
            {pending && <p className={styles.status} role="status">Saving Your Decision And Loading The Reviewed Hand...</p>}
            {showFeedback && <footer className={styles.footer}>
              {view.canContinue ? (
                <button type="button" className={styles.primary} onClick={continueHand} disabled={pending}>
                  Continue To The {view.street === 'flop' ? 'Turn' : 'River'}
                </button>
              ) : showFeedback ? (
                <>
                  <p>{view.complete
                    ? 'This Hand Is Complete. Return To The Table For Your Next Question.'
                    : 'This Branch Has No Reviewed Continuation Available Yet.'}</p>
                  <button type="button" className={styles.primary} onClick={onClose}>Return To Table</button>
                </>
              ) : <p>Choose One Of The Four Answers Above.</p>}
            </footer>}
          </>
        )}
      </div>
    </TrainingLobbyDialog>
  );
}
