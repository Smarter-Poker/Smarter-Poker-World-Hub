import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
    Gavel,
    Shield,
    CheckCircle2,
    XCircle,
    ChevronRight,
    RotateCcw,
    Trophy,
    Flame,
    Award,
    AlertTriangle,
    Info,
    Volume2,
    VolumeX,
    Mic,
    Clock,
    Pause,
    Play,
    Share2,
    Check,
} from 'lucide-react';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useHaptics } from '../../../../hooks/useHaptics';
import { reportAcademyLabRun } from './reportAcademyLabRun';
import { copyLabText } from './labClipboard.mjs';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { useAcademyPrefs } from '../../../../lib/academy/academyPrefs';

/**
 * FloorRulingLab - Lab 5: TDA Casino Floor Director & Angle-Shoot Ruling Simulator
 * 12 authentic live-casino & home-game disputes covering One-Chip Rule, String Bet,
 * Verbal Is Binding, Acting Out of Turn, Unprotected Cards Touched the Muck,
 * Showdown Order, Cards Speak, Show One Show All, Hidden Big Chips, Angle-Shoot
 * Pump-Check, Predatory Uncapped Home-Game Rake, and One Player to a Hand.
 */

const RULINGS = [
    {
        id: 'one-chip-rule',
        ruleRef: 'TDA Rule 46 · Oversized Chip',
        venue: '1/3 Chips Live Table',
        title: 'The Silent One-Chip Rule',
        incident:
            'Seat 2 bets 15 Chips on the flop. Seat 4 says NOTHING and tosses a single 100-Chip black chip silently across the betting line.',
        options: [
            'Call of 15 Chips - dealer returns 85 Chips in change',
            'Raise to 100 Chips automatically because a 100-Chip black chip entered the pot',
            'Minimum raise to 30 Chips with 70 Chips change returned',
            'Seat 4 is forced to fold because they did not announce an amount',
        ],
        answerIndex: 0,
        rationale:
            'Under TDA Rule 46, facing a bet and putting in one oversized chip silently means a call. Seat 4 calls 15 and receives 85 in change.',
        etiquette:
            'If you intend to raise to 100, say “raise to 100” before putting out the chip.',
    },
    {
        id: 'string-bet',
        ruleRef: 'TDA Rules 44 and 58 · String Raises',
        venue: '2/5 Chips Live Table',
        title: 'The String Raise',
        incident:
            'Facing a 25-Chip bet, Seat 6 says nothing, pushes 25 Chips forward to match the bet, then pauses and reaches back to their stack to grab 50 Chips more to raise.',
        options: [
            'Only the first motion (25-Chip call) stands; the extra 50 Chips must be pulled back',
            'The full 75-Chip raise stands because Seat 6 intended to raise',
            'Seat 6\'s hand is declared dead for a string bet',
            'The pot is frozen and split evenly between active players',
        ],
        answerIndex: 0,
        rationale:
            'The first 25 completes a call. To raise in no-limit play, announce the full total first or put out the entire raise in one motion.',
        etiquette:
            'Either state the full amount out loud first ("Raise to 75") or cut out the entire chip stack behind the line and push it in one motion.',
    },
    {
        id: 'verbal-binding',
        ruleRef: 'TDA Rule 46 · Verbal Declarations',
        venue: '1/2 Chips Live Table',
        title: 'Verbal Is Binding + Single Chip',
        incident:
            'Facing a 20-Chip bet, Seat 3 clearly says "Raise!" and then drops a single 100-Chip black chip onto the felt without stating a smaller number.',
        options: [
            'Raise to 100 Chips - saying "Raise" overrides the silent one-chip call rule',
            'Still just a 20-Chip call because only one chip crossed the line',
            'Seat 3 may choose any raise size from 40 to 100 Chips after seeing Seat 4 react',
            'Seat 3 must forfeit the 100-Chip black chip as a dead penalty',
        ],
        answerIndex: 0,
        rationale:
            'Verbal declarations in turn are binding. Once Seat 3 announces "Raise" and puts out a single oversized chip with no smaller amount stated, the raise stands for the full value of that chip (100 Chips).',
        etiquette:
            'State both the action AND exact total ("Raise to 60") if you intend to raise with a 100-Chip black chip for less than its face value.',
    },
    {
        id: 'out-of-turn',
        ruleRef: 'TDA Rule 55A · Action Out of Turn',
        venue: 'Daily Live Tournament',
        title: 'Acting Out of Turn',
        incident:
            'Seats 3, 5 and 7 remain, in that order. Seat 3 is first on the turn, but Seat 5 announces “Bet 40” out of turn before Seat 7 acts. The dealer returns action to Seat 3, who checks.',
        options: [
            'Seat 5\'s 40-Chip bet stands as binding because Seat 3\'s check did not change action',
            'Seat 5 gets to pull the 40 Chips back and choose freely since they spoke early',
            'Seat 5 is forced to fold their hand immediately',
            'The turn card is reshuffled and re-dealt because action was interrupted',
        ],
        answerIndex: 0,
        rationale:
            'Under TDA Rule 55A, the check leaves the amount facing Seat 5 unchanged. The bet of 40 stands. If Seat 3 had bet, Seat 5 could choose a new action. Heads-up, Rule 55B limits a player who checks out of turn to calling or folding against a subsequent bet on that street.',
        etiquette:
            'Wait until it is your turn. Acting early can give away information and may lead to a penalty.',
    },
    {
        id: 'unprotected-muck',
        ruleRef: 'TDA Rule 67 · Protecting Hands',
        venue: '1/3 Chips Live Table',
        title: 'Unprotected Cards Touched the Muck',
        incident:
            'Seat 1 sets Pocket Aces face-down near the betting line with no chip protector. Thinking Seat 1 folded, the dealer sweeps them into the muck pile where they mix indistinguishably with folded cards.',
        options: [
            'The hand is DEAD - players are solely responsible for protecting their cards',
            'The floor digs through the muck and returns any two Aces found',
            'Seat 1 receives a full refund of all chips put into the pot',
            'The dealer deals Seat 1 two fresh replacement cards from the remaining deck',
        ],
        answerIndex: 0,
        rationale:
            'Every player is solely responsible for protecting their own hand until the pot is pushed. Once unprotected cards mix unidentifiably into the muck, the hand is dead and cannot be reconstructed.',
        etiquette:
            'Keep your cards visible and protected. At showdown, table both cards and watch the dealer read your hand.',
    },
    {
        id: 'showdown-order',
        ruleRef: 'TDA Rule 18 · Showdown Order',
        venue: '2/5 Chips Live Table',
        title: 'Who Shows First at Showdown?',
        incident:
            'On the river, Seat 7 (button) bets 60 chips and Seat 2 (big blind) calls. Both have chips left. Both players stare at each other waiting for the other to table their cards first.',
        options: [
            'Seat 7 must show first - the last aggressor on the final betting street shows first',
            'Seat 2 must show first because Big Blind is first left of the Button',
            'Both players flip one card at a time simultaneously',
            'The player with the larger remaining chip stack always shows first',
        ],
        answerIndex: 0,
        rationale:
            'In a non-all-in showdown under TDA rules, the last river bettor or raiser shows first if nobody volunteers. If everyone checked, start with the first remaining player clockwise from the button.',
        etiquette:
            'If you made the river bet and got called, table both cards promptly face-up - stalling slows the entire table down.',
    },
    {
        id: 'cards-speak',
        ruleRef: 'TDA Rule 13 · Cards Speak',
        venue: '1/2 Chips Live Table',
        title: '"Cards Speak" vs Misread Hand',
        incident:
            'Board: 9♥ 8♥ 5♣ 2♥ K♦. Seat 2 tables 7♥ 6♥ but says “Seven high.” Seat 4 shows A♣ K♣ for a pair of kings. Which hand wins?',
        options: [
            'Seat 2 wins the pot - tabled cards speak for themselves regardless of misdeclaration',
            'Seat 4 wins because Seat 2 verbally declared "seven high"',
            'The pot is split because both players misread the board',
            'The dealer forfeits the pot to the house because Seat 2 misspoke',
        ],
        answerIndex: 0,
        rationale:
            'Seat 2 has a nine-high flush with 9♥ 8♥ 7♥ 6♥ 2♥. The straight uses the 5♣, so it is not a straight flush. The best tabled hand wins despite the misread.',
        etiquette:
            'Never muck your cards face-down at showdown if there is any doubt! Table both cards face-up and let the dealer read them.',
    },
    {
        id: 'show-one-show-all',
        ruleRef: 'House Rule · Show One, Show All',
        venue: '1/3 Chips Live Table',
        title: 'Show One, Show All',
        incident:
            'This room uses “show one, show all.” Everyone folds to a turn bet from Seat 8, who then shows the A♠ privately to Seat 9.',
        options: [
            'The dealer shows the exposed ace to the rest of the table',
            'Allowed as long as Seat 8 already won the pot',
            'Seat 8 forfeits the pot to the last player who folded',
            'Only players sitting to the left of Seat 8 may inspect the card',
        ],
        answerIndex: 0,
        rationale:
            'Under this house rule, the other players can see the card shown to Seat 9. The second hole card stays private.',
        etiquette:
            'Either keep your folded/uncalled hand hidden from everyone, or table it cleanly for the whole table to see.',
    },
    {
        id: 'hidden-big-chips',
        ruleRef: 'TDA Rule 27 · Visible High Denominations',
        venue: 'Weekend Live Tournament',
        title: 'Hidden Big Chips Behind Small Chips',
        incident:
            'Seat 5 stacks two 500-Chip purple chips hidden directly behind tall stacks of 25-Chip green chips. Seat 1 shoves thinking Seat 5 is short-stacked, only for Seat 5 to snap-call and pull out the hidden 1,000 Chips.',
        options: [
            'Rule violation. The largest chips must remain visible and identifiable.',
            'Legal strategy - opponents should ask for an exact count every hand',
            'Hidden chips are confiscated by the tournament director',
            'Only cash games require big chips to stay visible; tournaments allow hiding them',
        ],
        answerIndex: 0,
        rationale:
            'TDA Rule 27 requires visible high denominations and countable stacks. Keep large chips in clear view so opponents can estimate your stack.',
        etiquette:
            'Stack chips in clean towers of 20 with your largest denominations front and center where every seat and the dealer can clearly see them.',
    },
    {
        id: 'angle-pump-check',
        ruleRef: 'TDA Rule 73 · Deceptive Motion',
        venue: '2/5 Chips Live Table',
        title: 'The Forward-Motion Pump Fake',
        incident:
            'Heads-up on the river, Seat 4 thrusts a tall handful of 25-Chip green chips over the betting line, pauses to watch if Seat 6 flinches toward their cards, then pulls them back saying "Haha, just checking."',
        options: [
            'Call the floor. A deceptive motion can draw a penalty and may count as a bet under local rules.',
            'Clever live-poker gamesmanship that is completely encouraged',
            'Automatic split pot whenever a player hesitates',
            'Seat 6 must show their cards first to prove they were not folding',
        ],
        answerIndex: 0,
        rationale:
            'The floor decides whether a wager stands under local betting rules. TDA Rule 73 prohibits deceptive actions intended to influence another player.',
        etiquette:
            'Make a clear decision before moving chips forward. If the action is unclear, wait for a ruling.',
    },
    {
        id: 'uncapped-rake',
        ruleRef: 'Bankroll Protection · Game Integrity',
        venue: 'Private 1/2-Chip Home Game',
        title: 'Predatory Uncapped Home-Game Rake',
        incident:
            'You arrive at an unfamiliar 1/2-Chip private game and notice the host takes 10% out of EVERY pot with NO CAP - pulling 35 Chips out of a single 350-Chip all-in pot!',
        options: [
            'Decline the game. A large uncapped rake can erase your advantage.',
            'Stay and play tighter; 10% uncapped is standard in casinos',
            'Ask the host to deal faster so you can play more hands per hour',
            'Limp every pot so the rake stays smaller',
        ],
        answerIndex: 0,
        rationale:
            'At 10% without a cap, a pot of 350 costs the table 35 chips. With a five-chip cap, the same pot would cost five. Compare fees before joining.',
        etiquette:
            'Always ask about the rake structure (percentage AND cap) before buying chips at any unfamiliar game.',
    },
    {
        id: 'one-player-hand',
        ruleRef: 'TDA Rule 69 · One Player to a Hand',
        venue: '1/3 Chips Live Table',
        title: 'One Player to a Hand',
        incident:
            'Facing a massive river all-in, Seat 2 peels their cards up to show their friend standing on the rail behind them and whispers, "Should I call with Top Pair?"',
        options: [
            'A player may not ask a spectator for advice during a live hand.',
            'Permitted as long as the friend is not seated at the same table',
            'Permitted once per hour as a "table timeout"',
            'Allowed only when facing an all-in bet on the river',
        ],
        answerIndex: 0,
        rationale:
            'Under TDA Rule 69, players must make their own decisions. Ask for a ruling if someone seeks or offers advice while the hand is live.',
        etiquette:
            'Save hand discussions with friends until AFTER the hand is completely finished and the pot is pushed.',
    },
];

const VERBAL_REHEARSAL_SPOTS = [
    {
        id: 'verbal-1',
        ruleRef: 'TDA Rule 46 · Oversized Chip Raise',
        venue: '1/3 Chips Live · Flop',
        title: 'Raise To 45 Chips With A Single 100-Chip Black Chip',
        incident:
            'An opponent bets 15 chips on the flop. You want to raise to 45 using one chip worth 100. What should you say before putting it in?',
        options: [
            '"Raise to 45" clearly BEFORE moving the 100-Chip black chip across the line',
            'Say nothing and toss the 100-Chip black chip in, then tell the dealer "45"',
            'Say "I call your 15 and raise 30 more" while reaching into your stack',
            'Say "Raise" without a number and toss the 100-Chip black chip forward',
        ],
        answerIndex: 0,
        rationale:
            'Stating "Raise to 45" BEFORE moving the single 100-Chip black chip locks in the exact 45-Chip raise and instructs the dealer to give 55 Chips change. Saying nothing makes it a 15-Chip call; saying only "Raise" makes it a 100-Chip raise.',
        etiquette:
            'Voice first, chips second! One crisp phrase ("Raise to 45") eliminates both string-bet rulings and accidental one-chip calls.',
    },
    {
        id: 'verbal-2',
        ruleRef: 'TDA Rule 53 · Binding Call Declaration',
        venue: '2/5 Chips Live · Turn',
        title: 'Clean Call Facing A 25-Chip Bet With Change Needed',
        incident:
            'Action is on you facing a 25-Chip bet. You only have 100-Chip black chips left in front of you and want to simply CALL 25 Chips with zero confusion at the table.',
        options: [
            '"Call" clearly BEFORE placing a single 100-Chip black chip in front of you',
            '"I see your 25 and stay in" while stacking two 100-Chip black chips',
            '"Check-call" and tap the felt twice before tossing chips',
            '"Raise" then clarify you meant just the 25-Chip bet',
        ],
        answerIndex: 0,
        rationale:
            'Announcing "Call" cleanly before moving a single 100-Chip black chip removes all doubt so the dealer immediately pulls 25 Chips and returns 75 Chips change without pausing the table.',
        etiquette:
            'Say “call” in turn. Several oversized chips put in silently may be ruled a raise.',
    },
    {
        id: 'verbal-3',
        ruleRef: 'TDA Rule 42 · All-In Declaration',
        venue: '1/2 Chips Live · Turn',
        title: 'Moving Your Remaining 73-Chip Short Stack All-In',
        incident:
            'Facing a 20-Chip turn bet, you have 73 Chips remaining across mixed 25, 5, and 1-Chip denominations and decide to commit your entire stack. What is the cleanest binding phrase?',
        options: [
            '"All-in" clearly BEFORE sliding your chips forward',
            'Push one stack of 25-Chip greens first, then reach back for the rest',
            'Say "I put you all-in" even though villain covers your stack',
            'Silently drop a single 25-Chip green chip and point at your remaining stack',
        ],
        answerIndex: 0,
        rationale:
            'Saying "All-in" before touching chips binds your full stack immediately, prevents any string-bet ruling if chips tip over, and signals the dealer to place the All-In button.',
        etiquette:
            'Avoid saying "I put you all-in" - you can only declare yourself all-in, and the dealer will count your exact stack.',
    },
    {
        id: 'verbal-4',
        ruleRef: 'TDA Rule 44 · Avoiding Multi-Stack String Bets',
        venue: '1/2 Chips Live · Flop',
        title: 'Raising To 35 Chips Using Mixed Chip Denominations',
        incident:
            'Villain bets 10 Chips on the flop. You want to raise to 35 Chips using one 25-Chip green chip and two 5-Chip red chips sitting in different stacks in front of you.',
        options: [
            '"Raise to 35" BEFORE gathering the 25-Chip green and two 5-Chip red chips',
            'Push 10 Chips out first to match the bet, then go back for 25 Chips more',
            'Say "Call 10, raise 25" in two separate phrases',
            'Slide the 25-Chip green chip across the line first, then toss two 5-Chip red chips',
        ],
        answerIndex: 0,
        rationale:
            'Declaring "Raise to 35" upfront lets you assemble the 35 Chips cleanly from multiple stacks without risking a string-bet penalty. Saying "Call" first locks you into a call!',
        etiquette:
            'Never utter the word "Call" if you plan to raise - in live cardrooms, the first binding action word spoken stands.',
    },
    {
        id: 'verbal-5',
        ruleRef: 'TDA Rule 3 · First To Act Check',
        venue: '1/3 Chips Live · Flop',
        title: 'Checking Cleanly Out Of Position',
        incident:
            'You defended the Big Blind and are first to act on the flop with zero bet in front of you. You want to pass action cleanly without risking an accidental forward motion.',
        options: [
            '"Check" (paired with a clean tap on the felt behind your cards)',
            '"Call" because there is no bet to match yet',
            'Wave your hand loosely over your chips without speaking',
            'Say "I check... unless you want to check too"',
        ],
        answerIndex: 0,
        rationale:
            'A clear spoken "Check" (or unmistakable double-tap on the felt) keeps the game moving smoothly and avoids any ambiguity with conditional talk or hand gestures.',
        etiquette:
            'When no bet is pending and you want to pass the action, say “check” in turn.',
    },
    {
        id: 'verbal-6',
        ruleRef: 'TDA Rule 46 · Full Face-Value Oversized Raise',
        venue: '2/5 Chips Live · Preflop',
        title: '3-Betting To 100 Chips With One Black Chip',
        incident:
            'Cutoff opens to 20 Chips. On the Button with Pocket Kings, you want to 3-bet to exactly 100 Chips using one 100-Chip black chip. What is the sharpest verbal phrase?',
        options: [
            '"Raise to 100" BEFORE placing the 100-Chip black chip across the line',
            'Toss the 100-Chip black chip silently hoping the dealer reads it as a 3-bet',
            'Say "Make it 80 more" without clarifying the total',
            'Say "Re-raise" while keeping the chip hidden in your palm',
        ],
        answerIndex: 0,
        rationale:
            'Always state the TOTAL amount ("Raise to 100") before moving your single chip. "80 more" creates unnecessary arithmetic confusion and a silent single chip is ruled a 20-Chip call.',
        etiquette:
            'State totals ("Raise to 100"), not increments ("80 more"), so every seat and the dealer instantly agree on the exact wager.',
    },
    {
        id: 'verbal-7',
        ruleRef: 'TDA Rule 70 · Clean Fold Release',
        venue: '1/3 Chips Live · River',
        title: 'Surrendering Facing A 40-Chip River Bet',
        incident:
            'On the river, Villain bets 40 Chips and your draw missed. You decide to fold cleanly without exposing your cards or slowing down the table.',
        options: [
            '"Fold" and slide both cards face-down gently toward the dealer',
            'Toss your cards face-up into the middle of the live pot',
            'Hold your cards for 30 seconds and say "You got it" without releasing them',
            'Flash one card to Seat 2 before sliding both cards to the muck',
        ],
        answerIndex: 0,
        rationale:
            'A clear spoken "Fold" paired with sliding both cards face-down toward the muck protects game integrity, keeps the pot clean, and avoids "Show One, Show All" delays.',
        etiquette:
            'Keep folded cards face-down and low to the felt so they never flip over accidentally or disturb live chips.',
    },
    {
        id: 'verbal-8',
        ruleRef: 'TDA Rule 42 · Opening Bet From Multiple Stacks',
        venue: '2/5 Chips Live · River',
        title: 'Leading 65 Chips For Value On The River',
        incident:
            'Pot is 90 Chips on the river and action is on you first. You want to lead out for 65 Chips using two 25-Chip green chips and three 5-Chip red chips. What should you say first?',
        options: [
            '"Bet 65" clearly BEFORE cutting out the green and red chips',
            '"Raise 65" even though nobody has bet on the river yet',
            'Slide two 25-Chip green chips out first, pause, then add three 5-Chip red chips',
            'Say “five” and add sixty more chips after the dealer accepts the bet',
        ],
        answerIndex: 0,
        rationale:
            'When opening the action on a street, the exact term is "Bet 65" (not "Raise"). Announcing "Bet 65" before cutting chips prevents any string-bet dispute.',
        etiquette:
            'Use "Bet" for the first wager on a street and "Raise to [total]" only when increasing an existing bet.',
    },
];

const ETIQUETTE_SPOTS = [
    {
        id: 'slow-roll-nuts',
        ruleRef: 'Live Table Etiquette · Showdown Integrity',
        venue: '1/3 Chips Live · River Showdown',
        title: 'Slow-Rolling The Nuts',
        incident:
            'Seat 6 shoves on the river. Seat 2 calls with the nut flush. After Seat 6 shows a king-high flush, Seat 2 pretends to have lost for 20 seconds before showing the winner.',
        options: [
            'Slowrolling. Seat 2 should show the winning hand promptly.',
            'Illegal fold: saying "you got me" automatically kills Seat 2’s cards even though they never mucked',
            'Standard Hollywooding: players are encouraged to pretend they lost before tabling winning hands',
            'Automatic pot chop because Seat 2 delayed showdown beyond 10 seconds',
        ],
        answerIndex: 0,
        rationale:
            'Deliberately delaying the reveal of a clear winner is slowrolling. The winning hand still wins, but the floor may penalize stalling or deception.',
        etiquette:
            'Wait until all betting is finished. In a TDA all-in showdown, all live hands must then be tabled without delay.',
    },
    {
        id: 'forward-motion-pump-fake',
        ruleRef: 'House Betting Rules · Deceptive Motion',
        venue: '2/5 Chips Live · Turn Action',
        title: 'The Forward-Motion Pump Fake',
        incident:
            'On the turn, Seat 3 grabs a tall stack of 25-Chip green chips, thrusts their hand forward over the betting line to see if Seat 5 flinches toward their cards, then pulls the stack back and says "Just kidding, I check."',
        options: [
            'Classic angle-shoot: Floor can enforce a binding bet for deliberate forward motion and issue a formal warning or penalty',
            'Legal mind game: chips only count once they physically bounce on the felt',
            'Seat 5 must now reveal whether they planned to fold before action continues',
            'Both players automatically check the turn and go straight to the river',
        ],
        answerIndex: 0,
        rationale:
            'A fake bet can induce a premature fold or call. Ask the floor whether the motion counts as a bet under this room’s rules.',
        etiquette:
            'Never react, flinch, or toss your cards until the dealer clearly confirms your opponent’s action is complete.',
    },
    {
        id: 'splashing-the-pot',
        ruleRef: 'Table Etiquette · Clean Chip Placement',
        venue: '1/2 Chips Live · Multiway Flop',
        title: 'Splashing The Pot',
        incident:
            'Seat 4 announces a call of a 25-Chip bet and tosses a loose handful of red and white chips directly into the center pile so they scatter and mix with the existing pot before the dealer can count them.',
        options: [
            'Etiquette violation (splashing the pot): place chips neatly in front of your own cards so the dealer can verify the exact amount first',
            'Correct speed play: throwing chips straight into the middle saves the dealer time',
            'Automatic raise: any chips mixed into the center pot count as a full pot-sized raise',
            'Seat 4 forfeits any overage chips permanently to the house',
        ],
        answerIndex: 0,
        rationale:
            'Mixing chips with the pot makes the wager difficult to verify. Stop and let the dealer establish how much was put in.',
        etiquette:
            'Always set your wager neatly in front of your cards and let the dealer verify and pull chips into the center pot.',
    },
    {
        id: 'folded-cards-multiway-talk',
        ruleRef: 'TDA Rule 69 · One Player To A Hand',
        venue: '1/3 Chips Live · Heads-Up Turn',
        title: 'Talking About Folded Cards Multiway',
        incident:
            'Two players are still in on the turn with 9-8-7-6 on the board. A player who folded preflop says “I folded a ten. I would have made a straight!” What is wrong?',
        options: [
            'Major rule & etiquette breach: never mention folded cards or comment on live action while a hand is still in progress',
            'Allowed in cash games as long as the player already surrendered their cards to the muck',
            'Permitted if the player only names one of their two folded hole cards',
            'Required transparency whenever a player folded a card that affects a straight',
        ],
        answerIndex: 0,
        rationale:
            'Naming a folded card gives the remaining players information they should not have during the hand.',
        etiquette:
            'Once you fold, stay completely silent about your cards and the board until showdown is finished and the dealer awards the pot.',
    },
    {
        id: 'string-bet-angling',
        ruleRef: 'TDA Rule 44 · Single Motion Or Verbal First',
        venue: '2/5 Chips Live · River Value Spot',
        title: 'String-Bet Angling For A Reaction',
        incident:
            'Facing a 40-Chip river bet, Seat 1 silently sets 40 Chips forward, studies Seat 7’s face for two seconds, then reaches back to their stack for 120 Chips more to "raise" after seeing Seat 7 look uncomfortable.',
        options: [
            'Only the call of 40 stands. The extra chips came in a separate motion.',
            'Legal raise to 160 Chips because Seat 1 still had chips in their hand',
            'Floor lets Seat 7 choose whether to face the 40-Chip call or 160-Chip raise',
            'Seat 1 is allowed one extra reach-back per orbit in cash games',
        ],
        answerIndex: 0,
        rationale:
            'The first silent motion matched the bet. Reaching back after that call cannot turn it into a raise.',
        etiquette:
            'Declare “raise to 160” before moving chips, or put out the entire legal raise in one motion.',
    },
    {
        id: 'show-one-show-all-etiquette',
        ruleRef: 'House Rule · Show One, Show All',
        venue: '1/2 Chips Live · Uncalled Bluff',
        title: 'Showing Your Hand To Just One Neighbor',
        incident:
            'This room uses “show one, show all.” Everyone folds to a river bluff from Seat 8, who privately shows both cards to Seat 7.',
        options: [
            'Etiquette breach ("Show One, Show All"): if you reveal live cards to one seated player, every player at the table has the right to see them',
            'Allowed between friends as long as the cards never touch the felt face-up',
            'Seat 8 loses the pot if they show cards to a neighbor after everyone folded',
            'Only players who reached the river are allowed to ask to see the hand',
        ],
        answerIndex: 0,
        rationale:
            'Poker demands equal information for every seated player. Showing your cards selectively to one neighbor creates collusion concerns and violates "Show One, Show All" house etiquette.',
        etiquette:
            'Either keep your cards completely private all the way into the muck, or flip them face-up cleanly for the entire table to see.',
    },
];

const COMPLETE_TARGET = 6;
const VERBAL_TIMER_START = 60;

function normalizeFloorLabMode(rawMode) {
    if (rawMode === 'etiquette' || rawMode === 'angle' || rawMode === 'angles') return 'etiquette';
    if (rawMode === 'verbal') return 'verbal';
    return 'rulings';
}

export function FloorRulingLab({ initialMode = 'rulings', onComplete, soundEnabled = true }) {
    const haptic = useHaptics();
    const arenaTheme = useClubArenaTableTheme();
    const [prefs] = useAcademyPrefs();
    const [labMode, setLabMode] = useState(() => normalizeFloorLabMode(initialMode)); // 'rulings' | 'etiquette' | 'verbal'
    const [index, setIndex] = useState(0);
    const [choice, setChoice] = useState(null);
    const [score, setScore] = useState(0);
    const [answered, setAnswered] = useState(0);
    const [streak, setStreak] = useState(0);
    const [bestStreak, setBestStreak] = useState(0);
    const [localSound, setLocalSound] = useState(soundEnabled);
    const completedRef = useRef(false);
    const persistedRulingsRef = useRef(false);

    // Verbal Action Rehearsal state + 60-second timer
    const [verbalIdx, setVerbalIdx] = useState(0);
    const [verbalChoice, setVerbalChoice] = useState(null);
    const [verbalScore, setVerbalScore] = useState(0);
    const [verbalAnswered, setVerbalAnswered] = useState(0);
    const [verbalStreak, setVerbalStreak] = useState(0);
    const [verbalBestStreak, setVerbalBestStreak] = useState(0);
    const [verbalDone, setVerbalDone] = useState(false);
    const [timerSec, setTimerSec] = useState(VERBAL_TIMER_START);
    const [timerPaused, setTimerPaused] = useState(false);
    const persistedVerbalRef = useRef(false);

    // Etiquette & Angle-Shoot Judge state (Course 2.3)
    const [etiquetteIdx, setEtiquetteIdx] = useState(0);
    const [etiquetteChoice, setEtiquetteChoice] = useState(null);
    const [etiquetteScore, setEtiquetteScore] = useState(0);
    const [etiquetteAnswered, setEtiquetteAnswered] = useState(0);
    const [etiquetteStreak, setEtiquetteStreak] = useState(0);
    const [etiquetteBestStreak, setEtiquetteBestStreak] = useState(0);
    const persistedEtiquetteRef = useRef(false);

    // Challenge A Friend (5 Rulings) link state
    const [challengeSeed] = useState(() => Math.floor(100000 + Math.random() * 899999));
    const [challengeCopied, setChallengeCopied] = useState(false);

    useEffect(() => {
        setLocalSound(soundEnabled);
    }, [soundEnabled]);

    useEffect(() => {
        if (initialMode === 'rulings' || initialMode === 'verbal' || initialMode === 'etiquette') {
            setLabMode(normalizeFloorLabMode(initialMode));
        }
    }, [initialMode]);

    const isVerbal = labMode === 'verbal';
    const isEtiquette = labMode === 'etiquette';

    const persistFloorRun = useCallback((mode, correctCount, totalCount, bestStreak, durationSec = 0, completed = false) => {
        return reportAcademyLabRun(onComplete, {
            labId: 'floor-ruling', mode, correctCount, totalCount, bestStreak, durationSec, completed,
        });
    }, [onComplete]);
    // 60-second countdown timer for Verbal Action Rehearsal
    useEffect(() => {
        if (!isVerbal || timerPaused || verbalDone || timerSec <= 0) return undefined;
        const id = setInterval(() => {
            setTimerSec((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(id);
    }, [isVerbal, timerPaused, verbalDone, timerSec]);

    const playSfx = useCallback(
        (name) => {
            if (!localSound) return;
            try {
                trainingSounds.play(name);
            } catch (_) {
                // ignore
            }
        },
        [localSound]
    );

    // Automatically finalize, lock, and persist verbal rehearsal when 60s timer hits 0
    useEffect(() => {
        if (!isVerbal || timerSec > 0 || verbalDone) return;
        setVerbalDone(true);
        playSfx('timerWarning');
        haptic('medium');
        if (!persistedVerbalRef.current) {
            persistedVerbalRef.current = true;
            persistFloorRun(
                'verbal_rehearsal',
                verbalScore,
                verbalAnswered,
                verbalBestStreak,
                VERBAL_TIMER_START
            );
        }
    }, [isVerbal, timerSec, verbalDone, verbalScore, verbalAnswered, verbalBestStreak, persistFloorRun, playSfx, haptic]);

    const activeList = isVerbal
        ? VERBAL_REHEARSAL_SPOTS
        : isEtiquette
        ? ETIQUETTE_SPOTS
        : RULINGS;
    const activeIdx = isVerbal ? verbalIdx : isEtiquette ? etiquetteIdx : index;
    const ruling = activeList[activeIdx % activeList.length];
    const activeChoice = isVerbal ? verbalChoice : isEtiquette ? etiquetteChoice : choice;
    const activeScore = isVerbal ? verbalScore : isEtiquette ? etiquetteScore : score;
    const activeAnswered = isVerbal ? verbalAnswered : isEtiquette ? etiquetteAnswered : answered;
    const activeStreak = isVerbal ? verbalStreak : isEtiquette ? etiquetteStreak : streak;
    const isRevealed = activeChoice !== null;
    const isVerbalLocked = isVerbal && (verbalDone || timerPaused || timerSec === 0);
    const goalReached = isVerbal ? verbalDone : isEtiquette ? etiquetteAnswered >= ETIQUETTE_SPOTS.length : answered >= COMPLETE_TARGET;
    const isCorrect = activeChoice === ruling.answerIndex;
    const accuracy = activeAnswered > 0 ? Math.round((activeScore / activeAnswered) * 100) : 0;

    const handleSelect = (optIdx) => {
        if (isRevealed || isVerbalLocked) return;
        const ok = optIdx === ruling.answerIndex;

        if (isEtiquette) {
            setEtiquetteChoice(optIdx);
            const nextAnswered = etiquetteAnswered + 1;
            const nextScore = ok ? etiquetteScore + 1 : etiquetteScore;
            setEtiquetteAnswered(nextAnswered);
            setEtiquetteScore(nextScore);
            let nextBest = etiquetteBestStreak;
            if (ok) {
                const nextStreak = etiquetteStreak + 1;
                setEtiquetteStreak(nextStreak);
                nextBest = Math.max(etiquetteBestStreak, nextStreak);
                setEtiquetteBestStreak(nextBest);
                haptic('success');
                playSfx(nextStreak >= 3 ? 'streak' : 'correct');
            } else {
                setEtiquetteStreak(0);
                haptic('medium');
                playSfx('incorrect');
            }

            if (nextAnswered >= ETIQUETTE_SPOTS.length && !persistedEtiquetteRef.current) {
                persistedEtiquetteRef.current = true;
                const shouldNotify = !completedRef.current;
                if (shouldNotify) {
                    completedRef.current = true;
                    playSfx('mastery');
                }
                persistFloorRun('etiquette', nextScore, nextAnswered, nextBest, 0, true);
            }
            return;
        }

        if (isVerbal) {
            setVerbalChoice(optIdx);
            const nextAnswered = verbalAnswered + 1;
            const nextScore = ok ? verbalScore + 1 : verbalScore;
            setVerbalAnswered(nextAnswered);
            setVerbalScore(nextScore);
            let nextBest = verbalBestStreak;
            if (ok) {
                const nextStreak = verbalStreak + 1;
                setVerbalStreak(nextStreak);
                nextBest = Math.max(verbalBestStreak, nextStreak);
                setVerbalBestStreak(nextBest);
                haptic('success');
                playSfx(nextStreak >= 3 ? 'streak' : 'correct');
            } else {
                setVerbalStreak(0);
                haptic('medium');
                playSfx('incorrect');
            }

            if (nextAnswered >= VERBAL_REHEARSAL_SPOTS.length && !persistedVerbalRef.current) {
                persistedVerbalRef.current = true;
                setVerbalDone(true);
                const shouldNotify = !completedRef.current;
                if (shouldNotify) {
                    completedRef.current = true;
                    playSfx('mastery');
                }
                persistFloorRun('verbal_rehearsal', nextScore, nextAnswered, nextBest,
                    Math.max(1, VERBAL_TIMER_START - timerSec), true);
            }
            return;
        }

        setChoice(optIdx);
        const nextAnswered = answered + 1;
        const nextScore = ok ? score + 1 : score;
        setAnswered(nextAnswered);
        setScore(nextScore);

        let nextBest = bestStreak;
        if (ok) {
            const nextStreak = streak + 1;
            setStreak(nextStreak);
            nextBest = Math.max(bestStreak, nextStreak);
            setBestStreak(nextBest);
            haptic('success');
            playSfx(nextStreak >= 3 ? 'streak' : 'correct');
        } else {
            setStreak(0);
            haptic('medium');
            playSfx('incorrect');
        }

        if (nextAnswered >= COMPLETE_TARGET && !completedRef.current) {
            completedRef.current = true;
            playSfx('mastery');
            persistedRulingsRef.current = true;
            persistFloorRun('tda_rulings', nextScore, nextAnswered, nextBest, 0, true);
        } else if (nextAnswered >= COMPLETE_TARGET && !persistedRulingsRef.current) {
            persistedRulingsRef.current = true;
            persistFloorRun('tda_rulings', nextScore, nextAnswered, nextBest, 0);
        }
    };

    const handleNext = () => {
        haptic('light');
        playSfx('questionLoad');
        if (isEtiquette) {
            setEtiquetteChoice(null);
            setEtiquetteIdx((i) => (i + 1) % ETIQUETTE_SPOTS.length);
            return;
        }
        if (isVerbal) {
            setVerbalChoice(null);
            setVerbalIdx((i) => (i + 1) % VERBAL_REHEARSAL_SPOTS.length);
            return;
        }
        setChoice(null);
        setIndex((i) => (i + 1) % RULINGS.length);
    };

    const handleReset = () => {
        haptic('light');
        completedRef.current = false;
        if (isEtiquette) {
            setEtiquetteIdx(0);
            setEtiquetteChoice(null);
            setEtiquetteScore(0);
            setEtiquetteAnswered(0);
            setEtiquetteStreak(0);
            setEtiquetteBestStreak(0);
            persistedEtiquetteRef.current = false;
            return;
        }
        if (isVerbal) {
            setVerbalIdx(0);
            setVerbalChoice(null);
            setVerbalScore(0);
            setVerbalAnswered(0);
            setVerbalStreak(0);
            setVerbalBestStreak(0);
            setVerbalDone(false);
            setTimerSec(VERBAL_TIMER_START);
            setTimerPaused(false);
            persistedVerbalRef.current = false;
            return;
        }
        setIndex(0);
        setChoice(null);
        setScore(0);
        setAnswered(0);
        setStreak(0);
        setBestStreak(0);
        persistedRulingsRef.current = false;
    };

    const [manualLink, setManualLink] = useState('');
    const handleCopyChallenge = async () => {
        haptic('light');
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker';
        const url = `${origin}/hub/training/academy?challenge=floor&seed=${challengeSeed}`;
        const copied = await copyLabText(url);
        setManualLink(copied ? '' : url);
        setChallengeCopied(copied);
        setTimeout(() => setChallengeCopied(false), 3000);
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
        if (!isRevealed && !isVerbalLocked) {
            const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3 };
            if (e.key in idxMap && idxMap[e.key] < ruling.options.length) {
                e.preventDefault();
                handleSelect(idxMap[e.key]);
            }
        } else if (isRevealed && !isVerbalLocked && (e.key === 'Enter' || e.key === 'ArrowRight')) {
            e.preventDefault();
            handleNext();
        }
    };

    useEffect(() => {
        const onKeyDown = (e) => keyHandlerRef.current?.(e);
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    return (
        <section className="fr-lab" aria-label="TDA Casino Floor Director Ruling Simulator">
            <style dangerouslySetInnerHTML={{ __html: `
                .fr-lab {
                    box-sizing: border-box;
                    width: 100%;
                    max-width: 100%;
                    overflow-x: hidden;
                    background: var(--sp-bg, #0B1220);
                    color: var(--sp-text-primary, #F1F5F9);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 16px;
                    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                }
                .fr-lab *, .fr-lab *::before, .fr-lab *::after {
                    box-sizing: border-box;
                }
                .fr-lab button:focus-visible {
                    outline: 3px solid var(--sp-accent-cyan, #00D4FF);
                    outline-offset: 2px;
                }
                .fr-header {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    margin-bottom: 14px;
                }
                .fr-title-row {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .fr-icon-box {
                    width: 40px;
                    height: 40px;
                    border-radius: 8px;
                    background: rgba(56, 189, 248, 0.14);
                    border: 1px solid rgba(56, 189, 248, 0.4);
                    color: #38BDF8;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .fr-title {
                    margin: 0;
                    font-size: 1.05rem;
                    font-weight: 700;
                }
                .fr-subtitle {
                    margin: 2px 0 0;
                    font-size: var(--academy-copy, 1.125rem);
                    color: var(--sp-text-tertiary, #94A3B8);
                }
                .fr-stat-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 6px 10px;
                    border-radius: 6px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 700;
                    color: #CBD5E1;
                }
                .fr-icon-btn {
                    min-width: 44px;
                    min-height: 44px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #CBD5E1;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                }
                .fr-progress-wrap {
                    margin-bottom: 14px;
                }
                .fr-progress-meta {
                    display: flex;
                    justify-content: space-between;
                    font-size: var(--academy-detail, 1rem);
                    color: #94A3B8;
                    margin-bottom: 6px;
                }
                .fr-progress-track {
                    height: 6px;
                    border-radius: 4px;
                    background: var(--sp-surface-2, #18233C);
                    overflow: hidden;
                }
                .fr-progress-fill {
                    height: 100%;
                    border-radius: 4px;
                    background: linear-gradient(90deg, #38BDF8, #7DD3FC);
                    transition: width 0.25s ease;
                }
                .fr-complete-banner {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 10px 14px;
                    margin-bottom: 14px;
                    border-radius: 8px;
                    background: rgba(125, 211, 252, 0.12);
                    border: 1px solid rgba(125, 211, 252, 0.4);
                    color: #7DD3FC;
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 600;
                }
                .fr-incident-card {
                    background: linear-gradient(135deg, #111A2E 0%, #172136 100%);
                    border: 1px solid rgba(59, 130, 246, 0.4);
                    border-radius: 8px;
                    padding: 16px;
                    margin-bottom: 14px;
                }
                .fr-incident-top {
                    display: flex;
                    flex-wrap: wrap;
                    justify-content: space-between;
                    align-items: center;
                    gap: 8px;
                    margin-bottom: 10px;
                }
                .fr-call-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 4px 10px;
                    border-radius: 6px;
                    background: rgba(59, 130, 246, 0.16);
                    border: 1px solid rgba(59, 130, 246, 0.45);
                    color: #93C5FD;
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                }
                .fr-venue-badge {
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 600;
                    color: #94A3B8;
                }
                .fr-case-title {
                    margin: 0 0 6px;
                    font-size: 1.02rem;
                    font-weight: 800;
                    color: #F1F5F9;
                }
                .fr-case-body {
                    margin: 0;
                    font-size: var(--academy-copy, 1.125rem);
                    line-height: 1.55;
                    color: #CBD5E1;
                }
                .fr-options {
                    display: flex;
                    flex-direction: column;
                    gap: 10px;
                    margin-bottom: 14px;
                }
                .fr-opt-btn {
                    min-height: 50px;
                    padding: 12px 14px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #F1F5F9;
                    font-size: var(--academy-copy, 1.125rem);
                    font-weight: 600;
                    text-align: left;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    line-height: 1.4;
                    transition: all 0.15s ease;
                }
                .fr-opt-btn:hover:not(:disabled) {
                    border-color: #00D4FF;
                    background: var(--sp-surface-2, #18233C);
                }
                .fr-opt-btn.correct {
                    border-color: #7DD3FC;
                    background: rgba(125, 211, 252, 0.15);
                    color: #7DD3FC;
                }
                .fr-opt-btn.wrong {
                    border-color: #F87171;
                    background: rgba(248, 113, 113, 0.15);
                    color: #FCA5A5;
                }
                .fr-ruling-box {
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 14px;
                }
                .fr-ruling-box.ok {
                    border-color: rgba(125, 211, 252, 0.5);
                }
                .fr-ruling-box.bad {
                    border-color: rgba(248, 113, 113, 0.5);
                }
                .fr-etiquette {
                    margin-top: 10px;
                    padding: 10px 12px;
                    border-radius: 8px;
                    background: rgba(0, 212, 255, 0.08);
                    border: 1px solid rgba(0, 212, 255, 0.28);
                    font-size: var(--academy-copy, 1.125rem);
                    color: #E2E8F0;
                    line-height: 1.45;
                }
                .fr-next-btn {
                    min-height: 46px;
                    padding: 10px 18px;
                    border-radius: 8px;
                    border: none;
                    background: linear-gradient(135deg, #00D4FF 0%, #0EA5E9 100%);
                    color: #07101D;
                    font-size: var(--academy-copy, 1.125rem);
                    font-weight: 800;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .fr-mode-toggle {
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: 8px;
                    margin-bottom: 12px;
                    padding: 4px;
                    border-radius: 8px;
                    background: #06101F;
                    border: 1px solid #283654;
                }
                @media (max-width: 600px) {
                    .fr-mode-toggle {
                        grid-template-columns: 1fr;
                    }
                }
                .fr-mode-btn {
                    min-height: 44px;
                    padding: 8px 12px;
                    border-radius: 6px;
                    border: 1px solid transparent;
                    background: transparent;
                    color: #94A3B8;
                    font-size: 13px;
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 7px;
                    transition: all 0.15s ease;
                }
                .fr-mode-btn[aria-pressed="true"] {
                    background: rgba(0, 212, 255, 0.15);
                    border-color: #00D4FF;
                    color: #00D4FF;
                }
                .fr-challenge-btn {
                    min-height: 44px;
                    padding: 8px 12px;
                    border-radius: 6px;
                    border: 1px solid rgba(56, 189, 248, 0.45);
                    background: rgba(56, 189, 248, 0.12);
                    color: #BAE6FD;
                    font-size: 12.5px;
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .fr-challenge-btn.copied {
                    border-color: #7DD3FC;
                    background: rgba(125, 211, 252, 0.16);
                    color: #BAE6FD;
                }
                .fr-timer-bar {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    padding: 10px 12px;
                    margin-bottom: 12px;
                    border-radius: 8px;
                    background: #06101F;
                    border: 1px solid rgba(0, 212, 255, 0.35);
                }
                @media (prefers-reduced-motion: reduce) {
                    .fr-lab *, .fr-lab *::before, .fr-lab *::after {
                        transition: none !important;
                        animation: none !important;
                    }
                }
            ` }} />

            <div className="fr-header">
                <div className="fr-title-row">
                    <div className="fr-icon-box" aria-hidden="true">
                        {isVerbal ? <Mic size={20} /> : isEtiquette ? <Shield size={20} /> : <Gavel size={20} />}
                    </div>
                    <div>
                        <h3 className="fr-title">Floor Director &amp; Angle-Shoot Simulator</h3>
                        <p className="fr-subtitle">
                            {isVerbal
                                ? 'Speak The Exact Binding Casino Phrase Before Touching Your Chips.'
                                : isEtiquette
                                ? 'Spot Slow-Rolls, Pump Fakes, Pot Splashing, And Table Angle-Shoots Instantly.'
                                : 'Apply Tournament Rules And Check Local Cardroom Procedures.'}
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="fr-stat-pill">
                        <Trophy size={14} color="#38BDF8" />
                        {activeScore}/{activeAnswered} ({accuracy}%)
                    </span>
                    <span className="fr-stat-pill">
                        <Flame size={14} color="#60A5FA" />
                        {activeStreak}
                    </span>
                    <button
                        type="button"
                        className={`fr-challenge-btn ${challengeCopied ? 'copied' : ''}`}
                        onClick={handleCopyChallenge}
                    >
                        {challengeCopied ? <Check size={14} /> : <Share2 size={14} />}
                        <span aria-live="polite">{challengeCopied ? 'Challenge Link Copied!' : 'Challenge A Friend (5 Rulings)'}</span>
                    </button>
                {manualLink && (
                    <label role="status">
                        Copy This Challenge Link Manually
                        <input readOnly value={manualLink} onFocus={event => event.target.select()} />
                    </label>
                )}
                    <button
                        type="button"
                        className="fr-icon-btn"
                        onClick={() => setLocalSound((s) => !s)}
                        aria-label={localSound ? 'Mute sound' : 'Unmute sound'}
                    >
                        {localSound ? <Volume2 size={17} /> : <VolumeX size={17} />}
                    </button>
                    <button
                        type="button"
                        className="fr-icon-btn"
                        onClick={handleReset}
                        aria-label={isVerbal ? 'Restart verbal rehearsal' : isEtiquette ? 'Reset etiquette cases' : 'Reset floor rulings'}
                    >
                        <RotateCcw size={17} />
                    </button>
                </div>
            </div>

            <div className="fr-mode-toggle" role="group" aria-label="Floor ruling lab mode">
                <button
                    type="button"
                    className="fr-mode-btn"
                    aria-pressed={labMode === 'rulings'}
                    onClick={() => {
                        haptic('light');
                        setLabMode('rulings');
                    }}
                >
                    <Gavel size={15} />
                    <span>Floor Rulings (12)</span>
                </button>
                <button
                    type="button"
                    className="fr-mode-btn"
                    aria-pressed={isEtiquette}
                    onClick={() => {
                        haptic('light');
                        setLabMode('etiquette');
                    }}
                >
                    <Shield size={15} />
                    <span>Etiquette &amp; Angle-Shoots (6)</span>
                </button>
                <button
                    type="button"
                    className="fr-mode-btn"
                    aria-pressed={isVerbal}
                    onClick={() => {
                        haptic('light');
                        setLabMode('verbal');
                    }}
                >
                    <Mic size={15} />
                    <span>Verbal Action Rehearsal</span>
                </button>
            </div>

            {isVerbal && (
                <div className="fr-timer-bar" role="timer" aria-live="off">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Clock size={16} color={timerSec <= 10 ? '#F87171' : '#00D4FF'} />
                        <span
                            style={{
                                fontSize: 'var(--academy-copy, 1.125rem)',
                                fontWeight: 800,
                                color: timerSec <= 10 ? '#F87171' : '#F8FAFC',
                            }}
                        >
                            60-Second Live Action Clock: {timerSec}s Remaining
                            {timerSec === 0 ? ' (Time Expired - Rehearsal Locked)' : ''}
                        </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <button
                            type="button"
                            disabled={verbalDone || timerSec === 0}
                            onClick={() => setTimerPaused((p) => !p)}
                            style={{
                                minHeight: 44,
                                padding: '4px 10px',
                                borderRadius: 6,
                                border: '1px solid #283654',
                                background: '#111A2E',
                                color: '#CBD5E1',
                                fontSize: 'var(--academy-detail, 1rem)',
                                fontWeight: 700,
                                cursor: verbalDone ? 'default' : 'pointer',
                                opacity: verbalDone ? 0.55 : 1,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                            }}
                        >
                            {timerPaused ? <Play size={13} /> : <Pause size={13} />}
                            <span>{timerPaused ? 'Resume Clock' : 'Pause Clock'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleReset}
                            style={{
                                minHeight: 44,
                                padding: '4px 10px',
                                borderRadius: 6,
                                border: '1px solid #283654',
                                background: '#111A2E',
                                color: '#CBD5E1',
                                fontSize: 'var(--academy-detail, 1rem)',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                            }}
                        >
                            <RotateCcw size={13} />
                            <span>Restart Rehearsal</span>
                        </button>
                    </div>
                </div>
            )}

            <div className="fr-progress-wrap">
                <div className="fr-progress-meta">
                    <span>
                        {isVerbal
                            ? `Rehearsal Spot ${(verbalIdx % VERBAL_REHEARSAL_SPOTS.length) + 1} Of ${VERBAL_REHEARSAL_SPOTS.length}`
                            : isEtiquette
                            ? `Etiquette Case ${(etiquetteIdx % ETIQUETTE_SPOTS.length) + 1} Of ${ETIQUETTE_SPOTS.length}`
                            : `Dispute ${(index % RULINGS.length) + 1} Of ${RULINGS.length}`}
                    </span>
                    <span>
                        {isVerbal
                            ? `Completed: ${Math.min(verbalAnswered, VERBAL_REHEARSAL_SPOTS.length)}/${countLabel(VERBAL_REHEARSAL_SPOTS.length, 'Spot')}`
                            : isEtiquette
                            ? `Completed: ${Math.min(etiquetteAnswered, ETIQUETTE_SPOTS.length)}/${countLabel(ETIQUETTE_SPOTS.length, 'Case')}`
                            : `Goal: ${Math.min(answered, COMPLETE_TARGET)}/${countLabel(COMPLETE_TARGET, 'Official Ruling')}`}
                    </span>
                </div>
                <div className="fr-progress-track">
                    <div
                        className="fr-progress-fill"
                        style={{
                            width: `${Math.min(
                                100,
                                (activeAnswered /
                                    (isVerbal
                                        ? VERBAL_REHEARSAL_SPOTS.length
                                        : isEtiquette
                                        ? ETIQUETTE_SPOTS.length
                                        : COMPLETE_TARGET)) *
                                    100
                            )}%`,
                        }}
                    />
                </div>
            </div>

            {goalReached && (
                <div className="fr-complete-banner" role="status">
                    <Award size={18} />
                    {isVerbal && verbalDone
                        ? `You answered ${verbalAnswered} of ${VERBAL_REHEARSAL_SPOTS.length} spots with ${verbalScore} correct and ${countLabel(timerSec, 'second')} left.`
                        : isEtiquette
                        ? `All etiquette cases reviewed. You answered ${etiquetteScore} of ${etiquetteAnswered} correctly, including any repeats.`
                        : `Practice Goal Reached! Try All ${countLabel(RULINGS.length, 'Dispute')} And Check The Rules In Your Room.`}
                </div>
            )}

            <div
                className="fr-incident-card"
                data-four-color-deck={prefs.fourColorDeck ? 'true' : 'false'}
                style={{
                    borderRadius: 8,
                    background:
                        arenaTheme?.feltLayers ||
                        'linear-gradient(135deg, #132A2E 0%, #111A2E 100%)',
                }}
            >
                <div
                    style={{
                        padding: '12px 14px',
                        borderRadius: 8,
                        background: 'rgba(6, 16, 31, 0.82)',
                        border: '1px solid rgba(56, 189, 248, 0.28)',
                    }}
                >
                    <div className="fr-incident-top">
                        <span className="fr-call-badge">
                            {isVerbal ? <Mic size={13} /> : isEtiquette ? <Shield size={13} /> : <AlertTriangle size={13} />}
                            {isVerbal ? (isVerbalLocked ? 'Rehearsal Locked' : 'Action On You!') : isEtiquette ? 'Table Etiquette Check!' : 'Floor Call!'}
                        </span>
                        <span className="fr-venue-badge">{ruling.venue}</span>
                    </div>
                    <h4 className="fr-case-title">{ruling.title}</h4>
                    <p className="fr-case-body">{ruling.incident}</p>
                </div>
            </div>

            <div
                style={{
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    color: '#00D4FF',
                    marginBottom: 8,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                }}
            >
                {isVerbal
                    ? 'Speak Before Touching Chips - Choose A Clear Declaration:'
                    : isEtiquette
                    ? 'Which Response Best Fits This Situation?'
                    : 'How Should The Floor Rule Here?'}
            </div>

            <div className="fr-options" role="group" aria-label={isVerbal ? 'Verbal phrase options' : isEtiquette ? 'Etiquette options' : 'Floor ruling options'}>
                {ruling.options.map((opt, idx) => {
                    let cls = '';
                    if (isRevealed) {
                        if (idx === ruling.answerIndex) cls = 'correct';
                        else if (idx === activeChoice) cls = 'wrong';
                    }
                    return (
                        <button
                            key={idx}
                            type="button"
                            className={`fr-opt-btn ${cls}`}
                            disabled={isRevealed || isVerbalLocked}
                            onClick={() => handleSelect(idx)}
                        >
                            {isRevealed && idx === ruling.answerIndex && (
                                <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                            )}
                            {isRevealed && idx === activeChoice && idx !== ruling.answerIndex && (
                                <XCircle size={18} style={{ flexShrink: 0 }} />
                            )}
                            <span style={{ color: '#94A3B8', fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, flexShrink: 0 }}>
                                [{idx + 1}]
                            </span>
                            <span>{opt}</span>
                        </button>
                    );
                })}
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
                        fontSize: 'var(--academy-detail, 1rem)',
                        fontWeight: 700,
                    }}
                >
                    {isVerbalLocked
                        ? (timerPaused ? 'Resume the clock to continue.' : 'Restart the rehearsal to practice again.')
                        : `Keys 1 to ${ruling.options.length} select an answer. Enter or right arrow advances after your answer.`}
                </span>
            </div>

            {isRevealed && (
                <div className={`fr-ruling-box ${isCorrect ? 'ok' : 'bad'}`} role="status">
                    <div
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            marginBottom: 8,
                        }}
                    >
                        <span
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                fontWeight: 800,
                                fontSize: '0.94rem',
                                color: isCorrect ? '#7DD3FC' : '#F87171',
                            }}
                        >
                            {isCorrect ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
                            {isVerbal
                                ? isCorrect
                                    ? 'Clean Binding Phrase!'
                                    : 'Risky Phrasing - Review The Exact Verbal Rule'
                                : isCorrect
                                ? 'Correct Floor Ruling!'
                                : 'Review The Ruling'}
                        </span>
                        <span
                            style={{
                                fontSize: 'var(--academy-detail, 1rem)',
                                fontWeight: 700,
                                color: '#38BDF8',
                                background: 'rgba(56, 189, 248, 0.12)',
                                border: '1px solid rgba(56, 189, 248, 0.35)',
                                padding: '2px 8px',
                                borderRadius: 6,
                            }}
                        >
                            {ruling.ruleRef}
                        </span>
                    </div>

                    <p
                        style={{
                            margin: 0,
                            fontSize: '0.86rem',
                            lineHeight: 1.55,
                            color: '#CBD5E1',
                        }}
                    >
                        <Info size={14} color="#00D4FF" style={{ verticalAlign: '-2px', marginRight: 6 }} />
                        {ruling.rationale}
                    </p>

                    <div className="fr-etiquette">
                        <strong style={{ color: '#00D4FF', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Shield size={14} />
                            Table Etiquette &amp; Protection:
                        </strong>{' '}
                        {ruling.etiquette}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                        <button type="button" className="fr-next-btn" disabled={isVerbal && timerPaused} onClick={isVerbal && verbalDone ? handleReset : handleNext}>
                            {isVerbal && verbalDone ? 'Restart Rehearsal' : isVerbal ? 'Next Verbal Spot' : isEtiquette ? 'Next Etiquette Case' : 'Next Floor Call'}
                            <ChevronRight size={17} />
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}

export default FloorRulingLab;
