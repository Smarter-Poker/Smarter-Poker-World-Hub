import React, { useEffect, useRef, useState } from 'react';
import {
  Layers,
  Crosshair,
  Users,
  CheckCircle2,
  XCircle,
  ChevronRight,
  RotateCcw,
  Award,
  AlertTriangle,
  Shield,
  Flame,
  Eye,
  Brain,
  Compass,
} from 'lucide-react';
import Card from '../../Card';
import { authedFetch, getAccessToken } from '../../../../lib/authUtils';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { useAcademyPrefs } from '../../../../lib/academy/academyPrefs';

const VALID_MODES = new Set(['texture', 'cbet', 'exploit', 'multiway']);

// TAB 1: 8 Real Flops - Texture + Range Advantage
const TEXTURE_SPOTS = [
  {
    id: 'tex-1',
    scenario: 'CO opens 2.5BB · BB defends · Heads-Up Flop',
    board: [
      { rank: 'K', suit: 's' },
      { rank: '7', suit: 'd' },
      { rank: '2', suit: 'c' },
    ],
    correctTexture: 'dry',
    correctAdvantage: 'pfr',
    explanation:
      'K-7-2 rainbow is the textbook Dry / Static board: zero flush draws and zero open-ended straight draws. The Preflop Raiser holds all combos of AA, KK, AK, KQ, and KJ, commanding a massive Range Advantage.',
  },
  {
    id: 'tex-2',
    scenario: 'UTG opens 2.5BB · BB defends · Heads-Up Flop',
    board: [
      { rank: 'J', suit: 'h' },
      { rank: 'T', suit: 'h' },
      { rank: '8', suit: 's' },
    ],
    correctTexture: 'wet',
    correctAdvantage: 'bb',
    explanation:
      'J-T-8 two-tone is soaking Wet / Dynamic: straights, flush draws, two pairs, and combo draws are everywhere. BB defends far more suited connectors and middle cards (97s, Q9s, J8s, T8s), giving BB the Nut & Range Advantage.',
  },
  {
    id: 'tex-3',
    scenario: 'HJ opens 2.5BB · BB defends · Heads-Up Flop',
    board: [
      { rank: 'Q', suit: 'd' },
      { rank: 'Q', suit: 'c' },
      { rank: '5', suit: 's' },
    ],
    correctTexture: 'paired',
    correctAdvantage: 'pfr',
    explanation:
      'Q-Q-5 is a high Paired board. Because the Preflop Raiser carries far more strong Qx combos (AQ, KQ, QJ, QTs) plus AA/KK overpairs, PFR holds a clear Range Advantage and can C-bet small frequently.',
  },
  {
    id: 'tex-4',
    scenario: 'CO opens 2.5BB · BB defends · Heads-Up Flop',
    board: [
      { rank: '9', suit: 'h' },
      { rank: '6', suit: 'h' },
      { rank: '2', suit: 'h' },
    ],
    correctTexture: 'monotone',
    correctAdvantage: 'bb',
    explanation:
      'Three hearts on a low 9-6-2 board is Monotone. BB calls preflop with tons of low suited hands (75h, 85h, 54h, 9xh, 6xh), neutralizing the PFR’s high-card edge and swinging Range Advantage to the BB.',
  },
  {
    id: 'tex-5',
    scenario: 'BTN opens 2.5BB · BB defends · Heads-Up Flop',
    board: [
      { rank: 'A', suit: 's' },
      { rank: '8', suit: 'c' },
      { rank: '3', suit: 'd' },
    ],
    correctTexture: 'dry',
    correctAdvantage: 'pfr',
    explanation:
      'A-8-3 rainbow is Dry / Static with almost no straight connectivity. The Preflop Raiser has AA, AK, AQ, AJ, and A8s heavily weighted, making this a strong PFR Range Advantage spot.',
  },
  {
    id: 'tex-6',
    scenario: 'UTG opens 2.5BB · BB defends · Heads-Up Flop',
    board: [
      { rank: '9', suit: 'd' },
      { rank: '8', suit: 'd' },
      { rank: '7', suit: 'c' },
    ],
    correctTexture: 'wet',
    correctAdvantage: 'bb',
    explanation:
      '9-8-7 two-tone is one of the most Wet / Dynamic flops in Hold’em. UTG rarely holds 65s, T6s, 97s, or 87s, while BB defends almost all of them - overwhelming Range and Nut Advantage to the BB Caller.',
  },
  {
    id: 'tex-7',
    scenario: 'CO opens 2.5BB · BB defends · Heads-Up Flop',
    board: [
      { rank: '7', suit: 's' },
      { rank: '7', suit: 'c' },
      { rank: '4', suit: 'd' },
    ],
    correctTexture: 'paired',
    correctAdvantage: 'bb',
    explanation:
      '7-7-4 is a low Paired flop! Unlike high paired boards (K-K-3 or Q-Q-5), BB defends way more 7x hands (A7o, K7s, 97s, 87s, 76s, 75s) than the preflop opener, giving BB a real trips density advantage.',
  },
  {
    id: 'tex-8',
    scenario: 'UTG opens 2.5BB · BB defends · Heads-Up Flop',
    board: [
      { rank: 'A', suit: 'c' },
      { rank: 'K', suit: 'c' },
      { rank: '6', suit: 'c' },
    ],
    correctTexture: 'monotone',
    correctAdvantage: 'pfr',
    explanation:
      'A-K-6 all clubs is Monotone, yet because it is Ace-King high, the Preflop Raiser dominates the top-end ranges (AA, KK, AK, QJc, JTc, QTc). Keep bet sizes disciplined, but PFR retains the Range Advantage.',
  },
];

const TEXTURE_CHOICES = [
  { id: 'dry', label: 'Dry / Static', color: '#00D4FF' },
  { id: 'wet', label: 'Wet / Dynamic', color: '#60A5FA' },
  { id: 'paired', label: 'Paired', color: '#38BDF8' },
  { id: 'monotone', label: 'Monotone', color: '#22D3EE' },
];

const ADVANTAGE_CHOICES = [
  { id: 'pfr', label: 'Preflop Raiser (PFR)' },
  { id: 'bb', label: 'BB Caller (Defender)' },
];

// TAB 2: 8 Postflop C-Bet & Street Action Spots
const CBET_SPOTS = [
  {
    id: 'cb-1',
    tag: 'Dry Board C-Bet',
    context: 'You opened BTN · BB called · Heads-Up Flop · BB checks to you.',
    hero: [
      { rank: 'A', suit: 'h' },
      { rank: 'Q', suit: 'd' },
    ],
    board: [
      { rank: 'K', suit: 'd' },
      { rank: '7', suit: 's' },
      { rank: '2', suit: 'c' },
    ],
    correct: 'small',
    explanation:
      'On K-7-2 rainbow, BTN crushes BB’s range. A Small C-Bet (33% pot) prints money with your entire range, folding out BB’s disconnected floats cheaply while risking very little when BB holds a King.',
  },
  {
    id: 'cb-2',
    tag: 'Wet Board Value & Protection',
    context: 'You opened CO · BB called · Heads-Up Flop · BB checks to you.',
    hero: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 's' },
    ],
    board: [
      { rank: 'K', suit: 'c' },
      { rank: 'J', suit: 'h' },
      { rank: '9', suit: 'h' },
    ],
    correct: 'large',
    explanation:
      'Top pair top kicker on a dynamic K-J-9 two-tone board needs a Large C-Bet (70% pot). You extract maximum value from worse Kings, Jacks, and flush/straight draws while denying cheap turn cards.',
  },
  {
    id: 'cb-3',
    tag: 'Multiway Restraint',
    context: 'You opened HJ · CO, BTN, and BB all called (4-Way Pot!) · Checked to you.',
    hero: [
      { rank: 'Q', suit: 'h' },
      { rank: 'Q', suit: 'd' },
    ],
    board: [
      { rank: 'A', suit: 'h' },
      { rank: 'T', suit: 's' },
      { rank: '8', suit: 's' },
    ],
    correct: 'check',
    explanation:
      'Multiway restraint is crucial! Against three opponents on an Ace-high wet flop, someone very frequently holds an Ace or strong draw. Checking Back protects your equity and keeps the pot manageable.',
  },
  {
    id: 'cb-4',
    tag: 'Thin Value on Safe River',
    context: 'Heads-Up River · BB checked Flop, Turn, and River (capped range).',
    hero: [
      { rank: 'K', suit: 'c' },
      { rank: 'J', suit: 'c' },
    ],
    board: [
      { rank: 'K', suit: 's' },
      { rank: '6', suit: 'd' },
      { rank: '4', suit: 'c' },
      { rank: '2', suit: 'h' },
      { rank: '9', suit: 's' },
    ],
    correct: 'small',
    explanation:
      'Classic Thin Value! Villain checked three times and is capped (unlikely to have sets or AK/KQ). A Small Bet (33% pot) gets called by pocket pairs, 9x, 6x, and weaker Kings that would fold to a 70% pot blast.',
  },
  {
    id: 'cb-5',
    tag: 'The Baluga Theorem Fold',
    context: 'Heads-Up Turn · Tight opponent check-raises your turn barrel 3× on a blank 6c.',
    hero: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 'd' },
    ],
    board: [
      { rank: 'K', suit: 'c' },
      { rank: '8', suit: 'd' },
      { rank: '4', suit: 's' },
      { rank: '6', suit: 'c' },
    ],
    correct: 'fold',
    explanation:
      'The Baluga Theorem: Re-evaluate the strength of one-pair hands when facing a turn raise! At low stakes, tight players almost never bluff-raise the turn - you are staring at sets (88, 66, 44) or two pair. Disciplined Fold!',
  },
  {
    id: 'cb-6',
    tag: 'High-Equity Semi-Bluff',
    context: 'You opened BTN · BB called · Heads-Up Flop · BB checks to you.',
    hero: [
      { rank: '8', suit: 'h' },
      { rank: '7', suit: 'h' },
    ],
    board: [
      { rank: 'Q', suit: 'h' },
      { rank: '5', suit: 'h' },
      { rank: '2', suit: 'c' },
    ],
    correct: 'large',
    explanation:
      'You have a live flush draw plus backdoor straight draws and zero showdown value with 8-high. Firing a Large C-Bet (70% pot) as a Semi-Bluff gives you two ways to win: fold out better hands now, or spike your flush and win a big pot!',
  },
  {
    id: 'cb-7',
    tag: 'Medium Showdown Pot Control',
    context: 'You opened BTN · BB called · Heads-Up Flop · BB checks to you.',
    hero: [
      { rank: 'J', suit: 'c' },
      { rank: 'T', suit: 'c' },
    ],
    board: [
      { rank: 'K', suit: 'h' },
      { rank: 'J', suit: 'd' },
      { rank: '4', suit: 's' },
    ],
    correct: 'check',
    explanation:
      'Second pair with a solid kicker is the definition of a medium-strength showdown hand. Betting big folds out worse hands and gets called by Kings; Checking Back controls the pot and lets you comfortably call turn bets or value-bet later.',
  },
  {
    id: 'cb-8',
    tag: 'Missed Air Facing Multiway Lead',
    context: '3-Way Pot (CO, BTN, SB) · SB donk-bets 75% pot into two players on a soaking wet board.',
    hero: [
      { rank: 'A', suit: 'd' },
      { rank: '5', suit: 'd' },
    ],
    board: [
      { rank: '9', suit: 's' },
      { rank: '8', suit: 's' },
      { rank: '7', suit: 'c' },
    ],
    correct: 'fold',
    explanation:
      'You hold Ace-high with zero pair and zero draw on 9-8-7 two-tone facing a 75% lead into multiple players. Never donate chips out of stubbornness - Disciplined Fold!',
  },
];

const CBET_CHOICES = [
  { id: 'small', label: 'Small C-Bet (33%)', sub: 'Range bet / thin value', color: '#00D4FF' },
  { id: 'large', label: 'Large C-Bet (70%)', sub: 'Protect value / semi-bluff', color: '#4ADE80' },
  { id: 'check', label: 'Check Back (Pot Control)', sub: 'Protect medium showdown / multiway', color: '#38BDF8' },
  { id: 'fold', label: 'Disciplined Fold', sub: 'Beat or crushed equity', color: '#F87171' },
];

// TAB 3: 8 Low-Stakes Opponent Profiler Spots
const EXPLOIT_SPOTS = [
  {
    id: 'exp-1',
    archetype: 'Calling Station',
    accent: '#4ADE80',
    tell: 'VPIP 52% · PFR 6% · Calls down three streets with any pair or Ace-high.',
    situation:
      'You missed your flush draw on the river (J-high) on a K-9-4-2-7 rainbow board against Passive Pete, who called flop and turn instantly.',
    options: [
      { id: 'a', label: 'Fire a big 80% pot triple-barrel bluff to force him off 9x' },
      { id: 'b', label: 'Check and give up - never bluff a Calling Station' },
      { id: 'c', label: 'Min-bet the river hoping he folds a weak pair' },
      { id: 'd', label: 'Overbet shove 2× pot to look super scary' },
    ],
    correct: 'b',
    explanation:
      'Rule #1 vs Calling Stations: STOP BLUFFING THEM. They love clicking Call with middle pair or bottom pair. Save your chips when you miss, and print money by value-betting relentlessly when you connect.',
  },
  {
    id: 'exp-2',
    archetype: 'Calling Station',
    accent: '#4ADE80',
    tell: 'Calls almost every flop and turn bet; hates folding top or second pair.',
    situation:
      'You hold A-Q on Q-8-3-6-2 rainbow against a Calling Station who just check-called flop and turn.',
    options: [
      { id: 'a', label: 'Check back river to avoid getting check-raised' },
      { id: 'b', label: 'Value bet big (75%-85% pot) for maximum extraction' },
      { id: 'c', label: 'Bet tiny 10% pot just to get a cheap showdown' },
      { id: 'd', label: 'Check back because one pair is never good for three streets' },
    ],
    correct: 'b',
    explanation:
      'Against a Calling Station, top pair top kicker is a three-street value monster! Size UP your value bets because they call with QJ, QT, Q9, 8x, and pocket pairs at huge frequencies.',
  },
  {
    id: 'exp-3',
    archetype: 'Nit',
    accent: '#38BDF8',
    tell: 'VPIP 11% · PFR 9% · Folds 75% to C-bets and only puts big money in with two pair+.',
    situation:
      'Tight Tina cold-calls your open on K-8-3 rainbow and then suddenly check-raises you huge on the turn (2s) when you hold K-Q.',
    options: [
      { id: 'a', label: '3-bet jam because K-Q is top pair good kicker' },
      { id: 'b', label: 'Call turn and call any river shove to keep her honest' },
      { id: 'c', label: 'Make an exploitative fold - her turn raise is almost always 2-pair or a set' },
      { id: 'd', label: 'Min-click back to see where you are at' },
    ],
    correct: 'c',
    explanation:
      'Nits tell you the truth with their aggression. When a 11% VPIP player suddenly check-raises a dry turn, their range is overwhelmingly sets (88, 33) and slowplayed monsters. Exploitative folding saves full buy-ins!',
  },
  {
    id: 'exp-4',
    archetype: 'Nit',
    accent: '#38BDF8',
    tell: 'Folds blinds constantly and surrenders postflop whenever she misses top pair.',
    situation:
      'Action folds to you on the Button with 9-7 suited. Tight Tina is sitting in the Big Blind.',
    options: [
      { id: 'a', label: 'Open-raise relentlessly to steal her blinds and C-bet dry flops' },
      { id: 'b', label: 'Fold 9-7s so you do not run into Aces' },
      { id: 'c', label: 'Limp in to see a cheap flop' },
      { id: 'd', label: 'Open 6BB to scare her off' },
    ],
    correct: 'a',
    explanation:
      'The optimal exploit against Nits is relentless small-ball stealing! Open wide into their blinds and take down uncontested pots preflop and on dry flops - then fold immediately if they ever play back.',
  },
  {
    id: 'exp-5',
    archetype: 'Maniac',
    accent: '#F87171',
    tell: 'VPIP 46% · PFR 35% · Fires huge bluffs on every street when opponents show weakness.',
    situation:
      'You hold A-J on J-7-2-5-9 rainbow (no flush) against Maniac Mike, who bet 75% pot on flop, 75% on turn, and jams river.',
    options: [
      { id: 'a', label: 'Fold top pair - triple barrels are always sets' },
      { id: 'b', label: 'Call down as a bluff-catcher - let the Maniac hang himself' },
      { id: 'c', label: 'Fold the flop to avoid high variance' },
      { id: 'd', label: 'Only call if you have a full house or better' },
    ],
    correct: 'b',
    explanation:
      'Against a Maniac who over-bluffs every street, widen your calling/bluff-catching range with strong top pairs! Avoid bluffing them; instead tighten your preflop range and let them blast chips into your strong hands.',
  },
  {
    id: 'exp-6',
    archetype: 'Maniac',
    accent: '#F87171',
    tell: '3-bets 22% of hands and refuses to fold preflop.',
    situation:
      'You are in the Hijack with K-9 offsuit and Maniac Mike is directly on your left in the Cutoff.',
    options: [
      { id: 'a', label: 'Open K-9o and 4-bet bluff him to assert dominance' },
      { id: 'b', label: 'Tighten up and fold marginal offsuit hands out of position vs a Maniac' },
      { id: 'c', label: 'Limp-call every hand to trap him' },
      { id: 'd', label: 'Open 5BB with K-9o so he cannot 3-bet' },
    ],
    correct: 'b',
    explanation:
      'When a Maniac sits on your left, tighten your marginal opens out of position (fold hands like K-9o that hate facing 3-bets) and wait for strong linear hands (AT+, KQ, 88+) that crush his wild 3-bet range.',
  },
  {
    id: 'exp-7',
    archetype: 'TAG / Reg',
    accent: '#00D4FF',
    tell: 'VPIP 23% · PFR 19% · Solid ranges, respects position, folds marginal hands to turn pressure.',
    situation:
      'You open BTN with A-5s and TAG Sam defends BB. Flop comes Q-8-3 two-tone (you have nut flush draw). Sam check-calls a 33% flop C-bet, and the turn is a scary King.',
    options: [
      { id: 'a', label: 'Check back automatically because you only have Ace-high' },
      { id: 'b', label: 'Fire a disciplined 65% turn barrel as a semi-bluff leveraging the King scare card' },
      { id: 'c', label: 'Overbet 3× pot on the turn' },
      { id: 'd', label: 'Fold if he checks to you' },
    ],
    correct: 'b',
    explanation:
      'Unlike Calling Stations, TAG regs actually fold medium pairs (8x, 99, TT, weak Qx) when overcards hit and you apply polarized turn pressure. Combining a King scare card with your nut flush draw is a textbook profitable semi-bluff.',
  },
  {
    id: 'exp-8',
    archetype: 'TAG / Reg',
    accent: '#00D4FF',
    tell: 'Disciplined regular who plays tight in early position and avoids bloating pots with weak hands.',
    situation:
      'Solid Sam opens from UTG in 6-Max. You are in the Cutoff with K-J offsuit.',
    options: [
      { id: 'a', label: 'Flat-call every time because K-J is two paint cards' },
      { id: 'b', label: '3-bet huge for value' },
      { id: 'c', label: 'Respect his tight UTG range and fold K-Jo to avoid kicker domination' },
      { id: 'd', label: 'Call planning to bluff every Ace-high flop' },
    ],
    correct: 'c',
    explanation:
      'Good table awareness beats ego! Against a tight TAG’s UTG opening range (loaded with AK, AQ, AJ, KQ, AA-JJ), offsuit K-J is heavily dominated. Folding saves chips for far more profitable spots.',
  },
];

// TAB 4: 8 Live $1/$2 Multi-Way & Limped-Pot Survival Spots
const MULTIWAY_SPOTS = [
  {
    id: 'mw-1',
    tag: 'Isolating 3 Limpers In Position',
    stakes: '$1/$2 Live Cash · Preflop',
    context: 'UTG, MP, and HJ all limp for $2. You hold A-Q offsuit on the Button ($200 effective).',
    hero: [
      { rank: 'A', suit: 's' },
      { rank: 'Q', suit: 'd' },
    ],
    board: [],
    options: [
      { id: 'a', label: 'Raise big to $14-$16 to isolate limpers and play in position' },
      { id: 'b', label: 'Limp behind for $2 to see a cheap 6-way flop' },
      { id: 'c', label: 'Make a tiny min-raise to $4 so everyone calls' },
      { id: 'd', label: 'Fold A-Qo because three players already entered the pot' },
    ],
    correct: 'a',
    explanation:
      'Use the live isolation formula (3 BB base + 1 BB per limper, plus extra live tax): raising to $14-$16 punishes weak limping ranges, folds out trash hands, and builds a pot with A-Qo dominating weaker Aces and Queens in position.',
  },
  {
    id: 'mw-2',
    tag: 'Punishing 3 Limpers With Pocket Jacks',
    stakes: '$1/$2 Live Cash · Preflop',
    context: 'Three passive players limp ($2 each) into you in the Cutoff with Pocket Jacks ($250 effective).',
    hero: [
      { rank: 'J', suit: 'h' },
      { rank: 'J', suit: 'c' },
    ],
    board: [],
    options: [
      { id: 'a', label: 'Overlimp for $2 hoping to flop a set cheaply' },
      { id: 'b', label: 'Raise decisively to $15-$18 to thin the field and build value' },
      { id: 'c', label: 'Raise to $6 so all three limpers plus the blinds come along' },
      { id: 'd', label: 'Open-shove all-in for $250 to avoid playing Jacks postflop' },
    ],
    correct: 'b',
    explanation:
      'Pocket Jacks crushes passive limping ranges heads-up or 3-way, but loses massive equity if you let 5 random hands see a free flop with overcards. Sizing up to $15-$18 prints long-term value.',
  },
  {
    id: 'mw-3',
    tag: 'Checking Back Weak Top Pair 4-Way',
    stakes: '$1/$2 Live Cash · 4-Way Limped Flop',
    context: '4-way limped pot ($8 pot). You checked your option in the Big Blind or limped on the Button with K-8o. Checked to you on a wet K-J-9 two-tone flop.',
    hero: [
      { rank: 'K', suit: 'c' },
      { rank: '8', suit: 'd' },
    ],
    board: [
      { rank: 'K', suit: 'h' },
      { rank: 'J', suit: 'h' },
      { rank: '9', suit: 's' },
    ],
    options: [
      { id: 'a', label: 'Blast 80% pot for value because you flopped Top Pair' },
      { id: 'b', label: 'Check back to control the pot on a soaking wet 4-way board' },
      { id: 'c', label: 'Overbet 2x pot to fold out every draw at once' },
      { id: 'd', label: 'Open-fold even though everyone checked to you' },
    ],
    correct: 'b',
    explanation:
      'In a 4-way pot on K-J-9 two-tone, Top Pair weak kicker (K-8) is a fragile bluff-catcher. Betting bloats the pot against stronger Kings (KJ, KT, K9), two pairs, straights (QT), and combo draws. Check back and keep the pot small!',
  },
  {
    id: 'mw-4',
    tag: 'Folding Middle Pair To Lead + Call',
    stakes: '$1/$2 Live Cash · 4-Way Flop',
    context: '4-way limped pot ($10). Flop is Q-9-6 two-tone. Small Blind leads $8, UTG calls $8, and action is on you in the Cutoff with 9-8s (middle pair, no flush draw).',
    hero: [
      { rank: '9', suit: 'd' },
      { rank: '8', suit: 'd' },
    ],
    board: [
      { rank: 'Q', suit: 's' },
      { rank: '9', suit: 'c' },
      { rank: '6', suit: 's' },
    ],
    options: [
      { id: 'a', label: 'Make a disciplined fold - a bet plus a call 4-way crushes middle pair' },
      { id: 'b', label: 'Call $8 because you flopped a pair and might spike an 8 or 9' },
      { id: 'c', label: 'Raise to $26 to find out where you are at' },
      { id: 'd', label: 'Call planning to bluff the turn if a spade hits' },
    ],
    correct: 'a',
    explanation:
      'Multiway survival rule: when one player leads into three opponents AND a second player already calls, at least one of them almost certainly holds top pair (Qx), two pair, a set, or a dominating draw. Fold middle pair cleanly and save your stack.',
  },
  {
    id: 'mw-5',
    tag: 'Betting Big With Flopped Two Pair 4-Way',
    stakes: '$1/$2 Live Cash · 4-Way Flop',
    context: '4-way pot ($16). You hold J-9 suited on the Button and smash Top Two Pair on J-9-4 two-tone. All three opponents check to you.',
    hero: [
      { rank: 'J', suit: 's' },
      { rank: '9', suit: 's' },
    ],
    board: [
      { rank: 'J', suit: 'd' },
      { rank: '9', suit: 'h' },
      { rank: '4', suit: 'h' },
    ],
    options: [
      { id: 'a', label: 'Check back to slowplay and trap the whole table' },
      { id: 'b', label: 'Bet tiny $3 so nobody folds' },
      { id: 'c', label: 'Bet big ($12-$14, 75%-85% pot) for thick value and protection' },
      { id: 'd', label: 'Check flop and hope someone bluffs the turn' },
    ],
    correct: 'c',
    explanation:
      'Never slowplay vulnerable monsters in a 4-way pot! Live $1/$2 opponents happily call big flop bets with any Jack (KJ, QJ, JT), any Nine, gutshots (QT, T8), and heart flush draws. Build the pot immediately while charging draws.',
  },
  {
    id: 'mw-6',
    tag: 'Fast-Playing A Set In A 4-Way Limped Pot',
    stakes: '$1/$2 Live Cash · 4-Way Limped Flop',
    context: '4-way limped pot ($10). You overlimped 6-6 on the Button and drill a Set of Sixes on T-8-6 two-tone. Checked to you.',
    hero: [
      { rank: '6', suit: 'h' },
      { rank: '6', suit: 'd' },
    ],
    board: [
      { rank: 'T', suit: 'c' },
      { rank: '8', suit: 'c' },
      { rank: '6', suit: 's' },
    ],
    options: [
      { id: 'a', label: 'Slowplay by checking back because sets are super disguised' },
      { id: 'b', label: 'Bet big ($8-$10, 80%-100% pot) to stack Top Pairs and charge draws' },
      { id: 'c', label: 'Min-bet $2 to induce a bluff from 3 passive limpers' },
      { id: 'd', label: 'Check flop and turn to avoid getting outdrawn' },
    ],
    correct: 'b',
    explanation:
      'On a connected T-8-6 two-tone board 4-way, half the deck (7, 9, J, Q, or any club) kills your action or completes a straight/flush! Fast-play your set aggressively right now to build a massive pot while ahead.',
  },
  {
    id: 'mw-7',
    tag: 'Zero Air Bluffs Into 4 Callers',
    stakes: '$1/$2 Live Cash · 4-Way Flop',
    context: 'You raised A-4s preflop and got 3 callers (4-way pot, $48). Flop comes K-7-2 rainbow (complete miss, no flush draw). All three opponents check to you.',
    hero: [
      { rank: 'A', suit: 'c' },
      { rank: '4', suit: 'c' },
    ],
    board: [
      { rank: 'K', suit: 'd' },
      { rank: '7', suit: 's' },
      { rank: '2', suit: 'h' },
    ],
    options: [
      { id: 'a', label: 'Fire a 75% pot C-bet because you were the preflop raiser' },
      { id: 'b', label: 'Check back and give up cleanly - do not bluff air into three callers' },
      { id: 'c', label: 'Overbet 120% pot to represent Pocket Aces' },
      { id: 'd', label: 'Bet $15 planning to triple-barrel any turn and river' },
    ],
    correct: 'b',
    explanation:
      'Automatic range C-betting works heads-up, NOT 4-way! With three opponents seeing a K-7-2 flop, someone holds a King, a Seven, or a pocket pair far too often. Checking back with zero equity preserves your stack for profitable spots.',
  },
  {
    id: 'mw-8',
    tag: 'Overlimping Small Suited Connectors On The Button',
    stakes: '$1/$2 Live Cash · Preflop',
    context: 'Three loose passive players limp ($2 each) ahead of you. You are on the Button with 6-5 suited ($250 effective stacks) and tight blinds behind you.',
    hero: [
      { rank: '6', suit: 'h' },
      { rank: '5', suit: 'h' },
    ],
    board: [],
    options: [
      { id: 'a', label: 'Raise huge to $20 trying to fold out three calling stations' },
      { id: 'b', label: 'Overlimp $2 on the Button to realize huge multiway implied odds cheaply' },
      { id: 'c', label: 'Fold 6-5s automatically because it is not a premium broadway hand' },
      { id: 'd', label: 'Raise to $4 to inflate the pot out of control' },
    ],
    correct: 'b',
    explanation:
      'Unlike premiums (AQ, JJ) that MUST raise big to isolate limpers, small suited connectors (6-5s, 5-4s) love cheap, deep-stacked multiway pots in position! Overlimping $2 on the Button risks almost nothing while letting you stack passive players whenever you flop straights, flushes, or two pair.',
  },
];

export default function BoardTextureActionLab({ initialMode = 'texture', onComplete, soundEnabled = true }) {
  const arenaTheme = useClubArenaTableTheme();
  const [prefs] = useAcademyPrefs();
  const safeInitial = VALID_MODES.has(initialMode) ? initialMode : 'texture';
  const [activeTab, setActiveTab] = useState(safeInitial);

  useEffect(() => {
    if (VALID_MODES.has(initialMode)) {
      setActiveTab(initialMode);
    }
  }, [initialMode]);

  // Tab indices & per-spot answers
  const [texIdx, setTexIdx] = useState(0);
  const [texChoice, setTexChoice] = useState(null);
  const [advChoice, setAdvChoice] = useState(null);
  const [texSubmitted, setTexSubmitted] = useState(false);

  const [cbetIdx, setCbetIdx] = useState(0);
  const [cbetChoice, setCbetChoice] = useState(null);

  const [expIdx, setExpIdx] = useState(0);
  const [expChoice, setExpChoice] = useState(null);

  const [mwIdx, setMwIdx] = useState(0);
  const [mwChoice, setMwChoice] = useState(null);

  // Global completion tracking across all 4 tabs
  const [completedSpotIds, setCompletedSpotIds] = useState(() => new Set());
  const [correctTotal, setCorrectTotal] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [completionFired, setCompletionFired] = useState(false);
  const persistedRunRef = useRef(false);

  const recordSpotCompletion = (spotId, isCorrect, modeTag) => {
    if (soundEnabled) {
      try {
        trainingSounds.play(isCorrect ? 'correct' : 'incorrect');
      } catch {
        // Ignore audio errors
      }
    }

    if (completedSpotIds.has(spotId)) return;

    const nextSet = new Set(completedSpotIds);
    nextSet.add(spotId);
    const nextCorrect = isCorrect ? correctTotal + 1 : correctTotal;
    const nextStreak = isCorrect ? streak + 1 : 0;
    const nextBestStreak = Math.max(bestStreak, nextStreak);

    setCompletedSpotIds(nextSet);
    setCorrectTotal(nextCorrect);
    setStreak(nextStreak);
    setBestStreak(nextBestStreak);

    if (nextSet.size >= 5 && !completionFired) {
      setCompletionFired(true);
      const shouldPersist = !persistedRunRef.current && Boolean(getAccessToken());
      if (shouldPersist) {
        persistedRunRef.current = true;
      }
      (async () => {
        try {
          if (shouldPersist) {
            await authedFetch('/api/training/academy/lab-run', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                labId: 'board-texture',
                mode: modeTag || activeTab,
                correctCount: nextCorrect,
                totalCount: nextSet.size,
                accuracyPct: Math.round((nextCorrect / nextSet.size) * 100),
                bestStreak: nextBestStreak,
              }),
            });
          }
        } catch {
          // Preserve completion callback even on network errors
        } finally {
          onComplete?.();
        }
      })();
    }
  };

  // Current items
  const texSpot = TEXTURE_SPOTS[texIdx];
  const cbetSpot = CBET_SPOTS[cbetIdx];
  const expSpot = EXPLOIT_SPOTS[expIdx];
  const mwSpot = MULTIWAY_SPOTS[mwIdx];

  const handleSubmitTexture = () => {
    if (!texChoice || !advChoice || texSubmitted) return;
    setTexSubmitted(true);
    const isRight = texChoice === texSpot.correctTexture && advChoice === texSpot.correctAdvantage;
    recordSpotCompletion(texSpot.id, isRight, 'texture');
  };

  const handleNextTexture = () => {
    setTexIdx((prev) => (prev + 1) % TEXTURE_SPOTS.length);
    setTexChoice(null);
    setAdvChoice(null);
    setTexSubmitted(false);
  };

  const handlePickCbet = (choiceId) => {
    if (cbetChoice !== null) return;
    setCbetChoice(choiceId);
    recordSpotCompletion(cbetSpot.id, choiceId === cbetSpot.correct, 'cbet');
  };

  const handleNextCbet = () => {
    setCbetIdx((prev) => (prev + 1) % CBET_SPOTS.length);
    setCbetChoice(null);
  };

  const handlePickExploit = (choiceId) => {
    if (expChoice !== null) return;
    setExpChoice(choiceId);
    recordSpotCompletion(expSpot.id, choiceId === expSpot.correct, 'exploit');
  };

  const handleNextExploit = () => {
    setExpIdx((prev) => (prev + 1) % EXPLOIT_SPOTS.length);
    setExpChoice(null);
  };

  const handlePickMultiway = (choiceId) => {
    if (mwChoice !== null) return;
    setMwChoice(choiceId);
    recordSpotCompletion(mwSpot.id, choiceId === mwSpot.correct, 'multiway');
  };

  const handleNextMultiway = () => {
    setMwIdx((prev) => (prev + 1) % MULTIWAY_SPOTS.length);
    setMwChoice(null);
  };

  const keyHandlerRef = useRef(null);
  keyHandlerRef.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (
      e.target &&
      (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)
    ) {
      return;
    }

    const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3 };
    const lower = e.key.toLowerCase();

    if (activeTab === 'texture') {
      if (!texSubmitted) {
        if (e.key in idxMap) {
          const idx = idxMap[e.key];
          if (texChoice !== null && advChoice === null && idx < ADVANTAGE_CHOICES.length) {
            e.preventDefault();
            setAdvChoice(ADVANTAGE_CHOICES[idx].id);
          } else if (TEXTURE_CHOICES[idx]) {
            e.preventDefault();
            setTexChoice(TEXTURE_CHOICES[idx].id);
          }
        } else if (lower === 'p') {
          e.preventDefault();
          setAdvChoice('pfr');
        } else if (lower === 'b') {
          e.preventDefault();
          setAdvChoice('bb');
        } else if (e.key === 'Enter' && texChoice && advChoice) {
          e.preventDefault();
          handleSubmitTexture();
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextTexture();
      }
      return;
    }

    if (activeTab === 'cbet') {
      if (cbetChoice === null) {
        if (e.key in idxMap && CBET_CHOICES[idxMap[e.key]]) {
          e.preventDefault();
          handlePickCbet(CBET_CHOICES[idxMap[e.key]].id);
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextCbet();
      }
      return;
    }

    if (activeTab === 'exploit') {
      if (expChoice === null) {
        if (e.key in idxMap && expSpot.options[idxMap[e.key]]) {
          e.preventDefault();
          handlePickExploit(expSpot.options[idxMap[e.key]].id);
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextExploit();
      }
      return;
    }

    if (activeTab === 'multiway') {
      if (mwChoice === null) {
        if (e.key in idxMap && mwSpot.options[idxMap[e.key]]) {
          e.preventDefault();
          handlePickMultiway(mwSpot.options[idxMap[e.key]].id);
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextMultiway();
      }
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="sp-bt-root">
      <style dangerouslySetInnerHTML={{ __html: `
        .sp-bt-root {
          width: 100%;
          max-width: 920px;
          margin: 0 auto;
          color: var(--sp-text-primary, #f1f5f9);
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          box-sizing: border-box;
        }
        .sp-bt-root * {
          box-sizing: border-box;
        }
        .sp-bt-root button:focus-visible {
          outline: 2px solid #00D4FF;
          outline-offset: 2px;
        }
        .sp-bt-card {
          background: var(--sp-surface-1, #131321);
          border: 1px solid var(--sp-border, #2f2f44);
          border-radius: 16px;
          padding: 16px;
        }
        .sp-bt-tabs {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 6px;
          background: var(--sp-bg, #0a0a0a);
          padding: 4px;
          border-radius: 8px;
          border: 1px solid var(--sp-border, #2f2f44);
          margin-bottom: 16px;
        }
        @media (max-width: 900px) {
          .sp-bt-tabs {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 600px) {
          .sp-bt-tabs {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-bt-tab {
          min-height: 44px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          border-radius: 9px;
          border: 1px solid transparent;
          background: transparent;
          color: #94a3b8;
          font-size: 13px;
          font-weight: 700;
          padding: 8px 10px;
          cursor: pointer;
        }
        .sp-bt-tab[data-active="true"] {
          background: rgba(0, 212, 255, 0.14);
          border-color: rgba(0, 212, 255, 0.45);
          color: #00D4FF;
        }
        .sp-bt-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 600px) {
          .sp-bt-grid-2 {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-bt-grid-4 {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
        }
        @media (max-width: 600px) {
          .sp-bt-grid-4 {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .sp-bt-btn {
          min-height: 48px;
          border-radius: 12px;
          border: 1px solid var(--sp-border, #2f2f44);
          background: var(--sp-surface-2, #1c1c2e);
          color: #f1f5f9;
          padding: 10px 12px;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: flex-start;
          gap: 3px;
          text-align: left;
          transition: all 0.15s ease;
        }
        .sp-bt-btn:hover:not(:disabled) {
          border-color: #00D4FF;
          background: var(--sp-surface-3, #2a2a40);
        }
        .sp-bt-primary-btn {
          min-height: 46px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #00D4FF, #0284C7);
          color: #04131c;
          font-weight: 800;
          font-size: 14px;
          padding: 10px 18px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }
        .sp-bt-primary-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
      ` }} />

      <div className="sp-bt-card">
        {/* Header */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Layers size={18} color="#00D4FF" />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#00D4FF',
                }}
              >
                Lab 8 · Postflop Texture, C-Bet &amp; Exploits
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#f1f5f9' }}>
              Multi-Mode Postflop Decision Studio
            </h3>
          </div>

          <span
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              fontSize: 12,
              fontWeight: 700,
              background: completionFired
                ? 'rgba(74, 222, 128, 0.14)'
                : 'var(--sp-surface-2, #1c1c2e)',
              border: `1px solid ${
                completionFired ? 'rgba(74, 222, 128, 0.45)' : 'var(--sp-border, #2f2f44)'
              }`,
              color: completionFired ? '#4ADE80' : '#cbd5e1',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {completionFired && <Award size={14} />}
            {completedSpotIds.size} / 5 Spots To Complete ({correctTotal} Accurate)
          </span>
        </div>

        {/* 4 Mode Tabs */}
        <div className="sp-bt-tabs" role="tablist" aria-label="Postflop lab tabs">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'texture'}
            data-active={activeTab === 'texture'}
            className="sp-bt-tab"
            onClick={() => setActiveTab('texture')}
          >
            <Layers size={15} />
            <span>1. Board Texture (8)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cbet'}
            data-active={activeTab === 'cbet'}
            className="sp-bt-tab"
            onClick={() => setActiveTab('cbet')}
          >
            <Crosshair size={15} />
            <span>2. C-Bet &amp; Action (8)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'exploit'}
            data-active={activeTab === 'exploit'}
            className="sp-bt-tab"
            onClick={() => setActiveTab('exploit')}
          >
            <Users size={15} />
            <span>3. Exploit Profiler (8)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'multiway'}
            data-active={activeTab === 'multiway'}
            className="sp-bt-tab"
            onClick={() => setActiveTab('multiway')}
          >
            <Compass size={15} />
            <span>4. Multi-Way &amp; Limps (8)</span>
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '4px 10px',
              borderRadius: 6,
              background: '#06101F',
              border: '1px solid rgba(148, 163, 184, 0.28)',
              color: '#94A3B8',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {activeTab === 'texture'
              ? 'Keys: 1-4 Texture · 1-2 Advantage (P/B) · Enter Submit / Right Arrow Next'
              : 'Keys: 1-4 Pick Option · Enter / Right Arrow Next'}
          </span>
        </div>

        {/* TAB 1: TEXTURE & RANGE ADVANTAGE */}
        {activeTab === 'texture' && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 10,
                fontSize: 13,
              }}
            >
              <span style={{ fontWeight: 700, color: '#cbd5e1' }}>
                Flop {texIdx + 1} Of {TEXTURE_SPOTS.length}
              </span>
              <span style={{ color: '#94a3b8', fontSize: 12 }}>{texSpot.scenario}</span>
            </div>

            {/* Flop Display */}
            <div
              style={{
                padding: '18px 12px',
                borderRadius: 8,
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(circle at top, #132A2E, #0A111D)',
                border: '1px solid var(--sp-border-strong, #44446a)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
                marginBottom: 16,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                Inspect This Flop Texture
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                {texSpot.board.map((c) => (
                  <Card
                    key={`${texSpot.id}-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="large"
                    fourColorDeck={prefs.fourColorDeck}
                    cardBackUrl={arenaTheme?.cardBackUrl}
                  />
                ))}
              </div>
            </div>

            {/* Part 1: Classify Texture */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#cbd5e1', marginBottom: 8 }}>
                A. Classify The Board Texture:
              </div>
              <div className="sp-bt-grid-4">
                {TEXTURE_CHOICES.map((opt) => {
                  const selected = texChoice === opt.id;
                  const isCorrect = opt.id === texSpot.correctTexture;
                  let borderColor = selected ? opt.color : 'var(--sp-border, #2f2f44)';
                  let bg = selected ? `${opt.color}22` : 'var(--sp-surface-2, #1c1c2e)';

                  if (texSubmitted) {
                    if (isCorrect) {
                      borderColor = '#4ADE80';
                      bg = 'rgba(74, 222, 128, 0.16)';
                    } else if (selected && !isCorrect) {
                      borderColor = '#F87171';
                      bg = 'rgba(248, 113, 113, 0.16)';
                    }
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className="sp-bt-btn"
                      disabled={texSubmitted}
                      onClick={() => setTexChoice(opt.id)}
                      style={{
                        alignItems: 'center',
                        textAlign: 'center',
                        borderColor,
                        background: bg,
                        color: texSubmitted && isCorrect ? '#4ADE80' : opt.color,
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Part 2: Range Advantage */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#cbd5e1', marginBottom: 8 }}>
                B. Who Holds The Range Advantage?
              </div>
              <div className="sp-bt-grid-2">
                {ADVANTAGE_CHOICES.map((opt) => {
                  const selected = advChoice === opt.id;
                  const isCorrect = opt.id === texSpot.correctAdvantage;
                  let borderColor = selected ? '#00D4FF' : 'var(--sp-border, #2f2f44)';
                  let bg = selected ? 'rgba(0, 212, 255, 0.16)' : 'var(--sp-surface-2, #1c1c2e)';

                  if (texSubmitted) {
                    if (isCorrect) {
                      borderColor = '#4ADE80';
                      bg = 'rgba(74, 222, 128, 0.16)';
                    } else if (selected && !isCorrect) {
                      borderColor = '#F87171';
                      bg = 'rgba(248, 113, 113, 0.16)';
                    }
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className="sp-bt-btn"
                      disabled={texSubmitted}
                      onClick={() => setAdvChoice(opt.id)}
                      style={{ alignItems: 'center', borderColor, background: bg }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {!texSubmitted ? (
              <button
                type="button"
                className="sp-bt-primary-btn"
                disabled={!texChoice || !advChoice}
                onClick={handleSubmitTexture}
              >
                <Eye size={16} />
                <span>Lock In Texture &amp; Range Read</span>
              </button>
            ) : (
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background:
                    texChoice === texSpot.correctTexture && advChoice === texSpot.correctAdvantage
                      ? 'rgba(74, 222, 128, 0.1)'
                      : 'rgba(59, 130, 246, 0.1)',
                  border: `1px solid ${
                    texChoice === texSpot.correctTexture && advChoice === texSpot.correctAdvantage
                      ? 'rgba(74, 222, 128, 0.45)'
                      : 'rgba(59, 130, 246, 0.45)'
                  }`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  {texChoice === texSpot.correctTexture && advChoice === texSpot.correctAdvantage ? (
                    <CheckCircle2 size={18} color="#4ADE80" />
                  ) : (
                    <AlertTriangle size={18} color="#60A5FA" />
                  )}
                  <strong style={{ fontSize: 15, color: '#f8fafc' }}>
                    {texChoice === texSpot.correctTexture && advChoice === texSpot.correctAdvantage
                      ? 'Exact Board Read!'
                      : 'Check the Texture & Range Split'}
                  </strong>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 13, lineHeight: 1.55, color: '#cbd5e1' }}>
                  {texSpot.explanation}
                </p>
                <button type="button" className="sp-bt-primary-btn" onClick={handleNextTexture}>
                  <span>Next Flop ({((texIdx + 1) % TEXTURE_SPOTS.length) + 1}/{TEXTURE_SPOTS.length})</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: C-BET & POSTFLOP ACTION */}
        {activeTab === 'cbet' && (
          <div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  padding: '4px 10px',
                  borderRadius: 6,
                  background: 'rgba(0, 212, 255, 0.14)',
                  color: '#00D4FF',
                  textTransform: 'uppercase',
                }}
              >
                Spot {cbetIdx + 1}/{CBET_SPOTS.length} · {cbetSpot.tag}
              </span>
              <span style={{ fontSize: 12, color: '#cbd5e1' }}>{cbetSpot.context}</span>
            </div>

            <div
              style={{
                padding: '16px 12px',
                borderRadius: 8,
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(circle at top, #132A2E, #0A111D)',
                border: '1px solid var(--sp-border-strong, #44446a)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 18,
                marginBottom: 16,
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', marginBottom: 6, textTransform: 'uppercase' }}>
                  Your Hand
                </div>
                <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                  {cbetSpot.hero.map((c) => (
                    <Card
                      key={`${cbetSpot.id}-h-${c.rank}${c.suit}`}
                      rank={c.rank}
                      suit={c.suit}
                      size="medium"
                      fourColorDeck={prefs.fourColorDeck}
                      cardBackUrl={arenaTheme?.cardBackUrl}
                    />
                  ))}
                </div>
              </div>

              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#cbd5e1', marginBottom: 6, textTransform: 'uppercase' }}>
                  Board
                </div>
                <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
                  {cbetSpot.board.map((c) => (
                    <Card
                      key={`${cbetSpot.id}-b-${c.rank}${c.suit}`}
                      rank={c.rank}
                      suit={c.suit}
                      size="medium"
                      fourColorDeck={prefs.fourColorDeck}
                      cardBackUrl={arenaTheme?.cardBackUrl}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="sp-bt-grid-2">
              {CBET_CHOICES.map((opt) => {
                const isPicked = cbetChoice === opt.id;
                const isCorrect = cbetSpot.correct === opt.id;
                let borderColor = 'var(--sp-border, #2f2f44)';
                let bg = 'var(--sp-surface-2, #1c1c2e)';

                if (cbetChoice !== null) {
                  if (isCorrect) {
                    borderColor = '#4ADE80';
                    bg = 'rgba(74, 222, 128, 0.16)';
                  } else if (isPicked && !isCorrect) {
                    borderColor = '#F87171';
                    bg = 'rgba(248, 113, 113, 0.16)';
                  }
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    className="sp-bt-btn"
                    disabled={cbetChoice !== null}
                    onClick={() => handlePickCbet(opt.id)}
                    style={{ minHeight: 58, borderColor, background: bg }}
                  >
                    <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 14, fontWeight: 800, color: opt.color }}>{opt.label}</span>
                      {cbetChoice !== null && isCorrect && <CheckCircle2 size={16} color="#4ADE80" />}
                      {cbetChoice !== null && isPicked && !isCorrect && <XCircle size={16} color="#F87171" />}
                    </div>
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>{opt.sub}</span>
                  </button>
                );
              })}
            </div>

            {cbetChoice !== null && (
              <div
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 8,
                  background:
                    cbetChoice === cbetSpot.correct
                      ? 'rgba(74, 222, 128, 0.1)'
                      : 'rgba(248, 113, 113, 0.1)',
                  border: `1px solid ${
                    cbetChoice === cbetSpot.correct
                      ? 'rgba(74, 222, 128, 0.45)'
                      : 'rgba(248, 113, 113, 0.45)'
                  }`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  {cbetChoice === cbetSpot.correct ? (
                    <CheckCircle2 size={18} color="#4ADE80" />
                  ) : (
                    <AlertTriangle size={18} color="#F87171" />
                  )}
                  <strong style={{ fontSize: 15, color: '#f8fafc' }}>
                    {cbetChoice === cbetSpot.correct ? 'Optimal Street Action!' : 'Higher-EV Line Available'}
                  </strong>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 13, lineHeight: 1.55, color: '#cbd5e1' }}>
                  {cbetSpot.explanation}
                </p>
                <button type="button" className="sp-bt-primary-btn" onClick={handleNextCbet}>
                  <span>Next Postflop Spot ({((cbetIdx + 1) % CBET_SPOTS.length) + 1}/{CBET_SPOTS.length})</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: EXPLOIT PROFILER */}
        {activeTab === 'exploit' && (
          <div>
            {/* Villain Archetype Profile Card */}
            <div
              style={{
                padding: 16,
                borderRadius: 8,
                background: 'var(--sp-surface-2, #1c1c2e)',
                border: `1px solid ${expSpot.accent}66`,
                marginBottom: 14,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {expSpot.archetype === 'Maniac' ? (
                    <Flame size={18} color={expSpot.accent} />
                  ) : expSpot.archetype === 'Nit' ? (
                    <Shield size={18} color={expSpot.accent} />
                  ) : (
                    <Brain size={18} color={expSpot.accent} />
                  )}
                  <span style={{ fontSize: 15, fontWeight: 900, color: expSpot.accent }}>
                    Opponent Profile: {expSpot.archetype}
                  </span>
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>
                  Spot {expIdx + 1} / {EXPLOIT_SPOTS.length}
                </span>
              </div>

              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#cbd5e1',
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: 'rgba(10, 10, 10, 0.5)',
                  marginBottom: 10,
                }}
              >
                Table Reads: {expSpot.tell}
              </div>

              <div style={{ fontSize: 14, lineHeight: 1.55, color: '#f8fafc', fontWeight: 600 }}>
                {expSpot.situation}
              </div>
            </div>

            {/* 4 Exploitative Counter Options */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {expSpot.options.map((opt) => {
                const isPicked = expChoice === opt.id;
                const isCorrect = expSpot.correct === opt.id;
                let borderColor = 'var(--sp-border, #2f2f44)';
                let bg = 'var(--sp-surface-2, #1c1c2e)';

                if (expChoice !== null) {
                  if (isCorrect) {
                    borderColor = '#4ADE80';
                    bg = 'rgba(74, 222, 128, 0.16)';
                  } else if (isPicked && !isCorrect) {
                    borderColor = '#F87171';
                    bg = 'rgba(248, 113, 113, 0.16)';
                  }
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    className="sp-bt-btn"
                    disabled={expChoice !== null}
                    onClick={() => handlePickExploit(opt.id)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      borderColor,
                      background: bg,
                    }}
                  >
                    <span style={{ fontSize: 13, lineHeight: 1.45, color: '#f1f5f9' }}>{opt.label}</span>
                    {expChoice !== null && isCorrect && <CheckCircle2 size={18} color="#4ADE80" style={{ flexShrink: 0 }} />}
                    {expChoice !== null && isPicked && !isCorrect && (
                      <XCircle size={18} color="#F87171" style={{ flexShrink: 0 }} />
                    )}
                  </button>
                );
              })}
            </div>

            {expChoice !== null && (
              <div
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 8,
                  background:
                    expChoice === expSpot.correct
                      ? 'rgba(74, 222, 128, 0.1)'
                      : 'rgba(248, 113, 113, 0.1)',
                  border: `1px solid ${
                    expChoice === expSpot.correct
                      ? 'rgba(74, 222, 128, 0.45)'
                      : 'rgba(248, 113, 113, 0.45)'
                  }`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  {expChoice === expSpot.correct ? (
                    <CheckCircle2 size={18} color="#4ADE80" />
                  ) : (
                    <AlertTriangle size={18} color="#F87171" />
                  )}
                  <strong style={{ fontSize: 15, color: '#f8fafc' }}>
                    {expChoice === expSpot.correct
                      ? 'Max-EV Exploitative Counter!'
                      : `Adjust Against This ${expSpot.archetype}`}
                  </strong>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 13, lineHeight: 1.55, color: '#cbd5e1' }}>
                  {expSpot.explanation}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button type="button" className="sp-bt-primary-btn" onClick={handleNextExploit}>
                    <span>Next Profile ({((expIdx + 1) % EXPLOIT_SPOTS.length) + 1}/{EXPLOIT_SPOTS.length})</span>
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpIdx(0);
                      setExpChoice(null);
                    }}
                    style={{
                      minHeight: 46,
                      borderRadius: 8,
                      border: '1px solid var(--sp-border-strong, #44446a)',
                      background: 'transparent',
                      color: '#cbd5e1',
                      fontWeight: 700,
                      fontSize: 13,
                      padding: '8px 14px',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <RotateCcw size={15} />
                    <span>Restart Tab</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: LIVE MULTI-WAY & LIMPED POTS */}
        {activeTab === 'multiway' && (
          <div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  padding: '4px 10px',
                  borderRadius: 6,
                  background: 'rgba(0, 212, 255, 0.14)',
                  color: '#00D4FF',
                  textTransform: 'uppercase',
                }}
              >
                Live Multi-Way &amp; Limped Pots · Spot {mwIdx + 1}/{MULTIWAY_SPOTS.length}
              </span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#BAE6FD',
                  padding: '4px 10px',
                  borderRadius: 6,
                  background: 'rgba(56, 189, 248, 0.12)',
                }}
              >
                {mwSpot.stakes}
              </span>
            </div>

            {/* Scenario Header & Cards */}
            <div
              style={{
                padding: '16px 14px',
                borderRadius: 8,
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(circle at top, #132A2E, #06101F)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                marginBottom: 14,
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 800, color: '#F8FAFC', marginBottom: 6 }}>
                {mwSpot.tag}
              </div>
              <p style={{ margin: '0 0 14px', fontSize: 13.5, lineHeight: 1.5, color: '#CBD5E1' }}>
                {mwSpot.context}
              </p>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 20,
                }}
              >
                <div style={{ textAlign: 'center' }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      color: '#00D4FF',
                      marginBottom: 6,
                      textTransform: 'uppercase',
                    }}
                  >
                    Your Hand
                  </div>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                    {mwSpot.hero.map((c) => (
                      <Card
                        key={`${mwSpot.id}-h-${c.rank}${c.suit}`}
                        rank={c.rank}
                        suit={c.suit}
                        size="medium"
                        fourColorDeck={prefs.fourColorDeck}
                        cardBackUrl={arenaTheme?.cardBackUrl}
                      />
                    ))}
                  </div>
                </div>

                {mwSpot.board.length > 0 && (
                  <div style={{ textAlign: 'center' }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: '#CBD5E1',
                        marginBottom: 6,
                        textTransform: 'uppercase',
                      }}
                    >
                      4-Way Flop Board
                    </div>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
                      {mwSpot.board.map((c) => (
                        <Card
                          key={`${mwSpot.id}-b-${c.rank}${c.suit}`}
                          rank={c.rank}
                          suit={c.suit}
                          size="medium"
                          fourColorDeck={prefs.fourColorDeck}
                          cardBackUrl={arenaTheme?.cardBackUrl}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 4 Survival Options */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {mwSpot.options.map((opt) => {
                const isPicked = mwChoice === opt.id;
                const isCorrect = mwSpot.correct === opt.id;
                let borderColor = 'var(--sp-border, #2f2f44)';
                let bg = 'var(--sp-surface-2, #1c1c2e)';

                if (mwChoice !== null) {
                  if (isCorrect) {
                    borderColor = '#4ADE80';
                    bg = 'rgba(74, 222, 128, 0.16)';
                  } else if (isPicked && !isCorrect) {
                    borderColor = '#F87171';
                    bg = 'rgba(248, 113, 113, 0.16)';
                  }
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    className="sp-bt-btn"
                    disabled={mwChoice !== null}
                    onClick={() => handlePickMultiway(opt.id)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      borderRadius: 8,
                      borderColor,
                      background: bg,
                    }}
                  >
                    <span style={{ fontSize: 13.5, lineHeight: 1.45, color: '#F1F5F9' }}>{opt.label}</span>
                    {mwChoice !== null && isCorrect && <CheckCircle2 size={18} color="#4ADE80" style={{ flexShrink: 0 }} />}
                    {mwChoice !== null && isPicked && !isCorrect && (
                      <XCircle size={18} color="#F87171" style={{ flexShrink: 0 }} />
                    )}
                  </button>
                );
              })}
            </div>

            {mwChoice !== null && (
              <div
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 8,
                  background:
                    mwChoice === mwSpot.correct
                      ? 'rgba(74, 222, 128, 0.1)'
                      : 'rgba(248, 113, 113, 0.1)',
                  border: `1px solid ${
                    mwChoice === mwSpot.correct
                      ? 'rgba(74, 222, 128, 0.45)'
                      : 'rgba(248, 113, 113, 0.45)'
                  }`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  {mwChoice === mwSpot.correct ? (
                    <CheckCircle2 size={18} color="#4ADE80" />
                  ) : (
                    <AlertTriangle size={18} color="#F87171" />
                  )}
                  <strong style={{ fontSize: 15, color: '#F8FAFC' }}>
                    {mwChoice === mwSpot.correct
                      ? 'Optimal Live Multi-Way Adjustment!'
                      : 'Tighten Up Your Multi-Way Survival Line'}
                  </strong>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 13, lineHeight: 1.55, color: '#CBD5E1' }}>
                  {mwSpot.explanation}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button type="button" className="sp-bt-primary-btn" onClick={handleNextMultiway}>
                    <span>
                      Next Multi-Way Spot ({((mwIdx + 1) % MULTIWAY_SPOTS.length) + 1}/{MULTIWAY_SPOTS.length})
                    </span>
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMwIdx(0);
                      setMwChoice(null);
                    }}
                    style={{
                      minHeight: 46,
                      borderRadius: 8,
                      border: '1px solid var(--sp-border-strong, #44446a)',
                      background: 'transparent',
                      color: '#CBD5E1',
                      fontWeight: 700,
                      fontSize: 13,
                      padding: '8px 14px',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <RotateCcw size={15} />
                    <span>Restart Tab</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
