import { simplifyActions, DIFFICULTY } from '../../engines/DifficultyEngine.js';
import { enforceTrainingQuestionContract } from './questionContract.mjs';

function actionToken(option) {
  const id = String(option?.id || '').toLowerCase();
  const text = String(option?.text || '').toLowerCase();
  if (id === 'f' || id === 'fold' || id === 'simple_fold' || text.startsWith('fold')) return 'fold';
  if (id === 'x' || id === 'check' || text.startsWith('check')) return 'check';
  if (id === 'c' || id === 'call' || text.startsWith('call')) return 'call';
  if (id === 'allin' || id === 'push' || text.includes('all-in') || text.includes('all in') || text.startsWith('push') || text.startsWith('shove') || text.startsWith('jam')) return 'allin';
  if (/^r\d*$/.test(id) || id === 'raise' || text.startsWith('raise') || text.includes('3-bet') || text.includes('4-bet')) return 'raise';
  if (/^b\d*$/.test(id) || id === 'bet' || text.startsWith('bet')) return 'bet';
  return text.split(' ')[0] || id;
}

function policyActionToken(policyAction) {
  const family = String(policyAction?.family || '').trim().toLowerCase();
  // The policy contract and Postgres use `all_in`; DifficultyEngine uses the
  // historical `allin` token. Normalize only this vocabulary boundary rather
  // than re-inferring the family from player-facing copy.
  if (/^all(?:[_\s-]?in)$/.test(family)) return 'allin';
  return family || 'other';
}

function policySizingPercent(policyAction) {
  const potFraction = policyAction?.size?.potFraction;
  // Match the database grader exactly: only a JSON number is authoritative.
  // A present action with no numeric pot fraction is deliberately unsized and
  // must not fall back to parsing a potentially misleading option id/label.
  return typeof potFraction === 'number'
    && Number.isFinite(potFraction)
    && potFraction >= 0
    ? potFraction * 100
    : null;
}

export function normalizeTrainingDifficultyMode(difficultyMode) {
  const normalized = String(difficultyMode || '').toLowerCase();
  // Keep the canonical contract vocabulary unambiguous. `standard` is the UI
  // middle tier, while DifficultyEngine historically used the same word for
  // its exact-sizings tier. Returning `exact` here makes normalization
  // idempotent and prevents `expert -> standard -> grouped` double mapping.
  if (normalized === 'beginner' || normalized === DIFFICULTY.SIMPLE) return DIFFICULTY.SIMPLE;
  if (normalized === 'expert' || normalized === 'exact') return 'exact';
  if (normalized === 'standard' || normalized === DIFFICULTY.GROUPED) return DIFFICULTY.GROUPED;
  return DIFFICULTY.GROUPED;
}

/**
 * Apply the exact action grouping used by the Arena to a server-canonical
 * question. Both the browser and record-question API call this function, so a
 * grouped action can never be displayed as Best while being stored as Wrong.
 */
export function applyDifficultyToQuestion(question, difficultyMode) {
  if (!question || !Array.isArray(question.options)) return question;
  const normalizedMode = normalizeTrainingDifficultyMode(difficultyMode);
  const engineMode = normalizedMode === 'exact' ? DIFFICULTY.STANDARD : normalizedMode;
  if (question._difficultyApplied === normalizedMode) return enforceTrainingQuestionContract(question);
  if (engineMode === DIFFICULTY.STANDARD) return enforceTrainingQuestionContract(question);

  try {
    const potSize = question.scenario?.pot || 10;
    const policyActionById = new Map(
      (Array.isArray(question.solverPolicy?.actions) ? question.solverPolicy.actions : [])
        .map((action) => [String(action?.id || '').trim().toLowerCase(), action])
        .filter(([id]) => id.length > 0),
    );
    const enriched = question.options.map((option) => {
      const policyAction = policyActionById.get(String(option?.id || '').trim().toLowerCase());
      return {
        id: option.id,
        text: option.text,
        // A matching sealed action is the same authority Postgres grades.
        // Legacy questions without one retain the historical id/text parser.
        action: policyAction ? policyActionToken(policyAction) : actionToken(option),
        ...(policyAction ? { sizingPercent: policySizingPercent(policyAction) } : {}),
        frequency: question.gtoFrequencies?.[option.id] || 0,
      };
    });
    // The product contract requires four meaningful choices except literal
    // Yes/No and Push/Fold decisions. The legacy SIMPLE engine collapses a
    // node to at most three generic actions (for example Check | Bet), which
    // forces the question contract to invent an overlapping exact-size fourth
    // choice. Beginner therefore uses the same legal sizing-band vocabulary as
    // GROUPED, while the UI still controls whether frequencies/EV are exposed.
    const actionMode = engineMode === DIFFICULTY.SIMPLE
      ? DIFFICULTY.GROUPED
      : engineMode;
    const simplified = simplifyActions(enriched, actionMode, potSize);
    if (!simplified?.length) return enforceTrainingQuestionContract(question);

    const idsByToken = {};
    for (const option of enriched) {
      if (!idsByToken[option.action]) idsByToken[option.action] = [];
      idsByToken[option.action].push(option.id);
    }
    const memberIds = (simplifiedOption) => {
      const mapped = (simplifiedOption.mappedFrom || [])
        .map((member) => (typeof member === 'string' ? member : member.id))
        .filter(Boolean);
      if (mapped.length) return mapped;
      // Unsized actions pass through with their original IDs. Two raises can
      // share a family without being interchangeable answers or solver masses.
      if (simplifiedOption.id && enriched.some(option => option.id === simplifiedOption.id)) {
        return [simplifiedOption.id];
      }
      if (
        simplifiedOption.isSimplified
        && (simplifiedOption.label === 'Raise' || simplifiedOption.label === 'Bet')
      ) {
        return [
          ...(idsByToken.bet || []),
          ...(idsByToken.raise || []),
          ...(idsByToken.allin || []),
        ];
      }
      return idsByToken[simplifiedOption.action] || [];
    };

    const options = simplified.map((option) => {
      const id = option.id || option.action;
      return {
        id,
        text: option.text || option.label,
        // chooseFour ranks non-answer distractors by solver relevance. Keep
        // the aggregate on the option itself rather than only in the keyed
        // frequency map so >4 grouped nodes are deterministic.
        frequency: memberIds(option).reduce(
          (sum, member) => sum + (question.gtoFrequencies?.[member] || 0),
          0,
        ),
      };
    });
    const originalCorrect = question.correctAnswer;
    const correctOwner = simplified.find((option) => (
      memberIds(option).includes(originalCorrect)
      || option.action === originalCorrect
      || option.id === originalCorrect
    ));
    const correctAnswer = correctOwner
      ? (correctOwner.id || correctOwner.action)
      : originalCorrect;
    if (!options.some((option) => option.id === correctAnswer)) {
      return enforceTrainingQuestionContract(question);
    }

    let gtoFrequencies = question.gtoFrequencies;
    if (question.gtoFrequencies) {
      gtoFrequencies = {};
      for (const option of simplified) {
        const id = option.id || option.action;
        gtoFrequencies[id] = memberIds(option).reduce(
          (sum, member) => sum + (question.gtoFrequencies[member] || 0),
          0,
        );
      }
    }

    const roundHalfAwayFromZero = (value, decimals = 2) => {
      const factor = 10 ** decimals;
      const sign = value < 0 ? -1 : 1;
      const rounded = (sign * Math.round(Math.abs(value) * factor + Number.EPSILON * factor)) / factor;
      return rounded === 0 ? 0 : rounded;
    };

    const policyEvByAction = question.solverPolicy?.chipEv?.measuredByAction === true
      ? question.solverPolicy.chipEv.byAction
      : (question.solverPolicy?.tournamentUtilityEv?.measuredByAction === true
        ? question.solverPolicy.tournamentUtilityEv.byAction
        : null);
    const policyDist = question.solverPolicy?.distribution || null;

    const remapEVs = (evs) => {
      const effectiveEvs = policyEvByAction || evs;
      if (!effectiveEvs || typeof effectiveEvs !== 'object') return evs;
      const mapped = {};
      for (const option of simplified) {
        const id = option.id || option.action;
        const members = memberIds(option).filter((member) => typeof effectiveEvs[member] === 'number' && Number.isFinite(effectiveEvs[member]));
        if (!members.length) continue;
        let weighted = 0;
        let totalFrequency = 0;
        let best = -Infinity;
        for (const member of members) {
          const frequency = policyEvByAction && policyDist && typeof policyDist[member] === 'number'
            ? policyDist[member]
            : (question.gtoFrequencies?.[member] || 0);
          weighted += effectiveEvs[member] * frequency;
          totalFrequency += frequency;
          if (effectiveEvs[member] > best) best = effectiveEvs[member];
        }
        mapped[id] = roundHalfAwayFromZero(totalFrequency > 0 ? weighted / totalFrequency : best, 2);
      }
      return mapped;
    };

    const actionEVs = remapEVs(question.actionEVs);
    const evData = question.evData
      ? { ...question.evData, actionEVs: remapEVs(question.evData.actionEVs) }
      : (policyEvByAction
        ? { actionEVs, actionEVsMeasured: true, quality: 'SOLVER_EXACT_ACTION_EV' }
        : question.evData);

    const contracted = enforceTrainingQuestionContract({
      ...question,
      options,
      correctAnswer,
      gtoFrequencies,
      actionEVs,
      evData,
      _originalOptions: question.options,
      _originalCorrect: originalCorrect,
      _originalFrequencies: question.gtoFrequencies,
      _originalActionEVs: question.actionEVs,
      _difficultyApplied: normalizedMode,
      _difficultyMembers: Object.fromEntries(
        simplified.map((option) => [option.id || option.action, memberIds(option)]),
      ),
    });
    // Never present a synthesized zero-frequency sizing bucket as though the
    // solver had actually solved it, and mirror Postgres
    // `fn_training_grade_delivered_policy_v1`: whenever grouping leaves fewer
    // than 4 distinct options (including 2-choice Call/Fold or Yes/No and
    // 3-choice solver nodes), fall back to the exact ungrouped solver actions
    // so JS and Postgres agree 100% on `v_grouped_applied` and exact EVs.
    if (
      options.length < 4
      || contracted.questionContract?.valid !== true
      || contracted.options?.some((option) => option.contractDistractor === true)
    ) {
      const exact = enforceTrainingQuestionContract(question);
      return {
        ...exact,
        _difficultyApplied: normalizedMode,
        _difficultyFallback: 'exact-solver-actions',
        _difficultyMembers: Object.fromEntries(
          (exact.options || []).map((option) => [option.id, [option.id]]),
        ),
      };
    }
    return contracted;
  } catch {
    return enforceTrainingQuestionContract(question);
  }
}
