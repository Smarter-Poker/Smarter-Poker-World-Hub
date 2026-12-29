import { lobbyLabel, lobbyName, lobbyFocus, canStartTrainingGame } from '../../../lib/training/trainingLobbyFilter.mjs';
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

const ptSteps = {
  format: {
    title: 'O que você joga?', subtitle: 'Escolha a modalidade que quer melhorar.',
    cash: ['Cash games', '6-max, stacks grandes e pós-flop'],
    mtt: ['Torneios (MTT)', 'ICM, bolha, mesa final e push/fold'],
    spins: ['Spins e SNGs', '3-max, reta final e stacks curtos'],
    mental: ['Jogo mental e tilt', 'Foco e controle emocional'],
    any: ['Todas as modalidades', 'Ver os principais jogos'],
  },
  goal: {
    title: 'O que quer treinar?', subtitle: 'Pense nas situações em que mais perde fichas.',
    preflop: ['Aberturas pré-flop', 'Posição, botão e defesa dos blinds'],
    cbet_postflop: ['C-bet e pós-flop', 'Textura do flop, apostas seguidas e controle do pote'],
    short_stack_icm: ['Push/fold e ICM', 'Stack curto, bolha e mesa final'],
    facing_aggression: ['Defesa contra blefes', 'Defesa mínima e hero calls'],
    threebet_pots: ['3-bet, 4-bet e squeeze', 'Potes grandes e contra-roubo'],
    river_value: ['Decisões no river', 'Apostas por valor, overbets e tamanhos'],
    exploits_sizing: ['Solver e exploração', 'Bloqueadores, SPR e ranges'],
    mental_tilt: ['Controle do tilt', 'Bad beats, foco e gestão da banca'],
  },
  stack: {
    title: 'Qual é seu stack habitual?', subtitle: 'Escolha o stack efetivo mais comum nas suas mãos.',
    short: ['Curto (menos de 25 BB)', 'Push/fold, contra-roubo e reta final'],
    medium: ['Médio (25 a 60 BB)', 'Meio de torneio e cash com 40 BB'],
    deep: ['Grande (100 BB ou mais)', 'Várias rodadas em mesa cheia e 6-max'],
    any: ['Qualquer stack', 'Não filtrar por stack'],
  },
  level: {
    title: 'Qual é seu nível?', subtitle: 'Escolha o desafio ideal para você.',
    foundation: ['Fundamentos (1 e 2)', 'Situações comuns do dia a dia'],
    intermediate: ['Intermediário (3)', 'Ranges, ICM e pressão pós-flop'],
    advanced: ['Avançado (4 e 5)', 'Teoria, solver e bloqueadores'],
    any: ['Todos os níveis', 'Priorizar o tema'],
  },
};

function ptReason(reason, answers) {
  if (reason.startsWith('Built For ')) return ptSteps.format[answers.format][0];
  if (reason.startsWith('Targets ')) return ptSteps.goal[answers.goal][0];
  if (reason.endsWith('Stack Depth Fit')) return reason.split(' BB')[0] + ' BB';
  if (reason.startsWith('Level ')) return 'Nível ' + reason.split(' ')[1];
  return ({
    'Applies Directly To Strategy Mastery': 'Estratégia',
    'Short-Stack Crossover Drill': 'Stack curto',
    'Sharpen Solver & Exploitative Edge': 'Solver e exploração',
    '3-Max Spins Postflop Crossover': 'Pós-flop em Spins 3-max',
    'High-Impact Core Training Game': 'Treino essencial',
  })[reason] || reason;
}

const INITIAL_ANSWERS = {
  format: null,
  goal: null,
  stack: null,
  level: null,
};

export default function TrainingGameWizardModal({
  pt,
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
          <h2 id="training-game-wizard-title">{pt ? (isResultsStep ? 'Jogos para você' : 'Escolha guiada') : isResultsStep ? 'Your Matched Training Games' : 'Game Wizard'}</h2>
          <span className={styles.previewCategory}>
            {pt ? (isResultsStep ? 'Sugestões conforme suas escolhas' : `Etapa ${stepIndex + 1} de ${GAME_WIZARD_STEPS.length} · Sugestões (${strongCount})`) : isResultsStep
              ? 'Ranked By Your Exact Format, Leak Focus, Stack Depth & Skill Level'
              : `Step ${stepIndex + 1} Of ${GAME_WIZARD_STEPS.length} · ${strongCount} Strong Matches`}
          </span>
        </div>
        <button type="button" className={`${styles.chromeButton} ${styles.iconButton}`} aria-label={pt ? 'Fechar guia' : 'Close Game Wizard'} onClick={handleClose}>
          <X size={21} aria-hidden="true" />
        </button>
      </header>
      <div className={styles.dialogBody}>
      <div className={styles.wizardProgressTrack} role="progressbar" aria-label={pt ? 'Progresso da escolha guiada' : 'Game Wizard Progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
        <span style={{ width: `${progressPct}%` }} />
      </div>

      {!isResultsStep && activeStep ? (
        <div className={styles.wizardStage} data-wizard-step={activeStep.id}>
          <div className={styles.wizardPrompt}>
            <span className={styles.wizardStepBadge}><Wand2 size={15} aria-hidden="true" /> {pt ? 'Questão' : 'Question'} {stepIndex + 1}</span>
            <h3>{pt ? ptSteps[activeStep.id].title : activeStep.title}</h3>
            <p>{pt ? ptSteps[activeStep.id].subtitle : activeStep.subtitle}</p>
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
                  <span className={styles.wizardOptionLabel}>{pt ? ptSteps[activeStep.id][opt.id][0] : opt.label}</span>
                  <span className={styles.wizardOptionHint}>{pt ? ptSteps[activeStep.id][opt.id][1] : opt.hint}</span>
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
                  aria-label={pt ? (available ? `Jogar ${lobbyName(rec.game)}` : `${lobbyName(rec.game)} em revisão`) : available ? `Play ${rec.game.name}` : `${rec.game.name} Under Review`}
                  onClick={() => {
                    if (!available) return;
                    handleClose();
                    onPlayGame?.(rec.game);
                  }}
                  style={{ border: 0, padding: 0, cursor: 'pointer', display: 'block', width: '100%', textAlign: 'left' }}
                >
                  <TrainingGameArt gameId={rec.game.id} loading="eager" className={styles.wizardMatchArt} />
                  <span className={styles.wizardMatchBadge}>
                    {pt ? (isTop ? 'Melhor opção' : `Opção ${idx + 1}`) : isTop ? 'Best Match' : `#${idx + 1} Match`} · {rec.matchPct}%
                  </span>
                </button>
                <div className={styles.wizardMatchBody}>
                  <div className={styles.wizardMatchHead}>
                    <h3>{pt ? lobbyName(rec.game) : rec.game.name}</h3>
                    <span className={styles.wizardMatchMeta}>
                      {pt ? lobbyLabel(rec.meta.categoryShort) : rec.meta.categoryShort} · {pt ? 'Nível' : 'Level'} {rec.meta.difficulty}{rec.meta.stackBb != null ? ` · ${rec.meta.stackBb} BB` : ''}
                    </span>
                  </div>
                  <p className={styles.wizardMatchFocus}>{pt ? lobbyFocus(rec.game) : rec.game.focus}</p>
                  <ul className={styles.wizardReasonList}>
                    {rec.reasons.map((reason) => (
                      <li key={reason}><CheckCircle2 size={14} aria-hidden="true" /><span>{pt ? ptReason(reason, answers) : reason}</span></li>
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
                      {available ? <><Play size={18} aria-hidden="true" /><span>{pt ? 'Jogar' : 'Play Now'}</span></> : <span>{pt ? 'Em revisão' : 'Under Review'}</span>}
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
                        <SlidersHorizontal size={17} aria-hidden="true" /><span>{pt ? 'Configurar' : 'Configure'}</span>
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
            <ArrowLeft size={18} aria-hidden="true" /><span>{pt ? 'Voltar' : 'Back'}</span>
          </button>
        )}
        <button type="button" className={styles.chromeButton} onClick={handleReset} data-wizard-reset="true">
          <RotateCcw size={17} aria-hidden="true" /><span>{pt ? 'Recomeçar' : 'Start Over'}</span>
        </button>
        {!isResultsStep && (
          <button
            type="button"
            className={`${styles.chromeButton} ${styles.primaryButton}`}
            onClick={() => setStepIndex(GAME_WIZARD_STEPS.length)}
            data-wizard-show-results="true"
          >
            <Sparkles size={18} aria-hidden="true" /><span>{pt ? 'Ver sugestões' : 'Show Best Matches'}</span>
          </button>
        )}
      </footer>
    </TrainingLobbyDialog>
  );
}
