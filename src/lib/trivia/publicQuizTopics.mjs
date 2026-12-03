/**
 * Curated public SEO/AEO poker quiz topics for /hub/trivia/quiz/[topic].
 *
 * Every topic obeys:
 * - Raw title <= 44 chars (shipped with " | Smarter.Poker" <= 60 chars)
 * - Description >= 110 chars
 * - Zero em/en-dashes or ampersands in titles
 * - 100% verified, factually accurate poker questions with zero hint leakage
 * - Zero DB writes, zero Diamond mutations (interactive preview only)
 */

export const PUBLIC_QUIZ_TOPICS = Object.freeze({
    'icm-bubble-basics': {
        slug: 'icm-bubble-basics',
        title: 'ICM Bubble Poker Quiz',
        heading: 'ICM Bubble Poker Quiz',
        eyebrow: 'Tournament Strategy Preview',
        description: 'Test Your Tournament ICM And Bubble Decision Making With Five Verified Poker Quiz Questions, Instant Explanations, And Free Daily Practice.',
        educationalLevel: 'Intermediate',
        relatedTrainingHref: '/hub/training',
        questions: [
            {
                id: 'icm-q1',
                question: 'Under the Independent Chip Model, how does the real dollar value of tournament chips behave as a stack grows?',
                options: [
                    'Short stacks lose more dollar equity per chip than big stacks when busted',
                    'Each additional chip won is worth less in dollar equity than each chip lost',
                    'Every tournament chip holds a strictly linear 1-to-1 cash conversion value',
                    'Doubling a stack always doubles exact dollar equity regardless of payout jumps',
                ],
                correctIndex: 1,
                explanation: 'Because you can never win more than first-place money, chips gained have diminishing marginal dollar value compared to the survival value of chips risked.',
            },
            {
                id: 'icm-q2',
                question: 'On the direct money bubble of a standard multi-table tournament, which stack profile generally faces the highest risk premium?',
                options: [
                    'The overwhelming chip leader raising into shorter stacks who cannot cover them',
                    'A player already guaranteed a top-three payout in a winner-take-all format',
                    'A short stack in the big blind facing an all-in when already committed for 90% of their stack',
                    'A medium stack colliding with the table chip leader while micro stacks sit at 2 big blinds',
                ],
                correctIndex: 3,
                explanation: 'Medium stacks covered by the chip leader stand to lose substantial pay-jump equity by busting before micro stacks, raising the equity required to call all-in.',
            },
            {
                id: 'icm-q3',
                question: 'In a satellite tournament where the top 10 finishers all receive an identical seat ticket, what happens to chip value once you hold a massive lock stack?',
                options: [
                    'Extra chips beyond securing a top-10 finish add near-zero incremental prize value',
                    'Accumulating every chip in play remains essential to maximize first-place prize money',
                    'Chip equity becomes strictly proportional to chip count on the stone bubble',
                    'Calling coin-flips for your whole stack is strongly profitable with 50 big blinds',
                ],
                correctIndex: 0,
                explanation: 'In equal-payout satellites, survival is everything; risking elimination when you can fold into a seat burns massive expected value.',
            },
            {
                id: 'icm-q4',
                question: 'How does a higher bubble factor alter the pot odds math needed to call an all-in bet?',
                options: [
                    'Bubble factor only affects postflop continuation betting and never preflop calls',
                    'Bubble factor equals 1.0 whenever multiple short stacks remain on the final table',
                    'You require significantly more equity than chip-EV pot odds alone suggest',
                    'You require less equity than chip-EV pot odds because blinds are escalating',
                ],
                correctIndex: 2,
                explanation: 'Bubble factor measures the ratio of dollar equity lost on busting to dollar equity gained on doubling; values above 1.0 demand higher calling equity.',
            },
            {
                id: 'icm-q5',
                question: 'When a tournament pays only first place (winner-take-all), what is every player bubble factor?',
                options: [
                    'Undefined whenever stacks are unequal',
                    'Exactly 1.0 because chip EV and dollar EV are identical',
                    'Greater than 2.0 on the final table bubble',
                    'Zero until heads-up play begins',
                ],
                correctIndex: 1,
                explanation: 'With only a single prize, your probability of winning equals your share of total chips in play, making chip EV identical to dollar EV.',
            },
        ],
    },
    'gto-preflop-fundamentals': {
        slug: 'gto-preflop-fundamentals',
        title: 'GTO Preflop Fundamentals Quiz',
        heading: 'GTO Preflop Fundamentals Quiz',
        eyebrow: 'Game Theory Preview',
        description: 'Sharpen Your Game Theory Optimal Preflop Ranges, Minimum Defense Frequency, And Position Math With Five Interactive Poker Strategy Questions.',
        educationalLevel: 'Intermediate',
        relatedTrainingHref: '/hub/training',
        questions: [
            {
                id: 'gto-q1',
                question: 'What is the Minimum Defense Frequency when facing a pot-sized bet (100% of the pot)?',
                options: [
                    '66.7%',
                    '25.0%',
                    '50.0%',
                    '33.3%',
                ],
                correctIndex: 2,
                explanation: 'MDF equals Pot divided by (Pot + Bet). Facing a 100% pot wager, 1 / (1 + 1) = 50.0% prevents an opponent from profitably bluffing with any two cards.',
            },
            {
                id: 'gto-q2',
                question: 'When facing a half-pot bet on the river in No-Limit Holdem, what break-even equity does a call require?',
                options: [
                    '25.0% equity',
                    '33.3% equity',
                    '20.0% equity',
                    '50.0% equity',
                ],
                correctIndex: 0,
                explanation: 'Calling 0.5 units into a final pot of 2.0 units (1.0 initial pot + 0.5 bet + 0.5 call) requires 0.5 / 2.0 = 25.0% equity to break even.',
            },
            {
                id: 'gto-q3',
                question: 'In a 6-max cash game at 100 big blinds, why is a Button opening range much wider than an Under The Gun opening range?',
                options: [
                    'The Button always posts a smaller blind than Under The Gun',
                    'Suited connectors have mathematically higher raw equity from the Button',
                    'Players in the blinds are prohibited from three-betting a Button open',
                    'Fewer players remain to wake up with premium hands and the Button keeps postflop position',
                ],
                correctIndex: 3,
                explanation: 'With only the Small Blind and Big Blind left to act, the Button faces lower risk of running into strong holdings and acts last on every postflop street.',
            },
            {
                id: 'gto-q4',
                question: 'In Game Theory Optimal poker, what is the core purpose of mixing frequencies with certain borderline hands?',
                options: [
                    'Replacing value bets with bluffs on paired boards',
                    'Keeping ranges balanced across lines so an opponent cannot profitably exploit predictable patterns',
                    'Increasing table variance so weaker opponents fold more often',
                    'Guaranteeing positive profit on every single hand regardless of card runout',
                ],
                correctIndex: 1,
                explanation: 'Mixed strategies occur when two actions have identical EV at equilibrium, keeping each branch protected against counter-exploitation.',
            },
            {
                id: 'gto-q5',
                question: 'Why does the Big Blind defend wider against a Button min-raise than against a 3.5x raise?',
                options: [
                    'The Small Blind must match the Big Blind defense frequency automatically',
                    'Postflop rake is waived whenever the preflop raise is 2 big blinds',
                    'The Big Blind gets better direct pot odds to close the action while already having 1 big blind invested',
                    'A min-raise caps the Button range to medium pairs only',
                ],
                correctIndex: 2,
                explanation: 'Facing a 2x open, the Big Blind calls 1 additional big blind into a much cheaper price, lowering the raw equity threshold needed to continue.',
            },
        ],
    },
    'poker-rules-etiquette': {
        slug: 'poker-rules-etiquette',
        title: 'Poker Rules And Etiquette Quiz',
        heading: 'Poker Rules And Etiquette Quiz',
        eyebrow: 'Casino Rules Preview',
        description: 'Check Your Mastery Of Official Casino Poker Rules, String Bets, Showdown Order, And Table Etiquette With Five Verified Multiple Choice Questions.',
        educationalLevel: 'Beginner',
        relatedTrainingHref: '/hub/trivia/rules',
        questions: [
            {
                id: 'rules-q1',
                question: 'Under standard TDA and casino rules, what happens if a player silently drops a single oversized chip into the pot facing a bet?',
                options: [
                    'It is automatically ruled a full pot-sized raise',
                    'The player may choose after seeing the next player reaction',
                    'The chip is returned and the hand is declared dead',
                    'It is ruled a call unless a raise was verbally declared beforehand',
                ],
                correctIndex: 3,
                explanation: 'The one-chip rule treats an unannounced single oversized chip facing a bet as a call only, preventing angle shoots.',
            },
            {
                id: 'rules-q2',
                question: 'When all betting is complete on the river and there was a bet and a call, who is normally required to show cards first?',
                options: [
                    'The player who called the final river wager',
                    'The last aggressor who made the final bet or raise on the river',
                    'The player sitting immediately to the right of the dealer button',
                    'Whichever player holds the smaller chip stack',
                ],
                correctIndex: 1,
                explanation: 'On the river, the last aggressor shows first. If the river checked through, showdown starts with the first active player left of the button.',
            },
            {
                id: 'rules-q3',
                question: 'What is a string bet in live casino poker?',
                options: [
                    'Placing a verbal bet before the dealer finishes burning a card',
                    'Raising with chips borrowed from another player stack',
                    'Moving chips into the pot in multiple forward motions without declaring a raise first',
                    'Betting the same sizing across flop, turn, and river streets',
                ],
                correctIndex: 2,
                explanation: 'String betting is illegal because returning to your stack after gauging an opponent reaction gives unfair information.',
            },
            {
                id: 'rules-q4',
                question: 'If a player verbally announces "Raise" in turn without naming a size, what rule applies?',
                options: [
                    'The verbal declaration is binding and the player must put in at least a legal minimum raise',
                    'The player may downgrade the action to a call before moving chips',
                    'The action is void until chips cross the betting line',
                    'The dealer automatically sets the raise to all-in',
                ],
                correctIndex: 0,
                explanation: 'Verbal declarations in turn are binding in poker; announcing raise commits the player to at least a legal minimum raise.',
            },
            {
                id: 'rules-q5',
                question: 'In a standard Texas Holdem hand, what does "playing the board" mean at showdown?',
                options: [
                    'Announcing your hole cards aloud before turning them face up',
                    'Betting on every street without checking',
                    'Splitting the pot automatically whenever the board contains a pair',
                    'Using all five community cards as your best five-card poker hand',
                ],
                correctIndex: 3,
                explanation: 'Every player forms their best five-card hand from the seven available cards; if none of your hole cards improve the five community cards, you play the board.',
            },
        ],
    },
    'wsop-poker-history': {
        slug: 'wsop-poker-history',
        title: 'WSOP And Poker History Quiz',
        heading: 'WSOP And Poker History Quiz',
        eyebrow: 'Poker History Preview',
        description: 'Explore Iconic World Series Of Poker Milestones, Historic Main Event Moments, And Classic Hand Rankings In Five Interactive Poker History Questions.',
        educationalLevel: 'Beginner',
        relatedTrainingHref: '/hub/trivia',
        questions: [
            {
                id: 'hist-q1',
                question: 'In what year did Chris Moneymaker win the WSOP Main Event after qualifying via an online satellite?',
                options: [
                    '2003',
                    '1998',
                    '2006',
                    '2001',
                ],
                correctIndex: 0,
                explanation: 'Chris Moneymaker won the 2003 WSOP Main Event for $2.5 million, sparking the global poker boom.',
            },
            {
                id: 'hist-q2',
                question: 'Which legendary player won back-to-back WSOP Main Event titles in 1976 and 1977 with ten-deuce on the final hand both years?',
                options: [
                    'Stu Ungar',
                    'Phil Hellmuth',
                    'Doyle Brunson',
                    'Johnny Moss',
                ],
                correctIndex: 2,
                explanation: 'Doyle Brunson made a full house with 10-2 to close out both the 1976 and 1977 Main Events, giving the hand its famous nickname.',
            },
            {
                id: 'hist-q3',
                question: 'Who won the first World Series of Poker Main Event championship in 1970 by peer vote?',
                options: [
                    'Puggy Pearson',
                    'Johnny Moss',
                    'Amarillo Slim',
                    'Benny Binion',
                ],
                correctIndex: 1,
                explanation: 'In 1970 at Binion Horseshoe, the participating players voted Johnny Moss the inaugural WSOP champion before freezeout format began in 1971.',
            },
            {
                id: 'hist-q4',
                question: 'Which player won three WSOP Main Event freezeout championships across 1980, 1981, and 1997?',
                options: [
                    'Johnny Chan',
                    'Phil Ivey',
                    'Dan Harrington',
                    'Stu Ungar',
                ],
                correctIndex: 3,
                explanation: 'Stu Ungar captured three freezeout Main Event titles (1980, 1981, and his comeback victory in 1997), tying Johnny Moss for three overall Main Event wins.',
            },
            {
                id: 'hist-q5',
                question: 'Which iconic hand ranking rule is always true in standard high poker?',
                options: [
                    'A Flush always beats a Straight, and a Full House always beats a Flush',
                    'Three of a Kind beats a Straight',
                    'Two Pair beats Three of a Kind',
                    'A Straight always beats a Flush',
                ],
                correctIndex: 0,
                explanation: 'Standard high hand rankings ascend from High Card through One Pair, Two Pair, Three of a Kind, Straight, Flush, Full House, Four of a Kind, Straight Flush, and Royal Flush.',
            },
        ],
    },
    'pot-odds-and-equity': {
        slug: 'pot-odds-and-equity',
        title: 'Pot Odds And Poker Equity Quiz',
        heading: 'Pot Odds And Poker Equity Quiz',
        eyebrow: 'Poker Math Preview',
        description: 'Master Pot Odds, Outs Counting, Rule Of Four And Two, And Implied Odds Math With Five Verified Multiple Choice Poker Questions.',
        educationalLevel: 'Beginner',
        relatedTrainingHref: '/tools/pot-odds-calculator',
        questions: [
            {
                id: 'math-q1',
                question: 'You face a $50 bet into a $100 pot on the river. What exact equity percentage do you need to call break-even?',
                options: [
                    '50.0%',
                    '25.0%',
                    '33.3%',
                    '20.0%',
                ],
                correctIndex: 1,
                explanation: 'You call $50 into a final pot of $200 ($100 pot + $50 bet + $50 call). $50 / $200 = 25.0% required equity.',
            },
            {
                id: 'math-q2',
                question: 'Holding a clean 9-out flush draw on the flop in Texas Holdem, what is your approximate equity to complete the flush by the river?',
                options: [
                    'About 18%',
                    'About 50%',
                    'About 22%',
                    'About 35%',
                ],
                correctIndex: 3,
                explanation: 'Using the Rule of 4 on the flop with 9 outs yields roughly 36% (exact probability across turn and river is 34.97%).',
            },
            {
                id: 'math-q3',
                question: 'How many clean outs does an open-ended straight draw have in standard 52-card Texas Holdem?',
                options: [
                    '8 outs',
                    '4 outs',
                    '9 outs',
                    '12 outs',
                ],
                correctIndex: 0,
                explanation: 'Four cards at the low end and four cards at the high end complete an open-ended straight draw, giving 8 outs total.',
            },
            {
                id: 'math-q4',
                question: 'What equity percentage is required to break even when calling a full pot-sized bet on the river?',
                options: [
                    '50.0%',
                    '40.0%',
                    '33.3%',
                    '25.0%',
                ],
                correctIndex: 2,
                explanation: 'Calling 1 pot into a final pot of 3 (1 original + 1 bet + 1 call) requires 1 / 3 = 33.3% equity.',
            },
            {
                id: 'math-q5',
                question: 'When are implied odds strongest for calling a bet with a drawing hand?',
                options: [
                    'When effective stacks are 5 big blinds preflop',
                    'When stacks are deep, your draw is disguised, and your opponent is likely to pay off when you hit',
                    'When both players are all-in on the flop with zero chips behind',
                    'When the board pairs and your flush draw is visibly obvious on a four-flush river',
                ],
                correctIndex: 1,
                explanation: 'Implied odds come from future money won on later streets when you improve; deep stacks and disguised draws maximize those future payouts.',
            },
        ],
    },
    'three-bet-and-four-bet-pots': {
        slug: 'three-bet-and-four-bet-pots',
        title: '3-Bet And 4-Bet Pots Poker Quiz',
        heading: '3-Bet And 4-Bet Pots Poker Quiz',
        eyebrow: 'Preflop Aggression Preview',
        description: 'Test Your Understanding Of Linear Vs Polarized 3-Bet Ranges, Sizing In Position And Out Of Position, And 4-Bet Blockers In Five Poker Questions.',
        educationalLevel: 'Intermediate',
        relatedTrainingHref: '/tools/3bet-calculator',
        questions: [
            {
                id: '3bet-q1',
                question: 'Why should an out-of-position 3-bet size at 100 big blinds generally be larger than an in-position 3-bet size?',
                options: [
                    'To ensure the original raiser calls with 100% of their opening range',
                    'Because out-of-position players hold weaker value hands than in-position players',
                    'To reduce the opponent positional edge by denying cheap calls and lowering the flop stack-to-pot ratio',
                    'Because casino rules require larger raises from the blinds',
                ],
                correctIndex: 2,
                explanation: 'Sizing larger out of position charges the in-position caller more to realize equity and shrinks SPR so positional disadvantage hurts less postflop.',
            },
            {
                id: '3bet-q2',
                question: 'Why is Ace-Five suited frequently chosen as a 4-bet bluff in 100bb No-Limit Holdem?',
                options: [
                    'It blocks Ace-Ace and Ace-King while retaining wheel-straight and nut-flush playability when called',
                    'It has over 60% raw equity against Pocket Kings all-in preflop',
                    'It always forces Pocket Queens to fold preflop',
                    'It dominates King-Queen offsuit on Ace-high flops',
                ],
                correctIndex: 0,
                explanation: 'Holding an Ace removes combinations of AA and AK from villain continuing range, while suited wheel connectivity gives live equity if flatted.',
            },
            {
                id: '3bet-q3',
                question: 'What distinguishes a linear (merged) 3-betting range from a polarized 3-betting range?',
                options: [
                    'A linear range consists exclusively of suited connectors and small pairs',
                    'A polarized range never contains Pocket Aces or Pocket Kings',
                    'A linear range is only legal in Limit Holdem games',
                    'A linear range 3-bets the top continuous tier of hands without mixing in low-equity bluffs',
                ],
                correctIndex: 3,
                explanation: 'Linear 3-bet ranges (common from the Small Blind when flatting is unprofitable) take the strongest contiguous hands without a separate bluff wing.',
            },
            {
                id: '3bet-q4',
                question: 'How does the stack-to-pot ratio (SPR) in a 3-bet pot change postflop commitment thresholds compared to a single-raised pot?',
                options: [
                    'Higher SPR always occurs in 4-bet pots than in single-raised pots',
                    'Lower SPR makes strong top pairs and overpairs much more willing to play for stacks',
                    'Lower SPR means you need a flush or better to ever stack off on the flop',
                    'SPR has zero impact on postflop bet sizing or commitment decisions',
                ],
                correctIndex: 1,
                explanation: 'With fewer big blinds remaining relative to the pot, one-pair value hands gain leverage and reach all-in comfortably across two or three streets.',
            },
            {
                id: '3bet-q5',
                question: 'When facing a 3-bet in position with 100 big blinds, why are suited broadways generally stronger calls than offsuit broadways like King-Jack offsuit?',
                options: [
                    'Offsuit broadways cannot make straights in 3-bet pots',
                    'Suited cards reduce postflop rake automatically',
                    'Suited broadways realize more equity via flush draws and avoid dominated reverse-implied-odds spots',
                    'Suited broadways receive an automatic tie-breaker bonus at showdown',
                ],
                correctIndex: 2,
                explanation: 'Suitedness adds roughly 2.5 to 3% raw equity plus stronger backdoor playability, helping hands continue profitably against multi-street aggression.',
            },
        ],
    },
    'short-stack-push-fold': {
        slug: 'short-stack-push-fold',
        title: 'Short-Stack Push Fold Quiz',
        heading: 'Short-Stack Push Fold Quiz',
        eyebrow: 'Tournament Endgame Preview',
        description: 'Sharpen Your 10 To 15 Big Blind Push-Fold Strategy, Big Blind Ante Math, And Re-Shove Selection With Five Verified Poker Tournament Questions.',
        educationalLevel: 'Intermediate',
        relatedTrainingHref: '/tools/push-fold-calculator',
        questions: [
            {
                id: 'pf-q1',
                question: 'How does the introduction of a Big Blind Ante affect optimal short-stack shoving ranges at 12 big blinds?',
                options: [
                    'It tightens shoving ranges because blinds become smaller relative to stacks',
                    'It eliminates the value of fold equity from late position',
                    'It only affects players with more than 60 big blinds',
                    'It widens shoving ranges because more dead money sits in the pot before the flop',
                ],
                correctIndex: 3,
                explanation: 'More dead chips in the middle increase the immediate reward of stealing the pot uncontested, making wider shoves profitable.',
            },
            {
                id: 'pf-q2',
                question: 'Why do high-card hands like King-Ten offsuit often outperform small suited connectors like Six-Five suited when open-shoving 10 big blinds?',
                options: [
                    'High-card offsuit hands have more flush combinations than suited connectors',
                    'High cards carry blockers against calling ranges and dominate weaker Ace-x and King-x calls',
                    'Suited connectors cannot win all-in pots preflop',
                    'Small pairs and connectors always fold to a 10 big blind shove',
                ],
                correctIndex: 1,
                explanation: 'At 10bb, blockers to villain calling hands (like AK/KQ/KT) and high-card showdown strength outweigh the implied odds of suited connectors.',
            },
            {
                id: 'pf-q3',
                question: 'What makes a 15 to 22 big blind stack an effective re-shove (3-bet all-in) stack against a late-position opener?',
                options: [
                    'It prevents the blinds from ever waking up with a premium hand',
                    'It guarantees postflop position on the flop and turn',
                    'It applies maximum fold equity while punishing wide opens before the opener gets odds to call light',
                    'It forces the opener to fold Pocket Aces every time',
                ],
                correctIndex: 2,
                explanation: 'Around 15 to 22bb, an opener raising to 2bb must fold a large fraction of their wide late-position range, creating profitable risk-reward re-shoves.',
            },
            {
                id: 'pf-q4',
                question: 'When you are in the Big Blind with 8 big blinds facing a Button all-in shove in a chip-EV spot, why do you call wider than you would from the Small Blind?',
                options: [
                    'You already have 1 big blind invested, close the action, and face zero remaining players behind you',
                    'The Big Blind is allowed to see the flop before committing chips',
                    'Button shoving ranges are tighter than Under The Gun shoving ranges',
                    'Small Blind stacks cannot win ante chips',
                ],
                correctIndex: 0,
                explanation: 'Closing the action with a dead big blind already posted lowers the exact equity threshold required to make a profitable call.',
            },
            {
                id: 'pf-q5',
                question: 'At 6 big blinds folded to you on the Button, why is open-shoving strongly preferred over min-raising with most playable hands?',
                options: [
                    'Min-raising is prohibited below 10 big blinds under TDA rules',
                    'Open-shoving doubles the size of the Big Blind Ante',
                    'Min-raising cannot win the pot preflop',
                    'Shoving denies the Big Blind free equity realization and maximizes fold equity cleanly',
                ],
                correctIndex: 3,
                explanation: 'At 6bb, min-raising leaves almost zero fold equity on flops while giving the Big Blind a bargain price to see a flop and realize equity.',
            },
        ],
    },
    'plo-omaha-basics': {
        slug: 'plo-omaha-basics',
        title: 'PLO Omaha Fundamentals Quiz',
        heading: 'PLO Omaha Fundamentals Quiz',
        eyebrow: 'Pot-Limit Omaha Preview',
        description: 'Check Your Pot-Limit Omaha Rules, Exact Two-Card Hand Construction, Pot-Bet Calculation, And Nut-Draw Principles In Five Interactive Questions.',
        educationalLevel: 'Beginner',
        relatedTrainingHref: '/tools/plo-bet-calculator',
        questions: [
            {
                id: 'plo-q1',
                question: 'In standard four-card Pot-Limit Omaha, how many hole cards MUST every player use to form their final five-card poker hand?',
                options: [
                    'Exactly two hole cards and exactly three community cards',
                    'Any combination of zero to four hole cards',
                    'At least one hole card and up to four community cards',
                    'Three hole cards and two community cards whenever a flush is possible',
                ],
                correctIndex: 0,
                explanation: 'In Omaha, you must use strictly two of your four hole cards together with strictly three of the five board cards with no exceptions.',
            },
            {
                id: 'plo-q2',
                question: 'In Pot-Limit Omaha, there is $100 in the pot and your opponent bets $50. What is the maximum legal pot-sized raise total?',
                options: [
                    '$300 total',
                    '$200 total',
                    '$250 total ($200 raise on top of the $50 call)',
                    '$150 total',
                ],
                correctIndex: 2,
                explanation: 'After calling $50, the pot becomes $200 ($100 + $50 + $50). Adding a $200 raise makes the maximum pot raise $250 total (formula: 3x bet + pot).',
            },
            {
                id: 'plo-q3',
                question: 'Why are non-nut flush draws much more dangerous to stack off with in Pot-Limit Omaha than in Texas Holdem?',
                options: [
                    'Four-card hands cannot make Ace-high flushes',
                    'With four hole cards per player, opponents hold higher flush draws far more frequently',
                    'Flushes lose to straights in Pot-Limit Omaha',
                    'Non-nut flushes only play half the pot at showdown',
                ],
                correctIndex: 1,
                explanation: 'Four hole cards dramatically increase the probability that another player holds the Ace-high or King-high flush, creating severe reverse implied odds for small flushes.',
            },
            {
                id: 'plo-q4',
                question: 'What is a "wrap" straight draw in Pot-Limit Omaha?',
                options: [
                    'Any two-card gutshot straight draw with a backdoor flush',
                    'A pair of Aces paired with two unconnected low cards',
                    'A bet equal to exactly half the current pot',
                    'A drawing combination using three or four connected hole cards around two board cards for 13 to 20 straight outs',
                ],
                correctIndex: 3,
                explanation: 'Wraps combine three or four hole cards with two board cards to create massive multi-way straight draws with up to 20 outs.',
            },
            {
                id: 'plo-q5',
                question: 'Why are double-suited connected hands (like JT98 double-suited) prized in Pot-Limit Omaha?',
                options: [
                    'All four cards work together to flop nut straights, strong wraps, and multiple flush draws',
                    'Double-suited hands automatically beat Pocket Aces preflop every time',
                    'They guarantee a full house by the turn more than half the time',
                    'They allow a player to use three hole cards on a monotone flop',
                ],
                correctIndex: 0,
                explanation: 'In PLO, synergy across all four hole cards drives high equity realization and smooth nutted runouts across flops, turns, and rivers.',
            },
        ],
    },
    'cash-game-bankroll-math': {
        slug: 'cash-game-bankroll-math',
        title: 'Cash Game Bankroll Math Quiz',
        heading: 'Cash Game Bankroll Math Quiz',
        eyebrow: 'Bankroll & Variance Preview',
        description: 'Verify Your Cash Game Bankroll Management, Winrate Standard Deviation, Risk Of Ruin, And Rake Impact Knowledge In Five Verified Questions.',
        educationalLevel: 'Intermediate',
        relatedTrainingHref: '/tools/bankroll-calculator',
        questions: [
            {
                id: 'br-q1',
                question: 'All else equal, how does a higher standard deviation (more variance) affect the bankroll size needed to maintain a low risk of ruin?',
                options: [
                    'Variance disappears completely after playing 1,000 hands',
                    'You need a larger bankroll in buy-ins to withstand deeper downswings safely',
                    'You need a smaller bankroll because big upswings arrive sooner',
                    'Standard deviation has zero effect on risk of ruin if your winrate is positive',
                ],
                correctIndex: 1,
                explanation: 'Risk of ruin scales directly with variance squared relative to winrate; higher-variance games like PLO require significantly deeper bankrolls than low-variance games.',
            },
            {
                id: 'br-q2',
                question: 'Why does high percentage rake disproportionately punish low-stakes cash games compared to higher stakes with the same dollar cap?',
                options: [
                    'Low-stakes players pay rake even when folding preflop before the flop',
                    'High-stakes cash games never charge any rake or time collection',
                    'Rake only affects tournament prize pools and not cash winrates',
                    'The rake cap represents a much larger number of big blinds removed from every contested pot',
                ],
                correctIndex: 3,
                explanation: 'A $6 cap is 3 big blinds at $1/$2 versus only 0.6 big blinds at $5/$10, taking a much steeper bite out of bb/100 winrates at smaller stakes.',
            },
            {
                id: 'br-q3',
                question: 'Why is a 10,000-hand sample in No-Limit Holdem cash games generally too small to prove a player true long-term winrate?',
                options: [
                    'Normal poker variance over 10,000 hands easily spans plus or minus 10 to 15 bb/100 around true EV',
                    'Online and live software resets winrate statistics every 10,000 hands',
                    'True winrate can be determined accurately in 500 hands',
                    'Position advantages only appear after 100,000 hands',
                ],
                correctIndex: 0,
                explanation: 'With typical No-Limit Holdem standard deviations of 75 to 100 bb/100, a 10k-hand sample carries huge statistical noise; meaningful confidence takes 50k to 100k+ hands.',
            },
            {
                id: 'br-q4',
                question: 'What is the main advantage of a structured stop-loss and shot-taking plan when moving up a stake?',
                options: [
                    'It guarantees positive profit on your very first session at the new limit',
                    'It eliminates variance while playing deeper stacks',
                    'It protects your core bankroll from tilt and lets you step down cleanly before a downswing causes ruin',
                    'It changes the mathematical odds of hitting flush draws at the higher stake',
                ],
                correctIndex: 2,
                explanation: 'Pre-defining a 3 to 5 buy-in shot budget keeps bankroll risk bounded while giving winning players disciplined upward mobility.',
            },
            {
                id: 'br-q5',
                question: 'In live cash poker, what does the "no flop, no drop" policy mean?',
                options: [
                    'All-in pots preflop are split automatically without a board',
                    'The house takes zero rake when a hand ends preflop before community cards are dealt',
                    'Players cannot raise preflop without seeing a flop',
                    'The dealer skips burning a card if everyone limps',
                ],
                correctIndex: 1,
                explanation: 'No flop, no drop rewards aggressive preflop 3-betting and stealing because winning pots uncontested preflop pays zero rake.',
            },
        ],
    },
    'final-table-icm-pressure': {
        slug: 'final-table-icm-pressure',
        title: 'Final Table ICM Strategy Quiz',
        heading: 'Final Table ICM Strategy Quiz',
        eyebrow: 'Final Table Preview',
        description: 'Master Final Table Pay Jumps, Chip-Leader Leverage, Ladder Patience, And Heads-Up Transition Math With Five Verified Poker Quiz Questions.',
        educationalLevel: 'Advanced',
        relatedTrainingHref: '/tools/icm-calculator',
        questions: [
            {
                id: 'ft-q1',
                question: 'With 6 players left at a top-heavy final table, why can the chip leader apply extreme pressure specifically against the second- and third-largest stacks?',
                options: [
                    'Short stacks have higher chip-EV than the chip leader',
                    'Second place and sixth place always pay the exact same amount',
                    'Those medium-big stacks suffer the sharpest ICM equity drop if they bust before short stacks ladder out',
                    'Medium stacks are legally barred from 3-betting the chip leader',
                ],
                correctIndex: 2,
                explanation: 'Second-in-chips has enormous guaranteed payout equity locked up as long as short stacks bust first, forcing tighter calling ranges against the covering leader.',
            },
            {
                id: 'ft-q2',
                question: 'When a final table reaches heads-up play (2 players remaining), how does ICM pressure behave?',
                options: [
                    'ICM distortion vanishes because only first and second place remain, making chip EV identical to dollar EV',
                    'ICM bubble factor reaches its absolute maximum during heads-up',
                    'The shorter stack must fold 90% of buttons to ladder up',
                    'Winning chips is still worth less than losing chips heads-up',
                ],
                correctIndex: 0,
                explanation: 'Once heads-up, every player is already guaranteed second-place money and both are contesting solely the difference between 1st and 2nd, which is pure chip EV.',
            },
            {
                id: 'ft-q3',
                question: 'If two micro stacks sit at 3 big blinds on a final table and you hold 25 big blinds in the Cutoff, how should your open-calling range against a 40bb Hijack shove adjust?',
                options: [
                    'Widen your calling range to gamble immediately for the chip lead',
                    'Call identically to a 100bb cash game spot',
                    'Never fold any pocket pair regardless of pay-jump size',
                    'Tighten substantially compared to chip EV because laddering past two 3bb stacks carries huge dollar equity',
                ],
                correctIndex: 3,
                explanation: 'Busting before two 3bb stacks throws away nearly guaranteed pay jumps, pushing required calling equity far above chip-EV pot odds.',
            },
            {
                id: 'ft-q4',
                question: 'In a Progressive Knockout (PKO) final table, how does covering an opponent large bounty affect your calling threshold?',
                options: [
                    'Bounties are removed once the final table begins',
                    'The immediate cash value of winning their bounty lowers the raw equity required to call all-in',
                    'Bounties always increase your bubble factor and make you fold tighter',
                    'Bounties only count if you win first place overall',
                ],
                correctIndex: 1,
                explanation: 'Covering a large bounty adds direct equity into the pot for the covering caller, offsetting part of standard ICM risk aversion.',
            },
            {
                id: 'ft-q5',
                question: 'Why is an ICM chop often favored by short and medium stacks over a pure chip-chop deal at a final table?',
                options: [
                    'ICM ignores existing payout structures completely',
                    'ICM deals always pay every remaining player an identical flat amount',
                    'ICM accounts for diminishing chip value and awards short stacks a fairer share of guaranteed pay-jump equity',
                    'A chip chop gives the entire prize pool exclusively to the shortest stack',
                ],
                correctIndex: 2,
                explanation: 'Pure chip chops linearly over-reward the chip leader, whereas ICM accurately prices each stack survival equity across remaining payout rungs.',
            },
        ],
    },
    'river-bluff-catching': {
        slug: 'river-bluff-catching',
        title: 'River Bluff Catching Quiz',
        heading: 'River Bluff Catching Quiz',
        eyebrow: 'River GTO Strategy Preview',
        description: 'Sharpen Your River Bluff Catching Decisions With Minimum Defense Frequency, Blocker Selection, Overbet Polarity, And Value Threshold Math In Five Verified Questions.',
        educationalLevel: 'Advanced',
        relatedTrainingHref: '/hub/training/spot-lab',
        questions: [
            {
                id: 'rbc-q1',
                question: 'Against a pot-sized river bet, what raw equity (win frequency) does a pure bluff catcher need to break even on a call?',
                options: [
                    '50.0% (1 to 1 pot odds)',
                    '25.0% (1 to 3 pot odds)',
                    '40.0% (2 to 3 pot odds)',
                    '33.3% (1 to 2 pot odds)',
                ],
                correctIndex: 3,
                explanation: 'Calling 1 pot into a final pot of 3 pots requires winning 1 divided by 3, or exactly 33.3% of the time, to break even.',
            },
            {
                id: 'rbc-q2',
                question: 'Why is holding the Ace of the missed flush suit often a poor bluff catcher on a brick river after a polarized triple barrel?',
                options: [
                    'Missed flush draws never fire a third barrel on blank rivers',
                    'It blocks the opponent most natural missed flush-draw bluffs while unblocking their value hands',
                    'An Ace high card always loses to bottom pair on river runouts',
                    'Suited Aces cannot be used to call overbets in GTO play',
                ],
                correctIndex: 1,
                explanation: 'Good river bluff catchers unblock the villain missed draws (bluffs) and block their thin value combos; holding the Ace of a missed flush does the opposite.',
            },
            {
                id: 'rbc-q3',
                question: 'If a river bettor uses a polarized 2x pot overbet, what theoretical bluff-to-value ratio makes the defender indifferent with pure bluff catchers?',
                options: [
                    '25% bluffs and 75% value (1 bluff for every 3 value combos)',
                    '10% bluffs and 90% value (1 bluff for every 9 value combos)',
                    '40% bluffs and 60% value (2 bluffs for every 3 value combos)',
                    '50% bluffs and 50% value (1 bluff for every 1 value combo)',
                ],
                correctIndex: 2,
                explanation: 'Optimal bluff frequency equals bet divided by (pot plus 2 times bet): 2 divided by (1 plus 4) equals 40% bluffs and 60% value.',
            },
            {
                id: 'rbc-q4',
                question: 'When a live low-stakes player check-raises all-in on a paired river where few natural draws exist, how should an exploitative defender adjust versus pure GTO MDF?',
                options: [
                    'Over-fold marginal bluff catchers because the population chronically under-bluffs river check-raises',
                    'Call down wider than MDF to punish their small bet size',
                    'Never fold top pair regardless of board texture or player pool tendencies',
                    'Raise back with middle pair to balance your checking range',
                ],
                correctIndex: 0,
                explanation: 'Minimum defense frequency only prevents exploitation by a balanced opponent; when a pool severely under-bluffs a river line, folding all pure bluff catchers prints EV.',
            },
            {
                id: 'rbc-q5',
                question: 'Which river card property makes a pair the best candidate to call down against a triple barrel on a four-to-a-straight board?',
                options: [
                    'Holding two cards that both match the missed flush suit on the flop',
                    'Having the lowest possible kicker so you lose less when beat',
                    'Always calling with pocket pairs below the board regardless of blockers',
                    'Blocking the nut straight cards while unblocking busted flush draws',
                ],
                correctIndex: 3,
                explanation: 'Removing opponent straight combos directly reduces their value density while leaving their busted draws intact in their betting range.',
            },
        ],
    },
    'turn-barrel-and-pot-control': {
        slug: 'turn-barrel-and-pot-control',
        title: 'Turn Barrel And Pot Control Quiz',
        heading: 'Turn Barrel And Pot Control Quiz',
        eyebrow: 'Turn Strategy Preview',
        description: 'Master Turn Continuation Betting, Overbet Polarity, Equity Shifting Runouts, And Medium-Strength Pot Control With Five Verified Strategy Questions.',
        educationalLevel: 'Intermediate',
        relatedTrainingHref: '/hub/training/spot-lab',
        questions: [
            {
                id: 'tb-q1',
                question: 'After c-betting a dry King-high flop as the in-position preflop raiser, which turn card most strongly favors an aggressive polar turn overbet?',
                options: [
                    'A brick low card that preserves the preflop raiser nut and overpair advantage',
                    'A card that completes both the front-door flush and open-ended straight draws simultaneously',
                    'A card that pairs the lowest board card and improves the big blind calling range most',
                    'Any Ace when the preflop raiser folded all Aces preflop',
                ],
                correctIndex: 0,
                explanation: 'Brick turns keep the in-position aggressor nut advantage intact while capping the out-of-position caller, unlocking high-EV polar turn overbets.',
            },
            {
                id: 'tb-q2',
                question: 'When holding a medium-strength hand like top pair weak kicker on a wet turn in position, why is checking back often higher EV than firing a second barrel?',
                options: [
                    'Top pair weak kicker can never win three streets against any opponent',
                    'Checking back prevents the opponent from ever betting the river',
                    'It controls pot size, protects against check-raises that force you off equity, and induces river bluffs',
                    'Checking the turn guarantees you automatically win the pot at showdown',
                ],
                correctIndex: 2,
                explanation: 'Checking back medium-strength hands keeps the opponent weaker range in, avoids bloating the pot against stronger top pairs, and protects your turn check-back range.',
            },
            {
                id: 'tb-q3',
                question: 'What happens to the out-of-position big blind turn leading (donk betting) frequency when the turn card dramatically shifts range equity toward the caller?',
                options: [
                    'The preflop raiser always retains 100% range advantage regardless of the turn card',
                    'The big blind gains legitimate solver-approved turn leads because their range now holds more two pairs, straights, or flushes',
                    'The big blind must still check 100% of hands on every possible turn card',
                    'Turn leading is only allowed in Limit Holdem and never in No-Limit Holdem',
                ],
                correctIndex: 1,
                explanation: 'When a middle-connected or board-pairing turn hits the big blind flop calling range heavily, solvers introduce high-frequency turn probes to deny free cards and build the pot.',
            },
            {
                id: 'tb-q4',
                question: 'Why do high-equity combo draws (flush draw plus straight draw) make ideal turn semi-bluff barrels?',
                options: [
                    'They force the opponent to fold pocket Aces 100% of the time',
                    'Draws cannot improve on the river if you check the turn',
                    'Combo draws win at showdown unimproved against top pair',
                    'They combine immediate fold equity with roughly 25% to 35% river equity even when called',
                ],
                correctIndex: 3,
                explanation: 'Semi-bluffing strong draws profits both when the opponent folds right now and when you spike one of 12 to 15 clean outs on the river.',
            },
            {
                id: 'tb-q5',
                question: 'Why is a small 33% pot turn bet generally less common in GTO play than a 33% pot flop c-bet?',
                options: [
                    'Ranges are narrower and more defined on the turn, so betting ranges become more polarized and favor larger sizes',
                    'Casino rules prohibit betting less than half pot on fourth street',
                    'Players have fewer chips left so pot odds disappear completely on the turn',
                    'Turn cards never change hand equities after the flop',
                ],
                correctIndex: 0,
                explanation: 'By the turn, the weakest air has folded on the flop; extracting value from condensed calling ranges and pressuring equity requires larger, more polarized sizing.',
            },
        ],
    },
    'multiway-pots-and-equity': {
        slug: 'multiway-pots-and-equity',
        title: 'Multiway Pots And Equity Quiz',
        heading: 'Multiway Pots And Equity Quiz',
        eyebrow: 'Multiway Strategy Preview',
        description: 'Learn How Three-Way And Four-Way Pots Transform C-Bet Frequencies, Minimum Defense Burden, Nutted Draw Value, And Implied Odds In Five Verified Questions.',
        educationalLevel: 'Intermediate',
        relatedTrainingHref: '/hub/training/multiway-preflop',
        questions: [
            {
                id: 'mw-q1',
                question: 'Compared to a heads-up pot on the same flop texture, how should the preflop aggressor adjust flop c-bet frequency in a 4-way multiway pot?',
                options: [
                    'Bet the exact same frequency as heads-up because pot odds are identical',
                    'C-bet far less often and mostly with strong value hands and nutted draws, checking much more of your range',
                    'Range c-bet 100% of hands for 33% pot because the pot is larger',
                    'Bluff more frequently with pure air since three players will fold together',
                ],
                correctIndex: 1,
                explanation: 'With three opponents seeing the flop, someone connects far more often, shrinking fold equity and forcing the aggressor to play tighter and more linear.',
            },
            {
                id: 'mw-q2',
                question: 'In a 3-way pot, how is the defensive burden against a flop bet shared between the two defenders?',
                options: [
                    'Each defender must individually satisfy full heads-up MDF to stay unexploitable',
                    'Only the big blind is responsible for defending in multiway pots',
                    'Neither player should ever fold any pair in a multiway pot',
                    'It is split across both defenders, so each individual player defends significantly tighter than heads-up MDF',
                ],
                correctIndex: 3,
                explanation: 'Because two players act behind or alongside each other, defending tighter individually still stops the bettor from profiting with any two cards.',
            },
            {
                id: 'mw-q3',
                question: 'Which hand class loses the most relative value when a pot goes 4-way instead of heads-up?',
                options: [
                    'Offsuit big-card hands like KJo or ATo that make vulnerable single top pairs with poor nut potential',
                    'Suited Aces like A5s that can make the nut flush',
                    'Small pocket pairs that can flop disguised sets and win massive stacks',
                    'Suited connectors that can flop nut straights and combo draws',
                ],
                correctIndex: 0,
                explanation: 'One-pair offsuit broadways suffer reverse implied odds multiway, whereas hands capable of making sets, nut flushes, and nut straights thrive.',
            },
            {
                id: 'mw-q4',
                question: 'Why is chasing a low non-nut flush draw (like 6-high flush draw) significantly more dangerous in a 4-way pot than heads-up?',
                options: [
                    'You receive worse pot odds when more players put money in',
                    'Suited cards have lower mathematical probability of hitting a flush multiway',
                    'Higher reverse implied odds because another player is much more likely to hold a higher flush draw',
                    'Low flushes lose to two pair in multiway pots',
                ],
                correctIndex: 2,
                explanation: 'Even when you hit your 6-high flush, losing a big pot to a K-high or A-high flush occurs much more frequently against three opponents than against one.',
            },
            {
                id: 'mw-q5',
                question: 'When you flop top set on a coordinated two-tone board in a 4-way pot, what is typically the primary strategic goal?',
                options: [
                    'Fold if a flush card lands on the turn regardless of price',
                    'Bet for strong value and protection right away rather than slow-playing into free draw cards',
                    'Always check to trap because three players will surely bluff into you',
                    'Min-bet 1 big blind to keep all three draws cheaply in the pot',
                ],
                correctIndex: 1,
                explanation: 'Multiway opponents hold many draws and single pairs willing to pay now; fast-playing builds the pot while charging equity before action-killing turn cards arrive.',
            },
        ],
    },
    'live-poker-tells-and-table-selection': {
        slug: 'live-poker-tells-and-table-selection',
        title: 'Live Tells And Table Selection Quiz',
        heading: 'Live Tells And Table Selection Quiz',
        eyebrow: 'Live Cash Edge Preview',
        description: 'Build Real Live Poker Room Edge With Table Selection, Seat Positioning, Reliable Physical Tells, And Speech-Play Discipline Across Five Verified Questions.',
        educationalLevel: 'Beginner',
        relatedTrainingHref: '/hub/training/academy',
        questions: [
            {
                id: 'lt-q1',
                question: 'In a live No-Limit cash game, where is the single highest-EV seat relative to a loose, aggressive recreational player with a deep stack?',
                options: [
                    'Directly across the table so you can watch their chips better',
                    'Seat position relative to specific players has no impact on cash winrate',
                    'Directly to their immediate left so you act in position after them on every postflop street',
                    'Directly to their immediate right so you act before them every hand',
                ],
                correctIndex: 2,
                explanation: 'Sitting directly on the left of a loose-aggressive deep stack gives you position over their wide range on nearly every hand, maximizing isolation and value extraction.',
            },
            {
                id: 'lt-q2',
                question: 'When an inexperienced live player suddenly glances down at their own chip stack immediately after the flop lands, what does that classic tell usually indicate?',
                options: [
                    'Genuine hand strength and preparation to bet or call because they connected with the board',
                    'A complete miss and an imminent pure bluff',
                    'They are about to fold out of turn',
                    'They forgot how many big blinds the game plays',
                ],
                correctIndex: 0,
                explanation: 'An involuntary quick glance at chips right after seeing the flop is a classic subconscious readiness cue indicating interest in building the pot.',
            },
            {
                id: 'lt-q3',
                question: 'What is the most reliable principle behind Mike Caro classic "strong means weak, weak means strong" live poker tell framework?',
                options: [
                    'Every player who shakes while betting is always bluffing',
                    'Physical tells are 100% infallible and should override math and ranges',
                    'Talking at the table is forbidden in all live cash games',
                    'Players consciously acting exaggeratedly relaxed, uninterested, or theatrical often want the opposite reaction from you',
                ],
                correctIndex: 3,
                explanation: 'Actors trying to look casual or weak often hold monsters hoping for a call, whereas tense, overly aggressive posturing can mask vulnerability; always weigh tells alongside ranges.',
            },
            {
                id: 'lt-q4',
                question: 'Why is table selection considered one of the largest winrate levers in live cash poker?',
                options: [
                    'All live $1/$3 tables have identical player pools and winrates',
                    'Winrate depends on the skill gap between you and your specific table, not just your absolute skill level',
                    'Tough tables pay higher rakeback automatically in every poker room',
                    'Asking for a table change is prohibited in live poker rooms',
                ],
                correctIndex: 1,
                explanation: 'Even a strong player makes far more bb/100 at a loose, passive table with deep stacks than grinding against seven tight regulars for the exact same rake.',
            },
            {
                id: 'lt-q5',
                question: 'When a recreational opponent makes an unusually fast, snap check-back on a draw-heavy flop, what does that timing tell most often represent?',
                options: [
                    'Guaranteed pocket Aces every single time',
                    'Timing tells provide zero information in live or online poker',
                    'A capped medium-strength hand or weak draw that did not require complex sizing thought',
                    'Always a slow-played top set planning a river overbet',
                ],
                correctIndex: 2,
                explanation: 'Instant checks usually come from auto-pilot medium/weak hands that did not contemplate betting, whereas monsters or big draws typically pause to weigh sizing.',
            },
        ],
    },
    'rake-winrate-and-bb100-math': {
        slug: 'rake-winrate-and-bb100-math',
        title: 'Rake And Winrate Math Quiz',
        heading: 'Rake And Winrate Math Quiz',
        eyebrow: 'Poker Economics Preview',
        description: 'Calculate Exact Hourly Winrates, Rake Drag In BB Per 100, Preflop Sizing Adjustments Under High Rake, And Straddle Dynamics In Five Verified Questions.',
        educationalLevel: 'Intermediate',
        relatedTrainingHref: '/hub/training/custom-rake',
        questions: [
            {
                id: 'rw-q1',
                question: 'If you play 30 hands per hour in a live $2/$5 No-Limit Holdem game and average $45/hour profit, what is your approximate winrate in bb/100?',
                options: [
                    '9 bb/100 (equal to big blinds per hour)',
                    '45 bb/100 (equal to dollars per hour)',
                    '15 bb/100 (half of hands per hour)',
                    '30 bb/100 (9 big blinds per hour across 30 hands)',
                ],
                correctIndex: 3,
                explanation: '$45/hour at $5 BB equals 9 BB/hour; scaling 30 hands up to 100 hands multiplies 9 by (100/30) to yield 30 bb/100.',
            },
            {
                id: 'rw-q2',
                question: 'How should your preflop flat-calling range in the Cutoff or Button change in a high-rake game (such as 10% up to $7 plus $2 promo drop) versus a low-rake game?',
                options: [
                    'Play the exact same solver ranges built for zero-rake tournaments',
                    'Flat-call much tighter and adopt a more 3-bet-or-fold strategy to win pots preflop under no flop, no drop',
                    'Flat-call wider with speculative suited trash to see more cheap flops',
                    'Never 3-bet preflop so the pot stays small on the flop',
                ],
                correctIndex: 1,
                explanation: 'High flop rake severely punishes marginal cold-calls that realize thin EV postflop; 3-betting aggressively captures un-raked preflop pots and denies equity.',
            },
            {
                id: 'rw-q3',
                question: 'Why does a mandatory or frequent UTG straddle effectively cut stack depth in half for the table?',
                options: [
                    'Straddles double the rake cap automatically in every casino',
                    'Straddles only affect the small blind and leave deep stacks unchanged',
                    'Doubling the live big blind halves everyone stack-to-blind ratio and accelerates all-in commitment thresholds',
                    'The dealer removes half the chips from each player stack during straddled pots',
                ],
                correctIndex: 2,
                explanation: 'A $1,000 stack is 200bb at $2/$5, but drops to 100bb when a $10 straddle is on, shifting preflop 3-bet and commitment math immediately.',
            },
            {
                id: 'rw-q4',
                question: 'In a time-raked live cash game (for example $7 per half-hour per seat) versus a pot-raked game, how does optimal preflop play shift?',
                options: [
                    'Marginal flat-calls and limped pots become more playable because seeing a flop incurs zero incremental pot rake',
                    'You must fold twice as many hands preflop to save on time collection',
                    'Time rake takes 10% out of every pot over $100',
                    'Time-raked games eliminate variance completely',
                ],
                correctIndex: 0,
                explanation: 'Time collection is a fixed sunk cost per hour regardless of pots played, removing the flop-drop tax on marginal speculative calls.',
            },
            {
                id: 'rw-q5',
                question: 'If a $1/$2 cash game takes an average of $6 per flopped pot across 25 flopped hands per hour at a 9-handed table, roughly how much total money leaves the table every hour?',
                options: [
                    '$25 per hour ($2.78 per seat per hour)',
                    '$54 per hour ($6 per seat per hour)',
                    '$6 per hour across the entire table',
                    '$150 per hour ($16.67 per seat per hour on average)',
                ],
                correctIndex: 3,
                explanation: '25 pots multiplied by $6 equals $150/hour removed from the table; beating heavy low-stakes rake requires strong game selection and disciplined preflop aggression.',
            },
        ],
    },
    'pko-bounty-and-satellite-strategy': {
        slug: 'pko-bounty-and-satellite-strategy',
        title: 'PKO Bounty And Satellite Quiz',
        heading: 'PKO Bounty And Satellite Quiz',
        eyebrow: 'Special MTT Formats Preview',
        description: 'Decode Progressive Knockout Bounty Conversions, Covering Stack Leverage, And Winner-Take-Equal Satellite Bubble Folds In Five Verified Tournament Questions.',
        educationalLevel: 'Advanced',
        relatedTrainingHref: '/hub/training/tournament-prep',
        questions: [
            {
                id: 'pko-q1',
                question: 'In a standard 50/50 Progressive Knockout (PKO) tournament where half the buy-in goes to bounties, roughly how many starting chips is a starting bounty worth at the start of the event?',
                options: [
                    'About 25% to 33% of a starting stack in chip-equivalent value',
                    'Exactly 100% of a starting stack in cash value',
                    'Zero chips until the final table begins',
                    'Three full starting stacks on level one',
                ],
                correctIndex: 0,
                explanation: 'Winning a starting bounty pays half immediately in cash (25% of a buy-in) and puts half on your own head (worth a fraction of face value), making a starting bounty roughly 25% to 33% of a starting stack.',
            },
            {
                id: 'pko-q2',
                question: 'In a flat-payout satellite tournament where the top 10 finishers all win the exact same $1,000 seat, what is the extreme ICM rule when 11 players remain and you hold a comfortable 3rd-place stack?',
                options: [
                    'Shove every hand to try to finish in 1st place for a bonus prize',
                    'Call identically to a regular MTT because 11th place pays almost as much as 10th',
                    'Fold even premium hands like Pocket Aces against the chip leader all-in if folding virtually locks up a seat',
                    'Always snap-call Pocket Aces because Aces are an 80% favorite in chip EV',
                ],
                correctIndex: 2,
                explanation: 'In a flat satellite, 1st place and 10th place win the exact same seat; risking a near-certain 99% seat lock for an 80% favorite or 82% edge destroys real tournament dollar equity.',
            },
            {
                id: 'pko-q3',
                question: 'When a short stack with a huge accumulated bounty shoves all-in during a PKO tournament and you cover them, how should your calling range adjust?',
                options: [
                    'Wait until the short stack busts to someone else before calling wide',
                    'Widen dramatically because the direct cash bounty adds extra effective chips into the pot for you',
                    'Tighten up to avoid putting their bounty on your own head',
                    'Call only with hands that would be profitable without the bounty',
                ],
                correctIndex: 1,
                explanation: 'Adding the bounty chip equivalent into the pot drastically lowers the equity threshold required for a covering stack to call profitably.',
            },
            {
                id: 'pko-q4',
                question: 'In a PKO tournament, why must you play MORE cautiously against stacks that cover YOU when you have accumulated a large bounty on your own head?',
                options: [
                    'You lose your bounty automatically if you fold to a 3-bet',
                    'Large bounties prevent you from winning the main prize pool',
                    'Covering players cannot win bounties after late registration closes',
                    'Covering stacks have massive financial incentive to call your bluffs light and isolate you aggressively',
                ],
                correctIndex: 3,
                explanation: 'A large head bounty shrinks your fold equity against covering players because they get juicy pot odds to call off wide for your cash bounty.',
            },
            {
                id: 'pko-q5',
                question: 'What is the main strategic error players make near a satellite bubble when they hold a locked-up medium-big stack?',
                options: [
                    'Clashing in unnecessary pots with covering stacks instead of letting desperate micro stacks blind out first',
                    'Folding weak offsuit hands from early position',
                    'Tracking the smallest stacks at other tables before calling all-in',
                    'Preserving chips so they never risk busting on the stone bubble',
                ],
                correctIndex: 0,
                explanation: 'Survival is everything on a satellite bubble; avoiding collisions with covering stacks while micro stacks face forced all-ins maximizes seat probability.',
            },
        ],
    },
});

export function getPublicQuizTopic(slug) {
    const key = String(slug || '').trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(PUBLIC_QUIZ_TOPICS, key)
        ? PUBLIC_QUIZ_TOPICS[key]
        : null;
}

export function listPublicQuizTopics() {
    return Object.values(PUBLIC_QUIZ_TOPICS);
}

export function formatQuizTopicMarkdown(topic) {
    if (!topic) return '';
    const lines = [
        `# ${topic.heading}`,
        '',
        `- **URL:** https://smarter.poker/hub/trivia/quiz/${topic.slug}`,
        `- **Level:** ${topic.educationalLevel || 'Intermediate'}`,
        `- **Format:** Free 5-Question Interactive Poker Quiz (Zero Sign-In Required)`,
        `- **Related Tool:** https://smarter.poker${topic.relatedTrainingHref || '/hub/trivia'}`,
        '',
        topic.description,
        '',
        '## Questions & Verified Explanations',
        '',
    ];
    for (let i = 0; i < (topic.questions || []).length; i += 1) {
        const q = topic.questions[i];
        lines.push(`### ${i + 1}. ${q.question}`);
        lines.push('');
        (q.options || []).forEach((opt, optIdx) => {
            const letter = String.fromCharCode(65 + optIdx);
            const marker = optIdx === q.correctIndex ? ' **(Correct)**' : '';
            lines.push(`- **${letter}.** ${opt}${marker}`);
        });
        lines.push('');
        lines.push(`> **Explanation:** ${q.explanation}`);
        lines.push('');
    }
    lines.push('---');
    lines.push('Play Free Daily Poker Trivia: https://smarter.poker/hub/trivia/daily?ref=trivia_seo_quiz');
    lines.push('Enter The 8 PM CT Nightly Trivia Tournament: https://smarter.poker/hub/trivia/tournaments?ref=trivia_seo_quiz');
    lines.push('Browse All Free Poker Quizzes: https://smarter.poker/hub/trivia/quiz');
    return `${lines.join('\n')}\n`;
}

export function formatQuizLibraryMarkdown(topics = listPublicQuizTopics()) {
    const lines = [
        '# Smarter.Poker Free Interactive Poker Quizzes Library',
        '',
        `- **URL:** https://smarter.poker/hub/trivia/quiz`,
        `- **Total Topics:** ${topics.length} Verified 5-Question Interactive Quizzes`,
        '',
        '## Quiz Topics',
        '',
    ];
    for (const topic of topics) {
        lines.push(`- **${topic.heading}** (${topic.educationalLevel || 'Intermediate'}) | https://smarter.poker/hub/trivia/quiz/${topic.slug}`);
        lines.push(`  - ${topic.description}`);
    }
    lines.push('');
    lines.push('## Play Live Poker Trivia');
    lines.push('- Free Daily Poker Trivia: https://smarter.poker/hub/trivia/daily?ref=trivia_seo_quiz');
    lines.push('- 8 PM CT Nightly Trivia Tournament: https://smarter.poker/hub/trivia/tournaments?ref=trivia_seo_quiz');
    lines.push('- 1v1 PvP Poker Trivia: https://smarter.poker/hub/trivia/pvp?ref=trivia_seo_quiz');
    return `${lines.join('\n')}\n`;
}
