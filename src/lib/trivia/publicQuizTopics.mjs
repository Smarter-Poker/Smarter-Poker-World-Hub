/**
 * Curated public SEO/AEO poker quiz topics for /hub/trivia/quiz/[topic].
 *
 * Every topic obeys:
 * - Raw title <= 44 chars (shipped with " | Smarter.Poker" <= 60 chars)
 * - Description >= 110 chars
 * - Zero em/en-dashes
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
                    'Each additional chip won is worth less in dollar equity than each chip lost',
                    'Every tournament chip holds a strictly linear 1-to-1 cash conversion value',
                    'Doubling a stack always doubles exact dollar equity regardless of payout jumps',
                    'Short stacks lose more dollar equity per chip than big stacks when busted',
                ],
                correctIndex: 0,
                explanation: 'Because you can never win more than first-place money, chips gained have diminishing marginal dollar value compared to the survival value of chips risked.',
            },
            {
                id: 'icm-q2',
                question: 'On the direct money bubble of a standard multi-table tournament, which stack profile generally faces the highest risk premium?',
                options: [
                    'A medium stack colliding with the table chip leader while micro stacks sit at 2 big blinds',
                    'The overwhelming chip leader raising into shorter stacks who cannot cover them',
                    'A player already guaranteed a top-three payout in a winner-take-all format',
                    'A short stack in the big blind facing an all-in when already committed for 90% of their stack',
                ],
                correctIndex: 0,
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
                    'You require significantly more equity than chip-EV pot odds alone suggest',
                    'You require less equity than chip-EV pot odds because blinds are escalating',
                    'Bubble factor only affects postflop continuation betting and never preflop calls',
                    'Bubble factor equals 1.0 whenever multiple short stacks remain on the final table',
                ],
                correctIndex: 0,
                explanation: 'Bubble factor measures the ratio of dollar equity lost on busting to dollar equity gained on doubling; values above 1.0 demand higher calling equity.',
            },
            {
                id: 'icm-q5',
                question: 'When a tournament pays only first place (winner-take-all), what is every player bubble factor?',
                options: [
                    'Exactly 1.0 because chip EV and dollar EV are identical',
                    'Greater than 2.0 on the final table bubble',
                    'Zero until heads-up play begins',
                    'Undefined whenever stacks are unequal',
                ],
                correctIndex: 0,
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
                    '50.0%',
                    '33.3%',
                    '66.7%',
                    '25.0%',
                ],
                correctIndex: 0,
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
                    'Fewer players remain to wake up with premium hands and the Button keeps postflop position',
                    'The Button always posts a smaller blind than Under The Gun',
                    'Suited connectors have mathematically higher raw equity from the Button',
                    'Players in the blinds are prohibited from three-betting a Button open',
                ],
                correctIndex: 0,
                explanation: 'With only the Small Blind and Big Blind left to act, the Button faces lower risk of running into strong holdings and acts last on every postflop street.',
            },
            {
                id: 'gto-q4',
                question: 'In Game Theory Optimal poker, what is the core purpose of mixing frequencies with certain borderline hands?',
                options: [
                    'Keeping ranges balanced across lines so an opponent cannot profitably exploit predictable patterns',
                    'Increasing table variance so weaker opponents fold more often',
                    'Guaranteeing positive profit on every single hand regardless of card runout',
                    'Replacing value bets with bluffs on paired boards',
                ],
                correctIndex: 0,
                explanation: 'Mixed strategies occur when two actions have identical EV at equilibrium, keeping each branch protected against counter-exploitation.',
            },
            {
                id: 'gto-q5',
                question: 'Why does the Big Blind defend wider against a Button min-raise than against a 3.5x raise?',
                options: [
                    'The Big Blind gets better direct pot odds to close the action while already having 1 big blind invested',
                    'A min-raise caps the Button range to medium pairs only',
                    'The Small Blind must match the Big Blind defense frequency automatically',
                    'Postflop rake is waived whenever the preflop raise is 2 big blinds',
                ],
                correctIndex: 0,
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
                    'It is ruled a call unless a raise was verbally declared beforehand',
                    'It is automatically ruled a full pot-sized raise',
                    'The player may choose after seeing the next player reaction',
                    'The chip is returned and the hand is declared dead',
                ],
                correctIndex: 0,
                explanation: 'The one-chip rule treats an unannounced single oversized chip facing a bet as a call only, preventing angle shoots.',
            },
            {
                id: 'rules-q2',
                question: 'When all betting is complete on the river and there was a bet and a call, who is normally required to show cards first?',
                options: [
                    'The last aggressor who made the final bet or raise on the river',
                    'The player sitting immediately to the right of the dealer button',
                    'Whichever player holds the smaller chip stack',
                    'The player who called the final river wager',
                ],
                correctIndex: 0,
                explanation: 'On the river, the last aggressor shows first. If the river checked through, showdown starts with the first active player left of the button.',
            },
            {
                id: 'rules-q3',
                question: 'What is a string bet in live casino poker?',
                options: [
                    'Moving chips into the pot in multiple forward motions without declaring a raise first',
                    'Betting the same sizing across flop, turn, and river streets',
                    'Placing a verbal bet before the dealer finishes burning a card',
                    'Raising with chips borrowed from another player stack',
                ],
                correctIndex: 0,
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
                    'Using all five community cards as your best five-card poker hand',
                    'Announcing your hole cards aloud before turning them face up',
                    'Betting on every street without checking',
                    'Splitting the pot automatically whenever the board contains a pair',
                ],
                correctIndex: 0,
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
                    'Doyle Brunson',
                    'Johnny Moss',
                    'Stu Ungar',
                    'Phil Hellmuth',
                ],
                correctIndex: 0,
                explanation: 'Doyle Brunson made a full house with 10-2 to close out both the 1976 and 1977 Main Events, giving the hand its famous nickname.',
            },
            {
                id: 'hist-q3',
                question: 'Who won the first World Series of Poker Main Event championship in 1970 by peer vote?',
                options: [
                    'Johnny Moss',
                    'Amarillo Slim',
                    'Benny Binion',
                    'Puggy Pearson',
                ],
                correctIndex: 0,
                explanation: 'In 1970 at Binion Horseshoe, the participating players voted Johnny Moss the inaugural WSOP champion before freezeout format began in 1971.',
            },
            {
                id: 'hist-q4',
                question: 'Which player won three WSOP Main Event freezeout championships across 1980, 1981, and 1997?',
                options: [
                    'Stu Ungar',
                    'Johnny Chan',
                    'Phil Ivey',
                    'Dan Harrington',
                ],
                correctIndex: 0,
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
