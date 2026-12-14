/**
 * Canonical Training Question Contract
 * ====================================
 * Every scored training decision uses four distinct, legal answer choices.
 * The only two-choice exceptions are literal Yes/No questions and Push/Fold
 * charts. This module is deliberately shared by API and client paths so cached
 * rows, live solver output, daily challenges, and difficulty remapping cannot
 * drift into different rules.
 */

import { heroActsFirstPostflop } from '../../engines/positionOrder.js';

const GENERIC_OPTION_RE = /^(?:option|choice|answer)\s*[a-d0-9]+$/i;
// Detect presentation-layer grading labels, not ordinary strategy prose.
// Words such as “best” and “correct” can legitimately occur inside a full
// psychology answer (“hope for the best”, “believe the read was correct”).
// Treating every occurrence as a grading leak rejected hundreds of otherwise
// valid questions. A leak is an explicit prefix/suffix/checkmark annotation.
const LEAK_MARKER_RE = /(?:^[✓✔]|^(?:correct|best|optimal|recommended|gto)\s*[-:—]|\((?:correct|best|optimal|recommended|gto)\)\s*$|[✓✔]\s*$)/i;
const POSITION_LABELS = {
  BTN: 'Button',
  SB: 'Small Blind',
  BB: 'Big Blind',
  UTG: 'Under The Gun',
  HJ: 'Hijack',
  CO: 'Cutoff',
  MP: 'Middle Position',
};

const STRICT_CARD_RE = /^([2-9TJQKA])([cdhs])$/i;
const UNICODE_SUITS = Object.freeze({ '♠': 's', '♥': 'h', '♦': 'd', '♣': 'c' });
const HAND_CLASS_RE = /^([2-9TJQKA])([2-9TJQKA])([so])?$/i;
const BOARD_CARDS_BY_STREET = Object.freeze({
  preflop: 0,
  flop: 3,
  turn: 4,
  river: 5,
});
const HOLDING_CARDS_BY_VARIANT = Object.freeze({
  nlh: 2,
  holdem: 2,
  short_deck: 2,
  pineapple: 3,
  plo: 4,
  plo4: 4,
  plo8: 4,
  omaha: 4,
  plo5: 5,
  plo6: 6,
});
const RANK_ORDER = '23456789TJQKA';
const SUIT_ORDER = 'cdhs';
const CORRUPT_STRING_RE = /^(?:\[object\s+\w+\]|undefined|null|nan)$/i;

const cleanSpaces = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

function compareActionId(left, right) {
  const a = String(left ?? '').toLowerCase();
  const b = String(right ?? '').toLowerCase();
  return a < b ? -1 : a > b ? 1 : 0;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeSuitSymbols(value) {
  return String(value ?? '').replace(/[♠♥♦♣]/g, (symbol) => UNICODE_SUITS[symbol] || symbol);
}

function parseSingleCard(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = normalizeSuitSymbols(raw).trim();
  const match = STRICT_CARD_RE.exec(trimmed);
  if (!match) return null;
  return `${match[1].toUpperCase()}${match[2].toLowerCase()}`;
}

function parseCardArrayField(value) {
  if (!Array.isArray(value)) return { ok: false, cards: [] };
  const cards = [];
  for (const entry of value) {
    const parsed = parseSingleCard(entry);
    if (!parsed) return { ok: false, cards: [] };
    cards.push(parsed);
  }
  return { ok: true, cards };
}

function parseCardSequenceString(value) {
  if (typeof value !== 'string') return { ok: false, cards: [] };
  const normalized = normalizeSuitSymbols(value).trim();
  if (!normalized) return { ok: true, cards: [] };
  const tokens = normalized.split(/[\s,|-]+/).filter(Boolean);
  if (tokens.length > 1) {
    const cards = [];
    for (const token of tokens) {
      const parsed = parseSingleCard(token);
      if (!parsed) return { ok: false, cards: [] };
      cards.push(parsed);
    }
    return { ok: true, cards };
  }
  const compact = tokens[0];
  if (compact.length % 2 !== 0) return { ok: false, cards: [] };
  const cards = [];
  for (let i = 0; i < compact.length; i += 2) {
    const parsed = parseSingleCard(compact.slice(i, i + 2));
    if (!parsed) return { ok: false, cards: [] };
    cards.push(parsed);
  }
  return { ok: true, cards };
}

function cardsToHandNotation(cards) {
  if (!Array.isArray(cards) || cards.length !== 2) return null;
  const sorted = [...cards].sort((a, b) => (
    RANK_ORDER.indexOf(b[0]) - RANK_ORDER.indexOf(a[0])
    || SUIT_ORDER.indexOf(a[1]) - SUIT_ORDER.indexOf(b[1])
  ));
  if (sorted[0][0] === sorted[1][0]) return `${sorted[0][0]}${sorted[1][0]}`;
  return `${sorted[0][0]}${sorted[1][0]}${sorted[0][1] === sorted[1][1] ? 's' : 'o'}`;
}

function parseHeroHandField(raw) {
  if (Array.isArray(raw)) {
    const parsed = parseCardArrayField(raw);
    if (!parsed.ok || parsed.cards.length === 0) return { ok: false };
    return {
      ok: true,
      kind: 'cards',
      cards: parsed.cards,
      notation: cardsToHandNotation(parsed.cards),
    };
  }
  if (typeof raw !== 'string') return { ok: false };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false };

  // Exact card sequence (e.g. "As Kh", "AsKh", "A♠K♠", "AsKsQhJh")
  const seq = parseCardSequenceString(trimmed);
  if (seq.ok && seq.cards.length >= 2) {
    return {
      ok: true,
      kind: 'cards',
      cards: seq.cards,
      notation: cardsToHandNotation(seq.cards),
    };
  }

  // Hand-class notation (e.g. "AKs", "AKo", "TT", "AK")
  const classMatch = HAND_CLASS_RE.exec(trimmed);
  if (classMatch) {
    const r1 = classMatch[1].toUpperCase();
    const r2 = classMatch[2].toUpperCase();
    const suffix = classMatch[3] ? classMatch[3].toLowerCase() : '';
    if (r1 === r2 && suffix) return { ok: false };
    const [hi, lo] = RANK_ORDER.indexOf(r1) >= RANK_ORDER.indexOf(r2) ? [r1, r2] : [r2, r1];
    return {
      ok: true,
      kind: 'notation',
      cards: null,
      notation: `${hi}${lo}${suffix}`,
    };
  }

  return { ok: false };
}

function canonicalHoldingKey(cards) {
  return [...cards]
    .map((card) => `${card[0].toUpperCase()}${card[1].toLowerCase()}`)
    .sort((a, b) => (
      RANK_ORDER.indexOf(b[0]) - RANK_ORDER.indexOf(a[0])
      || SUIT_ORDER.indexOf(a[1]) - SUIT_ORDER.indexOf(b[1])
    ))
    .join(',');
}

function canonicalBoardKey(cards) {
  const norm = cards.map((card) => `${card[0].toUpperCase()}${card[1].toLowerCase()}`);
  const sortSlice = (slice) => [...slice].sort((a, b) => (
    RANK_ORDER.indexOf(b[0]) - RANK_ORDER.indexOf(a[0])
    || SUIT_ORDER.indexOf(a[1]) - SUIT_ORDER.indexOf(b[1])
  ));
  if (norm.length <= 3) return sortSlice(norm).join(',');
  return [...sortSlice(norm.slice(0, 3)), ...norm.slice(3)].join(',');
}

function expectedHoldingCount(question) {
  const variant = cleanSpaces(
    question?.solverPolicy?.key?.variant
    || question?.scenario?.variant
    || question?.scenario?.gameVariant
    || question?.variant
    || '',
  ).toLowerCase();
  return HOLDING_CARDS_BY_VARIANT[variant] || 2;
}

function handNotationsCompatible(left, right) {
  if (!left || !right) return true;
  if (left === right) return true;
  // Unsuited-unspecified notation like "AK" is compatible with "AKs" or "AKo".
  if (left.length === 2 && right.length === 3 && left[0] !== left[1]) {
    return right.startsWith(left);
  }
  if (right.length === 2 && left.length === 3 && right[0] !== right[1]) {
    return left.startsWith(right);
  }
  return false;
}

function readFacingBetState(question) {
  const scenario = question?.scenario || {};
  const rawCandidates = [
    ['question.facingBet', question?.facingBet],
    ['scenario.facingBet', scenario.facingBet],
    ['question.toCall', question?.toCall],
    ['scenario.toCall', scenario.toCall],
    ['question.villainBet', question?.villainBet],
    ['scenario.villainBet', scenario.villainBet],
  ];
  const explicitValues = [];
  for (const [label, raw] of rawCandidates) {
    if (raw === undefined || raw === null || raw === '') continue;
    const numeric = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(numeric) || numeric < 0) {
      return { valid: false, issue: `${label} must be a non-negative finite number.`, facingBet: null };
    }
    explicitValues.push({ label, value: numeric });
  }
  const policyFacing = question?.solverPolicy?.node?.facingBetBb;
  const policyNumeric = typeof policyFacing === 'number' && Number.isFinite(policyFacing) && policyFacing >= 0
    ? policyFacing
    : null;

  // Detect positive vs zero contradictions among explicitly declared facing-bet fields.
  const hasExplicitPositive = explicitValues.some((entry) => entry.value > 0);
  const hasExplicitZero = explicitValues.some((entry) => entry.value === 0);
  if (hasExplicitPositive && hasExplicitZero) {
    return {
      valid: false,
      issue: 'Facing bet fields contradict each other (both zero and positive values declared).',
      facingBet: null,
    };
  }
  if (explicitValues.length > 0) {
    return { valid: true, issue: null, facingBet: explicitValues[0].value, explicit: true };
  }
  if (policyNumeric !== null) {
    return { valid: true, issue: null, facingBet: policyNumeric, explicit: false };
  }
  return { valid: true, issue: null, facingBet: null, explicit: false };
}

export function positionLabel(value) {
  const raw = cleanSpaces(value);
  return POSITION_LABELS[raw.toUpperCase()] || raw || 'Opponent';
}

export function normalizeScenarioLanguage(value) {
  let text = cleanSpaces(value);
  if (!text) return text;

  text = text
    .replace(/\byour in\b/gi, "you're in")
    .replace(/\bYou opened from\s+([A-Za-z0-9+ -]+?)\s+with\b/gi, 'You raised first in from $1 with')
    .replace(/\bYou opened from\s+([A-Za-z0-9+ -]+?)\s+and face\b/gi, 'You raised from $1 and now face')
    .replace(/\b([A-Za-z0-9+ -]+?)\s+opens and\s+([A-Za-z0-9+ -]+?)\s+calls\b/gi,
      'Action folds to $1, who raises; $2 calls')
    .replace(/\b(?:The\s+)?(Button|BTN|Small Blind|SB|Big Blind|BB|Cutoff|CO|Hijack|HJ|Under The Gun|UTG|Middle Position|MP)\s+opens\b/gi,
      (_, seat) => `Action folds to the ${positionLabel(seat)}, who raises`)
    .replace(/\bCall or fold\?/gi, 'What is your best action?')
    .replace(/\bCheck or raise\?/gi, 'What is your best action?')
    .replace(/\bSqueeze or fold\?/gi, 'What is your best action?')
    .replace(/\bWhat do you do\?/gi, 'What is your best action?')
    .replace(/\bYour action\?/gi, 'What is your best action?')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/([.!?])(?=[A-Z])/g, '$1 ');

  return text;
}

function normalizeScenarioContext(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return normalizeScenarioLanguage(value || '');
  }
  // Solver questions carry structured, signed decision context. Converting
  // that object to "[object Object]" silently erased pot type and action-line
  // metadata before Custom Training performed its exact-filter check.
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
    key,
    typeof entry === 'string' ? normalizeScenarioLanguage(entry) : entry,
  ]));
}

function cleanOptionText(value) {
  return cleanSpaces(value)
    .replace(/^[✓✔✕✗]\s*/u, '')
    .replace(/^correct\s*[-:—]\s*/i, '')
    .replace(/\s*\((?:correct|best|optimal|recommended|gto)\)\s*$/i, '')
    .trim();
}

function normalizeOption(option, index) {
  const object = option && typeof option === 'object' ? option : { text: option };
  const text = cleanOptionText(object.text || object.label || object.action || '');
  const safeOption = { ...object };
  delete safeOption.isCorrect;
  delete safeOption.correct;
  delete safeOption.isBest;
  delete safeOption.isOptimal;
  delete safeOption.recommended;
  return {
    ...safeOption,
    id: cleanSpaces(object.id || `option_${index + 1}`),
    text,
  };
}

function inferCorrectAnswer(question, rawOptions) {
  const explicit = cleanSpaces(question?.correctAnswer || question?.correctAnswerId);
  if (explicit) {
    const byId = rawOptions.find((option, index) => cleanSpaces(
      option && typeof option === 'object' ? option.id || `option_${index + 1}` : `option_${index + 1}`
    ) === explicit);
    if (byId) return explicit;
    const byTextIndex = rawOptions.findIndex((option) => cleanOptionText(
      option && typeof option === 'object' ? option.text || option.label || option.action : option
    ).toLowerCase() === cleanOptionText(explicit).toLowerCase());
    if (byTextIndex >= 0) {
      const matched = rawOptions[byTextIndex];
      return cleanSpaces(matched && typeof matched === 'object' ? matched.id || `option_${byTextIndex + 1}` : `option_${byTextIndex + 1}`);
    }
  }
  const markedIndex = rawOptions.findIndex((option) => option && typeof option === 'object'
    && (option.isCorrect === true || option.correct === true || option.isBest === true || option.isOptimal === true));
  if (markedIndex < 0) return explicit;
  const marked = rawOptions[markedIndex];
  return cleanSpaces(marked.id || `option_${markedIndex + 1}`);
}

function optionSignature(option) {
  return cleanOptionText(option?.text)
    .toLowerCase()
    .replace(/all[- ]?in/g, 'allin')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();
}

function optionFamily(option) {
  const id = cleanSpaces(option?.id).toLowerCase();
  const label = cleanSpaces(option?.text).toLowerCase();
  if (/\byes\b/.test(label) || id === 'yes') return 'yes';
  if (/\bno\b/.test(label) || id === 'no') return 'no';
  if (/\bfold\b/.test(label) || label === 'f' || id === 'fold') return 'fold';
  if (/\b(?:push|shove|jam|all[- ]?in|allin)\b/.test(label) || /^(?:push|shove|jam|allin)$/.test(id)) return 'allin';
  if (/\bcheck\b/.test(label) || label === 'x' || id === 'check') return 'check';
  if (/\bcall\b/.test(label) || label === 'c' || id === 'call') return 'call';
  if (/\b(?:raise|squeeze)\b|\b[2-9][- ]?bet\b/.test(label) || /^(?:raise|squeeze|[2-9]bet)$/.test(id)) return 'raise';
  if (/\b(?:bet|overbet)\b/.test(label) || /^(?:bet|overbet)$/.test(id)) return 'bet';
  return optionSignature(option);
}

function scenarioText(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return cleanSpaces(value);
  return cleanSpaces(Object.values(value).filter((entry) => typeof entry === 'string').join(' '));
}

function questionContext(question) {
  return cleanSpaces([
    question?.question,
    question?.text,
    question?.scenario?.action,
    scenarioText(question?.scenario?.context),
    question?.scenario?.description,
  ].filter(Boolean).join(' ')).toLowerCase();
}

function questionStreet(question) {
  return cleanSpaces(question?.scenario?.street || question?.street).toLowerCase();
}

function normalizePostflopActionState(question) {
  const scenario = question?.scenario;
  if (
    !scenario
    || typeof scenario !== 'object'
    || scenario.isPsychology === true
    || scenario.isConceptQuestion === true
  ) return scenario;

  const street = questionStreet(question);
  if (!street || street === 'preflop') return scenario;

  const heroPosition = cleanSpaces(scenario.heroPosition);
  const villainPosition = cleanSpaces(scenario.villainPosition);
  const heroActsFirst = heroActsFirstPostflop(heroPosition, villainPosition);
  const villainChecks = /\b(?:villain|opponent) checks(?: to you)?\b|\bchecks to you\b/i;

  const normalizeText = (value) => {
    const text = normalizeScenarioLanguage(value || '');
    if (!villainChecks.test(text)) return text;
    if (heroActsFirst) {
      return text.replace(villainChecks, 'You are first to act');
    }
    return text.replace(villainChecks, `${positionLabel(villainPosition)} checks to you`);
  };
  const normalizeField = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return normalizeText(value);
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
      key,
      typeof entry === 'string' ? normalizeText(entry) : entry,
    ]));
  };

  return {
    ...scenario,
    action: normalizeField(scenario.action),
    context: normalizeField(scenario.context),
    description: normalizeField(scenario.description),
  };
}

function decisionNode(question) {
  if (
    question?.scenario?.isPsychology === true
    || question?.scenario?.isConceptQuestion === true
  ) return null;
  const street = questionStreet(question);
  if (street === 'preflop') return null;

  const declared = cleanSpaces(
    question?.scenario?.nodeType || question?.scenario?.spotType
  ).toLowerCase().replace(/[\s-]+/g, '_');
  if (declared === 'hero_faces_all_in' || declared === 'facing_all_in') return 'faces-all-in';
  if (
    declared === 'hero_faces_bet'
    || declared === 'facing_bet'
    || declared === 'facing_wager'
    || declared === 'facing_raise'
  ) return 'faces-bet';
  if (
    declared === 'hero_bets_or_checks'
    || declared === 'checked_to_hero'
    || declared === 'first_to_act'
    || declared === 'check_or_bet'
  ) return 'check-or-bet';

  const policySemantics = cleanSpaces(question?.solverPolicy?.node?.semantics).toLowerCase();
  if (policySemantics === 'facing_wager') return 'faces-bet';
  if (policySemantics === 'check_or_bet') return 'check-or-bet';

  const facingState = readFacingBetState(question);
  if (facingState.valid && facingState.facingBet !== null) {
    return facingState.facingBet > 0 ? 'faces-bet' : 'check-or-bet';
  }

  const context = questionContext(question);
  if (/\bchecks? to you\b|\byou are first to act\b/.test(context)) return 'check-or-bet';
  if (
    /\b(?:opponent|villain|button|btn|small blind|sb|big blind|bb|cutoff|co|hijack|hj|under the gun|utg|middle position|mp)\s+(?:bets?|raises?|jams?|shoves?)\b/.test(context)
    || /\byou (?:face|are facing)\b.{0,48}\b(?:bet|raise|jam|shove|all[- ]?in)\b/.test(context)
  ) return 'faces-bet';
  return null;
}

function preflopResponseBetDepth(question) {
  if (questionStreet(question) !== 'preflop') return null;
  const context = questionContext(question);
  const aggressor = '(?:opponent|villain|button|btn|small blind|sb|big blind|bb|cutoff|co|hijack|hj|under the gun|utg|middle position|mp)';

  if (
    new RegExp(`\\b${aggressor}\\s+4[- ]?bets?\\b`).test(context)
    || /\b(?:face|facing|faces)\b.{0,48}\b4[- ]?bet\b/.test(context)
  ) return 5;
  if (
    new RegExp(`\\b${aggressor}\\s+3[- ]?bets?\\b`).test(context)
    || /\b(?:face|facing|faces)\b.{0,48}\b3[- ]?bet\b/.test(context)
  ) return 4;
  if (
    new RegExp(`\\b${aggressor}\\s+(?:opens?|raises?)\\b`).test(context)
    || /\baction folds to\b.{0,64}\bwho raises\b/.test(context)
    || /\b(?:face|facing|faces)\b.{0,48}\b(?:an?\s+)?(?:open|raise)\b/.test(context)
  ) return 3;
  return null;
}

function responseRaiseText(depth, allIn = false) {
  if (allIn) return `${depth}-Bet All-In`;
  const size = depth === 3 ? 9 : depth === 4 ? 22 : 45;
  return `${depth}-Bet To ${size} BB`;
}

function declaredEffectiveStack(question) {
  const value = Number(
    question?.scenario?.stackDepth
    ?? question?.scenario?.effectiveStack
    ?? question?.scenario?.heroStack
    ?? question?.stackDepth,
  );
  return Number.isFinite(value) && value > 0 ? value : null;
}

function raiseToBb(option) {
  if (optionFamily(option) !== 'raise') return null;
  const labelMatch = cleanSpaces(option?.text).match(
    /\b(?:raise|[2-9][- ]?bet|squeeze)\s+to\s+(\d+(?:\.\d+)?)\s*bb\b/i,
  );
  if (labelMatch) return Number(labelMatch[1]);
  const idMatch = cleanSpaces(option?.id).toLowerCase().match(/^r(\d+(?:\.\d+)?)$/);
  return idMatch ? Number(idMatch[1]) : null;
}

function optionFitsEffectiveStack(question, option) {
  const stack = declaredEffectiveStack(question);
  const raiseTo = raiseToBb(option);
  if (!stack || !Number.isFinite(raiseTo)) return true;
  // At or beyond the effective stack this is an all-in, not a distinct
  // non-all-in raise. Serving both labels would duplicate one legal action.
  return raiseTo < stack;
}

function hasExactSolverAuthority(question) {
  return question?.dataQuality === 'SOLVER_EXACT'
    || question?.solverProvenance?.verified === true;
}

function normalizePreflopResponseOptions(question, options) {
  if (question?.scenario?.isConceptQuestion === true) return options;
  const depth = preflopResponseBetDepth(question);
  if (!depth) return options;
  return options.map((option) => {
    const family = optionFamily(option);
    if (family !== 'raise' && family !== 'allin') return option;
    return {
      ...option,
      text: responseRaiseText(depth, family === 'allin'),
    };
  });
}

function optionLegalForNode(option, node, decisionType = null) {
  const family = optionFamily(option);
  if (node === 'check-or-bet') {
    return family === 'check' || family === 'bet' || family === 'allin';
  }
  if (node === 'faces-all-in') {
    if (decisionType === 'yes-no') return family === 'yes' || family === 'no';
    return family === 'fold' || family === 'call';
  }
  if (node === 'faces-bet') {
    if (decisionType === 'yes-no') return family === 'yes' || family === 'no';
    return family === 'fold' || family === 'call' || family === 'raise' || family === 'allin';
  }
  return true;
}

function sizingVocabulary(option) {
  const id = cleanSpaces(option?.id).toLowerCase();
  const text = cleanSpaces(option?.text).toLowerCase();
  if (/^grouped_(?:small|medium|large|overbet)$/.test(id)) return 'band';
  if (/^(?:small|medium|large)\s+(?:bet|raise)\b/.test(text)) return 'band';
  if (/^(?:bet|raise(?:\s+to)?|overbet)\s+\d+(?:\.\d+)?%\s*(?:pot)?$/.test(text)) return 'exact';
  if (/^overbet\b/.test(text)) return 'band';
  return null;
}

function hasGenericAggressiveOverlap(options) {
  const genericFamilies = new Set(
    options
      .filter((option) => sizingVocabulary(option) === null)
      .filter((option) => /^(?:bet|raise)$/i.test(cleanSpaces(option?.text)))
      .map(optionFamily),
  );
  return options.some((option) => {
    const vocabulary = sizingVocabulary(option);
    return vocabulary && genericFamilies.has(optionFamily(option));
  });
}

/**
 * A provenance-sealed exact solver node owns its action tree. When the served
 * choices are exactly that node's complete legal action set (two or three
 * actions in a Pio tree that offers no more), the node is the answer set:
 * padding it with an action the solver never evaluated would put an invented
 * zero-frequency choice beside solved ones. Anything short of the complete
 * set, or any choice the policy does not contain, is not a solver node.
 */
function isCompleteExactSolverNode(question, options) {
  const policy = question?.solverPolicy;
  if (question?.dataQuality !== 'SOLVER_EXACT'
    || policy?.kind !== 'exact'
    || policy?.qualitySeal !== 'SOLVER_EXACT'
    || policy?.fallbackReason !== null
    || policy?.validDomain?.completeKey !== true
    || !Array.isArray(policy?.actions)) return false;
  const policyIds = policy.actions
    .filter((action) => action?.legal === true)
    .map((action) => cleanSpaces(action?.id).toLowerCase())
    .sort();
  const optionIds = options.map((option) => cleanSpaces(option?.id).toLowerCase()).sort();
  return optionIds.length >= 2
    && optionIds.length <= 4
    && policyIds.length === policy.actions.length
    && JSON.stringify(optionIds) === JSON.stringify(policyIds);
}

export function getDecisionType(question) {
  const options = (question?.options || []).map(normalizeOption);
  if (options.length !== 2) {
    return options.length === 3 && isCompleteExactSolverNode(question, options)
      ? 'solver-node'
      : 'four-choice';
  }
  const families = new Set(options.map(optionFamily));
  const questionText = cleanSpaces(question?.question || question?.text).toLowerCase();

  if (families.has('yes') && families.has('no')) return 'yes-no';
  if (
    families.has('fold') &&
    families.has('allin') &&
    /push\s*(?:or|\/)\s*fold|fold\s*(?:or|\/)\s*push/.test(questionText)
  ) return 'push-fold';
  if (isCompleteExactSolverNode(question, options)) return 'solver-node';
  return 'four-choice';
}

function existingActionSet(options) {
  return new Set(options.map(optionFamily));
}

function suggestedOptions(question, options) {
  const scenario = question?.scenario || {};
  const street = cleanSpaces(scenario.street || question?.street).toLowerCase();
  const spot = cleanSpaces(
    scenario.spotType || scenario.nodeType || scenario.action || scenarioText(scenario.context),
  ).toLowerCase();
  const prompt = cleanSpaces(question?.question || question?.text).toLowerCase();
  const families = existingActionSet(options);
  const isPreflop = street === 'preflop' || options.length === 0 && !scenario.board;
  const facesBet = families.has('fold') && (families.has('call') || /faces|bets|raises|3-bet|4-bet/.test(`${spot} ${prompt}`));

  if (scenario.isPsychology === true || scenario.isConceptQuestion === true) return [];

  // The middle difficulty tier teaches sizing bands. If a sparse grouped
  // node has only three choices, fill it with another non-overlapping band.
  // Falling through to the exact-size candidates below produced ambiguous
  // live choices such as “Bet 33% Pot” beside “Small Bet”. Both describe the
  // same action, so the answer list itself hinted at (and obscured) grading.
  const usesSizingBands = options.some((option) => sizingVocabulary(option) === 'band');
  if (usesSizingBands) {
    const usesRaise = options.some((option) => /\braise\b/i.test(option?.text || ''));
    const verb = usesRaise ? 'Raise' : 'Bet';
    return [
      { id: 'grouped_small', text: `Small ${verb} · Up To 40% Pot` },
      { id: 'grouped_medium', text: `Medium ${verb} · 41–80% Pot` },
      { id: 'grouped_large', text: `Large ${verb} · 81–100% Pot` },
      { id: 'grouped_overbet', text: usesRaise ? 'Over-Pot Raise · More Than 100% Pot' : 'Overbet · More Than 100% Pot' },
    ];
  }

  if (isPreflop) {
    const responseDepth = preflopResponseBetDepth(question);
    if (responseDepth === 5) {
      return [
        { id: 'f', text: 'Fold' },
        { id: 'c', text: 'Call' },
        { id: 'r45', text: responseRaiseText(5) },
        { id: 'allin', text: responseRaiseText(5, true) },
      ];
    }
    if (responseDepth === 4) {
      return [
        { id: 'f', text: 'Fold' },
        { id: 'c', text: 'Call' },
        { id: 'r22', text: responseRaiseText(4) },
        { id: 'allin', text: responseRaiseText(4, true) },
      ];
    }
    if (/squeeze/.test(`${spot} ${prompt}`)) {
      return [
        { id: 'f', text: 'Fold' },
        { id: 'c', text: 'Call' },
        { id: 'r12', text: 'Squeeze To 12 BB' },
        { id: 'allin', text: 'Squeeze All-In' },
      ];
    }
    if (facesBet || responseDepth === 3 || /defen|facing/.test(`${spot} ${prompt}`)) {
      return [
        { id: 'f', text: 'Fold' },
        { id: 'c', text: 'Call' },
        { id: 'r9', text: '3-Bet To 9 BB' },
        { id: 'allin', text: '3-Bet All-In' },
      ];
    }
    return [
      { id: 'f', text: 'Fold' },
      { id: 'limp', text: 'Limp' },
      { id: 'r25', text: 'Raise To 2.5 BB' },
      { id: 'allin', text: 'Raise All-In' },
    ];
  }

  if (facesBet) {
    return [
      { id: 'f', text: 'Fold' },
      { id: 'call', text: 'Call' },
      { id: 'r250', text: 'Raise To 2.5x' },
      { id: 'allin', text: 'Raise All-In' },
    ];
  }

  if (families.has('check') || families.has('bet') || /first to act|checks to you/.test(`${spot} ${prompt}`)) {
    return [
      { id: 'x', text: 'Check' },
      { id: 'b33', text: 'Bet 33% Pot' },
      { id: 'b67', text: 'Bet 67% Pot' },
      { id: 'b125', text: 'Bet 125% Pot' },
    ];
  }

  return [
    { id: 'fold', text: 'Fold' },
    { id: 'call', text: 'Call' },
    { id: 'raise', text: 'Raise' },
    { id: 'allin', text: 'All-In' },
  ];
}

function chooseFour(options, correctAnswer) {
  if (options.length <= 4) return options;
  const ranked = [...options].sort((a, b) => {
    const aCorrect = a.id === correctAnswer ? 1 : 0;
    const bCorrect = b.id === correctAnswer ? 1 : 0;
    if (aCorrect !== bCorrect) return bCorrect - aCorrect;
    return (Number(b.frequency) || 0) - (Number(a.frequency) || 0);
  }).slice(0, 4);
  const selected = new Set(ranked.map((option) => option.id));
  return options.filter((option) => selected.has(option.id));
}

function validateQuestionCardsAndConsistency(question, issues, { requireCards = false } = {}) {
  const scenario = isPlainObject(question?.scenario) ? question.scenario : {};
  const isNonHandQuestion = scenario.isPsychology === true || scenario.isConceptQuestion === true;

  const topStreet = question?.street !== undefined && question?.street !== null
    ? cleanSpaces(question.street).toLowerCase()
    : '';
  const scenarioStreet = scenario.street !== undefined && scenario.street !== null
    ? cleanSpaces(scenario.street).toLowerCase()
    : '';
  if (topStreet && scenarioStreet && topStreet !== scenarioStreet) {
    issues.push(`Top-level street "${topStreet}" contradicts scenario.street "${scenarioStreet}".`);
  }
  const street = scenarioStreet || topStreet;
  if (street && !isNonHandQuestion && !Object.prototype.hasOwnProperty.call(BOARD_CARDS_BY_STREET, street)) {
    issues.push(`Declared street "${street}" is not a valid poker street.`);
  }

  const expectedHolding = expectedHoldingCount(question);
  const heroCardSources = [];
  const heroHandSources = [];

  if (question.heroCards !== undefined) {
    const parsed = parseCardArrayField(question.heroCards);
    if (!parsed.ok) {
      issues.push('heroCards contains invalid card codes.');
    } else if (!isNonHandQuestion && parsed.cards.length !== expectedHolding) {
      issues.push(`heroCards must contain ${expectedHolding} valid cards; received ${parsed.cards.length}.`);
    } else if (parsed.cards.length > 0) {
      heroCardSources.push({ label: 'heroCards', cards: parsed.cards });
    }
  }
  if (scenario.heroCards !== undefined) {
    const parsed = parseCardArrayField(scenario.heroCards);
    if (!parsed.ok) {
      issues.push('scenario.heroCards contains invalid card codes.');
    } else if (!isNonHandQuestion && parsed.cards.length !== expectedHolding) {
      issues.push(`scenario.heroCards must contain ${expectedHolding} valid cards; received ${parsed.cards.length}.`);
    } else if (parsed.cards.length > 0) {
      heroCardSources.push({ label: 'scenario.heroCards', cards: parsed.cards });
    }
  }

  for (const [label, raw] of [['heroHand', question.heroHand], ['scenario.heroHand', scenario.heroHand]]) {
    if (raw === undefined || raw === null || (typeof raw === 'string' && !raw.trim())) continue;
    const parsed = parseHeroHandField(raw);
    if (!parsed.ok) {
      issues.push(`${label} "${String(raw)}" is not a valid poker hand.`);
      continue;
    }
    heroHandSources.push({ label, ...parsed });
    if (parsed.kind === 'cards') {
      heroCardSources.push({ label, cards: parsed.cards });
    }
  }

  // Check duplicates within hero cards and contradictions across hero card / heroHand sources.
  for (const source of heroCardSources) {
    const lowerCards = source.cards.map((card) => card.toLowerCase());
    if (new Set(lowerCards).size !== lowerCards.length) {
      issues.push(`${source.label} contains duplicate cards.`);
    }
  }
  if (heroCardSources.length > 1) {
    const base = heroCardSources[0];
    const baseKey = canonicalHoldingKey(base.cards);
    for (const other of heroCardSources.slice(1)) {
      if (canonicalHoldingKey(other.cards) !== baseKey) {
        issues.push(`${base.label} contradicts ${other.label}.`);
      }
    }
  }
  if (heroHandSources.length > 1) {
    const [first, second] = heroHandSources;
    if (first.kind === 'cards' && second.kind === 'cards') {
      if (canonicalHoldingKey(first.cards) !== canonicalHoldingKey(second.cards)) {
        issues.push(`${first.label} contradicts ${second.label}.`);
      }
    } else if (!handNotationsCompatible(first.notation, second.notation)) {
      issues.push(`${first.label} "${first.notation}" contradicts ${second.label} "${second.notation}".`);
    }
  }
  if (heroCardSources.length > 0 && heroHandSources.length > 0) {
    const primaryCards = heroCardSources[0].cards;
    const primaryNotation = cardsToHandNotation(primaryCards);
    if (primaryNotation) {
      for (const handSource of heroHandSources) {
        if (handSource.kind === 'notation' && !handNotationsCompatible(primaryNotation, handSource.notation)) {
          issues.push(`${heroCardSources[0].label} (${primaryNotation}) contradicts ${handSource.label} (${handSource.notation}).`);
        }
      }
    }
  }

  // Validate board fields (arrays and strings) and check street board length + cross-field contradictions.
  const boardSources = [];
  for (const [label, raw] of [
    ['boardCards', question.boardCards],
    ['scenario.boardCards', scenario.boardCards],
  ]) {
    if (raw === undefined) continue;
    const parsed = parseCardArrayField(raw);
    if (!parsed.ok) {
      issues.push(`${label} contains invalid card codes.`);
    } else {
      boardSources.push({ label, cards: parsed.cards });
    }
  }
  for (const [label, raw] of [
    ['board', question.board],
    ['scenario.board', scenario.board],
  ]) {
    if (raw === undefined || raw === null) continue;
    const parsed = Array.isArray(raw) ? parseCardArrayField(raw) : parseCardSequenceString(raw);
    if (!parsed.ok) {
      issues.push(`${label} contains invalid card codes.`);
    } else {
      boardSources.push({ label, cards: parsed.cards });
    }
  }

  const expectedBoardCount = Object.prototype.hasOwnProperty.call(BOARD_CARDS_BY_STREET, street)
    ? BOARD_CARDS_BY_STREET[street]
    : null;

  for (const source of boardSources) {
    const lowerCards = source.cards.map((card) => card.toLowerCase());
    if (new Set(lowerCards).size !== lowerCards.length) {
      issues.push(`${source.label} contains duplicate cards.`);
    }
    if (!isNonHandQuestion) {
      if (expectedBoardCount !== null && source.cards.length !== expectedBoardCount) {
        issues.push(`${source.label} has ${source.cards.length} cards, but street "${street}" requires ${expectedBoardCount}.`);
      } else if (expectedBoardCount === null && ![0, 3, 4, 5].includes(source.cards.length)) {
        issues.push(`${source.label} has an impossible board length (${source.cards.length}).`);
      }
    }
  }
  if (boardSources.length > 1) {
    const base = boardSources[0];
    const baseKey = canonicalBoardKey(base.cards);
    for (const other of boardSources.slice(1)) {
      if (canonicalBoardKey(other.cards) !== baseKey) {
        issues.push(`${base.label} contradicts ${other.label}.`);
      }
    }
  }

  // Hero vs board duplicate card collision check (case-insensitive).
  if (heroCardSources.length > 0 && boardSources.length > 0) {
    const heroSet = new Set(heroCardSources[0].cards.map((card) => card.toLowerCase()));
    const collisions = boardSources[0].cards.filter((card) => heroSet.has(card.toLowerCase()));
    if (collisions.length > 0) {
      issues.push(`Hero hole cards collide with board cards: ${collisions.join(', ')}.`);
    }
  }

  if (requireCards && !isNonHandQuestion) {
    if (expectedBoardCount === null) {
      issues.push('A valid poker street (preflop, flop, turn, or river) is required before public serve.');
    }
    if (heroCardSources.length === 0 && heroHandSources.length === 0) {
      issues.push('Hero hole cards are required before public serve.');
    }
    if (expectedBoardCount !== null && expectedBoardCount > 0 && boardSources.length === 0) {
      issues.push(`Board cards (${expectedBoardCount}) are required for street "${street}" before public serve.`);
    }
  }
}

function readFrequencyValue(map, optionId) {
  if (!isPlainObject(map)) return { present: false, value: 0 };
  if (Object.prototype.hasOwnProperty.call(map, optionId)) {
    return { present: true, value: map[optionId] };
  }
  const lower = String(optionId).toLowerCase();
  const matchedKey = Object.keys(map).find((key) => String(key).toLowerCase() === lower);
  if (matchedKey !== undefined) {
    return { present: true, value: map[matchedKey] };
  }
  return { present: false, value: 0 };
}

function validateFrequenciesAndEv(question, options, issues) {
  const isTruncatedGrouped = Boolean(question?._difficultyApplied)
    && Array.isArray(question?._originalOptions)
    && question._originalOptions.length > options.length
    && isPlainObject(question?._originalFrequencies);

  // Validate option-level frequency annotations when present.
  for (const option of options) {
    if (option.frequency === undefined || option.frequency === null) continue;
    const freq = typeof option.frequency === 'number' ? option.frequency : Number(option.frequency);
    if (!Number.isFinite(freq) || freq < 0 || freq > 100) {
      issues.push(`Option "${option.id}" has an invalid frequency (${String(option.frequency)}).`);
    }
  }

  // Validate gtoFrequencies (percent scale [0, 100]) when present.
  if (question.gtoFrequencies !== undefined && question.gtoFrequencies !== null) {
    if (!isPlainObject(question.gtoFrequencies)) {
      issues.push('gtoFrequencies must be a plain object.');
    } else {
      const entries = Object.entries(question.gtoFrequencies);
      if (entries.length > 0) {
        let hasInvalidValue = false;
        for (const [key, rawVal] of entries) {
          const numeric = typeof rawVal === 'number' ? rawVal : Number(rawVal);
          if (rawVal === null || rawVal === '' || !Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
            issues.push(`gtoFrequencies["${key}"] is non-finite or out of [0, 100] range.`);
            hasInvalidValue = true;
          }
        }
        if (!hasInvalidValue && options.length > 0) {
          const servedEntries = options.map((option) => {
            const found = readFrequencyValue(question.gtoFrequencies, option.id);
            const numeric = found.present ? Number(found.value) : 0;
            return { id: option.id, frequency: numeric };
          });
          const servedSum = servedEntries.reduce((total, entry) => total + entry.frequency, 0);

          if (isTruncatedGrouped) {
            const origValues = Object.values(question._originalFrequencies).map(Number);
            const origValid = origValues.every((value) => Number.isFinite(value) && value >= 0 && value <= 100);
            const origSum = origValid ? origValues.reduce((a, b) => a + b, 0) : NaN;
            if (!origValid || !Number.isFinite(origSum) || Math.abs(origSum - 100) > 2) {
              issues.push('Original gtoFrequencies before grouping do not sum to 100.');
            }
            if (!(servedSum > 0) || servedSum > 102) {
              issues.push(`Grouped gtoFrequencies sum (${servedSum.toFixed(2)}) is out of valid bounds.`);
            }
          } else if (Math.abs(servedSum - 100) > 2) {
            issues.push(`gtoFrequencies sum to ${servedSum.toFixed(2)}, which drifts too far from 100.`);
          }

          // Deterministic argmax check: highest frequency wins; exact ties break by lowercased id ascending.
          if (servedSum > 0 && question.correctAnswer) {
            const argmax = servedEntries.reduce((best, entry) => {
              if (!best) return entry;
              if (entry.frequency > best.frequency + 1e-9) return entry;
              if (
                Math.abs(entry.frequency - best.frequency) <= 1e-9
                && compareActionId(entry.id, best.id) < 0
              ) return entry;
              return best;
            }, null);
            if (argmax && compareActionId(question.correctAnswer, argmax.id) !== 0) {
              issues.push(
                `correctAnswer "${question.correctAnswer}" disagrees with gtoFrequencies argmax "${argmax.id}" (${argmax.frequency}%).`,
              );
            }
          }
        }
      } else if (hasExactSolverAuthority(question)) {
        issues.push('Solver-exact question has an empty gtoFrequencies distribution.');
      }
    }
  }

  // Validate unit-scale frequencies map [0, 1] when present.
  const hasGtoFrequencies = isPlainObject(question.gtoFrequencies)
    && Object.keys(question.gtoFrequencies).length > 0;
  if (question.frequencies !== undefined && question.frequencies !== null) {
    if (!isPlainObject(question.frequencies)) {
      issues.push('frequencies must be a plain object.');
    } else {
      const entries = Object.entries(question.frequencies);
      if (entries.length > 0) {
        let allValid = true;
        let sum = 0;
        for (const [key, rawVal] of entries) {
          const numeric = typeof rawVal === 'number' ? rawVal : Number(rawVal);
          if (rawVal === null || rawVal === '' || !Number.isFinite(numeric) || numeric < 0 || numeric > 1) {
            issues.push(`frequencies["${key}"] is non-finite or out of [0, 1] range.`);
            allValid = false;
          } else {
            sum += numeric;
          }
        }
        // When gtoFrequencies is already present (e.g. after difficulty grouping
        // remaps gtoFrequencies without rewriting the legacy frequencies map),
        // gtoFrequencies owns the sum check; still require every value in [0, 1].
        if (allValid && !hasGtoFrequencies && !isTruncatedGrouped && Math.abs(sum - 1) > 0.02) {
          issues.push(`frequencies sum to ${sum.toFixed(4)}, which drifts too far from 1.0.`);
        }
      }
    }
  }

  // Validate EV maps and EV-loss values when present.
  for (const [label, evMap] of [
    ['actionEVs', question.actionEVs],
    ['evData.actionEVs', question?.evData?.actionEVs],
  ]) {
    if (evMap === undefined || evMap === null) continue;
    if (!isPlainObject(evMap)) {
      issues.push(`${label} must be a plain object.`);
      continue;
    }
    for (const [key, rawVal] of Object.entries(evMap)) {
      if (rawVal === null || rawVal === undefined) continue;
      if (typeof rawVal === 'boolean' || (typeof rawVal === 'string' && rawVal.trim() === '')) {
        issues.push(`${label}["${key}"] is not a finite number.`);
        continue;
      }
      const numeric = typeof rawVal === 'number' ? rawVal : Number(rawVal);
      if (!Number.isFinite(numeric)) {
        issues.push(`${label}["${key}"] is not a finite number.`);
      }
    }
  }
  for (const [label, rawLoss] of [
    ['evLoss', question.evLoss],
    ['evData.evLoss', question?.evData?.evLoss],
  ]) {
    if (rawLoss === undefined || rawLoss === null) continue;
    if (typeof rawLoss === 'boolean' || (typeof rawLoss === 'string' && rawLoss.trim() === '')) {
      issues.push(`${label} must be a non-negative finite number.`);
      continue;
    }
    const numeric = typeof rawLoss === 'number' ? rawLoss : Number(rawLoss);
    if (!Number.isFinite(numeric) || numeric < 0) {
      issues.push(`${label} must be a non-negative finite number.`);
    }
  }
}

export function validateTrainingQuestion(question, { requireExplanation = false, requireCards = false } = {}) {
  const issues = [];
  if (!question || typeof question !== 'object' || Array.isArray(question)) {
    return { valid: false, issues: ['Question is missing.'] };
  }

  const rawPrompt = question.question !== undefined ? question.question : question.text;
  const prompt = typeof rawPrompt === 'string' ? cleanSpaces(rawPrompt) : '';
  const options = (Array.isArray(question.options) ? question.options : []).map(normalizeOption);
  const scenario = isPlainObject(question?.scenario) ? question.scenario : {};
  const decisionType = getDecisionType({ ...question, options });
  const expected = decisionType === 'four-choice'
    ? 4
    : decisionType === 'solver-node' ? options.length : 2;

  if (!prompt || prompt.length < 12 || CORRUPT_STRING_RE.test(prompt)) {
    issues.push('Question prompt is incomplete.');
  }

  const hasExplanationProp = Object.prototype.hasOwnProperty.call(question, 'explanation');
  if (requireExplanation || hasExplanationProp) {
    const explanation = typeof question.explanation === 'string' ? cleanSpaces(question.explanation) : '';
    if (!explanation || CORRUPT_STRING_RE.test(explanation)) {
      issues.push('Question explanation is missing or blank.');
    }
  }

  if (options.length !== expected) issues.push(`Expected ${expected} answer choices; received ${options.length}.`);
  if (!question.correctAnswer || !options.some((option) => option.id === question.correctAnswer)) {
    issues.push('Correct answer does not map to a served choice.');
  }

  const signatures = new Set();
  const optionIds = new Set();
  for (const option of options) {
    const signature = optionSignature(option);
    const idLower = cleanSpaces(option.id).toLowerCase();
    if (!signature || GENERIC_OPTION_RE.test(option.text)) issues.push(`Choice "${option.text || 'blank'}" is not meaningful.`);
    if (LEAK_MARKER_RE.test(option.text)) issues.push(`Choice "${option.text}" leaks grading information.`);
    if (signatures.has(signature)) issues.push(`Duplicate choice: "${option.text}".`);
    if (!idLower || optionIds.has(idLower)) issues.push(`Duplicate choice id: "${option.id}".`);
    signatures.add(signature);
    optionIds.add(idLower);
  }

  const hasSizingBand = options.some((option) => sizingVocabulary(option) === 'band');
  const hasExactSizing = options.some((option) => sizingVocabulary(option) === 'exact');
  if (hasSizingBand && hasExactSizing) {
    issues.push('Answer choices mix an exact size with an overlapping sizing band.');
  }
  if (hasGenericAggressiveOverlap(options)) {
    issues.push('Answer choices mix a generic aggressive action with a contained sizing choice.');
  }

  const street = questionStreet(question);
  const isNonHandQuestion = scenario.isPsychology === true || scenario.isConceptQuestion === true;
  const facingState = readFacingBetState(question);
  if (!facingState.valid) {
    issues.push(facingState.issue);
  }

  const node = decisionNode(question);
  const illegalOptions = node
    ? options.filter((option) => !optionLegalForNode(option, node, decisionType))
    : [];
  if (illegalOptions.length > 0) {
    issues.push(
      `${node === 'check-or-bet' ? 'A check-or-bet node' : 'Facing a bet'} includes illegal choices: ${illegalOptions.map((option) => `"${option.text}"`).join(', ')}.`
    );
  }

  // Enforce node vs facingBet consistency on postflop spots.
  if (!isNonHandQuestion && street && street !== 'preflop' && facingState.valid && facingState.facingBet !== null) {
    if (node === 'check-or-bet' && facingState.facingBet > 0) {
      issues.push('Check-or-bet node contradicts positive facingBet.');
    }
    if ((node === 'faces-bet' || node === 'faces-all-in') && facingState.facingBet === 0) {
      issues.push('Facing-bet node contradicts facingBet === 0.');
    }
  }

  // Enforce preflop facing-bet action legality (cannot check when facing a bet; cannot recommend fold when checking is free).
  if (!isNonHandQuestion && street === 'preflop' && decisionType !== 'yes-no') {
    const policySemantics = cleanSpaces(question?.solverPolicy?.node?.semantics).toLowerCase();
    const preflopFacingWager = (facingState.valid && facingState.facingBet !== null && facingState.facingBet > 0)
      || policySemantics === 'preflop_facing_wager'
      || preflopResponseBetDepth(question) !== null;
    if (preflopFacingWager) {
      const illegalChecks = options.filter((option) => optionFamily(option) === 'check');
      if (illegalChecks.length > 0) {
        issues.push(`Preflop facing a wager includes illegal check choice: ${illegalChecks.map((option) => `"${option.text}"`).join(', ')}.`);
      }
    }
    const freeCheckAvailable = facingState.valid
      && facingState.explicit === true
      && facingState.facingBet === 0
      && (options.some((option) => optionFamily(option) === 'check')
        || cleanSpaces(scenario.heroPosition).toUpperCase() === 'BB');
    if (freeCheckAvailable) {
      const correctOpt = options.find((option) => option.id === question.correctAnswer);
      if (correctOpt && optionFamily(correctOpt) === 'fold') {
        issues.push('Fold cannot be recommended when facingBet is 0 and checking is free.');
      }
    }
  }

  const overStackOptions = options.filter((option) => !optionFitsEffectiveStack(question, option));
  if (overStackOptions.length > 0) {
    issues.push(
      `Answer choices include a non-all-in raise at or beyond the effective stack: ${overStackOptions.map((option) => `"${option.text}"`).join(', ')}.`,
    );
  }

  const correctOption = options.find((option) => option.id === question.correctAnswer);
  if (correctOption?.contractDistractor === true) {
    issues.push('The correct answer was synthesized as a contract distractor.');
  }

  // Curated concept questions may discuss an earlier 3-bet/4-bet in prose
  // while asking about the underlying strategic principle. Their answer
  // choices are concepts, not executable betting actions, so applying the
  // action-depth label check would reject valid curriculum copy.
  const responseDepth = scenario.isConceptQuestion === true
    ? null
    : preflopResponseBetDepth(question);
  if (responseDepth) {
    const staleDepth = responseDepth - 1;
    if (options.some((option) => new RegExp(`\\b${staleDepth}[- ]?Bet\\b`, 'i').test(option.text))) {
      issues.push(`A response to a ${staleDepth}-bet must be labeled as a ${responseDepth}-bet.`);
    }
  }

  if (/\b(?:button|btn) opens\b/i.test(prompt)) issues.push('Prompt uses ambiguous “Button opens” wording.');
  if (/\byour in\b/i.test(prompt)) issues.push('Prompt uses “your” instead of “you’re.”');

  const heroPosition = cleanSpaces(scenario.heroPosition);
  const villainPosition = cleanSpaces(scenario.villainPosition);
  if (heroPosition && villainPosition && heroPosition.toUpperCase() === villainPosition.toUpperCase()) {
    issues.push('Hero and opponent cannot occupy the same position.');
  }
  if (
    street && street !== 'preflop'
    && heroActsFirstPostflop(heroPosition, villainPosition)
    && /\b(?:villain|opponent) checks\b|\bchecks to you\b/i.test(questionContext(question))
  ) {
    issues.push('Postflop action says the opponent checks before a hero who must act first.');
  }

  validateQuestionCardsAndConsistency(question, issues, { requireCards });
  validateFrequenciesAndEv(question, options, issues);

  return { valid: issues.length === 0, issues, decisionType, expectedOptions: expected };
}

export function validateQuestionBeforePublicServe(question) {
  return validateTrainingQuestion(question, {
    requireExplanation: true,
    requireCards: true,
  });
}

export function enforceTrainingQuestionContract(question) {
  if (!question || typeof question !== 'object') return question;

  const rawOptions = Array.isArray(question.options) ? question.options : [];
  const correctAnswer = inferCorrectAnswer(question, rawOptions);
  const stringOrEmpty = (value) => (typeof value === 'string' ? value : '');
  const rawPrompt = stringOrEmpty(question.question)
    || stringOrEmpty(question.text)
    || stringOrEmpty(question.prompt)
    || stringOrEmpty(question.situation)
    || stringOrEmpty(question.scenario?.question)
    || '';

  let normalized = {
    ...question,
    question: normalizeScenarioLanguage(rawPrompt),
    correctAnswer,
    scenario: question.scenario && typeof question.scenario === 'object'
      ? {
          ...question.scenario,
          action: normalizeScenarioLanguage(question.scenario.action || ''),
          context: normalizeScenarioContext(question.scenario.context),
          description: normalizeScenarioLanguage(question.scenario.description || ''),
        }
      : question.scenario,
  };

  normalized = {
    ...normalized,
    scenario: normalizePostflopActionState(normalized),
  };

  let options = rawOptions
    .map(normalizeOption)
    .filter((option) => option.text && !GENERIC_OPTION_RE.test(option.text));

  options = normalizePreflopResponseOptions(normalized, options);

  // Remove impossible distractors when the scenario declares a postflop
  // decision node. Never hide an impossible marked answer: leaving it in
  // place makes validation fail closed so the API rejects the corrupted row.
  const node = decisionNode(normalized);
  if (node) {
    const preDecisionType = getDecisionType({ ...normalized, options });
    options = options.filter((option) => (
      option.id === correctAnswer || optionLegalForNode(option, node, preDecisionType)
    ));
  }

  // Some runtime sources combine exact solver sizes with already-grouped
  // sizing bands. “Bet 33%” and “Small Bet” cannot coexist because both
  // describe the same action. Preserve the vocabulary containing the answer
  // key; for a passive answer, retain whichever vocabulary is represented by
  // more source choices. Four-choice padding then stays within that vocabulary.
  const exactSizingOptions = options.filter((option) => sizingVocabulary(option) === 'exact');
  const bandSizingOptions = options.filter((option) => sizingVocabulary(option) === 'band');
  if (exactSizingOptions.length > 0 && bandSizingOptions.length > 0) {
    const correctKind = sizingVocabulary(options.find((option) => option.id === correctAnswer));
    const preferredKind = correctKind
      || (bandSizingOptions.length > exactSizingOptions.length ? 'band' : 'exact');
    options = options.filter((option) => {
      const kind = sizingVocabulary(option);
      return !kind || kind === preferredKind;
    });
  }
  const seen = new Set();
  options = options.filter((option) => {
    const signature = optionSignature(option);
    if (!signature || seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });

  // Facing an all-in is legally Call/Fold, but the product contract reserves
  // two-button layouts for Yes/No and Push/Fold. Express the same decision as
  // an unambiguous Yes/No question instead of inventing illegal raise choices.
  const rawContext = questionContext(question);
  const actionFamilies = existingActionSet(options);
  if (
    options.length === 2 &&
    actionFamilies.has('call') &&
    actionFamilies.has('fold') &&
    /(?:shove|jam|all[- ]?in)/.test(rawContext)
  ) {
    options = options.map((option) => ({
      ...option,
      text: optionFamily(option) === 'call' ? 'Yes' : 'No',
    }));
    const hand = cleanSpaces(question.scenario?.heroHand || question.heroHand);
    const actionSource = cleanSpaces(
      normalized.scenario?.action
      || normalized.scenario?.description
      || normalized.question,
    );
    const actionLine = actionSource
      .replace(/\s*(?:what is your best action|should you call|call or fold)\?\s*$/i, '')
      .replace(/[.?!]+$/, '');
    const handAlreadyPresent = hand
      && actionLine.toLowerCase().includes(hand.toLowerCase());
    normalized.question = `${actionLine}. ${hand && !handAlreadyPresent ? `You hold ${hand}. ` : ''}Should you call?`;
  }

  const decisionType = getDecisionType({ ...normalized, options });
  if (decisionType === 'four-choice') {
    // A provenance-sealed solver node owns an exact action tree. Never invent
    // a zero-frequency fourth action or discard a fifth action while keeping a
    // SOLVER_EXACT label. Sparse/malformed exact exports remain invalid so the
    // delivery boundary rejects them and the solver pipeline must repair them.
    if (!hasExactSolverAuthority(normalized)) {
      for (const candidate of suggestedOptions(normalized, options)) {
        if (options.length >= 4) break;
        const option = normalizeOption(candidate, options.length);
        const signature = optionSignature(option);
        if (
          !signature
          || seen.has(signature)
          || options.some((item) => item.id === option.id)
          || !optionFitsEffectiveStack(normalized, option)
        ) continue;
        options.push({ ...option, contractDistractor: true });
        seen.add(signature);
      }
      options = chooseFour(options, correctAnswer);
    } else if (normalized._difficultyApplied && options.length > 4) {
      // Difficulty grouping is a deterministic aggregation of exact solver
      // actions, not authored padding. It may reduce an over-complete band set
      // to the four answer choices required by the product contract.
      options = chooseFour(options, correctAnswer);
    }
  } else if (decisionType !== 'solver-node') {
    options = options.slice(0, 2);
  }

  const allowedIds = new Set(options.map((option) => option.id));
  const filterKeyedData = (value, { preserveInvalidNumbers = false, requireNonNegative = false } = {}) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).filter(([key, entryVal]) => {
      if (allowedIds.has(key)) return true;
      if (!preserveInvalidNumbers) return false;
      const numeric = typeof entryVal === 'number' ? entryVal : Number(entryVal);
      if (entryVal === null || entryVal === '' || !Number.isFinite(numeric)) return true;
      if (requireNonNegative && numeric < 0) return true;
      return false;
    }));
  };

  normalized.options = options;
  normalized.correctAnswerText = options.find((option) => option.id === correctAnswer)?.text
    || normalized.correctAnswerText;
  normalized.gtoFrequencies = filterKeyedData(normalized.gtoFrequencies, {
    preserveInvalidNumbers: true,
    requireNonNegative: true,
  });
  normalized.frequencies = filterKeyedData(normalized.frequencies, {
    preserveInvalidNumbers: true,
    requireNonNegative: true,
  });
  normalized.actionEVs = filterKeyedData(normalized.actionEVs, {
    preserveInvalidNumbers: true,
  });
  if (normalized.evData?.actionEVs) {
    normalized.evData = {
      ...normalized.evData,
      actionEVs: filterKeyedData(normalized.evData.actionEVs, {
        preserveInvalidNumbers: true,
      }),
    };
  }

  const audit = validateTrainingQuestion(normalized);
  normalized.questionContract = {
    version: 1,
    decisionType: audit.decisionType,
    valid: audit.valid,
    issues: audit.issues,
  };
  return normalized;
}

export function isTrainingQuestionValid(question) {
  return validateTrainingQuestion(question).valid;
}
