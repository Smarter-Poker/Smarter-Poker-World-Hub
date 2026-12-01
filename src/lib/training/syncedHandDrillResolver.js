/**
 * Server-Authoritative Synced Hand -> Training Drill Resolver
 * ===========================================================
 * Resolves `syncedHandId` strictly from authenticated server storage
 * (`hand_history` and `training_tool_records` where `tool_id = 'synced-hand-history'`),
 * enforces participant-only access (`403 PARTICIPANT_ACCESS_DENIED`), refuses
 * missing (`404 HAND_NOT_FOUND`) or unsupported (`422 HAND_DRILL_UNSUPPORTED`)
 * hands, conceals opponent hole cards, and constructs a 10-hand drill whose
 * first hand is the exact server-stored hand evaluated by Horse Brain / PLO Brain.
 *
 * Client-supplied URL parameters (`syncedHeroCards`, `syncedBoard`, etc.) are
 * never read or trusted by this module.
 */

import { evaluateTrainingSpotWithHorseBrain, validateDealAndPotLimitBounds } from './horseBrainTrainingAdapter.js';
import { generateCuratedPokerConceptBatch } from './curatedPokerConcepts.js';
import { parseStakesToBlinds, convertBbToTableChips } from './clubArenaTableParity.js';
import { isPioV31CatalogGame } from './pioV31GameIds.mjs';
import { cacheQuestionFromRow } from './cacheTruthPersistence.mjs';

const SIMILAR_SOLVER_SPOT_COUNT = 10;

/**
 * Solved spots like the synced hand, from the drill game's own validated Pio
 * catalog at the drill's own level: same street first, then the same hero
 * seat, then the same opponent. Rows are read, never rewritten, and stay in
 * the game and level they belong to, so serving them changes no pool.
 */
async function similarCatalogSolverQuestions({ supabase, gameId, level, hand }) {
  if (!supabase || !isPioV31CatalogGame(gameId) || hand.variant !== 'nlh' || hand.street === 'preflop') return [];
  // A failed lookup leaves the drill to its concept companions; it never
  // fails the drill.
  let data;
  let error;
  try {
    ({ data, error } = await supabase
    .from('training_question_cache')
    .select('id, question_id, question_data, canonical_policy, source_classification, quality_status, policy_version, policy_checksum, engine_type')
    .eq('game_id', gameId)
    .eq('level', level)
    .eq('source_classification', 'SOLVER_EXACT')
    .eq('quality_status', 'active')
    .like('question_id', 'pio31:%')
    .limit(200));
  } catch {
    return [];
  }
  if (error || !Array.isArray(data)) return [];
  const score = (question) => {
    const scenario = question?.scenario || {};
    return (scenario.street === hand.street ? 4 : 0)
      + (String(scenario.heroPosition || '').toUpperCase() === hand.heroPosition ? 2 : 0)
      + (String(scenario.villainPosition || '').toUpperCase() === hand.villainPosition ? 1 : 0);
  };
  return data
    .map((row) => {
      const question = cacheQuestionFromRow(row);
      if (question && row?.question_id) question.id = String(row.question_id);
      return question;
    })
    .filter(Boolean)
    .map((question, index) => ({ question, index, score: score(question) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, SIMILAR_SOLVER_SPOT_COUNT)
    .map((entry) => entry.question);
}

let _defaultSolverPolicyService = null;
async function getDefaultSolverPolicyService() {
  if (!_defaultSolverPolicyService) {
    const { SolverPolicyService } = await import('../../services/SolverPolicyService.js');
    _defaultSolverPolicyService = new SolverPolicyService();
  }
  return _defaultSolverPolicyService;
}

const CARD_TOKEN_RE = /[2-9TJQKA][cdhs]/gi;
const VALID_POSITIONS = new Set(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB']);

function parseCardList(raw) {
  if (Array.isArray(raw)) {
    return raw
      .flatMap((item) => String(item || '').match(CARD_TOKEN_RE) || [])
      .map((c) => `${c[0].toUpperCase()}${c[1].toLowerCase()}`);
  }
  if (typeof raw === 'string') {
    return (raw.match(CARD_TOKEN_RE) || []).map((c) => `${c[0].toUpperCase()}${c[1].toLowerCase()}`);
  }
  return [];
}

function inferVariantFromHoleCards(heroCards = [], rawVariant = '') {
  const explicit = String(rawVariant || '').trim().toLowerCase();
  if (['plo8', 'omaha8', 'omaha_hi_lo', 'plo_hilo', 'plo-hi-lo', 'plo_hi_lo', 'flo8', 'o8'].includes(explicit)) return 'plo8';
  if (['plo6', 'omaha6', 'plo-6', '6-card-plo'].includes(explicit)) return 'plo6';
  if (['plo5', 'omaha5', 'plo-5', '5-card-plo'].includes(explicit)) return 'plo5';
  if (['plo4', 'plo', 'omaha', 'omaha4', 'plo-4', '4-card-plo', 'flo'].includes(explicit)) return 'plo4';
  if (['nlh', 'holdem', 'nlhe', 'flh'].includes(explicit)) return 'nlh';
  if (heroCards.length === 6) return 'plo6';
  if (heroCards.length === 5) return 'plo5';
  if (heroCards.length === 4) return 'plo4';
  return 'nlh';
}

function inferStreetFromBoard(boardCards = [], rawStreet = '') {
  if (boardCards.length === 0) return 'preflop';
  if (boardCards.length === 3) return 'flop';
  if (boardCards.length === 4) return 'turn';
  if (boardCards.length === 5) return 'river';
  const explicit = String(rawStreet || '').trim().toLowerCase();
  if (['preflop', 'flop', 'turn', 'river'].includes(explicit)) return explicit;
  return 'flop';
}

function normalizePosition(rawPos, fallback = 'BTN') {
  const upper = String(rawPos || '').trim().toUpperCase();
  if (VALID_POSITIONS.has(upper)) return upper;
  return fallback;
}

function verifyParticipant(record, userId) {
  if (!record || !userId) return false;
  const uid = String(userId).trim();
  if (record.user_id && String(record.user_id).trim() === uid) return true;
  if (record.owner_id && String(record.owner_id).trim() === uid) return true;
  if (Array.isArray(record.player_ids) && record.player_ids.map(String).includes(uid)) return true;
  if (Array.isArray(record.participant_ids) && record.participant_ids.map(String).includes(uid)) return true;
  if (Array.isArray(record.players)) {
    const matchedPlayer = record.players.some((p) => {
      const pid = String(p?.id || p?.userId || p?.playerId || p?.user_id || '').trim();
      return pid === uid;
    });
    if (matchedPlayer) return true;
  }
  const data = record.data && typeof record.data === 'object' ? record.data : {};
  if (data.userId && String(data.userId).trim() === uid) return true;
  if (Array.isArray(data.participantIds) && data.participantIds.map(String).includes(uid)) return true;
  if (Array.isArray(data.participants) && data.participants.map(String).includes(uid)) return true;
  return false;
}

export async function lookupServerSyncedHand({ supabase, userId, syncedHandId }) {
  const targetId = String(syncedHandId || '').trim();
  if (!targetId) {
    return { ok: false, status: 404, code: 'HAND_NOT_FOUND', error: 'Synced hand ID is required.' };
  }

  let matchedRecord = null;

  // 1. Check training_tool_records (synced-hand-history)
  try {
    const { data: toolRows } = await supabase
      .from('training_tool_records')
      .select('id, user_id, tool_id, record_type, record_key, data, created_at')
      .eq('tool_id', 'synced-hand-history')
      .order('created_at', { ascending: false })
      .limit(100);

    if (Array.isArray(toolRows)) {
      const candidates = toolRows.filter((row) => {
        const d = row?.data || {};
        return (
          String(row?.record_key || '') === targetId
          || String(row?.id || '') === targetId
          || String(d.id || '') === targetId
          || String(d.handId || '') === targetId
          || String(d.hand_number || '') === targetId
        );
      });
      matchedRecord = candidates.find((row) => verifyParticipant(row, userId)) || candidates[0] || null;
    }

    if (!matchedRecord) {
      const { data: directRows } = await supabase
        .from('training_tool_records')
        .select('id, user_id, tool_id, record_type, record_key, data, created_at')
        .eq('tool_id', 'synced-hand-history')
        .eq('record_key', targetId)
        .limit(5);
      if (Array.isArray(directRows) && directRows.length > 0) {
        matchedRecord = directRows.find((row) => verifyParticipant(row, userId)) || directRows[0];
      }
    }
  } catch (_err) {
    // Continue to hand_history fallback
  }

  // 2. Check hand_history table if not found in tool records
  if (!matchedRecord) {
    try {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId);
      const query = supabase
        .from('hand_history')
        .select('id, hand_number, game_variant, players, hole_cards, board, community_cards, button_seat, actions, summary, source, created_at')
        .limit(5);
      const { data: hhRows } = isUuid
        ? await query.eq('id', targetId)
        : await query.eq('hand_number', targetId);
      if (Array.isArray(hhRows) && hhRows.length > 0) {
        matchedRecord = hhRows[0];
      }
    } catch (_err) {
      // Ignore schema/table lookup error
    }
  }

  if (!matchedRecord) {
    return {
      ok: false,
      status: 404,
      code: 'HAND_NOT_FOUND',
      error: `Authenticated hand #${targetId} was not found in server hand history.`,
    };
  }

  if (!verifyParticipant(matchedRecord, userId)) {
    return {
      ok: false,
      status: 403,
      code: 'PARTICIPANT_ACCESS_DENIED',
      error: 'Participant-only access: you were not a participant in this hand.',
    };
  }

  const payload = matchedRecord.data && typeof matchedRecord.data === 'object'
    ? matchedRecord.data
    : matchedRecord;
  const handData = payload.hand_data && typeof payload.hand_data === 'object'
    ? payload.hand_data
    : {};
  const summary = payload.summary && typeof payload.summary === 'object'
    ? payload.summary
    : {};
  const uid = String(userId || '').trim();
  const heroFromPlayers = Array.isArray(payload.players)
    ? payload.players.find((p) => String(p?.id || p?.userId || p?.playerId || p?.user_id || '').trim() === uid)
    : null;

  const candidateHeroCardSources = [
    payload.hero_cards,
    payload.heroCards,
    handData.hero_cards,
    handData.heroCards,
    payload?.hole_cards?.[uid],
    handData?.hole_cards?.[uid],
    heroFromPlayers?.cards,
    heroFromPlayers?.holeCards,
    heroFromPlayers?.hole_cards,
  ];
  let heroCards = [];
  for (const src of candidateHeroCardSources) {
    const parsed = parseCardList(Array.isArray(src) ? src.filter(Boolean) : src);
    if (parsed.length > 0) {
      heroCards = parsed;
      break;
    }
  }
  const boardCards = parseCardList(
    payload.board
      || payload.boardCards
      || payload.community_cards
      || handData.board
      || handData.boardCards,
  );
  const variant = inferVariantFromHoleCards(
    heroCards,
    payload.variant || payload.game_variant || handData.variant,
  );
  const street = inferStreetFromBoard(boardCards, payload.street || handData.street);
  const heroPosition = normalizePosition(
    payload.hero_position
      || payload.heroPosition
      || handData.hero_position
      || handData.heroPosition
      || heroFromPlayers?.position,
    'BTN',
  );
  const villainPosition = heroPosition === 'BB' ? 'BTN' : 'BB';
  const rawStakesInput =
    payload.stakes
    || handData.stakes
    || summary.stakes
    || (payload.small_blind && payload.big_blind ? `${payload.small_blind}/${payload.big_blind}` : null)
    || (payload.smallBlind && payload.bigBlind ? `${payload.smallBlind}/${payload.bigBlind}` : null)
    || '1/2';
  const stakesInfo = parseStakesToBlinds(rawStakesInput);

  const explicitPotChips = Number(
    payload.pot_chips ?? payload.potChips ?? handData.pot_chips ?? handData.potChips ?? summary.potChips,
  );
  const rawPot = Number(
    payload.pot_size
      ?? payload.pot
      ?? handData.pot_size
      ?? handData.pot
      ?? summary.potTotal
      ?? summary.pot,
  );
  const potFromChips =
    Number.isFinite(explicitPotChips) && explicitPotChips > 0 && stakesInfo.bigBlind > 0
      ? Number((explicitPotChips / stakesInfo.bigBlind).toFixed(2))
      : null;
  const pot = potFromChips !== null
    ? potFromChips
    : Number.isFinite(rawPot) && rawPot > 0
      ? Number(rawPot.toFixed(1))
      : street === 'preflop'
        ? 4.5
        : street === 'flop'
          ? 6.5
          : street === 'turn'
            ? 14
            : 28;
  const explicitStackChips = Number(
    payload.stack_chips ?? payload.stackChips ?? payload.heroStackChips ?? handData.stack_chips ?? handData.stackChips,
  );
  const rawStack = Number(
    payload.stack_depth ?? payload.stackDepth ?? payload.effectiveStack ?? handData.stack_depth ?? 100,
  );
  const stackFromChips =
    Number.isFinite(explicitStackChips) && explicitStackChips > 0 && stakesInfo.bigBlind > 0
      ? Number((explicitStackChips / stakesInfo.bigBlind).toFixed(2))
      : null;
  const stackDepth = stackFromChips !== null
    ? stackFromChips
    : Number.isFinite(rawStack) && rawStack > 0
      ? Number(rawStack.toFixed(2))
      : 100;
  const explicitToCallChips = Number(
    payload.to_call_chips ?? payload.toCallChips ?? handData.to_call_chips ?? handData.toCallChips,
  );
  const rawToCall = Number(payload.to_call ?? payload.toCall ?? handData.toCall ?? 0);
  const toCall =
    Number.isFinite(explicitToCallChips) && explicitToCallChips >= 0 && stakesInfo.bigBlind > 0
      ? Number((explicitToCallChips / stakesInfo.bigBlind).toFixed(2))
      : Number.isFinite(rawToCall) && rawToCall >= 0
        ? Number(rawToCall.toFixed(2))
        : 0;
  const potChips = Number.isFinite(explicitPotChips) && explicitPotChips > 0
    ? explicitPotChips
    : convertBbToTableChips(pot, stakesInfo);
  const heroStackChips = Number.isFinite(explicitStackChips) && explicitStackChips > 0
    ? explicitStackChips
    : convertBbToTableChips(stackDepth, stakesInfo);
  const toCallChips = Number.isFinite(explicitToCallChips) && explicitToCallChips >= 0
    ? explicitToCallChips
    : convertBbToTableChips(toCall, stakesInfo);

  return {
    ok: true,
    handRecord: {
      handId: targetId,
      heroCards,
      boardCards,
      variant,
      street,
      heroPosition,
      villainPosition,
      pot,
      potChips,
      toCall,
      toCallChips,
      stackDepth,
      heroStackChips,
      gameType: String(payload.game_type || payload.gameType || payload.game_variant || summary.format || 'cash'),
      stakes: stakesInfo.stakesLabel,
      smallBlind: stakesInfo.smallBlind,
      bigBlind: stakesInfo.bigBlind,
      actionSummary: String(
        payload.action_summary || payload.actionSummary || handData.action_summary || 'Action reaches Hero',
      ).slice(0, 180),
      participantVerified: true,
    },
  };
}

export async function resolveSyncedHandForTrainingDrill({
  supabase,
  userId,
  syncedHandId,
  gameId = 'cash-001',
  level = 1,
  solverPolicyService = null,
}) {
  const lookup = await lookupServerSyncedHand({ supabase, userId, syncedHandId });
  if (!lookup.ok) return lookup;

  const hand = lookup.handRecord;
  const validation = validateDealAndPotLimitBounds({
    variant: hand.variant,
    street: hand.street,
    heroCards: hand.heroCards,
    boardCards: hand.boardCards,
    pot: hand.pot,
    toCall: hand.toCall,
    effectiveStack: hand.stackDepth,
  });

  if (!validation.ok) {
    return {
      ok: false,
      status: 422,
      code: 'HAND_DRILL_UNSUPPORTED',
      error: validation.error || 'Synced hand cannot be converted into a valid training drill.',
    };
  }

  let brainEval;
  try {
    brainEval = evaluateTrainingSpotWithHorseBrain({
      gameId,
      variant: hand.variant,
      street: hand.street,
      heroCards: hand.heroCards,
      boardCards: hand.boardCards,
      heroPosition: hand.heroPosition,
      villainPosition: hand.villainPosition,
      pot: hand.pot,
      toCall: hand.toCall,
      stackDepth: hand.stackDepth,
    });
  } catch (evalErr) {
    return {
      ok: false,
      status: 422,
      code: 'HAND_DRILL_UNSUPPORTED',
      error: evalErr?.message || 'Unable to evaluate synced hand.',
    };
  }

  const safeHandSlug = String(hand.handId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'hand';
  const variantTitle = hand.variant === 'plo8'
    ? 'PLO8 (Hi-Lo 8-or-Better)'
    : hand.variant === 'plo6'
      ? '6-Card PLO (Pot-Limit)'
      : hand.variant === 'plo5'
        ? '5-Card PLO (Pot-Limit)'
        : hand.variant === 'plo4'
          ? '4-Card PLO (Pot-Limit)'
          : "No-Limit Hold'em";
  const isPlo = hand.variant.startsWith('plo');
  const spotType = hand.street === 'preflop'
    ? (hand.heroPosition === 'BB' ? 'bb_defense' : 'rfi')
    : hand.street === 'flop'
      ? 'cbet'
      : hand.street === 'turn'
        ? 'turn_barrel'
        : 'river_value';

  const primaryQuestionRaw = {
    id: `curated_synced_${safeHandSlug}_${hand.variant}_L${level}_h1`,
    type: 'PIO',
    source: 'CURATED_SCENARIO',
    dataQuality: 'CURATED',
    evidenceDisclosure: 'Expert-authored poker concept; no solver-exact frequency or EV is claimed.',
    question: `[Synced Hand #${hand.handId} · ${variantTitle}] Action reaches Hero in ${hand.heroPosition} on ${hand.street.toUpperCase()}${hand.boardCards.length ? ` (${hand.boardCards.join(' ')})` : ''} with ${hand.heroCards.join(' ')} (${hand.pot} BB pot, ${hand.stackDepth} BB effective). What is your best action?`,
    scenario: {
      isConceptQuestion: true,
      isSyncedHandDrill: true,
      isActionDrill: true,
      syncedHandId: String(hand.handId),
      street: hand.street,
      variant: hand.variant,
      holeCardCount: hand.heroCards.length,
      bettingStructure: isPlo ? 'pot_limit' : 'no_limit',
      board: hand.boardCards.join(''),
      boardCards: hand.boardCards,
      action: hand.actionSummary,
      context: `${variantTitle} · Authenticated Hand #${hand.handId} (${hand.heroPosition} vs ${hand.villainPosition}).`,
      description: `Server-verified decision drill for Hand #${hand.handId}`,
      heroPosition: hand.heroPosition,
      villainPosition: hand.villainPosition,
      heroStack: hand.stackDepth,
      villainStack: hand.stackDepth,
      stackDepth: hand.stackDepth,
      heroStackChips: hand.heroStackChips,
      pot: hand.pot,
      potChips: hand.potChips,
      toCall: hand.toCall,
      toCallChips: hand.toCallChips,
      stakes: hand.stakes,
      smallBlind: hand.smallBlind,
      bigBlind: hand.bigBlind,
      gameType: hand.gameType,
      spotType,
      brainEvaluation: brainEval.brainEvaluation,
      madeHandCategory: brainEval.madeHandCategory,
      potLimitSizing: brainEval.potLimitSizing,
    },
    heroCards: hand.heroCards,
    boardCards: hand.boardCards,
    options: brainEval.options,
    correctAnswer: brainEval.correctAnswer,
    correctAnswerText: brainEval.correctAnswerText,
    explanation: `${brainEval.explanation} This answer comes from the curated concept curriculum.`,
    structuredExplanation: brainEval.structuredExplanation,
    level,
  };

  // Solved spots like this hand come first; concept questions only fill what
  // the drill game's catalog cannot.
  const solverCompanions = await similarCatalogSolverQuestions({ supabase, gameId, level, hand });
  const companionsRaw = solverCompanions.length >= 9 ? [] : generateCuratedPokerConceptBatch({
    gameId,
    level,
    count: 9 - solverCompanions.length,
    gameConfig: {
      pioGameType: isPlo ? 'plo_high' : 'postflop_complete',
      pioStackDepth: hand.stackDepth,
      pioStreet: hand.street,
      variant: hand.variant,
    },
    spotTypes: [spotType],
    stackDepths: [hand.stackDepth],
    positions: [hand.heroPosition, hand.villainPosition],
    targetStreet: hand.street,
  });

  const allRaw = [primaryQuestionRaw, ...companionsRaw].slice(0, 10);
  const policySvc = solverPolicyService || (await getDefaultSolverPolicyService());
  // Catalog questions already carry their sealed policy; only authored
  // questions are given one here.
  const questions = [
    ...allRaw.map((q) => policySvc.attachToQuestion(q, 'get-question')),
    ...solverCompanions,
  ].slice(0, 1 + Math.max(9, solverCompanions.length));

  return {
    ok: true,
    questions,
    syncedHand: {
      handId: String(hand.handId),
      heroCards: hand.heroCards,
      boardCards: hand.boardCards,
      board: hand.boardCards.join(' '),
      heroPosition: hand.heroPosition,
      villainPosition: hand.villainPosition,
      street: hand.street,
      variant: hand.variant,
      pot: hand.pot,
      potChips: hand.potChips,
      toCall: hand.toCall,
      toCallChips: hand.toCallChips,
      stackDepth: hand.stackDepth,
      heroStackChips: hand.heroStackChips,
      stakes: hand.stakes,
      smallBlind: hand.smallBlind,
      bigBlind: hand.bigBlind,
      engineModule: brainEval.brainEvaluation.engineModule,
      madeHandCategory: brainEval.madeHandCategory,
      participantVerified: true,
    },
  };
}

const RANK_HERO_CARDS_BY_VARIANT = Object.freeze({
  nlh: ['As', 'Kd'],
  plo4: ['As', 'Ks', 'Qh', 'Jh'],
  plo5: ['As', 'Ks', 'Qh', 'Jh', 'Td'],
  plo6: ['As', 'Ks', 'Qh', 'Jh', 'Td', '9d'],
  plo8: ['As', '2s', '3h', 'Kh'],
});

const RANK_BOARD_CARDS = Object.freeze(['8d', '5c', '2s', '6h', '3d']);

export function rankImportedHandsByEvLeak(hands = [], defaultVariant = 'nlh') {
  if (!Array.isArray(hands) || hands.length === 0) return [];
  const scored = hands.map((hand, idx) => {
    const rawVar = String(hand?.variant || hand?.gameType || defaultVariant || 'nlh').trim().toLowerCase();
    const rawHole = Array.isArray(hand?.heroCards)
      ? hand.heroCards
      : Array.isArray(hand?.hero?.holeCards)
        ? hand.hero.holeCards
        : [];
    const variant = rawVar === 'plo8' || /plo8|omaha8|flo8|\bo8\b|hilo|hi[_-]?lo/i.test(rawVar)
      ? 'plo8'
      : rawVar === 'plo6' || rawHole.length === 6
        ? 'plo6'
        : rawVar === 'plo5' || rawHole.length === 5
          ? 'plo5'
          : rawVar === 'plo4' || /plo|omaha/i.test(rawVar) || rawHole.length === 4
            ? 'plo4'
            : 'nlh';
    const rawBoard = Array.isArray(hand?.boardCards) && hand.boardCards.length > 0
      ? hand.boardCards
      : Array.isArray(hand?.board) && hand.board.length > 0
        ? hand.board
        : [];
    const street = String(
      hand?.street
      || (rawBoard.length >= 5 ? 'river' : rawBoard.length === 4 ? 'turn' : 'flop'),
    ).toLowerCase();
    const expectedBoardCount = street === 'preflop' ? 0 : street === 'turn' ? 4 : street === 'river' ? 5 : 3;
    const boardCards = [...rawBoard];
    for (const fallbackCard of RANK_BOARD_CARDS) {
      if (boardCards.length >= expectedBoardCount) break;
      if (!boardCards.some((c) => String(c).toLowerCase() === fallbackCard.toLowerCase())) {
        boardCards.push(fallbackCard);
      }
    }
    const finalBoard = expectedBoardCount === 0 ? [] : boardCards.slice(0, expectedBoardCount);
    const expectedHoleCount = (RANK_HERO_CARDS_BY_VARIANT[variant] || RANK_HERO_CARDS_BY_VARIANT.nlh).length;
    const heroCards = rawHole.length === expectedHoleCount
      ? rawHole
      : (RANK_HERO_CARDS_BY_VARIANT[variant] || RANK_HERO_CARDS_BY_VARIANT.nlh);
    const heroPosition = String(hand?.heroPosition || hand?.position || hand?.hero?.position || 'BTN').toUpperCase();
    const potSizeBb = Math.max(1.5, Number(hand?.potSizeBb || hand?.pot || 12) || 12);
    const facingBetBb = Math.max(0, Number(hand?.facingBetBb ?? 4) || 0);
    const effectiveStackBb = Math.max(10, Number(hand?.effectiveStackBb || hand?.stackDepth || 100) || 100);

    let brainDecision = null;
    try {
      brainDecision = evaluateTrainingSpotWithHorseBrain({
        variant,
        street,
        heroPosition,
        heroCards,
        boardCards: finalBoard,
        potSizeBb,
        facingBetBb,
        effectiveStackBb,
      });
    } catch (_) {
      brainDecision = evaluateTrainingSpotWithHorseBrain({
        variant: 'nlh',
        street: 'flop',
        heroPosition: 'BTN',
        heroCards: ['As', 'Kd'],
        boardCards: ['8d', '5c', '2s'],
        potSizeBb,
        facingBetBb: 4,
        effectiveStackBb: 100,
      });
    }

    const explicitLoss = Number(hand?.estimatedEvLossBb ?? hand?.evLoss);
    let estimatedEvLossBb;
    if (Number.isFinite(explicitLoss) && explicitLoss > 0) {
      estimatedEvLossBb = Number(explicitLoss.toFixed(2));
    } else {
      const actionEvValues = Object.values(brainDecision?.actionEVs || {})
        .map(Number)
        .filter(Number.isFinite);
      const maxEv = actionEvValues.length > 0 ? Math.max(...actionEvValues) : 0;
      const minEv = actionEvValues.length > 0 ? Math.min(...actionEvValues) : 0;
      const evSpread = Math.max(0.35, maxEv - minEv);
      const handScoreFactor = Math.max(0.25, (100 - (Number(brainDecision?.handScore) || 55)) / 100);
      const derived = Math.max(0.25, evSpread * 0.55 + potSizeBb * 0.08 * handScoreFactor);
      estimatedEvLossBb = Number(derived.toFixed(2));
    }

    return {
      ...hand,
      variant,
      street,
      heroPosition,
      heroCards,
      board: Array.isArray(hand?.board) && hand.board.length > 0 ? hand.board : finalBoard,
      boardCards: finalBoard,
      potSizeBb,
      estimatedEvLossBb,
      recommendedAction: brainDecision?.recommendedAction || brainDecision?.correctAnswerText || 'Bet 75% Pot',
      brainSource: brainDecision?.engineModule || 'holdem-brain.js',
      _originalIndex: idx,
    };
  });

  scored.sort((a, b) => {
    const diff = b.estimatedEvLossBb - a.estimatedEvLossBb;
    if (Math.abs(diff) > 1e-9) return diff;
    return a._originalIndex - b._originalIndex;
  });

  return scored.map(({ _originalIndex, ...item }, index) => ({
    ...item,
    leakPriorityRank: index + 1,
  }));
}
