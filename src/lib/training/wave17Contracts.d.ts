/**
 * WAVE 17 TRAINING TYPE CONTRACTS
 * -----------------------------------------------------------------------------
 * Strict TypeScript declarations for PLO hand taxonomy, PKO bounty/ICM math,
 * multiway MDF & deterministic equity evaluation, replay-hand sister-spot drill
 * API responses, and user-scoped offline answer outbox entries.
 */

export type PloVariant = 'plo4' | 'plo5' | 'plo6' | 'plo8';
export type PloSuitStructure = 'double-suited' | 'single-suited' | 'rainbow' | 'monotone';
export type PloConnectivity = 'rundown' | 'one-gapper' | 'two-gapper' | 'paired' | 'disconnected';
export type PloHandTier = 'Premium' | 'Strong' | 'Playable' | 'Speculative' | 'Trash';
export type TrainingStreet = 'preflop' | 'flop' | 'turn' | 'river';

export interface PloHandTaxonomySuccess {
  ok: true;
  variant: PloVariant;
  holeCards: string[];
  boardCards: string[];
  structure: PloSuitStructure;
  connectivity: PloConnectivity;
  hasNutFlushBlocker: boolean;
  wrapOuts: number;
  lowEligible: boolean;
  bucketLabel: string;
  tier: PloHandTier;
  coachingNote: string;
}

export interface PloHandTaxonomyFailure {
  ok: false;
  error: string;
}

export type PloHandTaxonomyResult = PloHandTaxonomySuccess | PloHandTaxonomyFailure;

export interface PkoBountyAdjustment {
  coversVillain: boolean;
  rawPotOddsPct: number;
  bountyChipValueBb: number;
  effectivePotBb: number;
  bountyAdjustedOddsPct: number;
  oddsDiscountPct: number;
  callingRangeWideningPct: number;
  bountyPowerFactor: number;
  coachingSummary: string;
}

export interface PkoBubbleFactorPair {
  heroIndex: number;
  villainIndex: number;
  covers: boolean;
  bubbleFactor: number;
  riskPremiumPct: number;
}

export interface PkoBubbleFactorMatrixResult {
  playerCount: number;
  icmEquities: number[];
  matrix: number[][];
  pairs: PkoBubbleFactorPair[];
}

export interface MultiwayMdfResult {
  potBb: number;
  betBb: number;
  activeDefenders: number;
  totalPlayers: number;
  aggregateMdfPct: number;
  perPlayerMdfPct: number;
  potOddsPct: number;
  recommendedCbetFreqAdjustmentPct: number;
  coachingSummary: string;
}

export interface MultiwayEquitySuccess {
  ok: true;
  heroEquityPct: number;
  tiePct: number;
  perOpponentAvgEquityPct: number;
  sampleCount: number;
  street: TrainingStreet;
  activePlayers: number;
}

export interface MultiwayEquityFailure {
  ok: false;
  error: string;
}

export type MultiwayEquityResult = MultiwayEquitySuccess | MultiwayEquityFailure;

export interface ReplayHandAnchorSpot {
  handId: string | null;
  handExternalId: string | null;
  gameId: string | null;
  heroPosition: string;
  villainPosition: string;
  stackDepth: number;
  street: TrainingStreet;
  board: string[];
  heroHand: string | null;
  evLossBb: number | null;
  playerAction: string | null;
  solverAction: string | null;
  classification: string | null;
  source: 'hand_audit_decisions' | 'manual_spot';
}

export interface ReplayHandSisterSpot {
  id: string;
  scenarioHash: string;
  gameType: string;
  stackDepth: number;
  street: TrainingStreet;
  board: string[];
  heroPosition: string | null;
  villainPosition: string | null;
  textureClass: string | null;
  auditedAt: string | null;
  drillHref: string;
}

export interface ReplayHandDrillResponse {
  success: boolean;
  error?: string;
  anchorSpot: ReplayHandAnchorSpot | null;
  sisterSpots: ReplayHandSisterSpot[];
  sisterCount: number;
  drillLaunchHref: string | null;
}

export interface TrainingOutboxEntry {
  userId: string;
  idempotencyKey: string;
  submissionId: string;
  queuedAt: number;
  gameId?: string;
  questionId?: string;
  selectedAnswer?: string;
  attemptId?: string;
  sessionId?: string;
  timeSpentMs?: number;
  [extraKey: string]: unknown;
}
