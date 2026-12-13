import { canStartTrainingGame } from '../../../lib/training/trainingLobbyFilter.mjs';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Play, RotateCcw, SlidersHorizontal, Sparkles, Wand2, X } from 'lucide-react';
import {
  GAME_WIZARD_STEPS,
  countStrongWizardMatches,
  rankGamesWithWizard,
} from '../../../lib/training/trainingGameWizard.mjs';
import TrainingGameArt from '../TrainingGameArt';
import TrainingLobbyDialog from './TrainingLobbyDialog';
import styles from './TrainingLobby.module.css';

const INITIAL_ANSWERS = {
  format: null,
  goal: null,
  stack: null,
  level: null,
};

export default function TrainingGameWizardModal({
  isOpen,
  onClose,
  library = [],
  metaMap = null,
  getProgress = null,
  favoriteIds = null,
  onPlayGame,
  onConfigureGame,
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState(INITIAL_ANSWERS);

  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
      setAnswers(INITIAL_ANSWERS);
    }
  }, [isOpen]);

  const isResultsStep = stepIndex >= GAME_WIZARD_STEPS.length;
  const activeStep = isResultsStep ? null : GAME_WIZARD_STEPS[stepIndex];

  const strongCount = useMemo(
    () => countStrongWizardMatches(library, answers, metaMap),
    [library, answers, metaMap]
  );

  const recommendations = useMemo(
    () => (isResultsStep
      ? rankGamesWithWizard(library, answers, { limit: 4, metaMap, getProgress, favoriteIds })
      : []),
    [isResultsStep, library, answers, metaMap, getProgress, favoriteIds]
  );

  const handleSelectOption = (stepId, optionId) => {
    const nextAnswers = { ...answers, [stepId]: optionId };
    // Clear stale mental-game shortcuts if player changes format away from mental
    if (stepId === 'format' && optionId !== 'mental') {
      if (nextAnswers.goal === 'mental_tilt') nextAnswers.goal = null;
      if (nextAnswers.stack === 'any' && answers.format === 'mental') nextAnswers.stack = null;
    }
    // Mental Game games don't depend on BB stack depth, so skip the stack step cleanly.
    let nextStep = stepIndex + 1;
    if (stepId === 'format' && optionId === 'mental') {
      nextAnswers.goal = 'mental_tilt';
      nextAnswers.stack = 'any';
      nextStep = 3; // Jump straight to Skill Level
    } else if (stepId === 'goal' && optionId === 'mental_tilt') {
      nextAnswers.stack = 'any';
      nextStep = 3;
    }
    setAnswers(nextAnswers);
    setStepIndex(nextStep);
  };

  const handleBack = () => {
    if (stepIndex === 0) return;
    if (stepIndex === 3 && (answers.format === 'mental' || answers.goal === 'mental_tilt')) {
      setStepIndex(answers.format === 'mental' ? 0 : 1);
      return;
    }
    setStepIndex((prev) => Math.max(0, prev - 1));
  };

  const handleReset = () => {
    setAnswers(INITIAL_ANSWERS);
    setStepIndex(0);
  };

  const handleClose = () => {
    onClose?.();
  };

  const progressPct = isResultsStep
    ? 100
    : Math.round(((stepIndex + 1) / GAME_WIZARD_STEPS.length) * 100);

  return (
    <TrainingLobbyDialog
      open={isOpen}
      onClose={handleClose}
      labelledBy="training-game-wizard-title"
      data-training-game-wizard-modal="true"
    >
      <header className={styles.dialogHeader}>
        <div>
          <h2 id="training-game-wizard-title">{isResultsStep ? 'Your Matched Training Games' : 'Game Wizard'}</h2>
          <span className={styles.previewCategory}>
            {isResultsStep
              ? 'Ranked By Your Exact Format, Leak Focus, Stack Depth & Skill Level'
              : `Step ${stepIndex + 1} Of ${GAME_WIZARD_STEPS.length} · ${strongCount} Strong Matches`}
          </span>
        </div>
        <button type="button" className={`${styles.chromeButton} ${styles.iconButton}`} aria-label="Close Game Wizard" onClick={handleClose}>
          <X size={21} aria-hidden="true" />
        </button>
      </header>
      <div className={styles.dialogBody}>
      <div className={styles.wizardProgressTrack} role="progressbar" aria-label="Game Wizard Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
        <span style={{ width: `${progressPct}%` }} />
      </div>

      {!isResultsStep && activeStep ? (
        <div className={styles.wizardStage} data-wizard-step={activeStep.id}>
          <div className={styles.wizardPrompt}>
            <span className={styles.wizardStepBadge}><Wand2 size={15} aria-hidden="true" /> Question {stepIndex + 1}</span>
            <h3>{activeStep.title}</h3>
            <p>{activeStep.subtitle}</p>
          </div>
          <div className={styles.wizardOptions}>
            {activeStep.options.map((opt) => {
              const selected = answers[activeStep.id] === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`${styles.chromeButton} ${styles.wizardOption}${selected ? ` ${styles.primaryButton}` : ''}`}
                  aria-pressed={selected}
                  data-wizard-option={`${activeStep.id}:${opt.id}`}
                  onClick={() => handleSelectOption(activeStep.id, opt.id)}
                >
                  <span className={styles.wizardOptionLabel}>{opt.label}</span>
                  <span className={styles.wizardOptionHint}>{opt.hint}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className={styles.wizardResults} data-wizard-results="true">
          {recommendations.map((rec, idx) => {
            const available = canStartTrainingGame(rec.game);
            const isTop = idx === 0;
            return (
              <article
                key={rec.game.id}
                className={`${styles.wizardMatchCard}${isTop ? ` ${styles.wizardMatchTop}` : ''}`}
                data-wizard-match-game={rec.game.id}
              >
                <button
                  type="button"
                  className={styles.wizardMatchArtWrap}
                  data-training-raw-control="true"
                  disabled={!available}
                  aria-label={available ? `Play ${rec.game.name}` : `${rec.game.name} Under Review`}
                  onClick={() => {
                    if (!available) return;
                    handleClose();
                    onPlayGame?.(rec.game);
                  }}
                  style={{ border: 0, padding: 0, cursor: 'pointer', display: 'block', width: '100%', textAlign: 'left' }}
                >
                  <TrainingGameArt gameId={rec.game.id} loading="eager" className={styles.wizardMatchArt} />
                  <span className={styles.wizardMatchBadge}>
                    {isTop ? 'Best Match' : `#${idx + 1} Match`} · {rec.matchPct}%
                  </span>
                </button>
                <div className={styles.wizardMatchBody}>
                  <div className={styles.wizardMatchHead}>
                    <h3>{rec.game.name}</h3>
                    <span className={styles.wizardMatchMeta}>
                      {rec.meta.categoryShort} · Level {rec.meta.difficulty}{rec.meta.stackBb != null ? ` · ${rec.meta.stackBb} BB` : ''}
                    </span>
                  </div>
                  <p className={styles.wizardMatchFocus}>{rec.game.focus}</p>
                  <ul className={styles.wizardReasonList}>
                    {rec.reasons.map((reason) => (
                      <li key={reason}><CheckCircle2 size={14} aria-hidden="true" /><span>{reason}</span></li>
                    ))}
                  </ul>
                  <div className={styles.wizardMatchActions}>
                    <button
                      type="button"
                      className={`${styles.chromeButton} ${styles.primaryButton}`}
                      disabled={!available}
                      data-wizard-play-game={available ? rec.game.id : undefined}
                      onClick={() => {
                        if (!available) return;
                        handleClose();
                        onPlayGame?.(rec.game);
                      }}
                    >
                      {available ? <><Play size={18} aria-hidden="true" /><span>Play Now</span></> : <span>Under Review</span>}
                    </button>
                    {onConfigureGame && (
                      <button
                        type="button"
                        className={styles.chromeButton}
                        data-wizard-configure-game={rec.game.id}
                        onClick={() => {
                          handleClose();
                          onConfigureGame?.(rec);
                        }}
                      >
                        <SlidersHorizontal size={17} aria-hidden="true" /><span>Configure</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      </div>
      <footer className={styles.dialogFooter}>
        {stepIndex > 0 && (
          <button type="button" className={styles.chromeButton} onClick={handleBack} data-wizard-back="true">
            <ArrowLeft size={18} aria-hidden="true" /><span>Back</span>
          </button>
        )}
        <button type="button" className={styles.chromeButton} onClick={handleReset} data-wizard-reset="true">
          <RotateCcw size={17} aria-hidden="true" /><span>Start Over</span>
        </button>
        {!isResultsStep && (
          <button
            type="button"
            className={`${styles.chromeButton} ${styles.primaryButton}`}
            onClick={() => setStepIndex(GAME_WIZARD_STEPS.length)}
            data-wizard-show-results="true"
          >
            <Sparkles size={18} aria-hidden="true" /><span>Show Best Matches</span>
          </button>
        )}
      </footer>
    </TrainingLobbyDialog>
  );
}
