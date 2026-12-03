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
import { authedFetch, getAccessToken } from '../../../../lib/authUtils';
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
        ruleRef: 'TDA Rule 45 · Oversized Chip',
        venue: '$1/$3 Casino Cash Game',
        title: 'The Silent One-Chip Rule',
        incident:
            'Seat 2 bets $15 on the flop. Seat 4 says NOTHING and tosses a single $100 black chip silently across the betting line.',
        options: [
            'Call of $15 - dealer returns $85 in change',
            'Raise to $100 automatically because a $100 chip entered the pot',
            'Minimum raise to $30 with $70 change returned',
            'Seat 4 is forced to fold because they did not announce an amount',
        ],
        answerIndex: 0,
        rationale:
            'Under the universal One-Chip Rule (TDA Rule 45 and virtually every live cardroom), tossing a single oversized chip without first announcing "raise" is ALWAYS a CALL.',
        etiquette:
            'Always verbalize "Raise to $100" BEFORE dropping a single large chip so there is zero ambiguity.',
    },
    {
        id: 'string-bet',
        ruleRef: 'TDA Rule 42 · Forward Motion',
        venue: '$2/$5 Live Cash Game',
        title: 'The String Raise',
        incident:
            'Facing a $25 bet, Seat 6 says nothing, pushes $25 forward to match the bet, then pauses and reaches back to their stack to grab $50 more to raise.',
        options: [
            'Only the first motion ($25 call) stands; the extra $50 must be pulled back',
            'The full $75 raise stands because Seat 6 intended to raise',
            'Seat 6\'s hand is declared dead for a string bet',
            'The pot is frozen and split evenly between active players',
        ],
        answerIndex: 0,
        rationale:
            'Without a clear prior verbal declaration ("Raise"), all chips for a bet or raise must enter the pot in ONE continuous forward motion. Going back for more chips is a string bet designed to gauge opponent reactions.',
        etiquette:
            'Either state the full amount out loud first ("Raise to $75") or cut out the entire chip stack behind the line and push it in one motion.',
    },
    {
        id: 'verbal-binding',
        ruleRef: 'TDA Rule 41 · Verbal Declarations',
        venue: '$1/$2 Casino Cash Game',
        title: 'Verbal Is Binding + Single Chip',
        incident:
            'Facing a $20 bet, Seat 3 clearly says "Raise!" and then drops a single $100 black chip onto the felt without stating a smaller number.',
        options: [
            'Raise to $100 - saying "Raise" overrides the silent one-chip call rule',
            'Still just a $20 call because only one chip crossed the line',
            'Seat 3 may choose any raise size from $40 to $100 after seeing Seat 4 react',
            'Seat 3 must forfeit the $100 chip as a dead penalty',
        ],
        answerIndex: 0,
        rationale:
            'Verbal declarations in turn are binding. Once Seat 3 announces "Raise" and puts out a single oversized chip with no smaller amount stated, the raise stands for the full value of that chip ($100).',
        etiquette:
            'State both the action AND exact total ("Raise to $60") if you intend to raise with a $100 chip for less than its face value.',
    },
    {
        id: 'out-of-turn',
        ruleRef: 'TDA Rule 53 · Action Out of Turn',
        venue: 'Daily $150 Casino Tournament',
        title: 'Acting Out of Turn',
        incident:
            'On the turn, it is Seat 3\'s turn to act, but Seat 5 jumps ahead and loudly announces "Bet $40." The dealer pauses and backs action up to Seat 3, who then CHECKS.',
        options: [
            'Seat 5\'s $40 bet stands as binding because Seat 3\'s check did not change action',
            'Seat 5 gets to pull the $40 back and choose freely since they spoke early',
            'Seat 5 is forced to fold their hand immediately',
            'The turn card is reshuffled and re-dealt because action was interrupted',
        ],
        answerIndex: 0,
        rationale:
            'Under TDA Rule 53, substantial action out of turn is BINDING if action to that player does not change (checks/folds do not change action). If Seat 3 had bet or raised instead, Seat 5\'s options would reopen.',
        etiquette:
            'Always verify the action has reached your seat before touching chips or speaking - acting early leaks information and locks you in.',
    },
    {
        id: 'unprotected-muck',
        ruleRef: 'TDA Rule 65 · Protecting Hands',
        venue: '$1/$3 Live Cash Game',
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
            'Always keep a chip or card guard on top of your hole cards, keep them close to your rail, and never release them until the dealer pushes you the pot.',
    },
    {
        id: 'showdown-order',
        ruleRef: 'TDA Rule 16 · Showdown Order',
        venue: '$2/$5 Casino Cash Game',
        title: 'Who Shows First at Showdown?',
        incident:
            'On the river, Seat 7 (Button) bets $60 and Seat 2 (Big Blind) calls. Both players stare at each other waiting for the other to table their cards first.',
        options: [
            'Seat 7 must show first - the last aggressor on the final betting street shows first',
            'Seat 2 must show first because Big Blind is first left of the Button',
            'Both players flip one card at a time simultaneously',
            'The player with the larger remaining chip stack always shows first',
        ],
        answerIndex: 0,
        rationale:
            'The player who made the LAST aggressive action (bet or raise) on the final betting street (the river) must show first. Only when the river checks through completely does action revert to first active seat left of the Button.',
        etiquette:
            'If you made the river bet and got called, table both cards promptly face-up - stalling slows the entire table down.',
    },
    {
        id: 'cards-speak',
        ruleRef: 'TDA Rule 13 · Cards Speak',
        venue: '$1/$2 Live Cash Game',
        title: '"Cards Speak" vs Misread Hand',
        incident:
            'Board: 9♥ 8♥ 5♣ 2♥ K♦. At showdown, Seat 2 tables 7♥ 6♥ face-up and sighs "Just a missed draw, seven high." Seat 4 tables A♣ K♣ (Pair of Kings) and reaches for the pot - before the dealer spots Seat 2\'s Straight!',
        options: [
            'Seat 2 wins the pot - tabled cards speak for themselves regardless of misdeclaration',
            'Seat 4 wins because Seat 2 verbally declared "seven high"',
            'The pot is split because both players misread the board',
            'The dealer forfeits the pot to the house because Seat 2 misspoke',
        ],
        answerIndex: 0,
        rationale:
            'Once a hand is properly tabled face-up on the felt, "Cards Speak" - the dealer and floor MUST award the pot to the actual best 5-card hand, even if the player misread their own hand.',
        etiquette:
            'Never muck your cards face-down at showdown if there is any doubt! Table both cards face-up and let the dealer read them.',
    },
    {
        id: 'show-one-show-all',
        ruleRef: 'Standard Cardroom Rule · Show One, Show All',
        venue: '$1/$3 Live Cash Game',
        title: 'Show One, Show All',
        incident:
            'Everyone folds to Seat 8\'s turn bet. Before sliding their cards to the muck, Seat 8 flashes the A♠ privately ONLY to their friend sitting in Seat 9.',
        options: [
            'The entire table is entitled to see the exposed card(s) - dealer turns them over for all',
            'Allowed as long as Seat 8 already won the pot',
            'Seat 8 forfeits the pot to the last player who folded',
            'Only players sitting to the left of Seat 8 may inspect the card',
        ],
        answerIndex: 0,
        rationale:
            'Poker is a game of asymmetric information, not team play. Showing a live or winning hand privately to one neighbor creates an unfair edge; "Show one, show all" equalizes table information.',
        etiquette:
            'Either keep your folded/uncalled hand hidden from everyone, or table it cleanly for the whole table to see.',
    },
    {
        id: 'hidden-big-chips',
        ruleRef: 'TDA Rule 25 · Visible High Denominations',
        venue: '$300 Weekend Tournament',
        title: 'Hidden Big Chips Behind Small Chips',
        incident:
            'Seat 5 stacks two purple $500 chips hidden directly behind tall stacks of $25 green chips. Seat 1 shoves thinking Seat 5 is short-stacked, only for Seat 5 to snap-call and pull out the hidden $1,000.',
        options: [
            'Rule violation - highest denomination chips MUST remain clearly visible in front or on top',
            'Legal strategy - opponents should ask for an exact count every hand',
            'Hidden chips are confiscated by the tournament director',
            'Only cash games require big chips to stay visible; tournaments allow hiding them',
        ],
        answerIndex: 0,
        rationale:
            'TDA Rule 25 strictly mandates that highest-denomination chips be clearly visible and easily countable at all times. Hiding big chips behind small stacks is an illegal angle shoot.',
        etiquette:
            'Stack chips in clean towers of 20 with your largest denominations front and center where every seat and the dealer can clearly see them.',
    },
    {
        id: 'angle-pump-check',
        ruleRef: 'TDA Rule 70 · Ethical Play / Angle Shooting',
        venue: '$2/$5 Casino Cash Game',
        title: 'The Forward-Motion Pump Fake',
        incident:
            'Heads-up on the river, Seat 4 thrusts a tall handful of $25 chips over the betting line, pauses to watch if Seat 6 flinches toward their cards, then pulls them back saying "Haha, just checking."',
        options: [
            'Floor warning and possible binding bet ruling - deliberate forward-motion fakes are illegal angle shoots',
            'Clever live-poker gamesmanship that is completely encouraged',
            'Automatic split pot whenever a player hesitates',
            'Seat 6 must show their cards first to prove they were not folding',
        ],
        answerIndex: 0,
        rationale:
            'Forward motion with chips beyond the betting line can be ruled a binding bet, and repeated pump fakes are penalized as unethical angle shooting under TDA Rule 70.',
        etiquette:
            'Keep chip motions crisp, decisive, and honest. Winning through deceptive rules tricks ruins the game and gets players banned.',
    },
    {
        id: 'uncapped-rake',
        ruleRef: 'Bankroll Protection · Game Integrity',
        venue: 'Private $1/$2 Home Game',
        title: 'Predatory Uncapped Home-Game Rake',
        incident:
            'You arrive at an unfamiliar $1/$2 private game and notice the host takes 10% out of EVERY pot with NO CAP - pulling $35 out of a single $350 all-in pot!',
        options: [
            'Politely decline and leave - uncapped 10% rake makes the game mathematically unbeatable',
            'Stay and play tighter; 10% uncapped is standard in casinos',
            'Ask the host to deal faster so you can play more hands per hour',
            'Limp every pot so the rake stays smaller',
        ],
        answerIndex: 0,
        rationale:
            'Standard regulated casinos cap rake around $5-$7 per hand. An uncapped 10% rake pulls hundreds of dollars off the table every hour, draining every player\'s stack faster than even a world-class pro can overcome.',
        etiquette:
            'Always ask the rake structure (percentage AND cap) before buying chips at any unfamiliar game.',
    },
    {
        id: 'one-player-hand',
        ruleRef: 'TDA Rule 68 · One Player to a Hand',
        venue: '$1/$3 Casino Cash Game',
        title: 'One Player to a Hand',
        incident:
            'Facing a massive river all-in, Seat 2 peels their cards up to show their friend standing on the rail behind them and whispers, "Should I call with Top Pair?"',
        options: [
            'Violation of "One Player to a Hand" - railbirds may NEVER advise or view live cards during a hand',
            'Permitted as long as the friend is not seated at the same table',
            'Permitted once per hour as a "table timeout"',
            'Allowed only when facing an all-in bet on the river',
        ],
        answerIndex: 0,
        rationale:
            'Every player must make their own independent decisions during a live hand without consulting spectators, friends, phones, or solvers. Violating "One Player to a Hand" can result in a dead hand or ejection.',
        etiquette:
            'Save hand discussions with friends until AFTER the hand is completely finished and the pot is pushed.',
    },
];

const VERBAL_REHEARSAL_SPOTS = [
    {
        id: 'verbal-1',
        ruleRef: 'TDA Rule 41 & 45 · Oversized Chip Raise',
        venue: '$1/$3 Live Cash · Flop',
        title: 'Raise To $45 With A Single $100 Black Chip',
        incident:
            'Villain bets $15 on the flop. You hold a single $100 black chip in your hand and want to make the total raise $45. What MUST you say BEFORE touching or moving the chip?',
        options: [
            '"Raise to 45" clearly BEFORE moving the $100 chip across the line',
            'Say nothing and toss the $100 chip in, then tell the dealer "45"',
            'Say "I call your 15 and raise 30 more" while reaching into your stack',
            'Say "Raise" without a number and toss the $100 chip forward',
        ],
        answerIndex: 0,
        rationale:
            'Stating "Raise to 45" BEFORE moving the single $100 chip locks in the exact $45 raise and instructs the dealer to give $55 change. Saying nothing makes it a $15 call; saying only "Raise" makes it a $100 raise.',
        etiquette:
            'Voice first, chips second! One crisp phrase ("Raise to 45") eliminates both string-bet rulings and accidental one-chip calls.',
    },
    {
        id: 'verbal-2',
        ruleRef: 'TDA Rule 41 · Binding Call Declaration',
        venue: '$2/$5 Live Cash · Turn',
        title: 'Clean Call Facing A $25 Bet With Change Needed',
        incident:
            'Action is on you facing a $25 bet. You only have $100 black chips left in front of you and want to simply CALL $25 with zero confusion at the table.',
        options: [
            '"Call" clearly BEFORE placing a single $100 chip in front of you',
            '"I see your 25 and stay in" while stacking two $100 chips',
            '"Check-call" and tap the felt twice before tossing chips',
            '"Raise" then clarify you meant just the $25 bet',
        ],
        answerIndex: 0,
        rationale:
            'Announcing "Call" cleanly before moving a single $100 chip removes all doubt so the dealer immediately pulls $25 and returns $75 change without pausing the table.',
        etiquette:
            'Never say "I see your bet" (Hollywood phrasing confuses dealers) and never drop two oversized chips when intending to call.',
    },
    {
        id: 'verbal-3',
        ruleRef: 'TDA Rule 41 · All-In Declaration',
        venue: '$1/$2 Live Cash · Turn',
        title: 'Moving Your Remaining $73 Short Stack All-In',
        incident:
            'Facing a $20 turn bet, you have $73 remaining across mixed $25, $5, and $1 chips and decide to commit your entire stack. What is the cleanest binding phrase?',
        options: [
            '"All-in" clearly BEFORE sliding your chips forward',
            'Push one stack of $25 chips first, then reach back for the rest',
            'Say "I put you all-in" even though villain covers your stack',
            'Silently drop a single $25 chip and point at your remaining stack',
        ],
        answerIndex: 0,
        rationale:
            'Saying "All-in" before touching chips binds your full stack immediately, prevents any string-bet ruling if chips tip over, and signals the dealer to place the All-In button.',
        etiquette:
            'Avoid saying "I put you all-in" - you can only declare yourself all-in, and the dealer will count your exact stack.',
    },
    {
        id: 'verbal-4',
        ruleRef: 'TDA Rule 42 · Avoiding Multi-Stack String Bets',
        venue: '$1/$2 Live Cash · Flop',
        title: 'Raising To $35 Using Mixed Chip Denominations',
        incident:
            'Villain bets $10 on the flop. You want to raise to $35 using one $25 green chip and two $5 red chips sitting in different stacks behind your rail.',
        options: [
            '"Raise to 35" BEFORE gathering the $25 green and two $5 red chips',
            'Push $10 out first to match the bet, then go back for $25 more',
            'Say "Call 10, raise 25" in two separate phrases',
            'Slide the $25 chip across the line first, then toss two $5 chips',
        ],
        answerIndex: 0,
        rationale:
            'Declaring "Raise to 35" upfront lets you assemble the $35 cleanly from multiple stacks without risking a string-bet penalty. Saying "Call" first locks you into a call!',
        etiquette:
            'Never utter the word "Call" if you plan to raise - in live cardrooms, the first binding action word spoken stands.',
    },
    {
        id: 'verbal-5',
        ruleRef: 'TDA Rule 41 · First To Act Check',
        venue: '$1/$3 Live Cash · Flop',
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
            'Never say "Call" when facing zero bet, and never make conditional statements like "check in the dark" unless you mean to bind your action.',
    },
    {
        id: 'verbal-6',
        ruleRef: 'TDA Rule 41 · Full Face-Value Oversized Raise',
        venue: '$2/$5 Live Cash · Preflop',
        title: '3-Betting To $100 With One Black Chip',
        incident:
            'Cutoff opens to $20. On the Button with Pocket Kings, you want to 3-bet to exactly $100 using one $100 black chip. What is the sharpest verbal phrase?',
        options: [
            '"Raise to 100" BEFORE placing the $100 chip across the line',
            'Toss the $100 chip silently hoping the dealer reads it as a 3-bet',
            'Say "Make it 80 more" without clarifying the total',
            'Say "Re-raise" while keeping the chip hidden in your palm',
        ],
        answerIndex: 0,
        rationale:
            'Always state the TOTAL amount ("Raise to 100") before moving your single chip. "80 more" creates unnecessary arithmetic confusion and a silent single chip is ruled a $20 call.',
        etiquette:
            'State totals ("Raise to 100"), not increments ("80 more"), so every seat and the dealer instantly agree on the exact wager.',
    },
    {
        id: 'verbal-7',
        ruleRef: 'TDA Rule 41 & 65 · Clean Fold Release',
        venue: '$1/$3 Live Cash · River',
        title: 'Surrendering Facing A $40 River Bet',
        incident:
            'On the river, Villain bets $40 and your draw missed. You decide to fold cleanly without exposing your cards or slowing down the table.',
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
        ruleRef: 'TDA Rule 41 · Opening Bet From Multiple Stacks',
        venue: '$2/$5 Live Cash · River',
        title: 'Leading $65 For Value On The River',
        incident:
            'Pot is $90 on the river and action is on you first. You want to lead out for $65 using two $25 green chips and three $5 red chips. What should you say first?',
        options: [
            '"Bet 65" clearly BEFORE cutting out the green and red chips',
            '"Raise 65" even though nobody has bet on the river yet',
            'Slide two $25 chips out first, pause, then add three $5 chips',
            'Say "Sixty-five" while tossing a single $5 chip to hold your spot',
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
        venue: '$1/$3 Live Cash · River Showdown',
        title: 'Slow-Rolling The Nuts',
        incident:
            'Seat 6 moves all-in on the river and turns over a King-high flush. Seat 2 holds the Ace-high nut flush, pauses for 20 seconds shaking their head and sighing "Nice hand, you got me," before smiling and tabling the winning Ace-high flush.',
        options: [
            'Severe etiquette breach (slow-rolling): legal under rules, but always table the nuts promptly without faking defeat',
            'Illegal fold: saying "you got me" automatically kills Seat 2 cards even though they never mucked',
            'Standard Hollywooding: players are encouraged to pretend they lost before tabling winning hands',
            'Automatic pot chop because Seat 2 delayed showdown beyond 10 seconds',
        ],
        answerIndex: 0,
        rationale:
            'Slow-rolling (deliberately hesitating or feigning a loss with an unbeatable hand at showdown) does not forfeit the pot, but it is universally considered one of the worst etiquette violations in poker and drives recreational players out of the game.',
        etiquette:
            'When facing an all-in with the nuts or tabling a clear winner at showdown, turn your hand face-up smoothly and respectfully right away.',
    },
    {
        id: 'forward-motion-pump-fake',
        ruleRef: 'TDA Rule 42 & Angle-Shoot Protection',
        venue: '$2/$5 Live Cash · Turn Action',
        title: 'The Forward-Motion Pump Fake',
        incident:
            'On the turn, Seat 3 grabs a tall stack of $25 green chips, thrusts their hand forward over the betting line to see if Seat 5 flinches toward their cards, then pulls the stack back and says "Just kidding, I check."',
        options: [
            'Classic angle-shoot: Floor can enforce a binding bet for deliberate forward motion and issue a formal warning or penalty',
            'Legal mind game: chips only count once they physically bounce on the felt',
            'Seat 5 must now reveal whether they planned to fold before action continues',
            'Both players automatically check the turn and go straight to the river',
        ],
        answerIndex: 0,
        rationale:
            'A forward-motion pump fake is a classic angle-shoot designed to trick an opponent into acting out of turn or folding. Floor directors have full authority to rule purposeful forward motion as a binding wager and penalize repeat angle-shooters.',
        etiquette:
            'Never react, flinch, or toss your cards until the dealer clearly confirms your opponent action is complete.',
    },
    {
        id: 'splashing-the-pot',
        ruleRef: 'TDA Rule 48 · Clean Chip Placement',
        venue: '$1/$2 Live Cash · Multiway Flop',
        title: 'Splashing The Pot',
        incident:
            'Seat 4 announces a call of a $25 bet and tosses a loose handful of red and white chips directly into the center pile so they scatter and mix with the existing pot before the dealer can count them.',
        options: [
            'Etiquette violation (splashing the pot): place chips neatly in front of your own cards so the dealer can verify the exact amount first',
            'Correct speed play: throwing chips straight into the middle saves the dealer time',
            'Automatic raise: any chips mixed into the center pot count as a full pot-sized raise',
            'Seat 4 forfeits any overage chips permanently to the house',
        ],
        answerIndex: 0,
        rationale:
            'Splashing the pot makes it impossible for the dealer and other players to verify whether the full bet was paid. Dealers must pause the hand, reconstruct the pot, and warn the player to keep bets cleanly in front of their seat.',
        etiquette:
            'Always set your wager neatly in front of your cards and let the dealer verify and pull chips into the center pot.',
    },
    {
        id: 'folded-cards-multiway-talk',
        ruleRef: 'TDA Rule 68 · One Player To A Hand',
        venue: '$1/$3 Live Cash · 3-Way Turn',
        title: 'Talking About Folded Cards Multiway',
        incident:
            'Two players remain active on a 9-8-7-6 board while a third player has already folded preflop. The folded player blurts out, "Man, I folded a Ten! I would have flopped the nuts!" while the river bet is still pending.',
        options: [
            'Major rule & etiquette breach: never mention folded cards or comment on live action while a hand is still in progress',
            'Allowed in cash games as long as the player already surrendered their cards to the muck',
            'Permitted if the player only names one of their two folded hole cards',
            'Required transparency whenever a player folded a card that affects a straight',
        ],
        answerIndex: 0,
        rationale:
            'Revealing folded cards during an active hand injects unfair dead-card information that changes the remaining players decisions and equity calculations. Wait silently until the pot is pushed.',
        etiquette:
            'Once you fold, stay completely silent about your cards and the board until showdown is finished and the dealer awards the pot.',
    },
    {
        id: 'string-bet-angling',
        ruleRef: 'TDA Rule 46 · Single Motion Or Verbal First',
        venue: '$2/$5 Live Cash · River Value Spot',
        title: 'String-Bet Angling For A Reaction',
        incident:
            'Facing a $40 river bet, Seat 1 silently sets $40 forward, studies Seat 7 face for two seconds, then reaches back to their stack for $120 more to "raise" after seeing Seat 7 look uncomfortable.',
        options: [
            'Illegal string bet / angle-shoot: without a prior verbal "Raise," the first silent motion locks in a Call of $40 only',
            'Legal raise to $160 because Seat 1 still had chips in their hand',
            'Floor lets Seat 7 choose whether to face the $40 call or $160 raise',
            'Seat 1 is allowed one extra reach-back per orbit in cash games',
        ],
        answerIndex: 0,
        rationale:
            'Reaching back to your stack after watching an opponent react is the exact reason the String Bet rule exists. Unless you declare "Raise" verbally BEFORE moving chips, your first silent forward motion is strictly a Call.',
        etiquette:
            'Always announce "Raise" (or the exact total) cleanly before touching chips, or bring the entire raise forward in one single uninterrupted motion.',
    },
    {
        id: 'show-one-show-all-etiquette',
        ruleRef: 'House & TDA Standard · Show One, Show All',
        venue: '$1/$2 Live Cash · Uncalled Bluff',
        title: 'Showing Your Hand To Just One Neighbor',
        incident:
            'Everyone folds to Seat 8 river bluff. Before mucking, Seat 8 tilts their cards privately to show their friend in Seat 7, then tries to slide them face-down into the muck so nobody else at the table sees.',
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
    const [completedBanner, setCompletedBanner] = useState(false);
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

    const persistFloorRun = useCallback(async (modeName, correctCount, totalCount, runBestStreak, durationSec = 0) => {
        if (totalCount < 1 || !getAccessToken()) return;
        const accuracyPct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
        try {
            await authedFetch('/api/training/academy/lab-run', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    labId: 'floor-ruling',
                    mode: modeName,
                    correctCount,
                    totalCount,
                    accuracyPct,
                    bestStreak: runBestStreak,
                    durationSec,
                }),
            });
        } catch {
            // Ignore network errors
        }
    }, []);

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
                VERBAL_REHEARSAL_SPOTS.length,
                verbalBestStreak,
                VERBAL_TIMER_START
            );
        }
    }, [isVerbal, timerSec, verbalDone, verbalScore, verbalBestStreak, persistFloorRun, playSfx, haptic]);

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
    const isVerbalLocked = isVerbal && verbalDone;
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
                    setCompletedBanner(true);
                    playSfx('mastery');
                }
                (async () => {
                    try {
                        await persistFloorRun('etiquette', nextScore, nextAnswered, nextBest, 0);
                    } finally {
                        if (shouldNotify) {
                            onComplete?.({ labId: 'floor-ruling', mode: 'etiquette', score: nextScore, total: nextAnswered });
                        }
                    }
                })();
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
                    setCompletedBanner(true);
                    playSfx('mastery');
                }
                (async () => {
                    try {
                        await persistFloorRun(
                            'verbal_rehearsal',
                            nextScore,
                            nextAnswered,
                            nextBest,
                            Math.max(1, VERBAL_TIMER_START - timerSec)
                        );
                    } finally {
                        if (shouldNotify) {
                            onComplete?.({ score: nextScore, total: nextAnswered });
                        }
                    }
                })();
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
            setCompletedBanner(true);
            playSfx('mastery');
            const shouldPersist = !persistedRulingsRef.current;
            if (shouldPersist) {
                persistedRulingsRef.current = true;
            }
            (async () => {
                try {
                    if (shouldPersist) {
                        await persistFloorRun('tda_rulings', nextScore, nextAnswered, nextBest, 0);
                    }
                } finally {
                    onComplete?.({ score: nextScore, total: nextAnswered });
                }
            })();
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

    const handleCopyChallenge = () => {
        haptic('light');
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker';
        const url = `${origin}/hub/training/academy?challenge=floor&seed=${challengeSeed}`;
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(url).catch(() => {});
        }
        setChallengeCopied(true);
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
                    border-radius: 16px;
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
                    border-radius: 10px;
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
                    font-size: 0.8rem;
                    color: var(--sp-text-tertiary, #94A3B8);
                }
                .fr-stat-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 6px 10px;
                    border-radius: 999px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    font-size: 0.78rem;
                    font-weight: 700;
                    color: #CBD5E1;
                }
                .fr-icon-btn {
                    min-width: 44px;
                    min-height: 44px;
                    border-radius: 10px;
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
                    font-size: 0.78rem;
                    color: #94A3B8;
                    margin-bottom: 6px;
                }
                .fr-progress-track {
                    height: 6px;
                    border-radius: 999px;
                    background: var(--sp-surface-2, #18233C);
                    overflow: hidden;
                }
                .fr-progress-fill {
                    height: 100%;
                    border-radius: 999px;
                    background: linear-gradient(90deg, #38BDF8, #4ADE80);
                    transition: width 0.25s ease;
                }
                .fr-complete-banner {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 10px 14px;
                    margin-bottom: 14px;
                    border-radius: 12px;
                    background: rgba(74, 222, 128, 0.12);
                    border: 1px solid rgba(74, 222, 128, 0.4);
                    color: #4ADE80;
                    font-size: 0.84rem;
                    font-weight: 600;
                }
                .fr-incident-card {
                    background: linear-gradient(135deg, #111A2E 0%, #172136 100%);
                    border: 1px solid rgba(59, 130, 246, 0.4);
                    border-radius: 14px;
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
                    border-radius: 999px;
                    background: rgba(59, 130, 246, 0.16);
                    border: 1px solid rgba(59, 130, 246, 0.45);
                    color: #93C5FD;
                    font-size: 0.74rem;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                }
                .fr-venue-badge {
                    font-size: 0.76rem;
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
                    font-size: 0.9rem;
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
                    border-radius: 12px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #F1F5F9;
                    font-size: 0.88rem;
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
                    border-color: #4ADE80;
                    background: rgba(74, 222, 128, 0.15);
                    color: #4ADE80;
                }
                .fr-opt-btn.wrong {
                    border-color: #F87171;
                    background: rgba(248, 113, 113, 0.15);
                    color: #FCA5A5;
                }
                .fr-ruling-box {
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 14px;
                    padding: 14px;
                }
                .fr-ruling-box.ok {
                    border-color: rgba(74, 222, 128, 0.5);
                }
                .fr-ruling-box.bad {
                    border-color: rgba(248, 113, 113, 0.5);
                }
                .fr-etiquette {
                    margin-top: 10px;
                    padding: 10px 12px;
                    border-radius: 10px;
                    background: rgba(0, 212, 255, 0.08);
                    border: 1px solid rgba(0, 212, 255, 0.28);
                    font-size: 0.83rem;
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
                    font-size: 0.9rem;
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
                    border-color: #4ADE80;
                    background: rgba(74, 222, 128, 0.16);
                    color: #86EFAC;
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
                                : 'Make The Official TDA / Casino Ruling And Protect Yourself From Table Angles.'}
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
                        <span>{challengeCopied ? 'Challenge Link Copied!' : 'Challenge A Friend (5 Rulings)'}</span>
                    </button>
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
                        aria-label="Reset floor rulings"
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
                    <span>TDA Rulings (12)</span>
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
                                fontSize: 13,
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
                            disabled={verbalDone}
                            onClick={() => setTimerPaused((p) => !p)}
                            style={{
                                minHeight: 36,
                                padding: '4px 10px',
                                borderRadius: 6,
                                border: '1px solid #283654',
                                background: '#111A2E',
                                color: '#CBD5E1',
                                fontSize: 12,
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
                            onClick={() => {
                                if (verbalDone) {
                                    handleReset();
                                } else {
                                    setTimerSec(VERBAL_TIMER_START);
                                    setTimerPaused(false);
                                }
                            }}
                            style={{
                                minHeight: 36,
                                padding: '4px 10px',
                                borderRadius: 6,
                                border: '1px solid #283654',
                                background: '#111A2E',
                                color: '#CBD5E1',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                            }}
                        >
                            <RotateCcw size={13} />
                            <span>Reset 60s</span>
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

            {(completedBanner || (isVerbal && verbalDone)) && (
                <div className="fr-complete-banner" role="status">
                    <Award size={18} />
                    {isVerbal && verbalDone
                        ? `Verbal Action Rehearsal Complete! You Scored ${verbalScore}/${VERBAL_REHEARSAL_SPOTS.length} With ${timerSec}s On The Clock.`
                        : isEtiquette
                        ? `Etiquette & Angle-Shoot Judge Complete! You Scored ${etiquetteScore}/${ETIQUETTE_SPOTS.length} Across All Live Table Scenarios.`
                        : `Floor Certification Earned! Complete All ${countLabel(RULINGS.length, 'Dispute')} To Cover Every Major Casino Rule.`}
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
                            {isVerbal ? 'Action On You!' : isEtiquette ? 'Table Etiquette Check!' : 'Floor Call!'}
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
                    ? 'Speak Before Touching Chips - Choose The Exact Binding Phrase:'
                    : isEtiquette
                    ? 'Judge This Live Table Behavior - Pick The Official Live-Room Verdict:'
                    : 'You Are The Floor Director - What Is The Official Ruling?'}
            </div>

            <div className="fr-options" role="group" aria-label={isVerbal ? 'Verbal phrase options' : 'Floor ruling options'}>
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
                            <span style={{ color: '#94A3B8', fontSize: 12, fontWeight: 800, flexShrink: 0 }}>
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
                        fontSize: 12,
                        fontWeight: 700,
                    }}
                >
                    {isVerbal
                        ? 'Keys: 1-4 Pick Phrase · Enter / Right Arrow Next'
                        : 'Keys: 1-4 Pick Ruling · Enter / Right Arrow Next'}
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
                                color: isCorrect ? '#4ADE80' : '#F87171',
                            }}
                        >
                            {isCorrect ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
                            {isVerbal
                                ? isCorrect
                                    ? 'Clean Binding Phrase!'
                                    : 'Risky Phrasing - Review The Exact Verbal Rule'
                                : isCorrect
                                ? 'Correct Floor Ruling!'
                                : 'Official Ruling Overruled Your Call'}
                        </span>
                        <span
                            style={{
                                fontSize: 12,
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
                        <button type="button" className="fr-next-btn" onClick={handleNext}>
                            {isVerbal ? 'Next Verbal Spot' : isEtiquette ? 'Next Etiquette Case' : 'Next Floor Call'}
                            <ChevronRight size={17} />
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}

export default FloorRulingLab;
