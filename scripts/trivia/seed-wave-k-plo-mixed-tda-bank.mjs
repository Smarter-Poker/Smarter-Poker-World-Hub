#!/usr/bin/env node
/**
 * Wave K Verified 80-Question Trivia Expansion Bank
 *
 * Covers:
 *   - 40 Pot-Limit Omaha (subcategory: 'pot_limit_omaha')
 *   - 20 Mixed Games:
 *       * 7 Omaha Hi-Lo 8-or-Better (subcategory: 'mixed_games_plo8')
 *       * 7 7-Card Stud (subcategory: 'mixed_games_stud')
 *       * 6 2-7 Triple Draw (subcategory: 'mixed_games_27_td')
 *   - 15 Live Casino Floor / TDA 2024 Rulings (subcategory: 'tda_2024_rulings')
 *   - 5 Curated Modern Poker Tour & History Facts (subcategory: 'weekly_poker_news')
 *
 * Usage:
 *   node scripts/trivia/seed-wave-k-plo-mixed-tda-bank.mjs --validate-only
 *   node scripts/trivia/seed-wave-k-plo-mixed-tda-bank.mjs --validate-only --export-json /path/to/out.json
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { validateQuestion } from '../../src/lib/triviaValidator.js';
import { auditTriviaQuestionStructure } from '../../src/lib/trivia/questionQualityAudit.mjs';
import { evaluatePokerQuestionTruth } from '../../src/lib/trivia/pokerHandTruthEvaluator.mjs';
import { lintTriviaQuestionBatch } from '../../src/lib/trivia/questionQualityLinter.mjs';

const EXPECTED_SUBCATEGORY_COUNTS = Object.freeze({
    pot_limit_omaha: 40,
    mixed_games_plo8: 7,
    mixed_games_stud: 7,
    mixed_games_27_td: 6,
    tda_2024_rulings: 15,
    weekly_poker_news: 5,
});

const EM_OR_EN_DASH_RE = /[\u2014\u2013]/;
const FORBIDDEN_SOURCE_RE = /\bwikipedia\b|\(\s*source\s*:/i;

export const WAVE_K_QUESTIONS = Object.freeze([
    // =========================================================================
    // PART 1: POT-LIMIT OMAHA (40 QUESTIONS, subcategory: 'pot_limit_omaha')
    // =========================================================================
    {
        category: 'rule_knowledge',
        subcategory: 'pot_limit_omaha',
        difficulty: 'easy',
        question: 'In a Pot-Limit Omaha hand, you hold A♠ 9♥ 7♦ 4♣ on a K♠ Q♠ 8♠ 3♠ 2♦ board. What is your actual best five-card hand at showdown?',
        options: [
            'Ace-high only, because you must play two hole cards',
            'Ace-high nut flush using the four spades on the board',
            'King-high flush using the spades already on the board',
            'A pair of Aces by pairing your Ace with the four spades',
        ],
        correct_index: 0,
        explanation: 'Pot-Limit Omaha requires using exactly two hole cards and three board cards. With only one spade in hand, you cannot make a flush on a four-spade board, leaving Ace-high.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'pot_limit_omaha',
        difficulty: 'easy',
        question: 'In a Pot-Limit Omaha hand, you hold A♠ K♠ Q♠ 4♦ on a 9♠ 5♠ J♣ 7♥ 2♦ board. Why do you fail to make a flush here?',
        options: [
            'The board must contain four spades for any flush',
            'Playing two hole cards gives only four spades',
            'Suited Aces cannot combine with King-high spades',
            'A flush in Omaha requires three suited hole cards',
        ],
        correct_index: 1,
        explanation: 'Every Pot-Limit Omaha hand must combine exactly two hole cards with three board cards. Holding three spades with only two on the board yields at most four spades, never a five-card flush.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In a Pot-Limit Omaha hand, you hold K♥ 8♦ 6♣ 2♠ on a K♠ K♦ K♣ 9♥ 4♦ board. Which five-card hand do you hold at showdown?',
        options: [
            'Four of a kind Kings with a Nine kicker from board',
            'Full house Kings full of Eights using K♥ and 8♦',
            'Four of a kind Kings with an Eight kicker from hand',
            'Three of a kind Kings using two Kings from the board',
        ],
        correct_index: 2,
        explanation: 'Use K♥ and 8♦ from your hand with K♠ K♦ K♣ from the board. Those exact two hole cards and three board cards make four Kings with an Eight kicker; the board Nine cannot be a fourth board card.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'pot_limit_omaha',
        difficulty: 'easy',
        question: 'In $5/$10 Pot-Limit Omaha, action folds to UTG who wants to open for the maximum pot-sized raise. What is the exact maximum opening bet?',
        options: [
            '$25 total using twice the big blind plus the small',
            '$30 total using three times the big blind alone',
            '$40 total using four times the big blind before flop',
            '$35 total using three times the big blind plus small',
        ],
        correct_index: 3,
        explanation: 'The pot-limit raise formula is 3x the last bet plus the trailing pot. Facing the $10 big blind with $5 in the small blind, 3($10) + $5 equals $35, or 3.5 big blinds.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In a 100BB Pot-Limit Omaha cash hand, the flop pot is 12BB and the BB bets 8BB. What is your maximum pot-sized raise total on the Button?',
        options: [
            '36BB total using 3x the 8BB bet plus the 12BB pot',
            '28BB total using 2x the 8BB bet plus the 12BB pot',
            '32BB total using the 20BB pot plus the 12BB start',
            '40BB total using 4x the 8BB bet plus the 8BB call',
        ],
        correct_index: 0,
        explanation: 'Apply 3x the last bet plus the prior pot: 3(8BB) + 12BB = 36BB. Equivalently, calling 8BB makes the pot 28BB, and raising by 28BB on top of your 8BB call totals 36BB.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In a multiway Pot-Limit Omaha flop, the pot is 10BB, UTG bets 5BB, and MP calls 5BB. What is your maximum pot-sized raise total on the Button?',
        options: [
            '25BB total by adding the prior pot and two bets',
            '30BB total using 3x the 5BB bet plus 10BB plus 5BB',
            '35BB total by tripling the combined 10BB in bets',
            '20BB total because callers never increase pot raises',
        ],
        correct_index: 1,
        explanation: 'The full pot-raise formula is 3x last bet + prior pot + callers. Here 3(5BB) + 10BB + 5BB equals 30BB. Calling 5BB creates a 25BB pot, so raising 25BB more totals 30BB.',
    },
    {
        category: 'gto_theory',
        subcategory: 'pot_limit_omaha',
        difficulty: 'easy',
        question: 'At 100BB effective in Pot-Limit Omaha from UTG, why does double-suited A♠ A♥ K♠ K♥ outrank every other starting hand such as A♠ A♥ J♠ T♥?',
        options: [
            'Double-suited A-A-J-T beats A-A-K-K when all-in preflop',
            'High pocket pairs cannot be dominated by lower sets',
            'Top pairs, nut flushes, and broadway equity rank #1',
            'K♠ Q♥ J♠ T♥ outranks every pocket Aces combination',
        ],
        correct_index: 2,
        explanation: 'Double-suited A-A-K-K is the number-one starting hand in four-card Pot-Limit Omaha. It dominates almost every opponent range with top set potential, nut flush draws, and broadway straights.',
    },
    {
        category: 'gto_theory',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, why does A♠ A♥ T♠ 9♥ from the CO outperform A♠ A♥ 7♦ 2♣ in overall preflop equity and playability?',
        options: [
            'Rainbow Aces block fewer flushes when opponents call',
            'Connected Aces prevent opponents from flopping sets',
            'Low danglers make stronger two-pair hands on low flops',
            'Double suits and T-9 add nut flush and wrap equity',
        ],
        correct_index: 3,
        explanation: 'Double-suited A-A-T-9 gains roughly 4% to 6% raw preflop equity and far better postflop playability because both suited Aces can make nut flushes and T-9 connects for straights.',
    },
    {
        category: 'gto_theory',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, you hold K♠ Q♠ J♠ T♠ on the Button. Why is this four-of-one-suit rundown weaker than K♠ Q♥ J♠ T♥ double-suited?',
        options: [
            'Holding four spades kills two of your own flush outs',
            'Four spades reduces the number of straight-completing ranks',
            'Double suits increase this rundown\'s chance of flopping a set',
            'Four spades adds a second independent flush-draw suit',
        ],
        correct_index: 0,
        explanation: 'Four spades in hand remove two extra spades from the unseen deck. The double-suited rundown can make a flush draw in either suit, without holding extra cards that remove its own flush outs.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, after CO opens and you call on the Button holding K♠ Q♥ J♦ 2♣, the flop falls T♣ 9♠ 4♦. How many straight outs do you have?',
        options: [
            '17 straight outs combining high and low connectors',
            '13 straight outs, and every one makes the nut straight',
            '8 straight outs because only Jacks and Eights help',
            '20 straight outs covering every card from Seven to Ace',
        ],
        correct_index: 1,
        explanation: 'With K-Q-J directly above T-9, any remaining K (3), Q (3), J (3), or 8 (4) completes a straight using two hole cards. That totals 13 outs, and all 13 make the nut straight.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'hard',
        question: 'Playing 120BB PLO cash, UTG raises and your J♠ T♥ 7♦ 2♣ calls from the CO. On a 9♣ 8♠ 3♦ rainbow texture, what is your exact wrap out count?',
        options: [
            '13 straight outs total with 9 outs to the nuts',
            '20 straight outs total with 16 outs to the nuts',
            '17 straight outs total with 11 outs to the nuts',
            '16 straight outs total with 12 outs to the nuts',
        ],
        correct_index: 2,
        explanation: 'Q (4), J (3), T (3), 7 (3), and 6 (4) complete a straight: 17 outs. Q, 7, and 6 give the nut straight, totaling 11 outs. On a J or T turn, an opponent can hold a higher straight. Nut-straight outs do not account for later redraws.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'hard',
        question: 'Defending 80BB effective in the BB against an HJ PLO raise with T♠ 9♥ 6♦ 5♣, the dealer spreads an 8♣ 7♠ 2♦ rainbow flop. How many cards complete your wrap?',
        options: [
            '13 straight outs across four unseen deck ranks',
            '16 straight outs across five unseen deck ranks',
            '17 straight outs across five unseen deck ranks',
            '20 straight outs across six unseen deck ranks',
        ],
        correct_index: 3,
        explanation: 'Wrapping two cards above and two below 8-7 gives outs on J (4), T (3), 9 (3), 6 (3), 5 (3), and 4 (4). Adding 4+3+3+3+3+4 produces a monster 20-out wrap, with 13 nut outs.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'hard',
        question: 'In a 150BB deep single-raised PLO pot from the SB holding A♠ K♥ Q♦ 9♣ vs a Button flat, the board lands J♣ T♠ 3♦. What is your wrap out count?',
        options: [
            '16 wrap outs total, with 16 making the nuts',
            '20 wrap outs total, with 13 making the nuts',
            '13 wrap outs total, with 13 making the nuts',
            '12 wrap outs total, with 8 making the nuts',
        ],
        correct_index: 0,
        explanation: 'A (3), K (3), Q (3), 9 (3), and 8 (4) complete a straight: 16 outs. Each gives the highest possible straight using two hole cards and three board cards. Nut-straight status does not guarantee winning after later redraws.',
    },
    {
        category: 'gto_scenarios',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, UTG opens and you call on the Button holding A♠ K♦ Q♣ 7♥. On a J♠ 8♠ 4♠ 2♥ 3♦ board after UTG checks the river, why is A♠ a prime bluff blocker?',
        options: [
            'A♠ guarantees your opponent cannot hold any two pair',
            'A♠ removes every nut flush from UTG calling range',
            'A♠ blocks top set of Jacks and middle set of Eights',
            'A♠ gives you a hidden Ace-high flush at showdown',
        ],
        correct_index: 1,
        explanation: 'In Pot-Limit Omaha, holding the bare Ace of the flush suit removes every single Ace-high nut flush from villain range. Because villain faces a polarized pot bet without the nuts, lower flushes face severe pressure.',
    },
    {
        category: 'gto_scenarios',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, after a 3-bet pot from the BB, the river board is K♥ J♥ 7♥ 5♣ 2♦. Why does holding A♥ K♦ Q♣ 4♠ strengthen a river pot-sized bluff when checked to?',
        options: [
            'Your King makes an unbeatable top pair on a flush board',
            'Holding three broadway cards blocks every low straight',
            'Holding A♥ and K♦ blocks both the nut flush and top set',
            'A♥ lets you beat Queen-high flushes if villain calls',
        ],
        correct_index: 2,
        explanation: 'A♥ completely eliminates the nut flush from your opponent range, and K♦ reduces their top-set combinations. Removing the top of villain calling range makes a polarized river bluff far more effective.',
    },
    {
        category: 'gto_scenarios',
        subcategory: 'pot_limit_omaha',
        difficulty: 'hard',
        question: 'In 100BB Pot-Limit Omaha, you hold J♥ T♦ 8♠ 7♣ in the BB. UTG checks the K♠ Q♦ 9♣ 6♥ 2♦ river. Why is treating J-T as a missed draw a mistake?',
        options: [
            'J-T makes two pair by matching the King and Queen',
            'J-T makes a full house using the Nine and Six',
            'J-T remains Jack-high because an Ace is missing',
            'J-T makes the nut straight with K-Q-9 from the board',
        ],
        correct_index: 3,
        explanation: 'J♥ T♦ plus K♠ Q♦ 9♣ makes a King-high straight using exactly two hole cards and three board cards. No higher straight, flush, or full house is possible on this board, so this is a value hand, not a missed draw.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'easy',
        question: 'In 100BB Pot-Limit Omaha, you 3-bet preflop from the SB with A♠ A♦ K♥ 7♣ and the Button calls, leaving an SPR of 1.8 on a T♣ 7♦ 2♠ flop. What is the standard commitment rule?',
        options: [
            'Commit with AAxx on most dry flops at SPR under 2',
            'Check-fold AAxx whenever you fail to flop top set',
            'Always slow-play AAxx at low SPR to trap two pair',
            'Fold AAxx to any flop raise because sets beat Aces',
        ],
        correct_index: 0,
        explanation: 'At a stack-to-pot ratio below 2 in Pot-Limit Omaha, an overpair like A-A-K-7 with a side pair or redraw has enough equity against villain calling and jamming ranges to stack off cleanly.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, you open UTG with A♠ A♥ 9♦ 4♣ and get four callers, creating an SPR of 9 on a J♣ T♣ 8♦ flop. What is the best flop approach?',
        options: [
            'Pot-bet and stack off against any multiway check-raise',
            'Check and fold to heavy multiway heat without redraws',
            'Overbet the pot to price out all straight and flush draws',
            'Check-raise all-in to protect your bare pair of Aces',
        ],
        correct_index: 1,
        explanation: 'At high SPR (9) five-way on a super-coordinated J-T-8 two-tone board, bare overpair Aces without a flush draw, set, or strong wrap have very low equity and severe reverse implied odds.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 150BB Pot-Limit Omaha, you call a CO open on the Button holding 5♠ 5♥ J♦ 3♣ in a four-way pot. On a K♣ 9♠ 5♦ flop, CO pots and the SB repots. What is the disciplined play?',
        options: [
            'Repot all-in immediately because bottom set is strong',
            'Call both bets hoping to spike quads on the turn card',
            'Fold bottom set since deep multiway heat screams oversets',
            'Min-raise the SB to isolate against two-pair holdings',
        ],
        correct_index: 2,
        explanation: 'In deep 150BB multiway Pot-Limit Omaha, bottom set with no straight or flush redraw is heavily crushed by middle and top sets (K-K, 9-9) when multiple players commit big raises.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, you hold 7♥ 6♥ Q♦ 2♣ on the Button on an A♥ 9♥ 4♣ flop. Why should you treat this low hole-card flush draw cautiously multiway?',
        options: [
            'The paired hole-card ranks make a heart turn less likely',
            'Using two low hearts increases the chance of a full house',
            'Low hearts make the highest flush when an Ace is on board',
            'Low flushes face harsh reverse implied odds vs higher flushes',
        ],
        correct_index: 3,
        explanation: 'An opponent can hold higher hearts such as K♥ Q♥. If a heart arrives, your 7♥ 6♥ flush can be dominated even though the board Ace plays in both hands. Consider higher draws and future action before calling.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'easy',
        question: 'In 100BB Pot-Limit Omaha, you hold K♣ Q♣ 8♦ 3♠ in the BB in a single-raised pot against a CO open. On a K♠ 8♥ 4♦ flop, why is top-and-middle two pair stronger than bottom two?',
        options: [
            'Top two blocks top set and can improve to a superior boat',
            'Bottom two makes the higher full house on a King turn',
            'K-8 has fewer ways to fill up than the lower two pair',
            'K-8 is mainly a draw to a one-pair hand on this flop',
        ],
        correct_index: 0,
        explanation: 'Holding K-8 on K-8-4 blocks top set of Kings and upgrades to Kings full of Eights when another King falls. Bottom two pair (8-4) is vulnerable to counterfeiting and loses to higher full houses.',
    },
    {
        category: 'gto_theory',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, why does holding A♠ K♠ Q♥ J♥ in the CO hold much higher equity than A♠ K♦ 8♣ 3♥ against a tight 3-bet range?',
        options: [
            'Broadways cannot be dominated by pocket Aces preflop',
            'Double-suited broadways blend nut flushes and wraps',
            'Offsuit Aces always make higher two pair on dry flops',
            'High rundowns flop sets more often than pocket pairs',
        ],
        correct_index: 1,
        explanation: 'A-K-Q-J double-suited has four working high cards that connect for nut straights, two-pair hands, and two nut or second-nut flush draws, retaining strong equity even against pocket Aces.',
    },
    {
        category: 'gto_theory',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, when you hold 9♠ 8♥ 7♦ 6♣ on the Button facing a UTG open, why are connected middle rundowns vulnerable against A-K-Q-J type hands?',
        options: [
            'The lower ranks reduce their number of two-card combinations',
            'Lower straights are favored in deep multiway pots',
            'High rundowns dominate shared straights and top-end wraps',
            'Middle cards prevent opponents from making broadway straights',
        ],
        correct_index: 2,
        explanation: 'While 9-8-7-6 flops plenty of wraps, its non-nut lower straights can run into higher straights from broadway rundowns like Q-J-T-9, especially when deep-stacked or multiway.',
    },
    {
        category: 'gto_theory',
        subcategory: 'pot_limit_omaha',
        difficulty: 'easy',
        question: 'In 100BB Pot-Limit Omaha, why is a "dangler" card like the 2♣ in Q♠ J♥ T♦ 2♣ considered a major drag on preflop hand value from UTG?',
        options: [
            'A Deuce legally forbids using the other three high cards',
            'The 2♣ forces you to fold whenever a Deuce hits the flop',
            'Danglers double the rake paid in Pot-Limit Omaha pots',
            'An isolated card reduces a four-card hand to three',
        ],
        correct_index: 3,
        explanation: 'Pot-Limit Omaha rewards four-card synergy where all six two-card combinations work together. An isolated dangler like 2♣ reduces a four-card hand to only three functional cards.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, you open CO with A♠ K♠ Q♦ 2♣ and BB calls. On a J♠ 9♠ 4♣ flop after BB checks, why is betting with A♠ K♠ plus backdoors strong?',
        options: [
            'You hold the nut flush draw, overcards, and strong equity',
            'You already hold a made nut straight on the J-9-4 flop',
            'The BB can never hold a set on a Jack-high two-tone board',
            'Betting guarantees a free river card if the BB check-raises',
        ],
        correct_index: 0,
        explanation: 'With the Ace-high nut flush draw, two live overcards, and a gutshot to the nut straight on a Ten, you have huge equity and playability to build the pot in position.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'hard',
        question: 'In 100BB Pot-Limit Omaha, you hold A♣ J♣ T♦ 9♠ on the Button on a Q♠ 8♥ 3♦ flop. What best describes your made hand and straight draw?',
        options: [
            'Top pair with thirteen straight-completing turn cards',
            'Ace-high with nine straight-completing turn cards',
            'Top set with sixteen straight-completing turn cards',
            'One pair with four straight-completing turn cards',
        ],
        correct_index: 1,
        explanation: 'You have no pair. Any remaining J, T, or 9 lets you use the other two connected hole cards with Q-8 and the turn to make a Queen-high straight. Three cards of each rank remain, giving nine straight outs.',
    },
    {
        category: 'gto_theory',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, you hold A♥ A♣ 8♦ 3♠ on the Button facing a 3-bet. What drawback deserves attention before 4-betting if substantial stacks will remain?',
        options: [
            'Disconnected Aces improve straight coverage on high flops',
            'Rainbow Aces retain two strong nut-flush draws postflop',
            'Poor side cards reduce playability if stacks remain deep',
            'A-8 and A-3 connect often enough to replace suitedness',
        ],
        correct_index: 2,
        explanation: 'Unsuited, disconnected side cards supply few strong redraws. If a 4-bet leaves substantial stacks behind, many wet flops are difficult for one pair. Position, ranges, and the resulting stack-to-pot ratio still determine the decision.',
    },
    {
        category: 'gto_scenarios',
        subcategory: 'pot_limit_omaha',
        difficulty: 'hard',
        question: 'In 100BB Pot-Limit Omaha, CO opens and you 3-bet from the SB holding A♠ K♠ T♥ 9♥. On a K♦ 7♣ 2♠ flop with SPR 3.5, why is a small 33% pot c-bet often preferred over full pot?',
        options: [
            'Full pot bets are not permitted in three-bet PLO pots',
            'Small bets prevent the CO from ever calling with a set',
            'Pot-sized bets give the CO better immediate pot odds',
            'Small sizing presses range edge while keeping SPR low',
        ],
        correct_index: 3,
        explanation: 'On dry K-7-2 rainbow, the 3-bettor holds a large overpair and top-set advantage. A 33% pot c-bet pressures CO weak floats cheaply and avoids bloating the pot out of position with medium hands.',
    },
    {
        category: 'gto_scenarios',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, you hold 9♥ 8♦ 7♣ 5♠ in the BB on an 8♣ 7♠ 4♦ flop. How should you assess the straight redraw alongside your top two pair?',
        options: [
            'Four Sixes make a straight, with higher straights possible',
            'Sixteen cards make a straight, each giving the nuts',
            'Tens and Jacks give you an eight-out open-ended draw',
            'Nines and Fives complete a thirteen-out straight wrap',
        ],
        correct_index: 0,
        explanation: 'Only the four Sixes complete a straight: use 9-5 from hand with 8-7-6 from the board. An opponent with T-9 can make a higher straight on that turn. This four-out draw is not a wrap.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, you hold K♠ K♦ J♣ T♥ in the CO in a single-raised pot against the BB. On a Q♠ 9♠ 2♣ flop, why is your nut straight draw + overpair so playable?',
        options: [
            'King-high overpairs never face a higher set on Queen-high',
            'Nut-straight outs and an overpair, but no flush draw',
            'Your Ten blocks the BB from holding any pocket Nines',
            'You already beat Ace-Queen and Queen-Nine two pair',
        ],
        correct_index: 1,
        explanation: 'With K♠ K♦ J♣ T♥ on Q♠ 9♠ 2♣, four Eights, three Jacks, three Tens, and two Kings complete straights. You have only one spade in hand, so no flush draw. A spade turn can give an opponent a flush even when it completes your straight.',
    },
    {
        category: 'gto_theory',
        subcategory: 'pot_limit_omaha',
        difficulty: 'easy',
        question: 'In 100BB Pot-Limit Omaha, why do preflop equity edges run much closer (for example 65/35 instead of 82/18) when A♠ A♥ 8♦ 3♣ faces Q♠ J♥ T♦ 9♣ from the BTN?',
        options: [
            'Pocket Aces can only use one Ace at showdown in Omaha',
            'Four-card hands allow players to make six-card straights',
            'Four cards yield six two-card combos that flop equity',
            'Omaha removes all Aces from the deck after the flop card',
        ],
        correct_index: 2,
        explanation: 'Every four-card PLO hand contains six distinct two-card starting combinations. A connected double-suited rundown hits straights, flushes, and two pairs far more often than a two-card Holdem hand.',
    },
    {
        category: 'gto_theory',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, why is position on the Button considered even more valuable with a hand like J♠ T♥ 9♠ 8♥ than in No-Limit Holdem?',
        options: [
            'The Button is allowed to bet more than pot after the flop',
            'Out-of-position players are forced to check all turn cards',
            'The Button receives five hole cards in deep cash games',
            'Pot-limit caps punish OOP hands across shifting boards',
        ],
        correct_index: 3,
        explanation: 'Because equities run tight and board textures shift wildly on turns and rivers, acting last lets you control pot-sized betting geometry, realize draw equity, and bluff nut blockers cleanly.',
    },
    {
        category: 'icm_chip_ev',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'On the money bubble of a PLO MTT at 30BB, you hold 8♠ 7♥ 6♦ 5♣ on the Button against a covering BB. Why can folding a marginal all-in call be preferable to taking a near-even flip?',
        options: [
            'ICM punishes busting in close PLO flips vs covering stacks',
            'Prize equity values a double-up exactly like avoiding elimination',
            'A covered player has no payout risk when holding a rundown',
            'Close preflop equity removes the effect of payout jumps',
        ],
        correct_index: 0,
        explanation: 'Under ICM, losing your stack can cost more prize equity than doubling it gains. A close chip-equity call can therefore lose prize equity near the bubble. Exact decisions depend on payouts, all stacks, ranges, and the price.',
    },
    {
        category: 'icm_chip_ev',
        subcategory: 'pot_limit_omaha',
        difficulty: 'hard',
        question: 'At a PLO final table, you are second in chips with 25BB and A♠ K♠ Q♥ 4♦ in the CO while two 8BB stacks remain. How should facing the covering chip leader affect your risk assessment?',
        options: [
            'Chip EV by itself captures the cost of tournament elimination',
            'Large payout risk can make close stack-offs unattractive',
            'Short stacks remove payout pressure on the middle stacks',
            'The covering stack makes your close calls safer in prize equity',
        ],
        correct_index: 1,
        explanation: 'Risking elimination before shorter stacks can carry a substantial ICM cost. Close stack-offs against the chip leader need the payout structure and all stack sizes, not just raw hand equity or the presence of Aces.',
    },
    {
        category: 'mtt_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'With no antes at 18BB effective in a PLO MTT, action folds to you on the Button holding A♠ A♣ 9♦ 4♥. Why is raising pot (3.5BB) strong rather than limping?',
        options: [
            'Limping reduces the stack-to-pot ratio more than raising',
            'Pot-raising turns rainbow Aces into a nut-flush draw',
            'Pot-raising builds a lower SPR for your pocket Aces',
            'Aces improve to a set more often after a larger open',
        ],
        correct_index: 2,
        explanation: 'A larger preflop pot leaves a lower stack-to-pot ratio when called. That can make a strong overpair easier to play than in a deep pot. Board texture and the opponent\'s range still matter; not every flop is a profitable stack-off.',
    },
    {
        category: 'mtt_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In a PLO MTT at 25BB, you hold K♥ Q♥ 8♦ 7♣ in the BB on a J♥ 9♥ 3♣ flop. Which straight and flush draws do you have?',
        options: [
            'A made flush plus an open-ended straight draw',
            'Thirteen straight outs plus an Ace-high flush draw',
            'Eight open-ended straight outs with no flush draw',
            'Four Tens complete straights, plus a King-high flush draw',
        ],
        correct_index: 3,
        explanation: 'A Ten lets K-Q combine with J-9-T for a King-high straight. K♥ Q♥ also gives a non-nut heart flush draw. The T♥ is shared by both draws and must not be counted twice; this is a gutshot, not a wrap.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha, you hold A♦ Q♦ J♣ 9♠ on the Button on K♦ 8♦ 3♣ 5♦. After your opponent checks the turn, what is the main purpose of a value bet?',
        options: [
            'Get calls from lower flushes and other worse hands',
            'Make a stronger Ace-high flush fold to a small bet',
            'Draw to your first completed flush on the river',
            'Turn the made nut flush into a straight semibluff',
        ],
        correct_index: 0,
        explanation: 'A♦ Q♦ with K♦ 8♦ 5♦ makes the nut flush on this unpaired turn. A value bet targets worse hands that will call. Bet size depends on the opponent; a paired river can still allow a full house or quads.',
    },
    {
        category: 'gto_scenarios',
        subcategory: 'pot_limit_omaha',
        difficulty: 'hard',
        question: 'In 100BB Pot-Limit Omaha, you hold A♠ Q♣ 8♦ 4♥ in the BB on a Q♠ Q♦ 9♣ 6♥ 2♠ river. What should guide your response to a Button pot-sized bet?',
        options: [
            'Trips with an Ace kicker beats a full house in Omaha',
            'The price and bluff frequency, despite your Queen blocker',
            'A Queen in hand removes every possible full house',
            'Trips cannot beat an opponent\'s missed straight draw',
        ],
        correct_index: 1,
        explanation: 'You have trips with an Ace kicker. Your Queen reduces some full-house combinations but does not remove them. A pot-sized bet requires one-third equity to call; whether this bluff-catcher qualifies depends on the betting range.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'pot_limit_omaha',
        difficulty: 'easy',
        question: 'In 100BB Pot-Limit Omaha, you open UTG with 6♠ 6♥ 5♦ 4♣ and face a 3-bet from the CO. Why is a small pocket pair with weak side cards a fold out of position?',
        options: [
            'Small pairs cannot flop sets in Pot-Limit Omaha games',
            'Four-betting 6-6-5-4 is the only legal response to 3-bets',
            'Low sets get overset and lack nut draw equity OOP',
            'Pocket sixes are forbidden from opening UTG in 6-max PLO',
        ],
        correct_index: 2,
        explanation: 'Disconnected or rainbow small pocket pairs suffer severe set-over-set reverse implied odds out of position in 3-bet pots and rarely make nut flushes or nut straights.',
    },
    {
        category: 'gto_theory',
        subcategory: 'pot_limit_omaha',
        difficulty: 'medium',
        question: 'In 100BB Pot-Limit Omaha from the CO, why do draws to the nuts gain importance in multiway pots when choosing hands such as A♠ T♠ 9♦ 8♣?',
        options: [
            'More opponents reduce the chance of a strong competing draw',
            'Small flushes become safer as more players see the flop',
            'A middle pair blocks each opponent\'s main value hands',
            'Multiway ranges pack the nuts, hurting weaker draws',
        ],
        correct_index: 3,
        explanation: 'When three or four players see a PLO flop, someone frequently holds top set, the nut flush draw, or the nut wrap. Hands capable of making the absolute nuts avoid costly second-best showdowns.',
    },

    // =========================================================================
    // PART 2: MIXED GAMES (20 QUESTIONS: 7 PLO8, 7 STUD, 6 2-7 TRIPLE DRAW)
    // =========================================================================

    // --- 7 Omaha Hi-Lo 8-or-Better (subcategory: 'mixed_games_plo8') ---
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_plo8',
        difficulty: 'easy',
        question: 'In Omaha Hi-Lo 8-or-Better (PLO8), what board condition is required for any player to win the low half of the pot?',
        options: [
            'At least three distinct board cards 8 or lower',
            'At least two board cards ranked 8 or lower with no Aces',
            'All five community cards must be ranked 8 or lower at river',
            'At least four board cards ranked 7 or lower without a flush',
        ],
        correct_index: 0,
        explanation: 'A qualifying low in Omaha Hi-Lo requires five unpaired cards ranked 8 or lower using exactly two hole cards and three board cards. Therefore the board must display at least three distinct ranks 8 or lower (Ace counts as low).',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_plo8',
        difficulty: 'easy',
        question: 'In Omaha Hi-Lo 8-or-Better (PLO8), you hold A♠ 2♥ K♠ Q♦ on a 5♣ 4♦ 3♠ 9♥ J♣ board. What makes A-2-3-4-5 ("the wheel") uniquely powerful?',
        options: [
            'It wins the low half only because straights forfeit high',
            'It makes the nut low and a five-high straight for high',
            'It automatically beats any flush or full house for high',
            'It qualifies for three quarters even if no low exists',
        ],
        correct_index: 1,
        explanation: 'In 8-or-better split-pot games, straights and flushes do not count against your low hand. A-2-3-4-5 is simultaneously the best possible low (the nut low) and a strong straight competing for high.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_plo8',
        difficulty: 'medium',
        question: 'In Omaha Hi-Lo 8-or-Better (PLO8), you hold A♠ 2♣ K♥ Q♦ on a 3♦ 5♠ 8♣ flop. How does the 2♥ turn affect your low?',
        options: [
            'You lose a qualifying low because your hole Deuce pairs',
            'You improve to a wheel by playing four board cards',
            'You keep an Eight-low, but an opponent can make a wheel',
            'You make a Seven-low by replacing your King with a Deuce',
        ],
        correct_index: 2,
        explanation: 'A♠ 2♣ with 3♦ 5♠ 8♣ still makes 8-5-3-2-A. But an opponent holding A-4 can now use 2-3-5 from the board to make a wheel. Your low remains qualified while losing its nut status.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_plo8',
        difficulty: 'medium',
        question: 'In Omaha Hi-Lo 8-or-Better (PLO8), what happens when you hold bare nut low A-2 against an opponent who holds A-2 plus the nut flush on a low board?',
        options: [
            'You still win half the pot because both players share A-2',
            'You scoop the pot because your Ace-Deuce has priority',
            'The pot is refunded equally to both players at showdown',
            'You win one quarter; your opponent wins three quarters',
        ],
        correct_index: 3,
        explanation: 'Getting quartered is the classic PLO8 trap. Your opponent wins the entire high half (50%) and splits the low half with you (25% each), leaving you with only 25% of the pot.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'mixed_games_plo8',
        difficulty: 'medium',
        question: 'In 100BB Omaha Hi-Lo (PLO8), you hold A♠ 2♥ 3♦ K♠ on the Button versus a UTG open. Why is A-2-3 vastly superior to bare A-2-J-T?',
        options: [
            'The backup 3 protects your nut low against counterfeiting',
            'Holding three low cards lets you use three cards from hand',
            'A-2-3 is immune to losing the high half against flushes',
            'Bare A-2 cannot qualify for a low on an 8-high flop',
        ],
        correct_index: 0,
        explanation: 'Backup low cards like the 3 in A-2-3 provide counterfeit protection. If the board pairs a Deuce, you still hold A-3; if an Ace hits, you still hold 2-3, keeping strong low equity intact.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_plo8',
        difficulty: 'easy',
        question: 'In Omaha Hi-Lo 8-or-Better (PLO8), the final river board runs out K♠ Q♦ J♣ 9♥ 4♠. How is the pot awarded at showdown?',
        options: [
            'The lowest unpaired hand still wins half the main pot',
            'No low qualifies, so the best high hand wins the entire pot',
            'Half the pot carries over to the next scheduled deal',
            'Any player holding Ace-Deuce wins half automatically',
        ],
        correct_index: 1,
        explanation: 'Because only one board card (4♠) is 8 or lower, fewer than three qualifying low cards appear on the board. With no low possible, the winning high hand scoops the entire pot.',
    },
    {
        category: 'cash_game_situations',
        subcategory: 'mixed_games_plo8',
        difficulty: 'hard',
        question: 'In 100BB Omaha Hi-Lo (PLO8), you open CO with A♠ 2♠ K♥ Q♥ and the BB calls. Why does PLO8 strategy prioritize "scoop" hands over pure low-only hands?',
        options: [
            'Pure low hands are penalized double rake at showdown',
            'High hands always win 75% of every split pot in PLO8',
            'Chasing half risks getting quartered for a net loss',
            'Low qualifiers occur on fewer than 10% of all runouts',
        ],
        correct_index: 2,
        explanation: 'When you invest 50% of the chips heads-up playing only for the low half, your best outcome is breaking even and your worst outcome is getting quartered. Two-way scoop hands like A-2-K-Q double-suited print profit.',
    },

    // --- 7 7-Card Stud (subcategory: 'mixed_games_stud') ---
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_stud',
        difficulty: 'easy',
        question: 'In 7-Card Stud High on 3rd street, two players are dealt a Deuce as their exposed door card: Seat 1 shows 2♣ and Seat 4 shows 2♦. Who must post the bring-in?',
        options: [
            'Seat 4 with 2♦ because Diamonds outrank Clubs',
            'Both players split the forced bring-in bet equally',
            'Seat 1 only if Seat 1 sits directly left of dealer',
            'Seat 1 with 2♣ because Clubs is the lowest suit',
        ],
        correct_index: 3,
        explanation: 'In 7-Card Stud High, the lowest exposed door card posts the bring-in. Ties are broken by alphabetical suit order from lowest to highest: Clubs < Diamonds < Hearts < Spades, so 2♣ always brings it in.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_stud',
        difficulty: 'medium',
        question: 'In 7-Card Stud, what special betting rule activates on 4th street whenever any active player displays an open pair on their face-up board?',
        options: [
            'Any player may bet either the small bet or the big bet',
            'Only the player with the open pair may check or raise',
            'All players must post a second ante before acting',
            'Betting is capped at a single small bet for 4th street',
        ],
        correct_index: 0,
        explanation: 'Under standard 7-Card Stud rules, if any live player shows an open pair on 4th street, the first bettor (or any player opening the action on 4th) has the option to bet either the small bet or the full big bet.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_stud',
        difficulty: 'easy',
        question: 'In 7-Card Stud, what does the classic term "rolled-up trips" describe on 3rd street?',
        options: [
            'Making three of a kind by pairing your door card on 5th',
            'Being dealt three of a kind in your first three cards',
            'Holding three consecutive suited cards on 3rd street',
            'Slow-playing pocket Aces until 6th street before betting',
        ],
        correct_index: 1,
        explanation: 'Rolled-up trips means your two hole cards and exposed door card are all the same rank (such as three Queens on 3rd street). It occurs roughly once every 425 hands and is the strongest starting hand in Stud.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_stud',
        difficulty: 'medium',
        question: 'In 7-Card Stud, why is tracking folded upcards ("live" versus "dead" cards) essential when deciding whether to continue on 3rd street with (9♠ 9♥) K♦?',
        options: [
            'Dead cards are reshuffled back into the stub on 6th',
            'Folded Kings still count toward your final five cards',
            'Seeing folded Nines or Kings directly removes your outs',
            'Live cards lower the big bet size on 5th and 6th street',
        ],
        correct_index: 2,
        explanation: 'Every exposed card folded on 3rd street is permanently dead. If both remaining Nines and two Kings were already folded face up, your pair of Nines has almost zero improvement outs.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_stud',
        difficulty: 'easy',
        question: 'In 7-Card Stud High, how is the first player to act determined on 4th street through 7th street?',
        options: [
            'The player seated immediately left of the dealer button',
            'The player who posted the forced bring-in on 3rd street',
            'The player showing the lowest exposed card on the board',
            'The player showing the highest poker hand on upcards',
        ],
        correct_index: 3,
        explanation: 'Starting on 4th street and continuing through 7th street in 7-Card Stud High, the player showing the highest poker hand among their exposed face-up cards acts first on every street.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_stud',
        difficulty: 'easy',
        question: 'In standard 7-Card Stud, how are each player seven cards dealt across the hand from 3rd street to 7th street?',
        options: [
            'Two down and one up, three more up, and the 7th down',
            'Three down on 3rd street, then four cards dealt face up',
            'Two down on 3rd street, then five cards dealt face up',
            'Four cards face up first, then three river cards down',
        ],
        correct_index: 0,
        explanation: 'Every player receives two hole cards down and one door card up on 3rd street, one upcard each on 4th, 5th, and 6th streets, and a final concealed 7th-street river card dealt face down.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_stud',
        difficulty: 'medium',
        question: 'In 7-Card Stud, if the deck runs short of cards on 7th street with eight players still in the hand, how does the dealer complete 7th street?',
        options: [
            'The hand is declared a misdeal and all antes return',
            'One community river card is dealt face up for all',
            'The dealer reshuffles the folded mucks for new cards',
            'Play ends at 6th street with no final betting round',
        ],
        correct_index: 1,
        explanation: 'Under official Stud rules, if there are not enough cards in the stub for every remaining player to receive an individual 7th-street card, the dealer burns and deals one face-up community card shared by all active players.',
    },

    // --- 6 2-7 Triple Draw (subcategory: 'mixed_games_27_td') ---
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_27_td',
        difficulty: 'easy',
        question: 'In 2-7 Triple Draw Lowball, why is 7-5-4-3-2 offsuit ("Number One") the absolute best possible hand instead of A-2-3-4-5?',
        options: [
            'Ace-to-Five is the ranking system used in this variant',
            'Suited low cards improve the value of the low hand',
            'Aces are high and straights or flushes count bad',
            'Six-high straights beat unpaired Seven-high hands',
        ],
        correct_index: 2,
        explanation: 'In Deuce-to-Seven lowball, Aces are high and straights and flushes count against you. The lowest unpaired, non-straight hand is 7-5-4-3-2 with mixed suits. A-2-3-4-5 is Ace-high, not a wheel low.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_27_td',
        difficulty: 'easy',
        question: 'In 2-7 Triple Draw, you hold 7♠ 5♠ 4♠ 3♠ 2♠ at showdown against an opponent holding 9♣ 8♦ 6♥ 4♣ 2♦. Which hand wins the pot?',
        options: [
            'Your 7-5-4-3-2 wins because suits are ignored in 2-7',
            'Both hands split because both are unpaired nine-or-better',
            'Your 7-5-4-3-2 wins because Seven-high beats Nine-high',
            'Your opponent 9-8-6-4-2 wins because your flush hurts you',
        ],
        correct_index: 3,
        explanation: 'In 2-7 Triple Draw, flushes count against you just like in high poker. Holding five spades turns your hand into a 7-high flush, which loses to any unpaired no-flush hand like 9-8-6-4-2.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_27_td',
        difficulty: 'medium',
        question: 'In 2-7 Triple Draw, you hold 8♠ 5♥ 4♦ 3♣ 2♠ ("smooth eight") while your opponent holds 8♦ 7♣ 6♠ 5♣ 3♥ ("rough eight"). Who wins at showdown?',
        options: [
            '8-5-4-3-2 wins because lowball compares highest card down',
            '8-7-6-5-3 wins because higher secondary cards win ties',
            'Both hands chop the pot because both are eight-low hands',
            '8-7-6-5-3 wins because 8-5-4-3-2 contains a four-card wheel',
        ],
        correct_index: 0,
        explanation: 'Lowball hands are compared from the highest card downward. Both players tie on the 8, so the second-highest card decides it: your 5 beats your opponent 7, making 8-5-4-3-2 a much smoother eight.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_27_td',
        difficulty: 'medium',
        question: 'In 2-7 Triple Draw, what strategic bluffing play is known as "snowing"?',
        options: [
            'Drawing four cards on the final draw to disguise a Deuce',
            'Standing pat with a weak hand to represent a lock',
            'Checking dark before the first draw to induce a raise',
            'Breaking a pat 8-low on the final draw to chase a 7-low',
        ],
        correct_index: 1,
        explanation: 'Snowing means standing pat with a worthless hand (often containing a pair of twos or threes that block opponent good draws) to represent a made pat 7 or 8 and force folds.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_27_td',
        difficulty: 'medium',
        question: 'In 2-7 Triple Draw, why is drawing one card to 7-5-3-2 far stronger than drawing one card to 7-6-5-4?',
        options: [
            'Holding a 6 prevents you from making any 8-low or 9-low',
            'Drawing to 7-6-5-4 only allows drawing on the third round',
            '7-6-5-4 is open-ended and makes a bad straight on a 3 or 8',
            '7-5-3-2 can use an Ace to make a five-high wheel straight',
        ],
        correct_index: 2,
        explanation: 'Because straights count against you in 2-7, holding four consecutive cards like 7-6-5-4 kills both the 3 and the 8 (making deadly straights). Meanwhile 7-5-3-2 hits clean 7s, 8s, and 9s safely.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'mixed_games_27_td',
        difficulty: 'hard',
        question: 'In 2-7 Triple Draw before the final draw, you hold a pat 9♠ 7♥ 5♦ 3♣ 2♠ in position while your opponent draws one card. Why is standing pat standard?',
        options: [
            'Breaking a 9-low is forbidden on the final draw round',
            'A pat 9-7 never loses to a one-card draw on the river',
            'Drawing one card to 7-5-3-2 has zero outs to improve',
            'Smooth 9-7 beats missed draws and rough 9s cleanly',
        ],
        correct_index: 3,
        explanation: 'When your opponent is still drawing one card on the final draw, they will miss roughly 60%+ of the time (pairing or catching paint/Ace). Standing pat with a smooth 9-7 locks up huge showdown equity.',
    },

    // =========================================================================
    // PART 3: LIVE CASINO FLOOR / TDA 2024 RULINGS (15 QUESTIONS)
    // =========================================================================
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'easy',
        question: 'Under 2024 TDA rules (Rule 44), facing a 1,000 bet, a player silently tosses a single 5,000 chip across the line without speaking. How is the action ruled?',
        options: [
            'It is ruled a call of 1,000 unless raise was declared first',
            'It is ruled a raise to 5,000 because the chip crossed line',
            'It is ruled a minimum raise to 2,000 with change returned',
            'The player may choose between calling 1,000 or raising',
        ],
        correct_index: 0,
        explanation: 'Under TDA Rule 44 (Oversized Chip Betting), placing a single oversized chip into the pot without a prior verbal declaration of raise is strictly a call, preventing accidental raises.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'easy',
        question: 'Under 2024 TDA rules (Rule 42), a player acting in turn clearly announces "Raise to 6,000" and then accidentally pushes out only 2,000 in chips. What is the ruling?',
        options: [
            'Chips always overrule speech, so the bet is only 2,000',
            'Verbal bets in turn bind, so 6,000 must stand',
            'The floor cancels the raise and rules the action a call',
            'The player must fold their hand as a verbal penalty',
        ],
        correct_index: 1,
        explanation: 'TDA Rule 42 states that accepted verbal declarations in turn are strictly binding. The player must complete the full 6,000 raise they verbally declared.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'easy',
        question: 'Under 2024 TDA rules (Rule 48), facing a 1,000 bet, a player silently pushes 1,000 forward, then reaches back to their stack for 2,000 more. What is the floor ruling?',
        options: [
            'The full 3,000 raise is accepted as long as chips touch',
            'The player must make a minimum raise to 2,000 total',
            'String bet - only the first 1,000 call stands',
            'The player hand is immediately declared dead by dealer',
        ],
        correct_index: 2,
        explanation: 'Without a prior verbal declaration of raise, returning to your stack for additional chips is an illegal string bet under TDA Rule 48. Only the first forward motion (calling 1,000) stands.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'medium',
        question: 'Under 2024 TDA rules (Rule 53), Seat 5 bets 2,000 out of turn before Seat 4 acts. Seat 4 then checks. How does the floor rule on Seat 5 out-of-turn bet?',
        options: [
            'Seat 5 may take back the 2,000 chips and check behind',
            'Seat 5 must forfeit the 2,000 chips as a dead penalty',
            'The hand is stopped and dealt over as a table misdeal',
            'Action did not change, so Seat 5 2,000 bet is binding',
        ],
        correct_index: 3,
        explanation: 'Under TDA Rule 53 (Action Out of Turn), a check, call, or fold by the skipped player does NOT change the action. Because action did not change, Seat 5 out-of-turn 2,000 bet stands as binding.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'medium',
        question: 'Under 2024 TDA rules (Rule 53), Seat 5 calls a 1,000 bet out of turn before Seat 4 acts. Seat 4 then raises to 3,000. What happens to Seat 5 out-of-turn call?',
        options: [
            'Action changed, so Seat 5 gets the 1,000 back with all options',
            'Seat 5 is forced to put in 2,000 more to call the 3,000 raise',
            'Seat 5 forfeits the 1,000 to the pot and must fold their hand',
            'Seat 4 is prohibited from raising after Seat 5 acted early',
        ],
        correct_index: 0,
        explanation: 'A bet or raise by the skipped player changes the action under TDA Rule 53. Seat 5 out-of-turn call is void, the 1,000 chips return to Seat 5, and Seat 5 regains all options (fold, call, or raise).',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'medium',
        question: 'Under 2024 TDA rules (Rule 37), how does the "Dead Button" rule handle blind movement when the player who just paid the small blind busts out?',
        options: [
            'The button jumps two seats forward so nobody pays dead',
            'The button moves to the empty seat so blinds never skip',
            'Both blinds stay on the exact same players for two hands',
            'The big blind posts both blinds until a new seat fills',
        ],
        correct_index: 1,
        explanation: 'TDA Rule 37 enforces the Dead Button rule: the big blind always advances one seat clockwise, and the dealer button moves onto the vacated seat so every player pays each blind fairly.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'medium',
        question: 'Under 2024 TDA Recommended Procedure RP-11 for Big Blind Ante (BBA), a player in the 1,000 big blind with a 1,000 ante has only 1,200 chips total. How are chips posted?',
        options: [
            '1,000 pays the ante first and 200 goes to the big blind',
            '600 goes to the big blind and 600 pays half the ante',
            '1,000 pays the big blind first and 200 goes to the ante',
            'The player posts 1,200 to the ante and plays for free',
        ],
        correct_index: 2,
        explanation: 'TDA 2024 RP-11 recommends the Big-Blind-First calculation: the short-stacked player posts the 1,000 big blind first, and the remaining 200 goes into the dead ante while keeping full eligibility to win the ante.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'easy',
        question: 'Under 2024 TDA rules (Rule 68), after winning a pot without showdown, a player flashes one hole card to their neighbor before mucking. What is the rule?',
        options: [
            'The player can privately show one friend without issue',
            'Only players who called the preflop raise may see it',
            'The hand is voided and the pot moves to the runner-up',
            'Show one, show all - the whole table may see it',
        ],
        correct_index: 3,
        explanation: 'Under the universal "show one, show all" principle (TDA Rule 68), players are obligated to protect the integrity of the game; exposing a hand to one seated player entitles every player at the table to see it.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'medium',
        question: 'Under 2024 TDA rules (Rule 35), during the initial deal, the dealer accidentally flips over a single hole card for Seat 5 (not the first or second card off the deck). What happens?',
        options: [
            'The deal continues, Seat 5 gets a replacement, card burns',
            'The dealer immediately calls a misdeal and redeals all',
            'Seat 5 must keep the exposed card face up through river',
            'The exposed card is shuffled back into the live stub',
        ],
        correct_index: 0,
        explanation: 'Under TDA Rule 35, a single exposed card other than the first or second card off the deck is NOT a misdeal. The deal finishes, the player receives the top stub card as replacement, and the exposed card serves as the burn card.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'medium',
        question: 'Under 2024 TDA Rules 43 and 45, facing a 1,000 opening bet, a player with chips behind silently puts out three 500 chips and one 100 chip. What is the ruling?',
        options: [
            'Call 1,000 and return the extra 600 to the player',
            'Complete the minimum raise to 2,000 total',
            'Keep 1,600 as a valid partial raise amount',
            'Return the chips and require a verbal action first',
        ],
        correct_index: 1,
        explanation: 'Removing the 100 chip leaves 1,500, so not every chip is needed to call. The 50% standard applies: the extra 600 exceeds half of the 1,000 minimum raise increment. With chips behind, the player must complete a raise to 2,000.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'easy',
        question: 'Under 2024 TDA rules (Rule 16), when a player is all-in and all side-pot betting action is complete, what must happen before the runout is dealt?',
        options: [
            'Only the player who called the shove must table cards',
            'Players may keep cards face down until the river card',
            'All live hands must be turned face up at once',
            'The shorter stack may choose to muck without showing',
        ],
        correct_index: 2,
        explanation: 'TDA Rule 16 mandates that once a player is all-in and no further betting is possible, all remaining live hands must be tabled face up immediately to prevent chip dumping and collusion.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'medium',
        question: 'Under 2024 TDA rules (Rule 27), during a tournament color-up chip race, a player holds only two odd chips left in their entire stack and loses both race cards. What happens?',
        options: [
            'The player is officially eliminated during the chip race',
            'The player receives a re-draw until they win one chip',
            'The player borrows one chip from the table chip leader',
            'A player cannot bust in a race and gets one lowest chip',
        ],
        correct_index: 3,
        explanation: 'Under TDA Rule 27 (Odd Chips and Chip Race), no player may be eliminated by a chip race. Any player who loses their final chips in the race is awarded one chip of the lowest denomination still in play.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'easy',
        question: 'Under 2024 TDA rules (Rule 17), three players check around on the river in a tournament hand. Who is required to table their hand first at showdown?',
        options: [
            'The first live player left of the dealer button shows first',
            'The player who bet last on the turn must always show first',
            'The player with the largest chip stack at the table shows',
            'The dealer button always tables first after river checks',
        ],
        correct_index: 0,
        explanation: 'TDA Rule 17 states that if there is betting on the river, the last aggressor shows first; if there is NO betting on the river (checked around), showdown starts with the first active player left of the button.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'hard',
        question: 'Under 2024 TDA rules (Rule 47), Seat 1 bets 1,000, Seat 2 calls 1,000, and Seat 3 moves all-in for 1,400 total. Action returns to Seat 1. What options does Seat 1 have?',
        options: [
            'Seat 1 may fold, call 400, or re-raise to 2,400 total',
            'Seat 1 may only fold or call 400 - no full raise',
            'Seat 1 is forced to call 400 because Seat 3 is short',
            'Seat 1 may re-raise only if Seat 2 folds first in turn',
        ],
        correct_index: 1,
        explanation: 'Under TDA Rule 47 (Re-Opening the Bet), an all-in raise of 400 is less than a full minimum raise (1,000). Because Seat 1 already acted, betting is NOT reopened for Seat 1, who may only call or fold.',
    },
    {
        category: 'rule_knowledge',
        subcategory: 'tda_2024_rulings',
        difficulty: 'easy',
        question: 'Under 2024 TDA rules (Rule 14), a player tables A♠ K♠ on a J♠ 9♠ 4♠ 2♦ 7♣ board and mistakenly announces "Ace-high". How does the dealer award the pot?',
        options: [
            'The verbal misdeclaration forfeits the flush to opponent',
            'The hand is downgraded to a pair as a verbal penalty',
            'Cards speak - dealer reads and awards the flush',
            'The pot is split equally because of the verbal error',
        ],
        correct_index: 2,
        explanation: 'Under TDA Rule 14 (Cards Speak), a properly tabled hand always plays at its true five-card value. Verbal misdeclarations of hand strength are non-binding, so the dealer reads the nut flush.',
    },

    // =========================================================================
    // PART 4: CURATED MODERN POKER TOUR & HISTORY FACTS (5 QUESTIONS)
    // =========================================================================
    {
        category: 'tournament_facts',
        subcategory: 'weekly_poker_news',
        difficulty: 'easy',
        question: 'At the 2023 WSOP Main Event, which player won a record-shattering field of 10,043 entrants to surpass Jamie Gold 2006 record and claim $12.1 million?',
        options: [
            'Espen Jorstad defeating Adrian Attenborough heads-up',
            'Koray Aldemir defeating George Holmes at the Rio',
            'Steven Jones defeating Adam Walton on the final day',
            'Daniel Weinman defeating Steven Jones for $12.1 million',
        ],
        correct_index: 3,
        explanation: 'In July 2023, Daniel Weinman won the 2023 WSOP Main Event across 10,043 entrants, breaking the 17-year attendance record of 8,773 set in 2006 and earning a record $12.1 million first prize.',
    },
    {
        category: 'tournament_facts',
        subcategory: 'weekly_poker_news',
        difficulty: 'easy',
        question: 'At the 2024 WSOP Main Event in Las Vegas, which player topped an even larger all-time record field of 10,112 entrants to win the $10 million championship?',
        options: [
            'Jonathan Tamayo defeating Jordan Griff heads-up',
            'Niklas Astedt defeating Jonathan Tamayo heads-up',
            'Jordan Griff defeating Jason Sagle for the bracelet',
            'Daniel Weinman winning back-to-back Main Event titles',
        ],
        correct_index: 0,
        explanation: 'Jonathan Tamayo captured the 2024 WSOP Main Event at Horseshoe and Paris Las Vegas, outlasting a record 10,112 entries and defeating Jordan Griff heads-up for $10,000,000.',
    },
    {
        category: 'poker_history',
        subcategory: 'weekly_poker_news',
        difficulty: 'medium',
        question: 'Co-founded in 2016 by Paul Phua and Richard Yong, which ultra-high-stakes live tour popularized major televised Short Deck (6+ Holdem) tournaments worldwide?',
        options: [
            'European Poker Tour High Roller Championship Series',
            'Triton Poker Super High Roller Series worldwide tour',
            'World Poker Tour Alpha8 High Stakes Invitational',
            'PokerStars Championship Super High Roller Circuit',
        ],
        correct_index: 1,
        explanation: 'The Triton Poker Super High Roller Series, launched in 2016 by Paul Phua and Richard Yong, became the premier global nosebleed tour and pioneered major televised Short Deck (6+ Holdem) championship events.',
    },
    {
        category: 'tournament_facts',
        subcategory: 'weekly_poker_news',
        difficulty: 'medium',
        question: 'In December 2023, the WPT World Championship at Wynn Las Vegas set an all-time live poker record with what guaranteed prize pool for its $10,400 Main Event?',
        options: [
            '$25 million guaranteed prize pool won by Eliot Hudon',
            '$30 million guaranteed prize pool won by Andrew Lichtenberger',
            '$40 million guaranteed prize pool won by Dan Sepiol',
            '$50 million guaranteed prize pool won by Georgios Sotiropoulos',
        ],
        correct_index: 2,
        explanation: 'In December 2023, the WPT World Championship at Wynn Las Vegas posted a historic $40 million guarantee - the largest guaranteed prize pool in live poker history - with Dan Sepiol winning the title.',
    },
    {
        category: 'poker_history',
        subcategory: 'weekly_poker_news',
        difficulty: 'medium',
        question: 'In June 2024, Phil Ivey won his 11th career WSOP gold bracelet to move into sole second place all-time behind Phil Hellmuth. Which championship event did he win?',
        options: [
            '$50,000 Poker Players Championship mixed-game title',
            '$10,000 Pot-Limit Omaha Hi-Lo 8-or-Better Championship',
            '$10,000 Seven Card Stud Hi-Lo 8-or-Better Championship',
            '$10,000 Limit 2-7 Lowball Triple Draw Championship',
        ],
        correct_index: 3,
        explanation: 'Phil Ivey won Event #29, the $10,000 Limit 2-7 Lowball Triple Draw Championship at the 2024 WSOP, earning his 11th bracelet and breaking a four-way tie at 10 with Doyle Brunson, Johnny Chan, and Erik Seidel.',
    },
]);

function checkAnswerLeakedInQuestion(item) {
    const qLower = String(item.question || '').toLowerCase();
    const correctOpt = String(item.options?.[item.correct_index] || '').trim().toLowerCase();
    if (correctOpt.length < 18) return false;
    return qLower.includes(correctOpt);
}

export function validateWaveKBank(questions = WAVE_K_QUESTIONS) {
    const failures = [];
    const truthFailures = [];
    const subcategoryCounts = {};
    const slotCounts = [0, 0, 0, 0];

    for (let i = 0; i < questions.length; i += 1) {
        const q = questions[i];
        const tag = `Q${i + 1} [${q.subcategory}/${q.category}]`;

        subcategoryCounts[q.subcategory] = (subcategoryCounts[q.subcategory] || 0) + 1;
        if (Number.isInteger(q.correct_index) && q.correct_index >= 0 && q.correct_index < 4) {
            slotCounts[q.correct_index] += 1;
        }

        const validatorRes = validateQuestion(q);
        if (!validatorRes.valid) {
            failures.push({ index: i, tag, source: 'validateQuestion', errors: validatorRes.errors });
        }

        const structRes = auditTriviaQuestionStructure(q);
        if (!structRes.pass) {
            failures.push({ index: i, tag, source: 'auditTriviaQuestionStructure', errors: structRes.issues });
        }

        const truthRes = evaluatePokerQuestionTruth(q);
        if (!truthRes.valid || truthRes.defects.length > 0) {
            truthFailures.push({ index: i, tag, defects: truthRes.defects });
        }

        const allText = `${q.question} ${(q.options || []).join(' ')} ${q.explanation}`;
        if (EM_OR_EN_DASH_RE.test(allText)) {
            failures.push({ index: i, tag, source: 'waveKPolicy', errors: ['DISALLOWED_EM_OR_EN_DASH'] });
        }
        if (FORBIDDEN_SOURCE_RE.test(allText)) {
            failures.push({ index: i, tag, source: 'waveKPolicy', errors: ['FORBIDDEN_WIKIPEDIA_OR_SOURCE_TAG'] });
        }
        if (checkAnswerLeakedInQuestion(q)) {
            failures.push({ index: i, tag, source: 'waveKPolicy', errors: ['ANSWER_LEAKED_IN_QUESTION'] });
        }
    }

    const lintReport = lintTriviaQuestionBatch(questions, [], { checkPokerTruth: true });

    const batchErrors = [];
    if (questions.length !== 80) {
        batchErrors.push(`Expected 80 questions, got ${questions.length}`);
    }
    for (const [sub, expected] of Object.entries(EXPECTED_SUBCATEGORY_COUNTS)) {
        const actual = subcategoryCounts[sub] || 0;
        if (actual !== expected) {
            batchErrors.push(`Subcategory ${sub}: expected ${expected}, got ${actual}`);
        }
    }
    if (slotCounts.some((count) => count !== 20)) {
        batchErrors.push(`Expected exact 20/20/20/20 correct_index distribution, got ${slotCounts.join('/')}`);
    }
    if (lintReport.longestCorrectRate > 0.30) {
        batchErrors.push(`longestCorrectRate ${lintReport.longestCorrectRate} exceeds 0.30 gate`);
    }
    if (lintReport.errorCount > 0) {
        batchErrors.push(`Linter reported ${lintReport.errorCount} hard errors`);
    }
    if (lintReport.pokerTruthIssueCount > 0) {
        batchErrors.push(`Linter reported ${lintReport.pokerTruthIssueCount} poker truth issues`);
    }
    if (lintReport.intraBatchDuplicateCount > 0) {
        batchErrors.push(`Linter reported ${lintReport.intraBatchDuplicateCount} intra-batch duplicates`);
    }
    if (lintReport.batchWarnings.length > 0) {
        batchErrors.push(`Linter batch warnings: ${lintReport.batchWarnings.join(', ')}`);
    }

    const linterItemWarnings = lintReport.results
        .map((r, idx) => ({ index: idx, tag: `Q${idx + 1}`, warnings: r.warnings, errors: r.errors }))
        .filter((r) => r.warnings.length > 0 || r.errors.length > 0);

    const passed = (
        failures.length === 0 &&
        truthFailures.length === 0 &&
        batchErrors.length === 0 &&
        linterItemWarnings.length === 0
    );

    return {
        passed,
        total: questions.length,
        subcategoryCounts,
        slotCounts,
        longestCorrectRate: lintReport.longestCorrectRate,
        validatorErrorCount: failures.length,
        truthErrorCount: truthFailures.length,
        linterErrorCount: lintReport.errorCount,
        linterWarningCount: lintReport.warningCount,
        batchErrors,
        failures,
        truthFailures,
        linterItemWarnings,
    };
}

function parseCliArgs(argv) {
    const validateOnly = argv.includes('--validate-only');
    let exportJsonPath = null;
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--export-json' && argv[i + 1]) {
            exportJsonPath = argv[i + 1];
            i += 1;
        } else if (arg.startsWith('--export-json=')) {
            exportJsonPath = arg.slice('--export-json='.length);
        }
    }
    return { validateOnly, exportJsonPath };
}

const isMain = process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url;

if (isMain) {
    const { validateOnly, exportJsonPath } = parseCliArgs(process.argv.slice(2));
    const report = validateWaveKBank(WAVE_K_QUESTIONS);

    const summary = {
        passed: report.passed,
        total: report.total,
        subcategoryCounts: report.subcategoryCounts,
        slotCounts: report.slotCounts,
        longestCorrectRate: report.longestCorrectRate,
        validatorErrorCount: report.validatorErrorCount,
        truthErrorCount: report.truthErrorCount,
        linterErrorCount: report.linterErrorCount,
        linterWarningCount: report.linterWarningCount,
        batchErrors: report.batchErrors,
    };

    console.log(JSON.stringify(summary, null, 2));

    if (!report.passed) {
        if (report.failures.length > 0) {
            console.error('VALIDATOR FAILURES:', JSON.stringify(report.failures.slice(0, 20), null, 2));
        }
        if (report.truthFailures.length > 0) {
            console.error('TRUTH FAILURES:', JSON.stringify(report.truthFailures.slice(0, 20), null, 2));
        }
        if (report.linterItemWarnings.length > 0) {
            console.error('LINTER ITEM ISSUES:', JSON.stringify(report.linterItemWarnings.slice(0, 20), null, 2));
        }
        process.exit(1);
    }

    if (exportJsonPath) {
        mkdirSync(dirname(exportJsonPath), { recursive: true });
        writeFileSync(exportJsonPath, `${JSON.stringify(WAVE_K_QUESTIONS, null, 2)}\n`, 'utf8');
        console.log(`Exported ${WAVE_K_QUESTIONS.length} verified Wave K questions to ${exportJsonPath}`);
    } else if (!validateOnly) {
        console.log('Validated 80/80 Wave K questions (pass --export-json <path> to emit JSON).');
    }
}
