import { isFixedFlopGame } from './pioV31GameIds.mjs';
// Solver percentages may be disclosed only after the server grades this decision.
// A zero is meaningful only when its action is present in a measured distribution.
export function measuredActionFrequencies(question, verified) {
  if (!verified || !question?.options?.length) return null;
  const percent = question.gtoFrequencies;
  const usePercent = percent && Object.keys(percent).length > 0;
  const source = usePercent ? percent : question.frequencies;
  if (!source) return null;
  const mix = {};
  let sum = 0;
  for (const option of question.options) {
    const id = String(option.id);
    const value = source[id];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > (usePercent ? 100 : 1)) return null;
    mix[id] = usePercent ? value : +(value * 100).toFixed(6);
    sum += mix[id];
  }
  return sum > 0 && sum <= 101 ? mix : null;
}

export function isAuthoredActionDrill(question) {
  if (question?.source !== 'CURATED_SCENARIO' || question.scenario?.isConceptQuestion !== true) return false;
  if (typeof question.scenario.isActionDrill === 'boolean') return question.scenario.isActionDrill;
  const options = question.options || [];
  return options.length > 0 && options.every(option =>
    /^(fold|call|check|bet|raise|all[- ]in|[234]-bet|limp|cap|complete|(?:small|medium|large|overbet) (?:bet|raise)|overbet)\b/i.test(option.text || option.label));
}

export function trainingActionPrompt(scenario) {
  const variant = scenario.bettingStructure === 'fixed_limit' ? 'Fixed-Limit ' + String(scenario.variant || '').toUpperCase() : String(scenario.variant || '').toUpperCase();
  const street = String(scenario.street || '').toLowerCase();
  const position = String(scenario.heroPosition || '').toUpperCase();
  const context = [variant, position, street].filter(Boolean).join(' · ');
  return context ? context + '. Which action would you take?' : 'Which action would you take?';
}

// Where a push/fold answer comes from, in plain words. Blind against blind
// with the ante is a two-player game whose equilibrium is exact; a first-in
// seat with players behind is a jam-or-fold model, and is called one.
export function chartAnswerSource(question) {
  const gameType = String(question?.scenario?.chartGameType || '');
  if (gameType === 'Tournament_6max_pko_bba') {
    return {
      subject: 'The computed 6-handed PKO push/fold equilibrium (1 BB ante, equal stacks, +0.25x stack cash bounty per knockout)',
      caveat: 'It is a jam-or-fold PKO equilibrium for equal stacks with starting bounties, not a full-game postflop solve.',
    };
  }
  if (gameType === 'Tournament_6max_pko_late_bba') {
    return {
      subject: 'The computed 6-handed late-stage multi-way PKO push/fold equilibrium (1 BB ante, equal stacks, +0.50x accumulated cash bounty per knockout)',
      caveat: 'It is a jam-or-fold late-stage PKO equilibrium for equal stacks with doubled accumulated bounties, not a full-game postflop solve.',
    };
  }
  const firstIn = /^Tournament_(\d+)max_bba$/.exec(gameType);
  if (firstIn) {
    return {
      subject: `The computed push/fold model for a ${firstIn[1]}-handed table with the big-blind ante`,
      caveat: 'It is a jam-or-fold model in chips, not an exact solution of the full game.',
    };
  }
  if (gameType === 'Tournament_bba') {
    return {
      subject: 'The computed push/fold equilibrium for blind against blind with the big-blind ante',
      caveat: '',
    };
  }
  return { subject: 'The push/fold chart', caveat: '' };
}

export function coachingForServedAnswer(question, verified, mix) {
  const correct = question.options?.find(option => String(option.id) === String(question.correctAnswer));
  const answer = correct?.text || question.correctAnswerText || '';
  if (isAuthoredActionDrill(question)) {
    // Old signed snapshots may contain an explanation written for a different
    // sizing and fabricated numerical EV. Only the served key owns the answer.
    const fromModel = question.scenario.bettingStructure !== 'fixed_limit' && !!question.scenario.brainEvaluation;
    const verdict = fromModel ? `The training model recommends ${answer}.` : `The answer for this drill is ${answer}.`;
    const why = fromModel ? question.structuredExplanation?.why : null;
    return {
      correctAnswerText: answer,
      explanation: [verdict, why].filter(Boolean).join(' '),
      structuredExplanation: null,
    };
  }
  if (verified && mix && correct) {
    // This reviewed four-action drill explains both the frequency threshold
    // and the independently measured EV, which can favor different actions.
    if (isFixedFlopGame(question.gameId) && question.generatorVersion === 'training-pio-v31-question.1'
      && question.sourceClassification === 'SOLVER_EXACT' && question.evData?.actionEVsMeasured === true
      && question.explanation) {
      return { correctAnswerText: answer, explanation: question.explanation, structuredExplanation: null };
    }
    const isChart = question.type === 'CHART' || question.sourceClassification === 'CHART_AUDITED';
    const chartSource = isChart ? chartAnswerSource(question) : null;
    // "Should you call?" is answered Yes/No; name the play in the sentence.
    const chartPlay = /^yes$/i.test(answer) ? 'Call' : /^no$/i.test(answer) ? 'Fold' : answer;
    return {
      correctAnswerText: answer,
      explanation: isChart
        ? [`${chartSource.subject} gives ${chartPlay} a frequency of ${mix[correct.id]}% in this spot.`, chartSource.caveat].filter(Boolean).join(' ')
        : `The solver uses ${answer} ${mix[correct.id]}% of the time in this spot.`,
      structuredExplanation: question.structuredExplanation || null,
    };
  }
  return {
    correctAnswerText: answer,
    explanation: question.explanation || '',
    structuredExplanation: question.structuredExplanation || null,
  };
}

// Reveal only for a durably acknowledged decision. A signed blind question omits this branch.
export function revealedTrainingContinuation(servedQuestion, fallbackMembers = {}) {
  const continuationSourceAction = String(
    servedQuestion?.scenario?.nextStreetContinuationAction || '',
  );
  const continuationPolicyMatches = (servedQuestion.solverPolicy?.actions || [])
    .filter((action) => (
      action?.legal !== false
      && String(action?.sourceCode || '') === continuationSourceAction
    ));
  const continuationPolicyAction = continuationPolicyMatches.length === 1
    ? continuationPolicyMatches[0]
    : null;
  const difficultyMembers = servedQuestion?._difficultyMembers || fallbackMembers;
  const continuationPublicOwners = continuationPolicyAction
    ? (servedQuestion.options || []).filter((option) => {
        const optionId = String(option?.id ?? option);
        const members = Array.isArray(difficultyMembers?.[optionId])
          ? [...new Set(difficultyMembers[optionId].map(String))]
          : [optionId];
        return members.includes(String(continuationPolicyAction.id));
      })
    : [];
  const revealedContinuationAction = continuationPolicyAction
    && /^b[1-9]\d*$/.test(continuationSourceAction)
    && continuationPolicyAction.family === 'bet'
    && continuationPublicOwners.length === 1
    ? String(continuationPublicOwners[0]?.id ?? continuationPublicOwners[0])
    : null;

  if (!revealedContinuationAction) return null;
  const size = continuationPolicyAction.size;
  const incrementBb = size?.exact === true && Number.isFinite(size.bigBlinds) && size.bigBlinds > 0
    ? size.bigBlinds : null;
  return { actionId: revealedContinuationAction, sourceAction: continuationSourceAction, incrementBb };
}
