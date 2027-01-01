/**
 * HAND HISTORY UPLOAD — Provenance-Audited Hand Review
 * ═══════════════════════════════════════════════════════════════════════════
 * Upload hand histories from PokerStars/GG/ACR for replay and server audit.
 * Only exact, provenance-complete server decisions receive grades or EV data.
 * ═══════════════════════════════════════════════════════════════════════════
 */

// TRAIN-CATCH-FIX-1 — replaced silent catch blocks with console.warn-backed handlers
// TRAIN-CSS-TOKENS-BATCH4-4 — hex sweep batch 4: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-18 — gradient hex routed to rgba(var(--sp-*-rgb), 1)
import React, { useState, useCallback, useRef, useEffect } from 'react';
import Link from 'next/link';
import { trainThisHandHref } from '../../../src/lib/training/pioV31GameIds.mjs';
import { motion, AnimatePresence } from 'framer-motion';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { useRouter } from 'next/router';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { getFreshAccessToken, authedFetch } from '../../../src/lib/authUtils';
import { createBoundedTrainingFetch } from '../../../src/lib/training/boundedTrainingFetch';
import { savePracticeSession } from '../../../src/lib/training/practiceSession';
import {
  isProvenanceCompleteAuditedDecision,
  summarizeProvenanceCompleteHandAudit,
} from '../../../src/lib/training/handHistoryReviewAuthority.mjs';
import Card from '../../../src/components/training/Card';
// ── Phase 5 Engines: Hand History Analysis Pipeline ──────────────────────
import { parseHandHistory as engineParseHandHistory, detectSite } from '../../../src/engines/HandHistoryParser';
import { parseLivePokerNaturalLanguage } from '../../../src/lib/training/wave16Core.mjs';
import TrainerEmptyState from '../../../src/components/training/TrainerEmptyState';




import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import { FolderOpen, Loader2 } from 'lucide-react';
import at from '../../../src/styles/training/analysis-tools.module.css';
import hh from '../../../src/styles/training/hand-history-upload.module.css';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
const trainingFetch = createBoundedTrainingFetch(authedFetch);

const HHU_SEO_FAQS = Object.freeze([
  {
    q: 'Which Online Poker Hand History Formats Can I Upload For Free Replay And Audit?',
    a: 'Hand History Upload Parses Standard Text, Log, And Hand History Exports From PokerStars, GGPoker, ClubGG, Americas Cardroom And Winning Poker Network, Ignition, Bovada, And 888poker. You Can Also Describe Any Live Casino Hand In Plain English Inside The Natural-Language Spot Entry Panel.',
  },
  {
    q: 'Why Do Some Uploaded Hands Show Replay Only Instead Of A GTO Grade Or EV Loss?',
    a: 'Smarter.Poker Enforces Provenance-Complete Exact-Node Auditing. A Hand Receives A Numeric Accuracy Grade And Measured Big Blind EV Loss Only When Every Hero Decision Matches A Validated PioSOLVER Tree Node On The Server. Unmatched Multiway Or Non-Standard Stack Spots Stay Replay-Only So You Never Study Fabricated Numbers.',
  },
  {
    q: 'How Does The Replay Logged Hand Plus 9 Sister Spots Launcher Accelerate Leak Fixes?',
    a: 'After Auditing Or Selecting A Tough Decision, The Replay Sister-Spots Engine Pairs Your Exact Anchor Spot With Up To 9 Validated PioSOLVER Sister Boards Sharing The Same Street And Stack Depth Bucket. Drilling Your Mistake Alongside Closely Related Textures Locks In Underlying Range Principles Instead Of Memorizing One Isolated Board.',
  },
]);

const HHU_FAQ_SCHEMA = Object.freeze({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': 'https://smarter.poker/hub/training/hand-history-upload#faq',
  url: 'https://smarter.poker/hub/training/hand-history-upload',
  inLanguage: 'en-US',
  mainEntity: HHU_SEO_FAQS.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: item.a,
    },
  })),
});
// TRAIN-WIRE-EMPTY-7b — adoption: shared empty-state primitive

// ═══════════════════════════════════════════════════════════════════════════
// HAND HISTORY PARSERS — Multi-Site Support (PokerStars, GGPoker, 888, WPN)
// ═══════════════════════════════════════════════════════════════════════════

function parsePokerStarsHand(text) {
  const hands = [];
  const handBlocks = text.split(/(?=PokerStars (?:Hand|Zoom Hand))/);

  for (const block of handBlocks) {
    if (!block.trim() || block.length < 50) continue;
    try {
      const hand = {};
      const idMatch = block.match(/Hand #(\d+)/);
      hand.id = idMatch ? idMatch[1] : `ps-${hands.length}`;
      hand.site = 'PokerStars';
      hand.gameType = block.includes('Tournament') ? 'MTT' : 'Cash';
      const stakesMatch = block.match(/\(?\$?([\d.]+)\/\$?([\d.]+)/);
      hand.stakes = stakesMatch ? `${stakesMatch[1]}/${stakesMatch[2]}` : 'Unknown';
      const heroMatch = block.match(/Dealt to (.+?) \[(.+?)\]/);
      hand.hero = heroMatch ? heroMatch[1] : 'Hero';
      hand.heroCards = heroMatch ? heroMatch[2].split(' ') : [];
      const boardMatches = [];
      const flopMatch = block.match(/\*\*\* FLOP \*\*\* \[(.+?)\]/);
      if (flopMatch) boardMatches.push(...flopMatch[1].split(' '));
      const turnMatch = block.match(/\*\*\* TURN \*\*\*.*\[(.+?)\]/);
      if (turnMatch) boardMatches.push(turnMatch[1]);
      const riverMatch = block.match(/\*\*\* RIVER \*\*\*.*\[(.+?)\]/);
      if (riverMatch) boardMatches.push(riverMatch[1]);
      hand.board = boardMatches;
      const potMatch = block.match(/Total pot \$?([\d.]+)/);
      hand.pot = potMatch ? parseFloat(potMatch[1]) : 0;
      const seatLines = block.match(/Seat \d+: .+/g) || [];
      const buttonMatch = block.match(/Seat #(\d+) is the button/);
      hand.button = buttonMatch ? parseInt(buttonMatch[1], 10) : 1;
      hand.actions = [];
      const actionLines = block.match(/.+?: (?:folds|calls|raises|bets|checks|all-in).*/gi) || [];
      for (const line of actionLines) {
        const aMatch = line.match(
          /(.+?): (folds|calls|raises|bets|checks|all-in)(?:\s+\$?([\d.]+))?/i
        );
        if (aMatch) {
          hand.actions.push({
            player: aMatch[1].trim(),
            action: aMatch[2].toLowerCase(),
            amount: aMatch[3] ? parseFloat(aMatch[3]) : 0,
            isHero: aMatch[1].trim() === hand.hero,
          });
        }
      }
      const wonMatch = block.match(/collected \$?([\d.]+)/);
      hand.result = wonMatch ? parseFloat(wonMatch[1]) : 0;
      hand.rawText = block.substring(0, 500);
      hands.push(hand);
    } catch (e) {
      continue;
    }
  }
  return hands;
}

function parseGGPokerHand(text) {
  const hands = [];
  const handBlocks = text.split(/(?=Poker Hand #)/);

  for (const block of handBlocks) {
    if (!block.trim() || block.length < 50) continue;
    try {
      const hand = {};
      const idMatch = block.match(/Hand #([\w-]+)/);
      hand.id = idMatch ? idMatch[1] : `gg-${hands.length}`;
      hand.site = 'GGPoker';
      hand.gameType = block.includes('Tournament') || block.includes('Bounty') ? 'MTT' : 'Cash';
      const stakesMatch = block.match(/\(?\$?([\d.]+)\/\$?([\d.]+)/);
      hand.stakes = stakesMatch ? `${stakesMatch[1]}/${stakesMatch[2]}` : 'Unknown';
      const heroMatch = block.match(/Dealt to (?:Hero|(.+?)) \[(.+?)\]/);
      hand.hero = heroMatch ? heroMatch[1] || 'Hero' : 'Hero';
      hand.heroCards = heroMatch ? heroMatch[2].split(' ') : [];
      const boardMatches = [];
      const flopMatch = block.match(/\*\*\* FLOP \*\*\* \[(.+?)\]/);
      if (flopMatch) boardMatches.push(...flopMatch[1].split(' '));
      const turnMatch = block.match(/\*\*\* TURN \*\*\*.*\[(.+?)\]/);
      if (turnMatch) boardMatches.push(turnMatch[1]);
      const riverMatch = block.match(/\*\*\* RIVER \*\*\*.*\[(.+?)\]/);
      if (riverMatch) boardMatches.push(riverMatch[1]);
      hand.board = boardMatches;
      const potMatch = block.match(/Total pot \$?([\d.]+)/);
      hand.pot = potMatch ? parseFloat(potMatch[1]) : 0;
      hand.button = 1;
      hand.actions = [];
      const actionLines = block.match(/.+?: (?:Folds|Calls|Raises|Bets|Checks|All-in).*/gi) || [];
      for (const line of actionLines) {
        const aMatch = line.match(
          /(.+?): (Folds|Calls|Raises|Bets|Checks|All-in)(?:\s+\$?([\d.]+))?/i
        );
        if (aMatch) {
          hand.actions.push({
            player: aMatch[1].trim(),
            action: aMatch[2].toLowerCase(),
            amount: aMatch[3] ? parseFloat(aMatch[3]) : 0,
            isHero: aMatch[1].trim() === hand.hero || aMatch[1].trim() === 'Hero',
          });
        }
      }
      const wonMatch = block.match(/collected \$?([\d.]+)/);
      hand.result = wonMatch ? parseFloat(wonMatch[1]) : 0;
      hand.rawText = block.substring(0, 500);
      hands.push(hand);
    } catch (e) {
      continue;
    }
  }
  return hands;
}

function parse888Hand(text) {
  const hands = [];
  const handBlocks = text.split(/(?=\*\*\*\*\* 888poker Hand History)/);

  for (const block of handBlocks) {
    if (!block.trim() || block.length < 50) continue;
    try {
      const hand = {};
      const idMatch = block.match(/Game (\d+)/);
      hand.id = idMatch ? idMatch[1] : `888-${hands.length}`;
      hand.site = '888poker';
      hand.gameType = block.includes('Tournament') ? 'MTT' : 'Cash';
      const stakesMatch = block.match(/\$?([\d.]+)\/\$?([\d.]+)/);
      hand.stakes = stakesMatch ? `${stakesMatch[1]}/${stakesMatch[2]}` : 'Unknown';
      const heroMatch = block.match(/Dealt to (.+?) \[(.+?)\]/);
      hand.hero = heroMatch ? heroMatch[1] : 'Hero';
      hand.heroCards = heroMatch ? heroMatch[2].split(/[\s,]+/) : [];
      const boardMatches = [];
      const flopMatch = block.match(/\*\* Dealing flop \*\* \[(.+?)\]/i);
      if (flopMatch) boardMatches.push(...flopMatch[1].split(/[\s,]+/));
      const turnMatch = block.match(/\*\* Dealing turn \*\* \[(.+?)\]/i);
      if (turnMatch) boardMatches.push(turnMatch[1].trim());
      const riverMatch = block.match(/\*\* Dealing river \*\* \[(.+?)\]/i);
      if (riverMatch) boardMatches.push(riverMatch[1].trim());
      hand.board = boardMatches;
      const potMatch = block.match(/Total pot \$?([\d.]+)/);
      hand.pot = potMatch ? parseFloat(potMatch[1]) : 0;
      hand.button = 1;
      hand.actions = [];
      const actionLines = block.match(/.+? (?:folds|calls|raises|bets|checks).*/gi) || [];
      for (const line of actionLines) {
        const aMatch = line.match(
          /(.+?) (folds|calls|raises|bets|checks)(?:\s*\[?\$?([\d.]+)\]?)?/i
        );
        if (aMatch) {
          hand.actions.push({
            player: aMatch[1].trim(),
            action: aMatch[2].toLowerCase(),
            amount: aMatch[3] ? parseFloat(aMatch[3]) : 0,
            isHero: aMatch[1].trim() === hand.hero,
          });
        }
      }
      const wonMatch = block.match(/collected \[?\$?([\d.]+)/);
      hand.result = wonMatch ? parseFloat(wonMatch[1]) : 0;
      hand.rawText = block.substring(0, 500);
      hands.push(hand);
    } catch (e) {
      continue;
    }
  }
  return hands;
}

function parseWPNHand(text) {
  const hands = [];
  const handBlocks = text.split(/(?=(?:Winning Poker Network|Game started at))/);

  for (const block of handBlocks) {
    if (!block.trim() || block.length < 50) continue;
    try {
      const hand = {};
      const idMatch = block.match(/Game ID: ?(\d+)/);
      hand.id = idMatch ? idMatch[1] : `wpn-${hands.length}`;
      hand.site = 'WPN/ACR';
      hand.gameType = block.includes('Tournament') || block.includes('Sit&Go') ? 'MTT' : 'Cash';
      const stakesMatch = block.match(/\$?([\d.]+)\/\$?([\d.]+)/);
      hand.stakes = stakesMatch ? `${stakesMatch[1]}/${stakesMatch[2]}` : 'Unknown';
      const heroMatch = block.match(/Dealt to (.+?) \[(.+?)\]/);
      hand.hero = heroMatch ? heroMatch[1] : 'Hero';
      hand.heroCards = heroMatch ? heroMatch[2].split(/[\s,]+/) : [];
      const boardMatches = [];
      const boardMatch = block.match(/Board: \[(.+?)\]/);
      if (boardMatch) boardMatches.push(...boardMatch[1].split(/[\s,]+/));
      hand.board = boardMatches;
      const potMatch = block.match(/Total pot[:\s]+\$?([\d.]+)/i);
      hand.pot = potMatch ? parseFloat(potMatch[1]) : 0;
      hand.button = 1;
      hand.actions = [];
      const actionLines = block.match(/.+? (?:folds|calls|raises|bets|checks|all-in).*/gi) || [];
      for (const line of actionLines) {
        const aMatch = line.match(
          /(.+?) (folds|calls|raises|bets|checks|all-in)(?:\s+\$?([\d.]+))?/i
        );
        if (aMatch) {
          hand.actions.push({
            player: aMatch[1].trim(),
            action: aMatch[2].toLowerCase(),
            amount: aMatch[3] ? parseFloat(aMatch[3]) : 0,
            isHero: aMatch[1].trim() === hand.hero,
          });
        }
      }
      const wonMatch = block.match(/collected \$?([\d.]+)/);
      hand.result = wonMatch ? parseFloat(wonMatch[1]) : 0;
      hand.rawText = block.substring(0, 500);
      hands.push(hand);
    } catch (e) {
      continue;
    }
  }
  return hands;
}

function parseIgnitionHand(text) {
  const hands = [];
  const handBlocks = text.split(/(?=(?:Ignition|Bovada)\s+Hand\s+#)/i);

  for (const block of handBlocks) {
    if (!block.trim() || block.length < 50) continue;
    try {
      const hand = {};
      const idMatch = block.match(/Hand\s+#(\d+)/i);
      hand.id = idMatch ? idMatch[1] : `ign-${hands.length}`;
      hand.site = /bovada/i.test(block) ? 'Bovada' : 'Ignition';
      hand.gameType = /tournament|sit\s*&?\s*go/i.test(block) ? 'MTT' : 'Cash';
      const stakesMatch = block.match(/\$?([\d.]+)\s*\/\s*\$?([\d.]+)/);
      hand.stakes = stakesMatch ? `${stakesMatch[1]}/${stakesMatch[2]}` : 'Unknown';
      const heroMatch = block.match(/\[ME\].*?Card dealt to a spot\s*\[(.+?)\]/i)
        || block.match(/Dealt to (?:Hero|.+?\[ME\])\s*\[(.+?)\]/i);
      hand.hero = 'Hero [ME]';
      hand.heroCards = heroMatch ? heroMatch[1].trim().split(/\s+/) : [];
      const boardMatches = [];
      const flopMatch = block.match(/\*\*\*\s*FLOP\s*\*\*\*\s*\[(.+?)\]/i);
      if (flopMatch) boardMatches.push(...flopMatch[1].trim().split(/\s+/));
      const turnMatch = block.match(/\*\*\*\s*TURN\s*\*\*\*.*?\[([^\]]+)\]\s*$/im);
      if (turnMatch) boardMatches.push(...turnMatch[1].trim().split(/\s+/));
      const riverMatch = block.match(/\*\*\*\s*RIVER\s*\*\*\*.*?\[([^\]]+)\]\s*$/im);
      if (riverMatch) boardMatches.push(...riverMatch[1].trim().split(/\s+/));
      hand.board = boardMatches.slice(0, 5);
      const potMatch = block.match(/Total\s+(?:Pot|pot)\s*\(?\$?([\d.]+)/i);
      hand.pot = potMatch ? parseFloat(potMatch[1]) : 0;
      hand.button = 1;
      hand.actions = [];
      const actionLines = block.match(/^.+?:\s*(?:Folds|Calls|Raises|Bets|Checks|All-in).*$/gim) || [];
      for (const line of actionLines) {
        const aMatch = line.match(/^(.+?):\s*(Folds|Calls|Raises|Bets|Checks|All-in)(?:[^$\d]*\$?([\d.]+))?/i);
        if (aMatch) {
          const playerName = aMatch[1].trim();
          hand.actions.push({
            player: playerName,
            action: aMatch[2].toLowerCase(),
            amount: aMatch[3] ? parseFloat(aMatch[3]) : 0,
            isHero: /\[ME\]/i.test(playerName) || playerName === 'Hero',
          });
        }
      }
      const wonMatch = block.match(/Hand result\s*\$?([\d.]+)/i) || block.match(/collected\s*\$?([\d.]+)/i);
      hand.result = wonMatch ? parseFloat(wonMatch[1]) : 0;
      hand.rawText = block.substring(0, 500);
      hands.push(hand);
    } catch {
      continue;
    }
  }
  return hands;
}

/**
 * AUTO-DETECT format and parse hands from any supported site.
 * Uses Phase 5 HandHistoryParser engine first (ClubGG, PokerStars, GGPoker,
 * ACR/WPN, 888), plus Ignition/Bovada and edge-case inline fallbacks.
 */
function parseHandHistory(text) {
  const detectedKey = detectSite(text);
  const SITE_DISPLAY = {
    pokerstars: 'PokerStars',
    ggpoker: 'GGPoker',
    clubgg: 'ClubGG',
    acr: 'ACR/WPN',
    '888poker': '888poker',
    winamax: 'Winamax',
    partypoker: 'PartyPoker',
  };
  // Try the engine parser first — produces richer structured output
  try {
    const engineHands = engineParseHandHistory(text);
    if (engineHands && engineHands.length > 0) {
      // Engine hands have structured streets — adapt to the flat format this page expects
      return engineHands.map(h => ({
        id: h.id,
        site: SITE_DISPLAY[String(h.site || detectedKey || '').toLowerCase()] || h.site || detectedKey || 'Unknown',
        gameType: h.gameType || 'Cash',
        stakes: h.stakes || 'Unknown',
        hero: h.hero?.name || 'Hero',
        heroCards: h.hero?.holeCards || [],
        board: _extractBoard(h),
        pot: h.result?.pot || 0,
        actions: _flattenActions(h),
        result: h.result?.heroes?.[0]?.won || 0,
        rawText: (h._raw || '').substring(0, 500),
        // Preserve the full engine hand for deep analysis
        _engineHand: h,
      }));
    }
  } catch (e) {
    console.warn('[HH] Engine parser failed, using inline fallback:', e.message);
  }

  // Fallback to inline parsers (handles Ignition/Bovada, WPN, and edge cases)
  if (/ignition\s+hand\s+#|bovada\s+hand\s+#/i.test(text)) return parseIgnitionHand(text);
  if (text.includes('PokerStars')) return parsePokerStarsHand(text);
  if (text.includes('Poker Hand #') || text.includes('GGPoker') || text.includes('GG Network'))
    return parseGGPokerHand(text);
  if (text.includes('888poker') || text.includes('888 Hand')) return parse888Hand(text);
  if (
    text.includes('Winning Poker Network') ||
    text.includes('Game started at') ||
    text.includes('Americas Cardroom')
  )
    return parseWPNHand(text);
  const ignHands = parseIgnitionHand(text);
  if (ignHands.length > 0) return ignHands;
  const psHands = parsePokerStarsHand(text);
  if (psHands.length > 0) return psHands;
  const ggHands = parseGGPokerHand(text);
  if (ggHands.length > 0) return ggHands;
  const hands888 = parse888Hand(text);
  if (hands888.length > 0) return hands888;
  return parseWPNHand(text);
}

/** Extract flat board array from engine's structured streets */
function _extractBoard(hand) {
  const board = [];
  if (hand.streets?.flop?.board) board.push(...hand.streets.flop.board);
  if (hand.streets?.turn?.board) board.push(...hand.streets.turn.board);
  if (hand.streets?.river?.board) board.push(...hand.streets.river.board);
  return board;
}

/** Flatten engine's street-based actions into the flat array this page uses */
function _flattenActions(hand) {
  const actions = [];
  const heroName = hand.hero?.name || 'Hero';
  for (const street of ['preflop', 'flop', 'turn', 'river']) {
    const streetData = hand.streets?.[street];
    if (!streetData?.actions) continue;
    for (const a of streetData.actions) {
      actions.push({
        player: a.player || 'Unknown',
        // A parse gap must not fabricate a check — 'unknown' matches no
        // coaching rule, so downstream rules naturally skip it.
        action: (a.action || 'unknown').toLowerCase(),
        amount: a.amount || 0,
        isHero: a.player === heroName,
        street,
      });
    }
  }
  return actions;
}

// Card rendering uses shared Card.tsx custom PNG deck

// ═══════════════════════════════════════════════════════════════════════════
// PROVENANCE-AUDITED GRADING — no local heuristic grading or EV estimation
// ═══════════════════════════════════════════════════════════════════════════

const GRADE_TIERS = {
  UNPRICED: {
    label: 'Not Priced',
    icon: '-',
    color: 'var(--sp-fg-dim)',
    bg: 'rgba(148,163,184,0.07)',
    border: 'rgba(148,163,184,0.18)',
  },
  BEST: {
    label: 'Best',
    icon: '◆',
    color: 'var(--sp-accent-green)',
    bg: 'rgba(56,189,248,0.1)',
    border: 'rgba(56,189,248,0.3)',
  },
  CORRECT: {
    label: 'Correct',
    icon: '✓',
    color: 'var(--sp-accent-blue)',
    bg: 'rgba(59,130,246,0.1)',
    border: 'rgba(59,130,246,0.3)',
  },
  INACCURACY: {
    label: 'Inaccuracy',
    icon: '~',
    color: '#86daff',
    bg: 'rgba(134, 218, 255, 0.1)',
    border: 'rgba(134, 218, 255, 0.3)',
  },
  MISTAKE: {
    label: 'Mistake',
    icon: '✕',
    color: '#ff9aa4',
    bg: 'rgba(255,122,134,0.1)',
    border: 'rgba(255,122,134,0.3)',
  },
  BLUNDER: {
    label: 'Blunder',
    icon: '✕✕',
    color: 'var(--sp-accent-red)',
    bg: 'rgba(239,68,68,0.1)',
    border: 'rgba(239,68,68,0.3)',
  },
};

function unpricedHand(hand, decisions = []) {
  const board = Array.isArray(hand?.board) ? hand.board : [];
  const street = decisions.at(-1)?.street
    || (board.length >= 5 ? 'river' : board.length === 4 ? 'turn' : board.length === 3 ? 'flop' : 'preflop');
  return {
    grade: 'N/A',
    tier: GRADE_TIERS.UNPRICED,
    color: GRADE_TIERS.UNPRICED.color,
    evLoss: null,
    score: null,
    position: hand?._engineHand?.hero?.position || deriveHeroPosition(hand),
    street,
    solverVerified: false,
    verifiedDecisions: 0,
    tips: [{
      text: 'Replay Only: This Hand Does Not Have Complete Exact-Node Server Audit Evidence, So No Grade, Value Estimate, Or Strategic Recommendation Is Shown.',
      type: 'info',
    }],
  };
}

function gradeHand(hand) {
  const audited = summarizeProvenanceCompleteHandAudit(hand?._solverAudit);
  const decisions = audited.decisions;
  // A hand-level grade is shown only when every audited hero decision carries
  // the server's exact-node match and provenance-complete v3 audit seal. A
  // partially priced hand remains replay-only rather than laundering a subset
  // of decisions into a grade for the whole hand.
  if (!audited.solverVerified) {
    return unpricedHand(hand, decisions);
  }

  const correct = audited.correctDecisions;
  const score = audited.score;
  const evLoss = audited.evLoss;
  let gradeName;
  let tier;
  if (score >= 90) { gradeName = 'BEST'; tier = GRADE_TIERS.BEST; }
  else if (score >= 75) { gradeName = 'CORRECT'; tier = GRADE_TIERS.CORRECT; }
  else if (score >= 55) { gradeName = 'INACCURACY'; tier = GRADE_TIERS.INACCURACY; }
  else if (score >= 30) { gradeName = 'MISTAKE'; tier = GRADE_TIERS.MISTAKE; }
  else { gradeName = 'BLUNDER'; tier = GRADE_TIERS.BLUNDER; }

  return {
    grade: gradeName,
    tier,
    color: tier.color,
    evLoss,
    score,
    position: hand?._engineHand?.hero?.position || deriveHeroPosition(hand),
    street: decisions.at(-1)?.street || 'preflop',
    solverVerified: true,
    verifiedDecisions: decisions.length,
    correctDecisions: correct,
    mistakeDecisions: decisions.length - correct,
    tips: decisions.map(d => ({
      text: `${d.street}: ${d.playerAction} - ${d.classification}${d.solverAction ? ` | Audited Action: ${d.solverAction}` : ''}${d.evLossMeasured ? ` (${Number(d.evLoss).toFixed(2)} BB Measured Action-EV Loss)` : ' (Action EV Not Available)'}`,
      type: ['best', 'correct'].includes(String(d.classification).toLowerCase()) ? 'good' : 'warning',
    })),
  };
}

// ── Helper: Derive hero position from seat data and button ──────────
function deriveHeroPosition(hand) {
  try {
    const actions = Array.isArray(hand?.actions) ? hand.actions : [];
    const heroName = hand?.hero || '';
    if (!heroName) return 'UNK';

    // Check if hero is first to act preflop (UTG indicator)
    const preflopActions = actions.filter((a) => a && typeof a === 'object');
    const heroIdx = preflopActions.findIndex((a) => a.isHero);
    const totalPlayers = new Set(preflopActions.map((a) => a.player)).size;

    if (totalPlayers <= 0) return 'UNK';

    // Approximate position from action order and player count
    // In standard poker, action order preflop: UTG → MP → CO → BTN → SB → BB
    if (totalPlayers <= 3) {
      if (heroIdx === 0) return 'BTN';
      if (heroIdx === 1) return 'SB';
      return 'BB';
    }
    if (totalPlayers <= 6) {
      const posMap6 = ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB'];
      return posMap6[Math.min(heroIdx, posMap6.length - 1)] || 'UNK';
    }
    const posMap9 = ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    return posMap9[Math.min(heroIdx, posMap9.length - 1)] || 'UNK';
  } catch (_) {
    return 'UNK';
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// LEAK REPORT — Aggregate analysis across all uploaded hands
// ═══════════════════════════════════════════════════════════════════════════

function LeakReport({ hands }) {
  const [packBusy, setPackBusy] = useState(false);
  const [packResult, setPackResult] = useState(null);
  const [packError, setPackError] = useState('');
  const [packCopied, setPackCopied] = useState(false);

  if (!Array.isArray(hands) || hands.length === 0) return null;

  // HARDENED: filter out nulls and ensure each hand has minimum required shape
  const validHands = hands.filter((h) => h && typeof h === 'object');
  if (validHands.length === 0) return null;

  const gradedPairs = validHands
    .map((hand) => ({ hand, grade: gradeHand(hand) }))
    .filter(({ grade }) => grade?.solverVerified);
  const graded = gradedPairs.map(({ grade }) => grade).filter(g => g?.solverVerified);
  if (graded.length === 0) {
    return (
      <div role="status" className={`sd-panel ${at.note}`}>
        <strong>No Provenance-Complete Audit Grade Yet.</strong>{' '}
        These Hands Remain Available For Replay. Unmatched, Partial, Or Ambiguous Decisions Are Excluded From GTO Accuracy, EV Loss, And Leak Finder Evidence; Only Complete Exact-Node Audits Enter The Metrics Below.
      </div>
    );
  }
  const counts = { BEST: 0, CORRECT: 0, INACCURACY: 0, MISTAKE: 0, BLUNDER: 0, 'N/A': 0 };
  let totalEVLoss = 0;
  let measuredEVHands = 0;
  const streetLeaks = {
    preflop: { count: 0, evLoss: 0 },
    flop: { count: 0, evLoss: 0 },
    turn: { count: 0, evLoss: 0 },
    river: { count: 0, evLoss: 0 },
  };
  const positionLeaks = {};

  graded.forEach((g) => {
    if (!g || typeof g.grade !== 'string') return;
    counts[g.grade] = (counts[g.grade] || 0) + 1;
    if (typeof g.evLoss === 'number' && isFinite(g.evLoss)) {
      totalEVLoss += g.evLoss;
      measuredEVHands++;
    }
    if (
      g.street &&
      streetLeaks[g.street] &&
      (g.grade === 'MISTAKE' || g.grade === 'BLUNDER' || g.grade === 'INACCURACY')
    ) {
      streetLeaks[g.street].count++;
      streetLeaks[g.street].evLoss +=
        typeof g.evLoss === 'number' && isFinite(g.evLoss) ? g.evLoss : 0;
      const posKey = String(g.position || 'BTN').toUpperCase();
      if (posKey && posKey !== 'UNK') {
        if (!positionLeaks[posKey]) positionLeaks[posKey] = { count: 0, evLoss: 0 };
        positionLeaks[posKey].count += 1;
        positionLeaks[posKey].evLoss += typeof g.evLoss === 'number' && isFinite(g.evLoss) ? g.evLoss : 0;
      }
    }
  });

  const total = graded.reduce((sum, grade) => sum + (grade.verifiedDecisions || 0), 0);
  const correctDecisionCount = graded.reduce((sum, grade) => sum + (grade.correctDecisions || 0), 0);
  const denominator = Math.max(total, 1);
  const accuracy = Math.min(
    100,
    Math.max(0, Math.round((correctDecisionCount / denominator) * 100))
  );
  const sortedStreets = Object.entries(streetLeaks || {}).sort(
    (a, b) => b[1].evLoss - a[1].evLoss || b[1].count - a[1].count
  );
  const worstStreet = sortedStreets[0] || ['flop', { count: 0, evLoss: 0 }];
  const sortedPositions = Object.entries(positionLeaks).sort(
    (a, b) => b[1].evLoss - a[1].evLoss || b[1].count - a[1].count
  );
  const worstPosition = sortedPositions[0]?.[0] || 'BTN';

  const worstHands = [...gradedPairs]
    .sort((a, b) => Number(b.grade.evLoss || 0) - Number(a.grade.evLoss || 0) || (a.grade.score ?? 100) - (b.grade.score ?? 100))
    .slice(0, 3);

  const handleGenerateDrillPack = async () => {
    setPackBusy(true);
    setPackError('');
    setPackCopied(false);
    try {
      const targetStreet = worstStreet[0] || 'flop';
      const res = await trainingFetch('/api/training/drill-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Session Leak Fixer (${worstPosition} ${targetStreet.toUpperCase()})`,
          gameId: 'cash-002',
          street: targetStreet,
          position: worstPosition,
          handCount: 15,
          mode: 'adaptive',
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.arenaHref) {
        setPackError(json?.error || 'Could Not Mint Signed Drill Pack Right Now.');
      } else {
        setPackResult(json);
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && json.shareUrl) {
          navigator.clipboard.writeText(json.shareUrl).then(() => setPackCopied(true)).catch(() => {});
        }
      }
    } catch {
      setPackError('Unable To Reach Drill Pack Service Right Now.');
    } finally {
      setPackBusy(false);
    }
  };

  // Grade distribution bar
  const gradeBars = ['BEST', 'CORRECT', 'INACCURACY', 'MISTAKE', 'BLUNDER'].filter(
    (g) => counts[g] > 0
  );
  const barTotal = Math.max(
    1,
    gradeBars.reduce((s, g) => s + counts[g], 0)
  ); // HARDENED: prevent div-by-zero

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className={`sd-panel ${at.panel}`}
      data-session-leak-summary="true"
      aria-labelledby="hhu-report-title"
    >
      {/* Header */}
      <div className={at.panelHead}>
        <h2 id="hhu-report-title" className={at.sectionTitle}>Session Leak Summary &amp; Provenance-Audited Report</h2>
        <span className={at.small}>{graded.length}/{countLabel(validHands.length, 'Hand')} Audited · {total} Exact-Node Decisions</span>
      </div>

      {/* Grade Distribution Bar */}
      <div className={at.field}>
        <h3 className={at.label}>Grade Distribution</h3>
        <div className={hh.gradeBar} role="img" aria-label={gradeBars.map((g) => `${GRADE_TIERS[g].label} ${counts[g]}`).join(', ')}>
          {gradeBars.map((g) => (
            <div
              key={g}
              className={hh.gradeSeg}
              style={{ width: `${(counts[g] / barTotal) * 100}%`, background: GRADE_TIERS[g].color }}
            >
              {counts[g]}
            </div>
          ))}
        </div>
        <div className={at.row}>
          {gradeBars.map((g) => (
            <span key={g} className={at.legendItem}>
              <span className={at.legendSwatch} style={{ background: GRADE_TIERS[g].color }} aria-hidden />
              {GRADE_TIERS[g].label}: <strong className={at.white}>{counts[g]}</strong>
            </span>
          ))}
        </div>
      </div>

      {/* Key Metrics */}
      <div className={`${at.metrics} ${at.metrics3}`}>
        <div className={`sd-metric ${at.metric}`}>
          <strong className={at.metricValue} data-tone={accuracy >= 70 ? 'up' : accuracy >= 50 ? 'ice' : 'down'}>
            {accuracy}%
          </strong>
          <span className={at.metricLabel}>Audited Accuracy</span>
        </div>
        <div className={`sd-metric ${at.metric}`}>
          <strong className={at.metricValue} data-tone={measuredEVHands > 0 ? 'down' : undefined}>
            {measuredEVHands > 0 ? `-${totalEVLoss.toFixed(1)}` : 'N/A'}
          </strong>
          <span className={at.metricLabel}>Measured Action-EV Loss (BB)</span>
        </div>
        <div className={`sd-metric ${at.metric}`}>
          <strong className={at.metricValue} data-tone="ice">
            {graded.reduce((sum, grade) => sum + (grade.mistakeDecisions || 0), 0)}
          </strong>
          <span className={at.metricLabel}>Mistakes</span>
        </div>
      </div>

      {/* Street Breakdown */}
      <div className={at.field}>
        <h3 className={at.label}>Leak Hotspots By Street</h3>
        <div className={hh.streets}>
          {Object.entries(streetLeaks || {}).map(([street, data]) => (
            <div
              key={street}
              className={`sd-metric ${at.metric}`}
              data-active={worstStreet[0] === street && data.count > 0 ? 'true' : undefined}
            >
              <strong className={at.metricValue} data-tone={data.count > 0 ? 'down' : undefined} style={{ fontSize: '1.1rem' }}>
                {data.count}
              </strong>
              <span className={at.metricLabel} style={{ textTransform: 'capitalize' }}>{street}</span>
              {data.evLoss > 0 && (
                <span className={`${at.small} ${at.down}`}>-{Number(data.evLoss).toFixed(1)} BB</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Top Coaching Insight + Worst Hands + Signed Drill Pack Generator */}
      {worstStreet?.[1]?.count > 0 && (
        <div className={at.helpBlock}>
          <h3 className={at.eyebrow}>Primary Leak</h3>
          <span className={at.copy}>
            The Provenance-Audited Decisions Show The Most Errors On The{' '}
            <strong className={at.down} style={{ textTransform: 'capitalize' }}>{worstStreet[0]}</strong> From{' '}
            <strong className={at.ice}>{worstPosition}</strong> ({worstStreet[1].count}{' '}
            Mistakes{worstStreet[1].evLoss > 0 ? `, ${worstStreet[1].evLoss.toFixed(1)} BB Measured Action-EV Loss` : ', With Action EV Unavailable'}).
          </span>
        </div>
      )}

      {worstHands.length > 0 && (
        <div className={at.field}>
          <h3 className={at.label}>Biggest Session Leaks (Worst Audited Hands)</h3>
          <div style={{ display: 'grid', gap: 6 }}>
            {worstHands.map(({ hand, grade }) => {
              const spotLabHref = hand?._solverAudit?.matchedSolverNode?.spotLabHref
                || hand?.matchedSolverNode?.spotLabHref
                || null;
              return (
                <div
                  key={`worst-${hand.id}`}
                  className={at.listRow}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                >
                  <span style={{ fontSize: 13 }}>
                    <strong>Hand #{hand.id}</strong> · {hand.heroCards?.join(' ') || 'Cards N/A'} ({grade.position} {grade.street}) ·{' '}
                    <span className={at.down} style={{ fontWeight: 700 }}>
                      {Number.isFinite(grade.evLoss) ? `-${Number(grade.evLoss).toFixed(2)} BB` : grade.grade}
                    </span>
                  </span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {spotLabHref && (
                      <a
                        href={spotLabHref}
                        data-open-spot-lab-audit="true"
                        className="sd-button"
                        style={{ textDecoration: 'none', padding: '4px 10px', fontSize: 12 }}
                      >
                        Inspect In Spot Lab →
                      </a>
                    )}
                    <a
                      href={`/hub/training/arena/cash-002?level=1&mode=adaptive&hands=10&position=${encodeURIComponent(String(grade.position || 'BTN').toUpperCase())}&street=${encodeURIComponent(String(grade.street || 'flop').toLowerCase())}&source=hh-sister-hands`}
                      data-replay-mistake-arena="true"
                      className="sd-button sd-primary"
                      style={{ textDecoration: 'none', padding: '4px 10px', fontSize: 12 }}
                    >
                      Replay My Mistake + 9 Sister Hands In Arena →
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
        <button
          type="button"
          className="sd-button sd-primary"
          data-generate-leak-drill-pack="true"
          disabled={packBusy}
          onClick={handleGenerateDrillPack}
        >
          {packBusy ? 'Generating Signed Drill Pack...' : 'Generate Signed Drill Pack From My Mistakes'}
        </button>
        {packResult?.arenaHref && (
          <a
            href={packResult.arenaHref}
            className="sd-button"
            style={{ textDecoration: 'none' }}
          >
            Open Signed Drill Pack →
          </a>
        )}
        {packCopied && (
          <span className={at.small} style={{ color: '#a5dcfb' }}>
            Signed Pack URL Copied To Clipboard
          </span>
        )}
        {packError && (
          <span className={at.small} style={{ color: '#f87171' }}>
            {packError}
          </span>
        )}
      </div>
    </motion.section>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// ANALYZED HAND ROW — replay plus provenance-audited results only
// ═══════════════════════════════════════════════════════════════════════════

function AnalyzedHandRow({ hand, index }) {
  const [expanded, setExpanded] = useState(false);
  const heroActions = hand.actions.filter((a) => a.isHero);
  const heroActionSummary = heroActions.map((a) => a.action).join(' → ') || 'N/A';
  const coaching = gradeHand(hand);
  const tier = coaching.tier || GRADE_TIERS.UNPRICED;

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.03, 1) }}
      className={`sd-panel ${hh.handRow}`}
    >
      <button
        type="button"
        className={hh.handHead}
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <span className={hh.tierBadge} style={{ color: tier.color }} aria-hidden>
          {tier.icon}
        </span>
        <span style={{ minWidth: 0 }}>
          <span className={hh.handCards}>
            {hand.heroCards.map((c, i) => (
              <Card key={i} rank={c[0]?.toUpperCase()} suit={c[1]?.toLowerCase()} size="tiny" />
            ))}
            {hand.board.length > 0 && (
              <>
                <span className={at.small} aria-hidden>|</span>
                {hand.board.map((c, i) => (
                  <Card
                    key={`b${i}`}
                    rank={c[0]?.toUpperCase()}
                    suit={c[1]?.toLowerCase()}
                    size="tiny"
                  />
                ))}
              </>
            )}
          </span>
          <span className={hh.handMeta}>
            <span>
              {hand.gameType} {hand.stakes}
            </span>
            <span aria-hidden>•</span>
            <span>{heroActionSummary}</span>
            {coaching.evLoss > 0 && (
              <>
                <span aria-hidden>•</span>
                <span className={at.down} style={{ fontWeight: 700 }}>
                  -{Number(coaching.evLoss).toFixed(2)} BB Measured Action-EV
                </span>
              </>
            )}
          </span>
        </span>
        <span className={hh.handSide}>
          <span className={hand.result > 0 ? at.up : hand.result < 0 ? at.down : at.small}>
            {hand.result > 0 ? '+' : ''}
            {hand.pot > 0 ? `$${(Number.isFinite(Number(hand.pot)) ? Number(hand.pot) : 0).toFixed(0)}` : ''}
          </span>
          <span style={{ color: tier.color }}>{tier.label}</span>
        </span>
        <span className={hh.chevron} data-open={expanded ? 'true' : undefined} aria-hidden>▼</span>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className={hh.handBody}
          >
            {/* Action Sequence */}
            <div className={at.helpBlock} style={{ marginTop: 0 }}>
              <h3 className={at.label}>Action Sequence</h3>
              {hand.actions.map((a, i) => (
                <div key={i} className={hh.actionLine} data-hero={a.isHero ? 'true' : undefined}>
                  <span>{a.player}</span>
                  <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{a.action}</span>
                  {a.amount > 0 && <span>${(Number.isFinite(Number(a.amount)) ? Number(a.amount) : 0).toFixed(2)}</span>}
                </div>
              ))}
            </div>

            {/* Provenance-complete server audit or a neutral replay-only state. */}
            <div className={at.helpBlock} style={{ marginTop: 0 }}>
              <div className={at.row}>
                <span className={at.tag} style={{ color: tier.color }}>
                  <span aria-hidden>{tier.icon}</span> {tier.label}
                </span>
                {coaching.evLoss > 0 && (
                  <span className={`${at.small} ${at.down}`} style={{ fontWeight: 700 }}>
                    -{Number(coaching.evLoss).toFixed(2)} BB Measured Action-EV
                  </span>
                )}
                {Number.isFinite(coaching.score) && (
                  <span className={at.small} style={{ marginLeft: 'auto' }}>
                    Score: {coaching.score}/100
                  </span>
                )}
              </div>
              <span className={at.label}>
                {coaching.solverVerified
                  ? 'Provenance-Complete Exact-Node Server Audit'
                  : 'Replay Only - No Grade, Value Estimate, Or Recommendation'}
              </span>
              {coaching.tips.map((tip, i) => (
                <div key={i} className={hh.tip} data-type={tip.type}>
                  <span style={{ flexShrink: 0 }} aria-hidden>
                    {tip.type === 'good' ? '✓' : tip.type === 'warning' ? '▲' : ''}
                  </span>
                  <span>{tip.text}</span>
                </div>
              ))}
              <div className={at.row} style={{ justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                {(hand?._solverAudit?.matchedSolverNode?.spotLabHref
                  || hand?.matchedSolverNode?.spotLabHref
                  || hand?._solverAudit?.decisions?.find((d) => d?.matchedSolverNode?.spotLabHref)?.matchedSolverNode?.spotLabHref) && (
                  <a
                    data-open-spot-lab-audit="true"
                    href={
                      hand?._solverAudit?.matchedSolverNode?.spotLabHref
                      || hand?.matchedSolverNode?.spotLabHref
                      || hand?._solverAudit?.decisions?.find((d) => d?.matchedSolverNode?.spotLabHref)?.matchedSolverNode?.spotLabHref
                    }
                    className="sd-button"
                    style={{ textDecoration: 'none' }}
                  >
                    Inspect In Spot Lab →
                  </a>
                )}
                {coaching.solverVerified && ['INACCURACY', 'MISTAKE', 'BLUNDER'].includes(coaching.grade) && (
                  <a
                    data-replay-mistake-arena="true"
                    href={`/hub/training/arena/cash-002?level=1&mode=adaptive&hands=10&position=${encodeURIComponent(String(coaching.position || 'BTN').toUpperCase())}&street=${encodeURIComponent(String(coaching.street || 'flop').toLowerCase())}&source=hh-sister-hands`}
                    className="sd-button"
                    style={{ textDecoration: 'none' }}
                  >
                    Replay My Mistake + 9 Sister Hands In Arena →
                  </a>
                )}
                <a
                  data-train-this-hand="true"
                  data-drill-similar-spot-cta="true"
                  data-hand-id={hand.id}
                  href={
                    hand?._solverAudit?.drillHref ||
                    trainThisHandHref(hand, { source: 'hand-history-upload' })
                  }
                  className="sd-button sd-primary"
                >
                  Train This Hand →
                </a>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════════════════

export default function HandHistoryUploadPage() {
  const router = useRouter();
  useTrainingBus('hand-history-upload');
  const fileInputRef = useRef(null);
  const [parsedHands, setParsedHands] = useState([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [stats, setStats] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null); // { current, total, currentFile }
  const [savedSessions, setSavedSessions] = useState([]);
  const [activeView, setActiveView] = useState('upload'); // 'upload' | 'history'
  const [nlSpotText, setNlSpotText] = useState('');
  const [nlSpotResult, setNlSpotResult] = useState(null);
  const [replayHandId, setReplayHandId] = useState('');
  const [replayPos, setReplayPos] = useState('BTN');
  const [replayStreet, setReplayStreet] = useState('flop');
  const [replayStack, setReplayStack] = useState(100);
  const [replayBusy, setReplayBusy] = useState(false);
  const [replayAuthNeeded, setReplayAuthNeeded] = useState(false);
  const [replayError, setReplayError] = useState('');
  const [replayResult, setReplayResult] = useState(null);

  const handleParseLiveNlSpot = (e) => {
    e.preventDefault();
    setNlSpotResult(parseLivePokerNaturalLanguage(nlSpotText));
  };

  const handleLoadReplaySisterSpots = useCallback(async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const token = await getFreshAccessToken();
    if (!token) {
      setReplayAuthNeeded(true);
      setReplayError('');
      setReplayResult(null);
      return;
    }
    setReplayBusy(true);
    setReplayAuthNeeded(false);
    setReplayError('');
    try {
      const targetHandId = replayHandId.trim() || (parsedHands[0]?.id ? String(parsedHands[0].id) : '');
      const payloadBody = {
        heroPosition: replayPos,
        street: replayStreet,
        stackDepth: Number(replayStack) || 100,
      };
      if (targetHandId) payloadBody.handId = targetHandId;
      const res = await trainingFetch('/api/training/replay-hand-drill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadBody),
      });
      const json = await res.json().catch(() => null);
      if (res.status === 401) {
        setReplayAuthNeeded(true);
        setReplayResult(null);
        return;
      }
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could Not Load Validated Sister Spots Right Now.');
      }
      setReplayResult(json);
    } catch (err) {
      setReplayError(err?.message || 'Unable To Load Sister Spots Right Now.');
      setReplayResult(null);
    } finally {
      setReplayBusy(false);
    }
  }, [parsedHands, replayHandId, replayPos, replayStreet, replayStack]);




  // Load saved session history on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = JSON.parse(localStorage.getItem('hh_sessions') || '[]');
      setSavedSessions(saved);
    } catch (_err) { if (typeof console !== "undefined" && console.warn) console.warn(`[hand-history-upload] swallowed:`, _err); /* TRAIN-CATCH-FIX-1 */ }
  }, []);

  // Save session to Supabase and localStorage
  const saveAnalyzedSession = useCallback(async (hands) => {
    if (!hands || hands.length === 0) return;
    const fullyAuditedHands = hands.filter(hand => gradeHand(hand).solverVerified);
    const verifiedDecisions = fullyAuditedHands
      .flatMap(h => h?._solverAudit?.decisions || [])
      .filter(isProvenanceCompleteAuditedDecision);
    const correctDecisions = verifiedDecisions.filter(d => (
      ['best', 'correct'].includes(String(d.classification).toLowerCase())
    ));
    const mistakeDecisions = verifiedDecisions.filter(d => (
      !['best', 'correct'].includes(String(d.classification).toLowerCase())
    ));
    const measuredDecisions = verifiedDecisions.filter(
      d => d.evLossMeasured === true && Number.isFinite(Number(d.evLoss))
    );
    const measuredEVLoss = measuredDecisions.length > 0
      ? +measuredDecisions.reduce((sum, d) => sum + Number(d.evLoss), 0).toFixed(3)
      : null;
    const solverAccuracy = verifiedDecisions.length > 0
      ? Math.round((correctDecisions.length / verifiedDecisions.length) * 100)
      : null;
    const sessionData = {
      id: `hh-${Date.now()}`,
      game_id: 'hand-history-review',
      authority: verifiedDecisions.length > 0
        ? 'provenance_complete_server_audit'
        : 'replay_only_unpriced',
      timestamp: new Date().toISOString(),
      totalHands: hands.length,
      heroActions: hands.reduce((s, h) => s + h.actions.filter((a) => a.isHero).length, 0),
      withShowdown: hands.filter((h) => h.board.length >= 3).length,
      avgPot: hands.reduce((s, h) => s + h.pot, 0) / hands.length,
      site: hands[0]?.site || 'Unknown',
      solverVerifiedDecisions: verifiedDecisions.length,
      solverAccuracy,
      measuredEVLoss,
      mistakeCount: verifiedDecisions.length > 0 ? mistakeDecisions.length : null,
    };

    // Save to localStorage
    try {
      const prev = JSON.parse(localStorage.getItem('hh_sessions') || '[]');
      const updated = [sessionData, ...prev].slice(0, 20); // Keep last 20
      localStorage.setItem('hh_sessions', JSON.stringify(updated));
      setSavedSessions(updated);
    } catch (_err) { if (typeof console !== "undefined" && console.warn) console.warn(`[hand-history-upload] swallowed:`, _err); /* TRAIN-CATCH-FIX-1 */ }

    // Save an explicitly non-authoritative activity note. The server audit
    // evidence already persists through audit-hand-history; this tool record
    // must not create a second client-authored score/progress authority.
    try {
      const token = await getFreshAccessToken();
      if (token) {
        await savePracticeSession('hand-history-upload', {
            gameId: 'hand-history-review',
            gameName: `Hand History Review (${sessionData.totalHands} hands)`,
            handsPlayed: sessionData.totalHands,
            context: {
              site: sessionData.site,
              totalHands: sessionData.totalHands,
              solverVerifiedDecisions: sessionData.solverVerifiedDecisions,
              practiceOnly: true,
            },
        });
      }
    } catch (_err) { if (typeof console !== "undefined" && console.warn) console.warn(`[hand-history-upload] swallowed:`, _err); /* TRAIN-CATCH-FIX-1 */ }
  }, []);

  const handleFile = useCallback(async (file) => {
    if (!file) return [];
    const text = await file.text();
    const parsed = parseHandHistory(text);
    try {
      const token = await getFreshAccessToken();
      if (!token || parsed.length === 0) return parsed;
      let response = await trainingFetch('/api/training/audit-hand-history', {
        method: 'POST',
        body: JSON.stringify({ handHistoryText: text }),
      });
      if (response.status === 429) {
        const ra = Number(response.headers?.get?.('Retry-After'));
        const waitMs = Math.min(61_000, Math.max(2_500, Number.isFinite(ra) && ra > 0 ? ra * 1000 : 5_000));
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        response = await trainingFetch('/api/training/audit-hand-history', {
          method: 'POST',
          body: JSON.stringify({ handHistoryText: text }),
        });
      }
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.error || 'Solver audit failed');
      if (payload.persisted !== true || payload.evidenceReconciled !== true) {
        throw new Error('Server audit evidence was not durably reconciled');
      }
      const byId = new Map((payload.analyses || []).map(a => [String(a.handId), a]));
      return parsed.map(hand => ({ ...hand, _solverAudit: byId.get(String(hand.id)) || null }));
    } catch (error) {
      console.warn('[HH] Verified solver audit unavailable:', error.message);
      return parsed;
    }
  }, []);

  const handleFiles = useCallback(
    async (files) => {
      if (!files || files.length === 0) return;
      setIsAnalyzing(true);
      const fileList = Array.from(files);
      let accumulated = [...parsedHands];

      for (let i = 0; i < fileList.length; i++) {
        if (i > 0 && fileList.length > 20) {
          await new Promise((resolve) => setTimeout(resolve, 2_500));
        }
        setUploadProgress({ current: i, total: fileList.length, currentFile: fileList[i].name });
        const hands = await handleFile(fileList[i]);
        accumulated = [...accumulated, ...hands];
        setParsedHands([...accumulated]);
      }

      setUploadProgress({
        current: fileList.length,
        total: fileList.length,
        currentFile: 'Complete',
      });

      const totalHands = accumulated.length;
      const heroActions = accumulated.reduce(
        (sum, h) => sum + h.actions.filter((a) => a.isHero).length,
        0
      );
      const withShowdown = accumulated.filter((h) => h.board.length >= 3).length;
      const detectedSite = accumulated[0]?.site || 'Unknown';

      setStats({
        totalHands,
        heroActions,
        withShowdown,
        avgPot: totalHands > 0 ? accumulated.reduce((s, h) => s + h.pot, 0) / totalHands : 0,
        detectedSite,
      });

      await saveAnalyzedSession(accumulated);

      setIsAnalyzing(false);
      setUploadProgress(null);
    },
    [parsedHands, handleFile, saveAnalyzedSession]
  );

  const onDrop = useCallback(
    (e) => {
      e.preventDefault();
      setDragOver(false);
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) handleFiles(files);
    },
    [handleFiles]
  );

  const querySource = typeof router.query?.source === 'string' ? router.query.source.trim() : '';
  const queryLeak = typeof router.query?.leak === 'string' ? router.query.leak.trim() : '';
  const isPaSource = querySource.startsWith('personal-assistant') || querySource.startsWith('assistant-sandbox');
  const backHref = isPaSource
    ? (queryLeak ? `/hub/personal-assistant/leaks?leak=${encodeURIComponent(queryLeak)}` : '/hub/personal-assistant/leaks')
    : '/hub/training';
  const backLabel = isPaSource ? 'Back To Personal Assistant' : 'Back To Training';

  return (
    <>
      {/* AEO phase 3 (2026-09-18): this page had a bare <Head> with a title
          and a description and nothing else, so it served no canonical, no
          robots directive and no structured data, while the Jarvis summary
          linked to it. The title also led with "Provenance-Audited", which
          names the mechanism rather than the job a player came to do. */}
      <SEOHead
        title="Upload A Hand History And Get It Graded"
        description="Import Poker Hand Histories From PokerStars, GGPoker, ACR, Or 888, Replay Every Street, And Review Provenance-Complete Exact-Node Server Audits Free."
        canonical="/hub/training/hand-history-upload"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(HHU_FAQ_SCHEMA).replace(/</g, '\\u003c'),
        }}
      />
      <div className={at.shell}>
        <TrainingPageHead slug="training-hand-history-upload" note="Replay Every Hand · Grade Only Provenance-Complete Server Audits" backHref={backHref} backLabel={isPaSource ? "Back To Personal Assistant" : "Training"} />

        <div className={at.page}>

          {/* View Tabs */}
          <div className={at.segmented} role="group" aria-label="Hand History Views">
            {[
              { key: 'upload', label: 'Upload & Review' },
              { key: 'history', label: `History (${savedSessions.length})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                className="sd-button"
                aria-pressed={activeView === tab.key}
                onClick={() => setActiveView(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Upload Progress Bar */}
          {uploadProgress && (
            <motion.section
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className={`sd-panel ${at.panel} ${at.tight}`}
              role="status"
            >
              <span className={at.eyebrow}>Parsing: {uploadProgress.currentFile}</span>
              <div className={at.track}>
                <motion.div
                  className={at.fill}
                  initial={{ width: 0 }}
                  animate={{ width: `${(uploadProgress.current / uploadProgress.total) * 100}%` }}
                />
              </div>
              <span className={at.small}>
                {uploadProgress.current} / {uploadProgress.total} Files Processed
              </span>
            </motion.section>
          )}

          {/* Session History View */}
          {activeView === 'history' ? (
            <div className={at.list}>
              {savedSessions.length === 0 ? (
                <TrainerEmptyState
                  variant="no-data"
                  title="No Saved Sessions Yet"
                  message="Upload Hand Histories To Get Started."
                  compact
                />
              ) : (
                savedSessions.map((session, i) => (
                  <article key={session.id || i} className={`sd-panel ${hh.sessionRow}`}>
                    <div style={{ minWidth: 0 }}>
                      <h3 className={at.subTitle}>
                        {countLabel(session.totalHands, 'Hand')} From {session.site}
                      </h3>
                      <p className={at.small}>
                        {new Date(session.timestamp).toLocaleDateString()} • {session.heroActions}{' '}
                        Decisions • Avg Pot ${(Number.isFinite(Number(session.avgPot)) ? Number(session.avgPot) : 0).toFixed(0) || 'N/A'}
                      </p>
                      <p className={at.small}>
                        {session.authority === 'provenance_complete_server_audit'
                          ? `${session.solverVerifiedDecisions || 0} Provenance-Complete Decisions`
                          : 'Replay Only · No Audited Grade Or Value Estimate'}
                      </p>
                    </div>
                    <strong className={at.metricValue} data-tone="ice" style={{ fontSize: '1.1rem' }}>
                      {session.withShowdown || 0} SD
                    </strong>
                  </article>
                ))
              )}
            </div>
          ) : (
            <>
              {/* Upload Zone */}
              {parsedHands.length === 0 && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`sd-panel ${hh.drop}`}
                  data-drag={dragOver ? 'true' : undefined}
                >
                  <span className={hh.dropIcon} aria-hidden>
                    {isAnalyzing ? <Loader2 size={44} /> : <FolderOpen size={44} />}
                  </span>
                  <span className={hh.dropTitle}>
                    {isAnalyzing ? 'Analyzing...' : 'Drop Hand History File Here'}
                  </span>
                  <span className={at.small}>
                    Supports .Txt, .Log &amp; .Hh Files From ClubGG, PokerStars, GGPoker, ACR/WPN, Ignition/Bovada &amp; 888poker - Select Multiple Files For Bulk Session Review
                  </span>
                  <span className={`sd-button sd-primary ${hh.dropCta}`}>
                    Browse Files
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.log,.hh"
                    multiple
                    onChange={(e) => handleFiles(e.target.files)}
                    className={hh.hidden}
                  />
                </motion.button>
              )}

              {/* Live-Poker Natural-Language Spot Entry */}
              <section
                className={`sd-panel ${at.panel}`}
                data-live-nl-spot-entry="true"
                aria-labelledby="live-nl-spot-heading"
              >
                <h2 id="live-nl-spot-heading" className={at.sectionTitle} style={{ marginBottom: 4 }}>
                  Live-Poker Natural-Language Spot Entry
                </h2>
                <p className={at.small} style={{ margin: '0 0 8px' }}>
                  Describe Any Live Casino Hand In Plain English (Example: &quot;2/5 200bb Eff, UTG Opens, Hero BTN 3-Bets With A5s, Flop Ks 9d 4c&quot;) To Launch Instant Spot Lab Or Arena Drills.
                </p>
                <form onSubmit={handleParseLiveNlSpot} style={{ display: 'grid', gap: 8 }}>
                  <textarea
                    rows={2}
                    value={nlSpotText}
                    onChange={(e) => setNlSpotText(e.target.value)}
                    aria-label="Live Poker Hand Natural Language Description"
                    placeholder="2/5 $1000 Eff, CO Opens, Hero BTN 3-Bets With As 5s, Flop Ks 9d 4c..."
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 6,
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      background: '#0f172a',
                      color: '#E4E6EB',
                      fontSize: 13,
                      resize: 'vertical',
                    }}
                  />
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button type="submit" className="sd-button sd-primary" disabled={!nlSpotText.trim()}>
                      Parse Live Hand Spot
                    </button>
                    {nlSpotResult?.ok && (
                      <>
                        <a href={nlSpotResult.spotLabHref} className="sd-button" style={{ textDecoration: 'none' }}>
                          Open In Spot Lab →
                        </a>
                        <a href={nlSpotResult.arenaHref} className="sd-button sd-primary" style={{ textDecoration: 'none' }}>
                          Drill In Arena →
                        </a>
                      </>
                    )}
                  </div>
                </form>
                {nlSpotResult && (
                  <div
                    role="status"
                    style={{
                      marginTop: 8,
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: 'rgba(15, 23, 42, 0.78)',
                      border: nlSpotResult.ok ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid rgba(239, 68, 68, 0.4)',
                      fontSize: 12,
                      color: '#E4E6EB',
                    }}
                  >
                    {nlSpotResult.ok ? (
                      <div style={{ display: 'grid', gap: 4 }}>
                        <strong style={{ color: '#38BDF8' }}>{nlSpotResult.actionSummary}</strong>
                        {nlSpotResult.warnings?.length > 0 && (
                          <span style={{ color: '#94A3B8' }}>{nlSpotResult.warnings.join(' · ')}</span>
                        )}
                      </div>
                    ) : (
                      <span style={{ color: '#EF4444' }}>{nlSpotResult.error}</span>
                    )}
                  </div>
                )}
              </section>

              {/* Token-Guarded Replay Logged Hand + 9 Sister Spots Launcher */}
              <section
                className={`sd-panel ${at.panel}`}
                data-hhu-replay-sister-spots="true"
                aria-labelledby="hhu-replay-sister-heading"
              >
                <div style={{ display: 'grid', gap: 6 }}>
                  <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#00D4FF' }}>
                    PioSOLVER 3.8.0 Validated Sister Boards
                  </p>
                  <h2 id="hhu-replay-sister-heading" className={at.sectionTitle} style={{ margin: 0 }}>
                    Replay Logged Hand + 9 Sister Spots
                  </h2>
                  <p className={at.small} style={{ margin: 0 }}>
                    Pair Any Audited Hand ID Or Custom Seat, Street, And Stack Depth With Up To 9 Validated PioSOLVER Sister Spots In One Focused Arena Session.
                  </p>
                </div>

                <form onSubmit={handleLoadReplaySisterSpots} style={{ display: 'grid', gap: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94a3b8' }}>
                      <span>Audited Hand ID (Optional)</span>
                      <input
                        type="text"
                        value={replayHandId}
                        onChange={(e) => setReplayHandId(e.target.value)}
                        placeholder="UUID Or Hand #"
                        style={{
                          padding: '8px 10px',
                          borderRadius: 6,
                          border: '1px solid rgba(56, 189, 248, 0.28)',
                          background: '#071321',
                          color: '#E4E6EB',
                          fontSize: 13,
                        }}
                      />
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94a3b8' }}>
                      <span>Hero Position</span>
                      <select
                        value={replayPos}
                        onChange={(e) => setReplayPos(e.target.value)}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 6,
                          border: '1px solid rgba(56, 189, 248, 0.28)',
                          background: '#071321',
                          color: '#E4E6EB',
                          fontSize: 13,
                        }}
                      >
                        {['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB'].map((pos) => (
                          <option key={pos} value={pos}>{pos}</option>
                        ))}
                      </select>
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94a3b8' }}>
                      <span>Target Street</span>
                      <select
                        value={replayStreet}
                        onChange={(e) => setReplayStreet(e.target.value)}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 6,
                          border: '1px solid rgba(56, 189, 248, 0.28)',
                          background: '#071321',
                          color: '#E4E6EB',
                          fontSize: 13,
                        }}
                      >
                        <option value="flop">Flop</option>
                        <option value="turn">Turn</option>
                        <option value="river">River</option>
                      </select>
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94a3b8' }}>
                      <span>Effective Stack (BB)</span>
                      <select
                        value={replayStack}
                        onChange={(e) => setReplayStack(Number(e.target.value))}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 6,
                          border: '1px solid rgba(56, 189, 248, 0.28)',
                          background: '#071321',
                          color: '#E4E6EB',
                          fontSize: 13,
                        }}
                      >
                        {[20, 40, 60, 100, 150, 200].map((bb) => (
                          <option key={bb} value={bb}>{bb}BB</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="submit"
                      className="sd-button sd-primary"
                      disabled={replayBusy}
                    >
                      {replayBusy ? 'Loading Validated Sister Spots...' : 'Load Logged Hand + 9 Sister Spots'}
                    </button>
                    {(replayResult?.drillHref || replayResult?.drillLaunchHref) && (
                      <Link
                        href={replayResult.drillHref || replayResult.drillLaunchHref}
                        className="sd-button"
                        style={{ textDecoration: 'none', color: '#38BDF8', borderColor: '#38BDF8' }}
                      >
                        Launch Replay + {replayResult.sisterCount || 0} Sister Spots In Arena
                      </Link>
                    )}
                  </div>
                </form>

                {replayAuthNeeded && (
                  <div
                    role="status"
                    style={{
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: '#071321',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      fontSize: 13,
                      color: '#E4E6EB',
                    }}
                  >
                    <span>Sign In To Load Your Logged Hand And 9 Validated PioSOLVER Sister Spots.</span>
                    <Link
                      href="/auth/login?redirect=/hub/training/hand-history-upload"
                      className="sd-button sd-primary"
                      style={{ textDecoration: 'none', fontSize: 12 }}
                    >
                      Sign In To Launch
                    </Link>
                  </div>
                )}

                {replayError && (
                  <p role="alert" style={{ margin: 0, fontSize: 13, color: '#EF4444' }}>
                    {replayError}
                  </p>
                )}

                {replayResult && (
                  <div
                    role="status"
                    style={{
                      padding: '12px 14px',
                      borderRadius: 6,
                      background: '#040d18',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 13, color: '#38BDF8' }}>
                      Loaded Anchor Spot ({replayResult.anchorSpot?.heroPosition || replayPos} · {String(replayResult.anchorSpot?.street || replayStreet).toUpperCase()} · {replayResult.anchorSpot?.stackDepth || replayStack}BB) With {countLabel(replayResult.sisterCount || 0, 'Sister Spot')}
                    </strong>
                    {Array.isArray(replayResult.sisterSpots) && replayResult.sisterSpots.length > 0 ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {replayResult.sisterSpots.map((spot) => {
                          const rawHref = spot.drillHref || `/hub/training/arena/cash-002?level=1&source=replay_hand_sister`;
                          const spotHref = spot.id && !rawHref.includes('artifactId=')
                            ? `${rawHref}${rawHref.includes('?') ? '&' : '?'}artifactId=${encodeURIComponent(spot.id)}`
                            : rawHref;
                          return (
                            <Link
                              key={spot.id}
                              href={spotHref}
                              className="sd-button"
                              style={{ textDecoration: 'none', fontSize: 12, padding: '5px 10px' }}
                            >
                              {(spot.board || []).join(' ') || spot.street.toUpperCase()} ({spot.stackDepth}BB)
                            </Link>
                          );
                        })}
                      </div>
                    ) : (
                      <span style={{ fontSize: 12, color: '#94a3b8' }}>
                        No Validated Sister Boards Matched That Exact Street And Stack Bucket Yet. Launch Your Anchor Spot Directly Above.
                      </span>
                    )}
                  </div>
                )}
              </section>

              {/* Stats Summary */}
              {stats && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className={`${at.metrics} ${at.metrics2}`}
                >
                  {[
                    { label: 'Hands', value: stats.totalHands },
                    { label: 'Actions', value: stats.heroActions },
                    { label: 'Showdowns', value: stats.withShowdown },
                    { label: 'Avg Pot', value: `$${(Number.isFinite(Number(stats.avgPot)) ? Number(stats.avgPot) : 0).toFixed(0)}` },
                  ].map((s, i) => (
                    <div key={i} className={`sd-metric ${at.metric}`}>
                      <strong className={at.metricValue}>{s.value}</strong>
                      <span className={at.metricLabel}>{s.label}</span>
                    </div>
                  ))}
                </motion.div>
              )}

              {/* Leak Report */}
              {parsedHands.length > 0 && <LeakReport hands={parsedHands} />}

              {/* Parsed Hands List */}
              {parsedHands.length > 0 && (
                <>
                  <div className={at.panelHead}>
                    <h2 className={at.sectionTitle}>
                      {countLabel(parsedHands.length, 'Hand')} Parsed
                    </h2>
                    <button
                      type="button"
                      className={`sd-button ${at.compact}`}
                      onClick={() => {
                        setParsedHands([]);
                        setStats(null);
                      }}
                    >
                      Upload New File
                    </button>
                  </div>
                  <div className={at.list}>
                    {parsedHands.slice(0, 50).map((hand, i) => (
                      <AnalyzedHandRow key={hand.id} hand={hand} index={i} />
                    ))}
                  </div>
                  {parsedHands.length > 50 && (
                    <p className={at.small} style={{ textAlign: 'center' }}>
                      Showing First 50 Of {countLabel(parsedHands.length, 'Hand')}
                    </p>
                  )}
                </>
              )}
            </> /* end activeView === 'upload' */
          )}

          {/* Server-Rendered Educational Methodology & FAQ Guide */}
          <section
            data-hhu-seo-guide="true"
            aria-labelledby="hhu-methodology-heading"
            style={{
              marginTop: 24,
              padding: '22px 20px',
              borderRadius: 8,
              background: '#0a1a2b',
              border: '1px solid rgba(56, 189, 248, 0.24)',
              color: '#E4E6EB',
              display: 'grid',
              gap: 18,
            }}
          >
            <header style={{ display: 'grid', gap: 6 }}>
              <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF' }}>
                Provenance-Audited Hand History Review
              </p>
              <h2 id="hhu-methodology-heading" style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#E4E6EB', lineHeight: 1.3 }}>
                How Exact-Node Hand History Auditing Converts Raw Sessions Into Structured GTO Drills
              </h2>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: '#94a3b8' }}>
                Reviewing Poker Hand Histories Works Only When Grading Reflects Real Game Tree Math Instead Of Arbitrary Heuristic Guesses. Smarter.Poker Combines Multi-Site Hand Parsing, Strict Server-Side Exact-Node Verification, Session Street Hotspots, And One-Click Sister-Spot Drilling So Every Leak You Uncover Feeds Directly Into Repeatable Muscle Memory.
              </p>
            </header>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  1. Multi-Site Parsing And Natural-Language Input
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Drop Single Or Bulk Hand History Files From PokerStars, GGPoker, ClubGG, ACR, Ignition, Bovada, And 888poker For Instant Street-By-Street Replay. Live Casino Players Who Do Not Have Text Logs Can Enter Plain-English Hand Descriptions To Jump Straight Into Pro Spot Lab Or Targeted Arena Practice.
                </p>
              </article>

              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  2. Zero-Hallucination Exact-Node Grading
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Every Audited Hero Decision Is Verified Against Validated PioSOLVER 3.8.0 Artifacts On The Server Before Earning A Best, Correct, Inaccuracy, Mistake, Or Blunder Tier And Measured Big Blind EV Loss. Hands Outside Supported Exact Trees Remain Transparent Replay-Only Entries Without Invented Grades.
                </p>
              </article>

              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  3. Signed Drill Packs And 9 Sister Spots
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Turn Your Worst Audited Hands Into Shareable 15-Hand Signed Drill Packs Or Pair Your Logged Hand With Up To 9 Validated Sister Boards Matching Your Exact Street And Stack Bucket. Practicing Related Textures Side By Side Builds Durable Intuition Across Dry, Paired, Monotone, And Connected Runouts.
                </p>
              </article>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link href="/hub/training/spot-lab" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Inspect Boards In Pro Spot Lab
              </Link>
              <Link href="/hub/training/weakness-scanner" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Open Weakness Scanner
              </Link>
              <Link href="/hub/personal-assistant/leaks" style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Track Persistent Leaks
              </Link>
              <Link href="/hub/training/custom-solve" style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Queue Custom PioSOLVER Spots
              </Link>
            </div>

            <div style={{ display: 'grid', gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#E4E6EB' }}>
                Frequently Asked Questions
              </h3>
              {HHU_SEO_FAQS.map((faq) => (
                <article
                  key={faq.q}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 6,
                    background: '#040d18',
                    border: '1px solid rgba(56, 189, 248, 0.16)',
                    display: 'grid',
                    gap: 6,
                  }}
                >
                  <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#38BDF8', lineHeight: 1.4 }}>
                    {faq.q}
                  </h4>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                    {faq.a}
                  </p>
                </article>
              ))}
            </div>
          </section>
        </div>
        <HubPageSummary page="training-hand-history-upload" />
      </div>
    </>
  );
}
