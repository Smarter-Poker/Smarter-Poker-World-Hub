/**
 * ChallengeFriendDuelCard.jsx
 * ===========================================================================
 * Zero-login 5-hand deterministic Friend Duel widget for /hub/training/academy.
 * Activated via ?challenge=showdown&seed=... or ?challenge=floor&seed=...
 * or toggled directly from the Academy Command Center.
 *
 * - Deterministic seeded PRNG guarantees two friends opening the exact same
 *   challenge URL face the exact same 5 hands or TDA floor rulings.
 * - Showdown mode renders 3 buttons directly in JSX (Hero Wins / Opponent
 *   Wins / Split Pot) with zero inline 3-option arrays.
 * - Floor mode presents 4-option TDA live-table rulings.
 * ===========================================================================
 */

import { AcademySpotHelp } from './AcademySpotReport';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Gavel,
  RefreshCw,
  Scale,
  Share2,
  ShieldCheck,
  Swords,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import AcademyHandDiagram from './AcademyHandDiagram';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';
import { shareOrCopy } from '../../../lib/academy/shareUtils';
import { authedFetch } from '../../../lib/authUtils';
import { FIRST_LESSON_HREF } from '../../../content/academy/lessonRegistry.mjs';

const SERVER_DUEL_CODE_RE = /^SP-D-[A-Z0-9]{4,24}$/i;

function makeSeededPrng(seedStr) {
  let h = 2166136261 >>> 0;
  const s = String(seedStr || 'Z2H-DUEL-1');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(items, rand) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function generateFreshSeed() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'SP-';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function sanitizeChallengerName(raw) {
  const cleaned = String(raw || '')
    .replace(/[<>"'`\u2013\u2014]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned || 'Academy Player';
}

function sanitizeDuelSeed(raw) {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
  return cleaned || 'Z2H-DUEL-1';
}

export function encodeDuelPayload({
  v = 1,
  name = 'Academy Player',
  score = 0,
  total = 5,
  seed = 'Z2H-DUEL-1',
  mode = 'showdown',
} = {}) {
  const safeTotal = Math.min(10, Math.max(1, Math.round(Number(total) || 5)));
  const safeScore = Math.min(safeTotal, Math.max(0, Math.round(Number(score) || 0)));
  const payload = {
    v: Number(v) === 1 ? 1 : 1,
    name: sanitizeChallengerName(name),
    score: safeScore,
    total: safeTotal,
    seed: sanitizeDuelSeed(seed),
    mode: mode === 'floor' ? 'floor' : 'showdown',
  };
  const jsonStr = JSON.stringify(payload);
  try {
    let b64 = '';
    if (typeof window !== 'undefined' && typeof window.btoa === 'function') {
      const utf8Bytes = encodeURIComponent(jsonStr).replace(/%([0-9A-F]{2})/g, (_, hex) =>
        String.fromCharCode(parseInt(hex, 16))
      );
      b64 = window.btoa(utf8Bytes);
    } else if (typeof Buffer !== 'undefined') {
      b64 = Buffer.from(jsonStr, 'utf8').toString('base64');
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch {
    return '';
  }
}

export function decodeDuelPayload(encoded) {
  const raw = String(encoded || '').trim();
  if (!raw || raw.length > 512) return null;
  try {
    const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    let jsonStr = '';
    if (typeof window !== 'undefined' && typeof window.atob === 'function') {
      const binary = window.atob(padded);
      const pctEncoded = Array.from(binary)
        .map((ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, '0')}`)
        .join('');
      jsonStr = decodeURIComponent(pctEncoded);
    } else if (typeof Buffer !== 'undefined') {
      jsonStr = Buffer.from(padded, 'base64').toString('utf8');
    }
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || Number(parsed.v) !== 1) return null;
    if (!parsed.seed || typeof parsed.seed !== 'string') return null;
    const safeTotal = Math.min(10, Math.max(1, Math.round(Number(parsed.total) || 5)));
    const safeScore = Math.min(safeTotal, Math.max(0, Math.round(Number(parsed.score) || 0)));
    return {
      v: 1,
      name: sanitizeChallengerName(parsed.name),
      score: safeScore,
      total: safeTotal,
      seed: sanitizeDuelSeed(parsed.seed),
      mode: parsed.mode === 'floor' ? 'floor' : 'showdown',
    };
  } catch {
    return null;
  }
}

const SHOWDOWN_POOL = [
  {
    id: 'duel-sd-1',
    tag: 'Royal Flush Vs Straight Flush',
    heroCards: ['As', '2c'],
    villainCards: ['9s', '8c'],
    board: ['Ks', 'Qs', 'Js', 'Ts', '4h'],
    winner: 'hero',
    heroHand: 'Royal Flush (A-K-Q-J-T Of Spades)',
    villainHand: 'King-High Straight Flush (K-Q-J-T-9)',
    explanation:
      'The ace of spades gives Hero a royal flush. The opponent’s king-high straight flush falls one rank short.',
  },
  {
    id: 'duel-sd-2',
    tag: 'Four Of A Kind Kicker Battle',
    heroCards: ['Ks', 'Kh'],
    villainCards: ['Ad', '3c'],
    board: ['Qs', 'Qh', 'Qd', 'Qc', '4s'],
    winner: 'opponent',
    heroHand: 'Four Queens, King Kicker',
    villainHand: 'Four Queens, Ace Kicker',
    explanation:
      'Four queens on the board leave room for just one kicker. The opponent’s ace beats the king Hero plays.',
  },
  {
    id: 'duel-sd-3',
    tag: 'Full House Trips Tiebreaker',
    heroCards: ['Jd', '3c'],
    villainCards: ['8s', 'Ah'],
    board: ['Js', 'Jh', '8d', '8c', '2s'],
    winner: 'hero',
    heroHand: 'Full House (Jacks Full Of Eights)',
    villainHand: 'Full House (Eights Full Of Jacks)',
    explanation:
      'Compare the three matching cards first. Jacks full of eights beats eights full of jacks.',
  },
  {
    id: 'duel-sd-4',
    tag: 'Flush Vs Straight',
    heroCards: ['Ts', '6h'],
    villainCards: ['6d', '3d'],
    board: ['Jd', '9d', '8c', '7d', '2s'],
    winner: 'opponent',
    heroHand: 'Jack-High Straight (J-T-9-8-7)',
    villainHand: 'Jack-High Flush (Diamonds)',
    explanation:
      'Hero makes a jack-high straight. The opponent uses both diamonds with the three diamonds on the board to make a flush, which ranks higher.',
  },
  {
    id: 'duel-sd-5',
    tag: 'Three Pairs On The River',
    heroCards: ['Qc', '2d'],
    villainCards: ['Ad', '3c'],
    board: ['Ks', 'Kh', '7d', '7c', '2s'],
    winner: 'opponent',
    heroHand: 'Two Pair (Kings & Sevens, Queen Kicker)',
    villainHand: 'Two Pair (Kings & Sevens, Ace Kicker)',
    explanation:
      'Only two pairs fit into five cards. Both players use the kings and sevens on the board. The opponent’s ace beats Hero’s queen as the kicker.',
  },
  {
    id: 'duel-sd-6',
    tag: 'Playing The Board',
    heroCards: ['9c', '8d'],
    villainCards: ['7h', '6s'],
    board: ['As', 'Kd', 'Qh', 'Jc', 'Ts'],
    winner: 'split',
    heroHand: 'Ace-High Broadway Straight (Board)',
    villainHand: 'Ace-High Broadway Straight (Board)',
    explanation:
      'The board already makes an ace-high straight. Neither player can improve on it, so they split the pot.',
  },
  {
    id: 'duel-sd-7',
    tag: 'Wheel Straight Vs Six-High Straight',
    heroCards: ['Ad', '2h'],
    villainCards: ['6c', '2s'],
    board: ['5s', '4d', '3c', '9h', 'Ks'],
    winner: 'opponent',
    heroHand: 'Five-High Wheel Straight (A-2-3-4-5)',
    villainHand: 'Six-High Straight (2-3-4-5-6)',
    explanation:
      'The ace counts as one in the wheel, a five-high straight. The opponent’s six-high straight wins.',
  },
  {
    id: 'duel-sd-8',
    tag: 'Set Vs Top Two Pair',
    heroCards: ['7h', '7d'],
    villainCards: ['Ah', 'Js'],
    board: ['Ac', 'Jd', '7s', '4h', '2c'],
    winner: 'hero',
    heroHand: 'Three Of A Kind (Set Of Sevens)',
    villainHand: 'Two Pair (Aces & Jacks)',
    explanation:
      'Hero’s pocket sevens and the seven on the board make a set. That beats the opponent’s two pair, aces and jacks.',
  },
  {
    id: 'duel-sd-9',
    tag: 'Shared Kickers Split Pot',
    heroCards: ['Ah', '9c'],
    villainCards: ['Ad', '8s'],
    board: ['Ac', 'Ks', 'Qh', 'Jd', '3c'],
    winner: 'split',
    heroHand: 'Pair Of Aces (K-Q-J Kickers)',
    villainHand: 'Pair Of Aces (K-Q-J Kickers)',
    explanation:
      'Both players have a pair of aces with king, queen and jack kickers. Neither the nine nor the eight plays, so they split the pot.',
  },
  {
    id: 'duel-sd-10',
    tag: 'One-Card Flush Vs Two-Card Flush',
    heroCards: ['Kh', '4d'],
    villainCards: ['Qh', 'Th'],
    board: ['Ah', 'Jh', '7h', '3h', '2c'],
    winner: 'hero',
    heroHand: 'Ace-King High Flush (Hearts)',
    villainHand: 'Ace-Queen High Flush (Hearts)',
    explanation:
      'In Hold’em you can use zero, one or both hole cards. Both flushes start with the ace. Hero’s king of hearts beats the opponent’s queen at the second card.',
  },
];

const FLOOR_POOL = [
  {
    id: 'duel-fl-1',
    ruleRef: 'TDA Rule 46 · Oversized Chip',
    title: 'Silent Single Oversized Chip',
    incident:
      'Facing a 15-chip flop bet, Seat 4 says nothing and drops one silent 100-value chip across the betting line.',
    options: [
      'Call of 15 chips - dealer returns 85 in change',
      'Raise to 100 chips automatically because a 100-value chip crossed the line',
      'Minimum raise to 30 chips with 70 change returned',
      'Seat 4 is forced to fold for failing to announce an action',
    ],
    correctText: 'Call of 15 chips - dealer returns 85 in change',
    rationale:
      'Under TDA Rule 46, one oversized chip placed silently facing this bet calls 15. The dealer returns 85.',
  },
  {
    id: 'duel-fl-2',
    ruleRef: 'TDA Rules 44 And 58 · String Raises',
    title: 'The Two-Motion String Raise',
    incident:
      'Facing a 25-chip bet, Seat 6 says nothing, pushes 25 chips forward, pauses, and reaches back to grab 50 more.',
    options: [
      'Only the first 25-chip call stands; the extra 50 chips must be pulled back',
      'The full 75-chip raise stands because Seat 6 clearly wanted to raise',
      'The dealer kills the hand immediately',
      'The dealer splits the pot and redeals the turn',
    ],
    correctText: 'Only the first 25-chip call stands; the extra 50 chips must be pulled back',
    rationale:
      'To raise in no-limit play, put out the full amount in one motion or declare the total first. The first motion here was a call.',
  },
  {
    id: 'duel-fl-3',
    ruleRef: 'TDA Rule 46 · Declared Raise With One Chip',
    title: 'Verbal Raise Plus One Chip',
    incident:
      'Facing a 20-chip bet, Seat 3 clearly says "Raise" in turn and places a single 100-value chip forward without stating a smaller total.',
    options: [
      'Raise to 100 chips - verbal Raise overrides the silent one-chip call rule',
      'Still only a 20-chip call because just one chip entered the pot',
      'Seat 3 picks any raise size after watching Seat 4 react',
      'Seat 3 forfeits the 100-value chip as a dead penalty',
    ],
    correctText: 'Raise to 100 chips - verbal Raise overrides the silent one-chip call rule',
    rationale:
      'Seat 3 declared a raise without an amount. In no-limit play the single chip raises the total to 100.',
  },
  {
    id: 'duel-fl-4',
    ruleRef: 'TDA Rule 55 · Action Out Of Turn',
    title: 'Betting Out Of Turn Then Check',
    incident:
      'Seats 3, 5 and 7 are still in the hand. Seat 5 jumps ahead of Seat 3 and announces "Bet 40." Action backs up to Seat 3, who checks.',
    options: [
      'The bet of 40 stands because Seat 3 checked',
      'Seat 5 takes the 40 chips back and chooses freely again',
      'Seat 5 must fold immediately as a penalty',
      'The turn card is burned and replaced',
    ],
    correctText: 'The bet of 40 stands because Seat 3 checked',
    rationale:
      'With three players still in the hand, TDA Rule 55A makes this bet binding. The check did not change the action.',
  },
  {
    id: 'duel-fl-5',
    ruleRef: 'TDA Rule 67 · Protecting Hands',
    title: 'Unprotected Cards Swept Into Muck',
    incident:
      'Seat 1 leaves unprotected Pocket Aces near the betting line and the dealer sweeps them indistinguishably into the muck.',
    options: [
      'The hand is dead - players are solely responsible for protecting their cards',
      'Floor digs through the muck and hands back two Aces',
      'Seat 1 receives a refund of every chip placed in the pot',
      'Dealer deals two replacement cards from the deck',
    ],
    correctText: 'The hand is dead - players are solely responsible for protecting their cards',
    rationale:
      'The dealer cannot identify the cards with certainty. Keep live cards visible and protected, especially near the dealer.',
  },
  {
    id: 'duel-fl-6',
    ruleRef: 'TDA Rule 18 · Showdown Order',
    title: 'Who Tables First At Showdown',
    incident:
      'On the river, Seat 7 bets 60 chips and Seat 2 calls. Neither player is all-in. Both wait for the other to reveal cards first.',
    options: [
      'Seat 7 shows first as the last aggressor on the final street',
      'Seat 2 shows first because Seat 2 sits closer to the left of the Button',
      'Both players reveal one card at a time simultaneously',
      'The player with the larger remaining stack shows first',
    ],
    correctText: 'Seat 7 shows first as the last aggressor on the final street',
    rationale:
      'The last bettor or raiser on the river shows first. Only if the river checks through does showdown start left of the Button.',
  },
  {
    id: 'duel-fl-7',
    ruleRef: 'TDA Rule 13 · Cards Speak',
    title: 'Misdeclared Tabled Winning Hand',
    incident:
      'Seat 2 tables a winning Straight face-up on the felt while accidentally saying "Just Seven-high." Seat 4 tables a Pair of Kings.',
    options: [
      'Seat 2 wins the pot - tabled cards speak for themselves',
      'Seat 4 wins because Seat 2 misspoke verbally',
      'The pot is split due to the misdeclaration',
      'The pot stays dead for the next hand',
    ],
    correctText: 'Seat 2 wins the pot - tabled cards speak for themselves',
    rationale:
      'Once both cards are properly tabled face-up, Cards Speak and the dealer awards the pot to the true best 5-card hand.',
  },
  {
    id: 'duel-fl-8',
    ruleRef: 'House Rule · Show One, Show All',
    title: 'Flashing Cards Privately To One Neighbor',
    incident:
      'In a room with a show-one-show-all rule, after winning an uncalled pot, Seat 8 privately flashes one hole card only to a friend sitting in Seat 9.',
    options: [
      'The entire table is entitled to see the exposed card',
      'Allowed whenever the hand is already over',
      'Seat 8 must return the pot to the last player who folded',
      'Only players seated to the left of Seat 8 may see it',
    ],
    correctText: 'The entire table is entitled to see the exposed card',
    rationale:
      'Show One, Show All prevents private information sharing between neighbors and keeps table fairness intact.',
  },
  {
    id: 'duel-fl-9',
    ruleRef: 'TDA Rule 27 · Visible Big Chips',
    title: 'Hiding High-Denomination Chips',
    incident:
      'Seat 5 hides two large-denomination chips behind tall stacks of small chips so opponents underestimate their stack.',
    options: [
      'Rule violation - highest denomination chips must stay clearly visible',
      'Legal tactic as long as opponents can ask for a count',
      'Hidden chips are forfeited to the tournament prize pool',
      'Permitted in tournaments but not in cash games',
    ],
    correctText: 'Rule violation - highest denomination chips must stay clearly visible',
    rationale:
      'TDA Rule 27 requires high denominations to remain visible and identifiable. Putting them in front is one way to do that.',
  },
  {
    id: 'duel-fl-10',
    ruleRef: 'TDA Rule 69 · One Player To A Hand',
    title: 'Asking A Railbird For River Advice',
    incident:
      'Facing a river all-in, Seat 2 shows live hole cards to a friend standing behind the table and asks whether to call.',
    options: [
      'Violation of One Player To A Hand - railbirds may never advise on live hands',
      'Allowed when the railbird is not seated in the game',
      'Allowed once per hour as a coaching timeout',
      'Allowed only on river all-in decisions',
    ],
    correctText: 'Violation of One Player To A Hand - railbirds may never advise on live hands',
    rationale:
      'Under TDA Rule 69, each player must decide independently. Asking a spectator how to play a live hand violates that rule.',
  },
];

const DUEL_REDUCED_MOTION_CSS = `
@media (prefers-reduced-motion: reduce) {
  .sp-friend-duel-card,
  .sp-friend-duel-card * {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
`;

function createClientRematchId(seedStr, modeStr) {
  const randSuffix = Math.random().toString(36).slice(2, 8);
  return `rm-${String(modeStr || 'sd').slice(0, 4)}-${String(seedStr || 'seed')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 12)}-${Date.now().toString(36)}-${randSuffix}`;
}

export default function ChallengeFriendDuelCard({
  initialMode = 'showdown',
  initialSeed = '',
  inboundDuelCode = '',
  onClose = null,
}) {
  const [prefs] = useAcademyPrefs();
  const arenaTheme = useClubArenaTableTheme();
  const initialDecodedDuel = useMemo(() => decodeDuelPayload(inboundDuelCode), [inboundDuelCode]);
  const normalizedInitialMode =
    initialDecodedDuel?.mode || (initialMode === 'floor' ? 'floor' : 'showdown');
  const [mode, setMode] = useState(normalizedInitialMode);
  const [seed, setSeed] = useState(initialDecodedDuel?.seed || initialSeed || 'Z2H-DUEL-1');
  const [inboundChallenge, setInboundChallenge] = useState(initialDecodedDuel);
  const [challengerName, setChallengerName] = useState('');
  const [roundIdx, setRoundIdx] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState(null);
  const [results, setResults] = useState([]);
  const [challengerAnswers, setChallengerAnswers] = useState([]);
  const [savingRematchName, setSavingRematchName] = useState(false);
  const [rematchNameSaved, setRematchNameSaved] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [showOgPreview, setShowOgPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareMethod, setShareMethod] = useState('clipboard');
  const [shareNotice, setShareNotice] = useState('');
  const [sharingDuel, setSharingDuel] = useState(false);
  const [mintedReceipt, setMintedReceipt] = useState(null);
  const [activeShareUrl, setActiveShareUrl] = useState('');
  const [loadingInboundDuel, setLoadingInboundDuel] = useState(false);
  const [inboundNotice, setInboundNotice] = useState('');

  const inboundChallengeRef = useRef(inboundChallenge);
  inboundChallengeRef.current = inboundChallenge;
  const rematchPostedRef = useRef('');
  const clientRematchIdRef = useRef(
    createClientRematchId(initialDecodedDuel?.seed || initialSeed || 'Z2H-DUEL-1', normalizedInitialMode)
  );
  const prevInitialModeRef = useRef(initialMode);
  const prevInitialSeedRef = useRef(initialSeed);

  useEffect(() => {
    let active = true;
    let rawCode = String(inboundDuelCode || '').trim();
    if (!rawCode && typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        rawCode = String(params.get('duel') || '').trim();
      } catch {
        rawCode = '';
      }
    }
    if (!rawCode) {
      return undefined;
    }

    if (SERVER_DUEL_CODE_RE.test(rawCode)) {
      const normalizedCode = rawCode.toUpperCase();
      setLoadingInboundDuel(true);
      setInboundNotice('');
      (async () => {
        try {
          const res = await authedFetch(
            `/api/training/academy/duel?code=${encodeURIComponent(normalizedCode)}`
          );
          const data = await res.json().catch(() => null);
          if (!active) return;
          if (res.ok && data?.success && data.duel) {
            const d = data.duel;
            const safeTotal = Math.min(10, Math.max(1, Math.round(Number(d.total) || 5)));
            const safeScore = Math.min(safeTotal, Math.max(0, Math.round(Number(d.score) || 0)));
            const safeMode = d.mode === 'floor' ? 'floor' : 'showdown';
            const safeSeed = sanitizeDuelSeed(d.seed);
            const serverChallenge = {
              v: 1,
              name: sanitizeChallengerName(d.creatorName),
              score: safeScore,
              total: safeTotal,
              seed: safeSeed,
              mode: safeMode,
              duelCode: d.duelCode || normalizedCode,
              verified: Boolean(d.verified),
              rematchCount: Math.max(0, Number(d.rematchCount || 0)),
              bestChallengerScore:
                d.bestChallengerScore !== null && d.bestChallengerScore !== undefined
                  ? Number(d.bestChallengerScore)
                  : null,
              bestChallengerName: d.bestChallengerName || null,
              isServerReceipt: true,
            };
            rematchPostedRef.current = '';
            clientRematchIdRef.current = createClientRematchId(safeSeed, safeMode);
            setInboundChallenge(serverChallenge);
            setMode(safeMode);
            setSeed(safeSeed);
            setRoundIdx(0);
            setSelectedChoice(null);
            setResults([]);
            setChallengerAnswers([]);
            setRematchNameSaved(false);
            setShowSummary(false);
            setMintedReceipt(null);
            setActiveShareUrl('');
            setCopied(false);
            setShareNotice('');
          } else {
            setInboundNotice('Verified Duel Receipt Was Not Found - Playing A Fresh 5-Round Seed.');
          }
        } catch {
          if (active) {
            setInboundNotice('Unable To Load Server Duel Receipt Right Now - Playing Locally.');
          }
        } finally {
          if (active) setLoadingInboundDuel(false);
        }
      })();
      return () => {
        active = false;
      };
    }

    const decoded = decodeDuelPayload(rawCode);
    if (decoded) {
      rematchPostedRef.current = '';
      clientRematchIdRef.current = createClientRematchId(decoded.seed, decoded.mode || 'showdown');
      setInboundChallenge(decoded);
      setMode(decoded.mode || 'showdown');
      setSeed(decoded.seed);
      setRoundIdx(0);
      setSelectedChoice(null);
      setResults([]);
      setChallengerAnswers([]);
      setRematchNameSaved(false);
      setShowSummary(false);
      setMintedReceipt(null);
      setActiveShareUrl('');
      setCopied(false);
      setShareNotice('');
      setInboundNotice('');
    }
    return undefined;
  }, [inboundDuelCode]);

  useEffect(() => {
    if (initialMode === prevInitialModeRef.current) return;
    prevInitialModeRef.current = initialMode;
    if (inboundChallengeRef.current) return;
    if (initialMode === 'showdown' || initialMode === 'floor') {
      setMode(initialMode);
      setRoundIdx(0);
      setSelectedChoice(null);
      setResults([]);
      setShowSummary(false);
    }
  }, [initialMode]);

  useEffect(() => {
    if (initialSeed === prevInitialSeedRef.current) return;
    prevInitialSeedRef.current = initialSeed;
    if (inboundChallengeRef.current) return;
    if (initialSeed) {
      setSeed(initialSeed);
      setRoundIdx(0);
      setSelectedChoice(null);
      setResults([]);
      setShowSummary(false);
    }
  }, [initialSeed]);

  const deck = useMemo(() => {
    const rand = makeSeededPrng(`${mode}:${seed}`);
    if (mode === 'floor') {
      return seededShuffle(FLOOR_POOL, rand)
        .slice(0, 5)
        .map((item) => ({
          ...item,
          shuffledOptions: seededShuffle(item.options, rand),
        }));
    }
    return seededShuffle(SHOWDOWN_POOL, rand).slice(0, 5);
  }, [mode, seed]);

  const total = deck.length || 5;
  const isFinished = showSummary && results.length >= total;
  const currentItem = deck[roundIdx] || deck[0];
  const score = results.filter(Boolean).length;

  function resetWith(nextMode, nextSeed, clearChallenge = false) {
    if (clearChallenge) {
      setInboundChallenge(null);
      inboundChallengeRef.current = null;
      setInboundNotice('');
    }
    rematchPostedRef.current = '';
    clientRematchIdRef.current = createClientRematchId(nextSeed, nextMode);
    setMode(nextMode);
    setSeed(nextSeed);
    setRoundIdx(0);
    setSelectedChoice(null);
    setResults([]);
    setChallengerAnswers([]);
    setRematchNameSaved(false);
    setShowSummary(false);
    setShowOgPreview(false);
    setMintedReceipt(null);
    setActiveShareUrl('');
    setCopied(false);
    setShareNotice('');
  }

  function handleSelectShowdown(pick) {
    if (selectedChoice !== null || isFinished) return;
    const isCorrect = pick === currentItem.winner;
    setSelectedChoice(pick);
    setResults((prev) => [...prev, isCorrect]);
    setChallengerAnswers((prev) => [...prev, { questionId: currentItem.id, choice: pick }]);
  }

  function handleSelectFloor(optionText, optionIndex) {
    if (selectedChoice !== null || isFinished) return;
    const isCorrect = optionText === currentItem.correctText;
    setSelectedChoice(optionText);
    setResults((prev) => [...prev, isCorrect]);
    setChallengerAnswers((prev) => [
      ...prev,
      { questionId: currentItem.id, optionIndex },
    ]);
  }

  function handleNextRound() {
    if (roundIdx < 4) {
      setRoundIdx((i) => i + 1);
      setSelectedChoice(null);
    } else {
      setShowSummary(true);
    }
  }

  const encodedDuelLink = useMemo(() => {
    const payload = encodeDuelPayload({
      v: 1,
      name: challengerName || 'Academy Player',
      score,
      total,
      seed,
      mode,
    });
    return `https://smarter.poker/hub/training/academy?duel=${encodeURIComponent(payload)}`;
  }, [challengerName, score, total, seed, mode]);

  const duelOgCardUrl = useMemo(() => {
    const base = `/api/og/academy-certificate?duel=1&mode=${mode}&score=${score}&total=${total}&seed=${encodeURIComponent(seed)}`;
    const trimmedName = challengerName.trim();
    return trimmedName ? `${base}&name=${encodeURIComponent(trimmedName)}` : base;
  }, [mode, score, total, seed, challengerName]);

  async function submitRematchReceipt(duelCode, displayName) {
    const res = await authedFetch('/api/training/academy/duel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'rematch',
        duelCode,
        challengerScore: score,
        challengerName: sanitizeChallengerName(displayName || 'Academy Challenger'),
        clientRematchId: clientRematchIdRef.current,
        challengerAnswers,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && data.duel) {
      setInboundChallenge((prev) =>
        prev && prev.duelCode === duelCode
          ? {
              ...prev,
              verified: Boolean(data.duel.verified),
              rematchCount: Math.max(0, Number(data.duel.rematchCount || 0)),
              bestChallengerScore:
                data.duel.bestChallengerScore !== null &&
                data.duel.bestChallengerScore !== undefined
                  ? Number(data.duel.bestChallengerScore)
                  : prev.bestChallengerScore,
              bestChallengerName: data.duel.bestChallengerName || prev.bestChallengerName,
            }
          : prev
      );
      return true;
    }
    return false;
  }

  async function handleSaveNameToScoreboard() {
    const duelCode = inboundChallenge?.duelCode;
    if (!duelCode || savingRematchName) return;
    setSavingRematchName(true);
    setRematchNameSaved(false);
    try {
      const ok = await submitRematchReceipt(
        duelCode,
        challengerName.trim() || 'Academy Player'
      );
      if (ok) {
        setRematchNameSaved(true);
      }
    } catch {
      // Non-blocking scoreboard update
    } finally {
      setSavingRematchName(false);
    }
  }

  // Record rematch result once on the server when completing an inbound SP-D-... duel
  useEffect(() => {
    const duelCode = inboundChallenge?.duelCode;
    if (!isFinished || !duelCode) return undefined;
    const postKey = `${duelCode}:${clientRematchIdRef.current}:${score}:${total}`;
    if (rematchPostedRef.current === postKey) return undefined;
    rematchPostedRef.current = postKey;

    let active = true;
    (async () => {
      try {
        if (!active) return;
        await submitRematchReceipt(
          duelCode,
          challengerName.trim() || 'Academy Challenger'
        );
      } catch {
        // Non-blocking rematch telemetry; local head-to-head verdict still renders
      }
    })();

    return () => {
      active = false;
    };
  }, [isFinished, inboundChallenge?.duelCode, score, total]);

  async function handleShareChallengeLink() {
    if (sharingDuel) return;
    setSharingDuel(true);
    setShareNotice('');

    const cleanCreator = sanitizeChallengerName(challengerName || 'Academy Player');
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://smarter.poker';
    let shareUrl = encodedDuelLink;

    try {
      const canReuseMinted =
        mintedReceipt &&
        mintedReceipt.persisted !== false &&
        mintedReceipt.duelCode &&
        SERVER_DUEL_CODE_RE.test(String(mintedReceipt.duelCode)) &&
        mintedReceipt.mode === mode &&
        mintedReceipt.seed === seed &&
        mintedReceipt.score === score &&
        mintedReceipt.total === total &&
        mintedReceipt.creatorName === cleanCreator;

      if (canReuseMinted) {
        shareUrl = `${origin}/hub/training/academy/duel/${encodeURIComponent(
          mintedReceipt.duelCode
        )}`;
      } else {
        const res = await authedFetch('/api/training/academy/duel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create',
            mode,
            seed,
            score,
            total,
            creatorName: cleanCreator,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success && data.duel?.duelCode) {
          const persisted = data.persisted !== false;
          setMintedReceipt({
            duelCode: data.duel.duelCode,
            mode,
            seed,
            score,
            total,
            creatorName: cleanCreator,
            verified: Boolean(data.duel.verified),
            persisted,
          });
          if (persisted && SERVER_DUEL_CODE_RE.test(String(data.duel.duelCode))) {
            shareUrl = `${origin}/hub/training/academy/duel/${encodeURIComponent(
              data.duel.duelCode
            )}`;
          }
        }
      }
    } catch {
      // Offline or transient server failure: gracefully fall back to client base64url ?duel= link
      shareUrl = encodedDuelLink;
    }

    setActiveShareUrl(shareUrl);

    const shareTitle = 'Smarter.Poker 5-Round Friend Duel';
    const shareText = `I scored ${score}/${total} on the Smarter.Poker Zero-To-Hero ${
      mode === 'showdown' ? 'Showdown Judge' : 'TDA Floor Ruling'
    } Duel (Seed ${seed}). Beat my score on the same ${total} ${mode === 'floor' ? 'floor rulings' : 'showdown hands'}:`;

    const result = await shareOrCopy({
      title: shareTitle,
      text: shareText,
      url: shareUrl,
    });

    setSharingDuel(false);

    if (result?.cancelled) {
      return;
    }

    if (result?.ok) {
      setShareMethod(result.method || 'clipboard');
      setCopied(true);
      setShareNotice('');
      setTimeout(() => setCopied(false), 2600);
    } else {
      setCopied(false);
      setShareNotice('Copy Failed - Select Link Manually');
      setTimeout(() => setShareNotice(''), 4000);
    }
  }

  const headToHeadVerdict = useMemo(() => {
    if (!inboundChallenge || !isFinished) return null;
    const challengerTotal = Math.max(1, Number(inboundChallenge.total) || total);
    const challengerScore = Math.max(0, Math.min(challengerTotal, Number(inboundChallenge.score) || 0));
    const cmp = score * challengerTotal - challengerScore * total;
    const myPct = Math.round((score / total) * 100);
    const challengerPct = Math.round((challengerScore / challengerTotal) * 100);
    const pctSuffix = challengerTotal !== total ? ` (${myPct}% vs ${challengerPct}%)` : '';

    if (cmp > 0) {
      return {
        outcome: 'Victory',
        headline: <>Victory! You Beat <span data-user-content="true">{inboundChallenge.name}</span> ({score}/{total} Vs {challengerScore}/{challengerTotal}){pctSuffix}</>,
        detail: <>You Outscored <span data-user-content="true">{inboundChallenge.name}</span> On The Exact Same Seed (<span data-preserve-case="true">{seed}</span>). Send A Counter-Challenge Back!</>,
        border: 'rgba(116, 223, 255, 0.55)',
        bg: 'rgba(116, 223, 255, 0.14)',
        color: '#86daff',
      };
    }
    if (cmp === 0) {
      return {
        outcome: 'Tie',
        headline: <>Tie Game! Matched <span data-user-content="true">{inboundChallenge.name}</span> At {score}/{total}{pctSuffix}</>,
        detail: <>Dead Heat On Seed <span data-preserve-case="true">{seed}</span>. Deal A Fresh {total}-Round Seed To Settle The Rematch!</>,
        border: 'rgba(0, 212, 255, 0.5)',
        bg: 'rgba(0, 212, 255, 0.14)',
        color: '#BAE6FD',
      };
    }
    return {
      outcome: 'Rematch',
      headline: <>Rematch Needed! <span data-user-content="true">{inboundChallenge.name}</span> Leads {challengerScore}/{challengerTotal} To Your {score}/{total}{pctSuffix}</>,
      detail: <><span data-user-content="true">{inboundChallenge.name}</span> Took This Round On Seed <span data-preserve-case="true">{seed}</span>. Deal A Fresh {total}-Round Seed And Challenge Them To A Rematch!</>,
      border: 'rgba(248, 113, 113, 0.45)',
      bg: 'rgba(248, 113, 113, 0.14)',
      color: '#FCA5A5',
    };
  }, [inboundChallenge, isFinished, score, total, seed]);

  const isCurrentCorrect =
    selectedChoice !== null &&
    (mode === 'showdown'
      ? selectedChoice === currentItem.winner
      : selectedChoice === currentItem.correctText);

  return (
    <section
      className="sp-friend-duel-card"
      aria-labelledby="friend-duel-h"
      style={{
        padding: 20,
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(0, 212, 255, 0.14) 0%, rgba(11, 18, 32, 0.96) 55%, rgba(59, 130, 246, 0.14) 100%)',
        border: '1px solid rgba(0, 212, 255, 0.42)',
        display: 'grid',
        gap: 14,
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: DUEL_REDUCED_MOTION_CSS }} />
      {currentItem && (<AcademySpotHelp href="/hub/poker-academy" label={`Friend Duel · ${mode} · Round ${roundIdx + 1}`} excerpt={mode === 'showdown' ? `Hero: ${currentItem.heroCards.join(' ')} · Opponent: ${currentItem.villainCards.join(' ')} · Board: ${currentItem.board.join(' ')}` : currentItem.incident} />)}
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div style={{ display: 'grid', gap: 3 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 800,
              color: '#00D4FF',
              textTransform: 'uppercase',
            }}
          >
            <Swords size={14} aria-hidden="true" />
            <span>Zero-Login 5-Round Friend Duel · Seed: <span data-preserve-case="true">{seed}</span></span>
          </div>
          <h2 id="friend-duel-h" style={{ margin: 0, fontSize: 19, fontWeight: 900, color: '#F8FAFC' }}>
            {mode === 'showdown' ? 'Showdown Judge 5-Hand Duel' : 'TDA Floor Ruling 5-Spot Duel'}
          </h2>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() =>
              resetWith('showdown', seed, Boolean(inboundChallenge && inboundChallenge.mode !== 'showdown'))
            }
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: mode === 'showdown' ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.28)',
              background: mode === 'showdown' ? 'rgba(0, 212, 255, 0.18)' : 'rgba(255, 255, 255, 0.04)',
              color: mode === 'showdown' ? '#BAE6FD' : '#CBD5E1',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Scale size={13} aria-hidden="true" />
            <span>Showdown Mode</span>
          </button>

          <button
            type="button"
            onClick={() =>
              resetWith('floor', seed, Boolean(inboundChallenge && inboundChallenge.mode !== 'floor'))
            }
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: mode === 'floor' ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.28)',
              background: mode === 'floor' ? 'rgba(0, 212, 255, 0.18)' : 'rgba(255, 255, 255, 0.04)',
              color: mode === 'floor' ? '#BAE6FD' : '#CBD5E1',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Gavel size={13} aria-hidden="true" />
            <span>Floor Ruling Mode</span>
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Friend Duel"
              style={{
                minHeight: 44,
                minWidth: 44,
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.28)',
                background: 'rgba(255, 255, 255, 0.04)',
                color: '#CBD5E1',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Inbound ?duel= Loading / Notice */}
      {loadingInboundDuel && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(0, 212, 255, 0.35)',
            fontSize: 12.5,
            fontWeight: 700,
            color: '#BAE6FD',
          }}
        >
          Verifying Server-Signed Duel Receipt...
        </div>
      )}

      {!loadingInboundDuel && inboundNotice && !inboundChallenge && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(148, 163, 184, 0.32)',
            fontSize: 12.5,
            fontWeight: 700,
            color: '#CBD5E1',
          }}
        >
          {inboundNotice}
        </div>
      )}

      {/* Inbound ?duel= Challenger Banner */}
      {inboundChallenge && (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 6,
            background: 'rgba(0, 212, 255, 0.14)',
            border: '1px solid rgba(0, 212, 255, 0.5)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Swords size={18} color="#00D4FF" aria-hidden="true" />
            <div style={{ display: 'grid', gap: 4 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13.5, fontWeight: 900, color: '#F8FAFC' }}>
                  You Were Challenged By <span data-user-content="true">{inboundChallenge.name}</span>! Beat Their {inboundChallenge.score}/{inboundChallenge.total} Score
                </span>
                {inboundChallenge.isServerReceipt && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '2px 8px',
                      borderRadius: 5,
                      background: 'rgba(116, 223, 255, 0.16)',
                      border: '1px solid rgba(116, 223, 255, 0.45)',
                      color: '#86daff',
                      fontSize: 12,
                      fontWeight: 800,
                    }}
                  >
                    <ShieldCheck size={12} aria-hidden="true" />
                    <span>
                      Verified Receipt · {countLabel(inboundChallenge.rematchCount, 'Rematch', 'Rematches')}
                    </span>
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: '#BAE6FD' }}>
                Locked To Exact Seed <span data-preserve-case="true">{inboundChallenge.seed}</span> ({mode === 'showdown' ? 'Showdown Hands' : 'Floor Rulings'}) - Same 5 Questions In The Same Order.
                {inboundChallenge.bestChallengerScore !== null &&
                  inboundChallenge.bestChallengerScore !== undefined && (
                    <span>
                      {' '}
                      Best Challenger: {inboundChallenge.bestChallengerScore}/{inboundChallenge.total}
                      {inboundChallenge.bestChallengerName
                        ? <span data-user-content="true"> ({inboundChallenge.bestChallengerName})</span>
                        : ''}
                    </span>
                  )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => resetWith(mode, generateFreshSeed(), true)}
            style={{
              minHeight: 44,
              padding: '0 10px',
              borderRadius: 5,
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: '#06101F',
              color: '#CBD5E1',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Start New Unseeded Duel
          </button>
        </div>
      )}

      {/* Round Progress Strip */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          {[0, 1, 2, 3, 4].map((idx) => {
            const done = idx < results.length;
            const passed = done ? results[idx] : null;
            const isActive = !isFinished && idx === roundIdx;
            return (
              <div
                key={idx}
                style={{
                  minWidth: 34,
                  height: 30,
                  padding: '0 8px',
                  borderRadius: 4,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 800,
                  background: done
                    ? passed
                      ? 'rgba(116, 223, 255, 0.18)'
                      : 'rgba(248, 113, 113, 0.18)'
                    : isActive
                      ? 'rgba(0, 212, 255, 0.2)'
                      : '#06101F',
                  border: done
                    ? passed
                      ? '1px solid #74dfff'
                      : '1px solid #F87171'
                    : isActive
                      ? '1px solid #00D4FF'
                      : '1px solid rgba(148, 163, 184, 0.22)',
                  color: done ? (passed ? '#86daff' : '#FCA5A5') : isActive ? '#BAE6FD' : '#94A3B8',
                }}
              >
                {idx + 1}
              </div>
            );
          })}
        </div>
        <div style={{ fontSize: 12.5, color: '#CBD5E1', fontWeight: 700 }}>
          Score: <strong style={{ color: '#74dfff' }}>{score}/{total}</strong>
        </div>
      </div>

      {/* Final Score Screen */}
      {isFinished ? (
        <div
          style={{
            padding: 18,
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(116, 223, 255, 0.36)',
            display: 'grid',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Trophy size={24} color="#74dfff" aria-hidden="true" />
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
                {total}-Round Duel Complete · Seed <span data-preserve-case="true">{seed}</span>
              </div>
              <h3 style={{ margin: '2px 0 0', fontSize: 21, fontWeight: 900, color: '#F8FAFC' }}>
                You Scored {score}/{total} ({Math.round((score / total) * 100)}%) - {countLabel(score, 'Correct Answer')}
              </h3>
            </div>
          </div>

          {headToHeadVerdict && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 6,
                background: headToHeadVerdict.bg,
                border: `1px solid ${headToHeadVerdict.border}`,
                display: 'grid',
                gap: 4,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: headToHeadVerdict.color, textTransform: 'uppercase' }}>
                Head-To-Head Duel Result · {headToHeadVerdict.outcome}
              </div>
              <strong style={{ fontSize: 16.5, fontWeight: 900, color: '#F8FAFC' }}>
                {headToHeadVerdict.headline}
              </strong>
              <span style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.45 }}>
                {headToHeadVerdict.detail}
              </span>
            </div>
          )}

          <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.5 }}>
            Send Your Encoded Duel Link To A Friend - They Will See Your {score}/{total} Score To Beat And Face The Exact Same {total} {mode === 'showdown' ? 'Showdown Hands' : 'Floor Rulings'} In The Same Order.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <label
              htmlFor="duel-challenger-name"
              style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase' }}
            >
              Your Name On Link:
            </label>
            <input
              id="duel-challenger-name"
              type="text"
              value={challengerName}
              maxLength={24}
              placeholder="Academy Player"
              onChange={(e) => {
                setChallengerName(e.target.value);
                setMintedReceipt(null);
                setRematchNameSaved(false);
              }}
              style={{
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 6,
                border: '1px solid rgba(56, 189, 248, 0.35)',
                background: '#0B1220',
                color: '#F8FAFC',
                fontSize: 16,
                fontWeight: 700,
                minWidth: 190,
              }}
            />
            {inboundChallenge?.duelCode && (
              <button
                type="button"
                disabled={savingRematchName || !challengerName.trim()}
                onClick={handleSaveNameToScoreboard}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: rematchNameSaved
                    ? '1px solid #74dfff'
                    : '1px solid rgba(0, 212, 255, 0.45)',
                  background: rematchNameSaved
                    ? 'rgba(116, 223, 255, 0.16)'
                    : 'rgba(0, 212, 255, 0.14)',
                  color: rematchNameSaved ? '#86daff' : '#BAE6FD',
                  fontSize: 12.5,
                  fontWeight: 800,
                  cursor: savingRematchName || !challengerName.trim() ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>
                  {savingRematchName
                    ? 'Saving Name...'
                    : rematchNameSaved
                      ? 'Saved To Scoreboard!'
                      : 'Save My Name To Scoreboard'}
                </span>
              </button>
            )}
            {mintedReceipt?.duelCode && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 10px',
                  borderRadius: 6,
                  background: 'rgba(116, 223, 255, 0.14)',
                  border: '1px solid rgba(116, 223, 255, 0.42)',
                  color: '#86daff',
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                <ShieldCheck size={13} aria-hidden="true" />
                <span>Verified Receipt · <span data-preserve-case="true">{mintedReceipt.duelCode}</span></span>
              </span>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              disabled={sharingDuel}
              onClick={handleShareChallengeLink}
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 6,
                border: 'none',
                background: '#00D4FF',
                color: '#06101F',
                fontWeight: 800,
                fontSize: 13.5,
                cursor: sharingDuel ? 'wait' : 'pointer',
                opacity: sharingDuel ? 0.8 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              {copied ? <Copy size={15} aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />}
              <span>
                {sharingDuel
                  ? 'Signing Duel Receipt...'
                  : copied
                    ? shareMethod === 'native'
                      ? 'Challenge Link Shared!'
                      : 'Challenge Link Copied!'
                    : 'Share Challenge Link'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowOgPreview((prev) => !prev)}
              aria-pressed={showOgPreview}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: showOgPreview
                  ? '1px solid #00D4FF'
                  : '1px solid rgba(56, 189, 248, 0.38)',
                background: showOgPreview
                  ? 'rgba(0, 212, 255, 0.18)'
                  : 'rgba(56, 189, 248, 0.1)',
                color: '#BAE6FD',
                fontWeight: 800,
                fontSize: 13,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Eye size={14} aria-hidden="true" />
              <span>{showOgPreview ? 'Hide Duel Challenge Card' : 'Preview Duel Challenge Card'}</span>
            </button>

            <a
              href={duelOgCardUrl}
              download={`smarter-poker-duel-${mode}-${seed.toLowerCase()}.png`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: '1px solid rgba(0, 212, 255, 0.36)',
                background: '#0B1220',
                color: '#E0F2FE',
                fontWeight: 800,
                fontSize: 13,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Download size={14} aria-hidden="true" />
              <span>Download Duel PNG</span>
            </a>

            <Link
              href={FIRST_LESSON_HREF}
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 6,
                background: 'rgba(116, 223, 255, 0.14)',
                border: '1px solid rgba(116, 223, 255, 0.4)',
                color: '#86daff',
                fontWeight: 800,
                fontSize: 13.5,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>Start Free Day 1 Lesson</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => resetWith(mode, generateFreshSeed(), true)}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'rgba(255, 255, 255, 0.04)',
                color: '#E2E8F0',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>{inboundChallenge ? 'Deal Rematch Seed' : 'Deal New 5-Round Seed'}</span>
            </button>
          </div>
          {showOgPreview && (
            <div
              style={{
                padding: 12,
                borderRadius: 6,
                background: '#040D18',
                border: '1px solid rgba(0, 212, 255, 0.32)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                  Shareable 1200x630 Duel Challenge Card Preview
                </span>
                <a
                  href={duelOgCardUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 700, color: '#BAE6FD', textDecoration: 'none' }}
                >
                  Open Full Image
                </a>
              </div>
              <img
                src={duelOgCardUrl}
                alt={`Duel Challenge Card showing ${score} out of ${total} on seed ${seed}`}
                style={{
                  width: '100%',
                  height: 'auto',
                  borderRadius: 6,
                  border: '1px solid rgba(56, 189, 248, 0.28)',
                  display: 'block',
                }}
              />
            </div>
          )}

          {shareNotice && (
            <div role="status" style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#FCA5A5' }}>{shareNotice}</span>
              <input
                type="text"
                readOnly
                aria-label="Duel Challenge Link"
                value={activeShareUrl || encodedDuelLink}
                onFocus={(e) => e.target.select()}
                style={{
                  minHeight: 44,
                  padding: '0 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  background: '#0B1220',
                  color: '#CBD5E1',
                  fontSize: 16,
                }}
              />
            </div>
          )}
        </div>
      ) : (
        <div
          style={{
            padding: 16,
            borderRadius: 6,
            background: arenaTheme?.feltLayers
              ? `linear-gradient(rgba(4, 13, 24, 0.72), rgba(4, 13, 24, 0.84)), ${arenaTheme.feltLayers}`
              : '#06101F',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            display: 'grid',
            gap: 14,
          }}
        >
          {mode === 'showdown' ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
                  Hand {roundIdx + 1} Of 5 · {currentItem.tag}
                </span>
                <span style={{ fontSize: 12, color: '#94A3B8' }}>Who Wins This Showdown Pot?</span>
              </div>

              <AcademyHandDiagram hero={currentItem.heroCards} board={currentItem.board}
                opponentCards={currentItem.villainCards} dealerPosition={null}
                theme={arenaTheme} fourColorDeck={prefs.fourColorDeck} colorBlindDeck={prefs.colorBlindDeck} />

              {/* 3 Direct Decision Buttons (no inline 3-option array) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <button
                  type="button"
                  disabled={selectedChoice !== null}
                  onClick={() => handleSelectShowdown('hero')}
                  style={{
                    minHeight: 46,
                    padding: '0 14px',
                    borderRadius: 6,
                    border:
                      selectedChoice !== null && currentItem.winner === 'hero'
                        ? '1px solid #74dfff'
                        : selectedChoice === 'hero'
                          ? '1px solid #F87171'
                          : '1px solid rgba(0, 212, 255, 0.38)',
                    background:
                      selectedChoice !== null && currentItem.winner === 'hero'
                        ? 'rgba(116, 223, 255, 0.18)'
                        : selectedChoice === 'hero'
                          ? 'rgba(248, 113, 113, 0.18)'
                          : 'rgba(0, 212, 255, 0.1)',
                    color: '#F8FAFC',
                    fontWeight: 800,
                    fontSize: 13.5,
                    cursor: selectedChoice !== null ? 'default' : 'pointer',
                  }}
                >
                  Hero Wins
                </button>

                <button
                  type="button"
                  disabled={selectedChoice !== null}
                  onClick={() => handleSelectShowdown('opponent')}
                  style={{
                    minHeight: 46,
                    padding: '0 14px',
                    borderRadius: 6,
                    border:
                      selectedChoice !== null && currentItem.winner === 'opponent'
                        ? '1px solid #74dfff'
                        : selectedChoice === 'opponent'
                          ? '1px solid #F87171'
                          : '1px solid rgba(56, 189, 248, 0.36)',
                    background:
                      selectedChoice !== null && currentItem.winner === 'opponent'
                        ? 'rgba(116, 223, 255, 0.18)'
                        : selectedChoice === 'opponent'
                          ? 'rgba(248, 113, 113, 0.18)'
                          : 'rgba(56, 189, 248, 0.1)',
                    color: '#F8FAFC',
                    fontWeight: 800,
                    fontSize: 13.5,
                    cursor: selectedChoice !== null ? 'default' : 'pointer',
                  }}
                >
                  Opponent Wins
                </button>

                <button
                  type="button"
                  disabled={selectedChoice !== null}
                  onClick={() => handleSelectShowdown('split')}
                  style={{
                    minHeight: 46,
                    padding: '0 14px',
                    borderRadius: 6,
                    border:
                      selectedChoice !== null && currentItem.winner === 'split'
                        ? '1px solid #74dfff'
                        : selectedChoice === 'split'
                          ? '1px solid #F87171'
                          : '1px solid rgba(148, 163, 184, 0.34)',
                    background:
                      selectedChoice !== null && currentItem.winner === 'split'
                        ? 'rgba(116, 223, 255, 0.18)'
                        : selectedChoice === 'split'
                          ? 'rgba(248, 113, 113, 0.18)'
                          : 'rgba(255, 255, 255, 0.05)',
                    color: '#F8FAFC',
                    fontWeight: 800,
                    fontSize: 13.5,
                    cursor: selectedChoice !== null ? 'default' : 'pointer',
                  }}
                >
                  Split Pot
                </button>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
                  Ruling {roundIdx + 1} Of 5 · {currentItem.ruleRef}
                </span>
                <span style={{ fontSize: 12, color: '#94A3B8' }}>{currentItem.title}</span>
              </div>

              <p style={{ margin: 0, fontSize: 14.5, color: '#F8FAFC', lineHeight: 1.55, fontWeight: 600 }}>
                {currentItem.incident}
              </p>

              <div role="group" aria-label="Floor Ruling Answers" style={{ display: 'grid', gap: 8 }}>
                {currentItem.shuffledOptions.map((optText, optIdx) => {
                  const isPicked = selectedChoice === optText;
                  const isRight = optText === currentItem.correctText;
                  return (
                    <button
                      key={`${currentItem.id}-${optIdx}`}
                      type="button"
                      disabled={selectedChoice !== null}
                      onClick={() => handleSelectFloor(optText, optIdx)}
                      style={{
                        minHeight: 46,
                        padding: '10px 14px',
                        borderRadius: 6,
                        textAlign: 'left',
                        fontSize: 13.5,
                        fontWeight: 600,
                        border:
                          selectedChoice !== null && isRight
                            ? '1px solid #74dfff'
                            : isPicked && !isRight
                              ? '1px solid #F87171'
                              : '1px solid rgba(148, 163, 184, 0.24)',
                        background:
                          selectedChoice !== null && isRight
                            ? 'rgba(116, 223, 255, 0.16)'
                            : isPicked && !isRight
                              ? 'rgba(248, 113, 113, 0.16)'
                              : 'rgba(255, 255, 255, 0.03)',
                        color: '#F8FAFC',
                        cursor: selectedChoice !== null ? 'default' : 'pointer',
                      }}
                    >
                      <span style={{ color: '#94A3B8', marginRight: 8, fontWeight: 800 }}>{optIdx + 1}.</span>
                      {optText}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Immediate Feedback & Explicit Next Control */}
          {selectedChoice !== null && (
            <div
              style={{
                padding: 14,
                borderRadius: 6,
                background: isCurrentCorrect
                  ? 'rgba(116, 223, 255, 0.12)'
                  : 'rgba(248, 113, 113, 0.12)',
                border: isCurrentCorrect
                  ? '1px solid rgba(116, 223, 255, 0.36)'
                  : '1px solid rgba(248, 113, 113, 0.36)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 14, color: isCurrentCorrect ? '#86daff' : '#FCA5A5' }}>
                {isCurrentCorrect ? (
                  <CheckCircle2 size={17} aria-hidden="true" />
                ) : (
                  <XCircle size={17} aria-hidden="true" />
                )}
                <span>{isCurrentCorrect ? 'Correct Call!' : 'Not Quite - Review The Ruling'}</span>
              </div>

              {mode === 'showdown' && (
                <div style={{ fontSize: 12.5, color: '#BAE6FD', display: 'grid', gap: 2 }}>
                  <div>
                    <strong>Hero:</strong> {currentItem.heroHand}
                  </div>
                  <div>
                    <strong>Opponent:</strong> {currentItem.villainHand}
                  </div>
                </div>
              )}

              <p style={{ margin: 0, fontSize: 13, color: '#E2E8F0', lineHeight: 1.5 }}>
                {mode === 'showdown' ? currentItem.explanation : currentItem.rationale}
              </p>

              <div>
                <button
                  type="button"
                  onClick={handleNextRound}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#00D4FF',
                    color: '#06101F',
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>
                    {roundIdx < 4
                      ? `Next ${mode === 'showdown' ? 'Hand' : 'Ruling'}`
                      : 'See Final Score'}
                  </span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
