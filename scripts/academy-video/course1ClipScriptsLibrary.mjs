/**
 * COURSE 1 KICKOFF, LAB, LIVE-ROOM AND CARD CLIPS MOVED IN-HOUSE (2026-12-11)
 * ===========================================================================
 * The twenty-three library clips (phase kickoffs, lab quick-starts, live
 * cardroom guides, the graduation handoff and the friend duel) and the twelve
 * narrated card clips of lessons 1.1.1, 1.2.1 and 1.2.2 that were still
 * recordings with no generator in this repository. Same format and pipeline as
 * course1ClipScripts.mjs; see course1ClipScriptsLessons.mjs for the checks.
 *
 * A library clip's `header` is its published subtitle. The card clips keep
 * their published words; `lesson` is the lesson whose page each one opens on
 * (named by its topic, like every lesson outside the registry), so the
 * glossary law holds each to what that lesson has taught.
 *
 * Inventory: .agent/audits/2026-12-11-academy-clip-pipeline-inventory.md.
 * ===========================================================================
 */
import { sixSeats } from './course1ClipScriptsLessons.mjs';
import { lessonIdForTopic } from '../../src/content/academy/lessonRegistry.mjs';

const frame = (step, visuals, cues) => ({ step, visuals, cues });
const seat = (tag, name, extra = {}) => ({ tag, name, chips: 200, ...extra });
const hand = (label, cards, extra = {}) => ({ type: 'cards', groups: [{ label, cards, ...extra }] });

export const COURSE1_BONUS_CLIP_SCRIPTS = Object.freeze({
  'phase-1-intro-absolute-basics': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Phase 1 Kickoff: Cards, Hand Ranks, Actions & Seats',
    header: 'Phase 1 · Days 1 To 5',
    frames: [
      frame('Welcome To Phase One', [
        { type: 'tiles', items: [
          { label: 'Days', value: '1 To 5', tone: 'cyan' },
          { label: 'Cards In The Deck', value: '52', tone: 'green' },
        ] },
        hand('Rank First, Then Suit', ['As', 'Kh', 'Qd', 'Jc']),
      ], [
        'Welcome To Phase One! Over The Next Five Days, You Will Learn The Fifty-Two-Card Deck.',
      ]),
      frame('Ten Hand Rankings', [
        { type: 'hands', rows: [
          { label: 'One Pair', cards: ['9s', '9h', 'Kd', '6c', '2h'], hi: [0, 1], makes: 'One Pair' },
          { label: 'Straight', cards: ['5h', '6c', '7d', '8s', '9h'], makes: 'Straight' },
          { label: 'Flush', cards: ['Ah', 'Jh', '8h', '4h', '2h'], makes: 'Flush' },
          { label: 'Full House', cards: ['Qs', 'Qh', 'Qd', '5c', '5h'], makes: 'Full House' },
        ] },
      ], [
        'You Will Learn All Ten Poker Hand Rankings, And How The Next Card Breaks A Tie.',
      ]),
      frame('Blinds And Five Actions', [
        { type: 'tiles', items: [
          { label: 'Small Blind', value: '1', tone: 'white' },
          { label: 'Big Blind', value: '2', tone: 'white' },
        ] },
        { type: 'buttons', items: [
          { label: 'Check', sub: '', tone: 'gray' },
          { label: 'Bet', sub: '', tone: 'green' },
          { label: 'Call', sub: '', tone: 'blue' },
          { label: 'Raise', sub: '', tone: 'green' },
          { label: 'Fold', sub: '', tone: 'red' },
        ] },
      ], [
        'You Will Practice Blinds, Check, Bet, Call, Raise And Fold On Our Teaching Table.',
      ]),
      frame('Seats And Turn Order', [
        { type: 'table', pot: 'Six-Player Table', dealer: 'BTN', seats: sixSeats('BTN') },
      ], [
        'Then You Will Find Your Seat And See Why Acting Last Helps.',
      ]),
    ],
  },

  'phase-2-intro-lingo-and-live-etiquette': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Phase 2 Kickoff: Speak The Language & Walk Into Any Cardroom',
    header: 'Phase 2 · Days 6 To 10',
    frames: [
      frame('Welcome To Phase Two', [
        { type: 'tiles', items: [
          { label: 'Days', value: '6 To 10', tone: 'cyan' },
          { label: 'You Will Learn', value: 'Table Lingo', tone: 'green' },
        ] },
      ], [
        'Welcome To Phase Two! You Will Decode Real Table Lingo.',
      ]),
      frame('Speak The Language', [
        { type: 'list', done: 4, items: ['Suited', 'Open-Raise', 'Three-Bet', 'Continuation Bet'] },
      ], [
        'Words Like Suited, Open-Raise, Three-Bet And Continuation Bet Will Make Sense.',
      ]),
      frame('Live Table Rules', [
        { type: 'list', done: 3, items: ['One Silent Big Chip: Usually A Call', 'Bet In One Motion', 'Say The Amount First'] },
      ], [
        'You Will Learn Live Table Rules, Like The One-Chip Rule And Betting In One Motion.',
      ]),
      frame('Take Your Seat', [
        { type: 'list', done: 3, items: ['Join The Waitlist', 'Buy Chips And Sit Down', 'Online: Read The Amount To Call'] },
      ], [
        'And You Will Learn How To Join A Waitlist And Take Your Seat, Live Or Online.',
      ]),
    ],
  },

  'phase-3-intro-preflop-and-math': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Phase 3 Kickoff: Starting Ranges, Pot Odds & Rule Of 4 And 2',
    header: 'Phase 3 · Days 11 To 16',
    frames: [
      frame('Which Hands To Play', [
        { type: 'matrix', shade: ['pairs', 'suited', 'offsuit'] },
      ], [
        'Welcome To Phase Three! Stop Guessing Which Hands To Play.',
      ]),
      frame('Ranges Grow By Seat', [
        { type: 'tiles', items: [
          { label: 'Under The Gun', value: 'About 15%', tone: 'red' },
          { label: 'Button', value: 'About 45%', tone: 'green' },
        ] },
      ], [
        'Watch Your Starting Range Grow From Tight Under The Gun To Wide On The Button.',
      ]),
      frame('The Rule Of 4 And 2', [
        { type: 'formula', lines: ['Nine Outs On The Flop: 9 x 4 = 36%', 'Nine Outs On The Turn: 9 x 2 = 18%'] },
      ], [
        'Then Count Your Clean Outs And Multiply By Four On The Flop, Or By Two On The Turn.',
      ]),
      frame('Chance Against Price', [
        { type: 'tiles', items: [
          { label: 'Your Chance', value: '18%', tone: 'red' },
          { label: 'The Price Of A Pot-Sized Bet', value: '33%', tone: 'cyan' },
        ] },
        { type: 'list', done: 1, items: ['Chance Below The Price: Fold'] },
      ], [
        'Compare That Chance With The Price The Pot Is Offering You.',
      ]),
    ],
  },

  'phase-4-intro-postflop-mastery': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Phase 4 Kickoff: Board Textures, Value Bets, Pot Control & Bluffs',
    header: 'Phase 4 · Days 17 To 23',
    frames: [
      frame('Read The Flop', [
        { type: 'hands', rows: [
          { label: 'Dry', note: 'Few Draws', cards: ['Ks', '7d', '2c'] },
          { label: 'Wet', note: 'Many Draws', cards: ['9h', '8h', '6c'] },
          { label: 'Paired', note: 'Full Houses Possible', cards: ['Qs', 'Qd', '5h'], hi: [0, 1] },
          { label: 'Single-Suit', note: 'A Flush Is Possible', cards: ['Jc', '8c', '4c'], hi: [0, 1, 2] },
        ] },
      ], [
        'Welcome To Phase Four! Learn To Read Dry, Wet, Paired And Single-Suit Flops.',
      ]),
      frame('Every Bet Needs A Job', [
        { type: 'tiles', items: [
          { label: 'Dry Flop', value: 'Bet About One-Third', tone: 'cyan' },
          { label: 'Wet Flop', value: 'Bet About 70%', tone: 'green' },
        ] },
        { type: 'list', done: 1, items: ['Every Bet Needs A Clear Job'] },
      ], [
        'Pick The Right Continuation Bet Size, And Give Every Bet A Clear Job.',
      ]),
      frame('Four Tools', [
        { type: 'list', done: 4, items: ['Value Bets', 'Pot Control', 'Semi-Bluffs', 'River Reads'] },
      ], [
        'Combine Value Bets, Pot Control, Semi-Bluffs And River Reads.',
      ]),
      frame('Three Streets, One Plan', [
        { type: 'list', done: 3, items: ['The Flop', 'The Turn', 'The River'] },
      ], [
        'You Will Play With A Plan On The Flop, The Turn And The River.',
      ]),
    ],
  },

  'phase-5-intro-exploits-tournaments-mindset': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Phase 5 Kickoff: Exploits, Tournaments, Tilt Control & Graduation',
    header: 'Phase 5 · Days 24 To 30',
    frames: [
      frame('Adjust To Each Opponent', [
        { type: 'tiles', items: [
          { label: 'Calling Station', value: 'Value Bet', tone: 'cyan' },
          { label: 'Nit', value: 'Steal Blinds', tone: 'white' },
          { label: 'Maniac', value: 'Let Them Bet', tone: 'red' },
          { label: 'Days', value: '24 To 30', tone: 'green' },
        ] },
      ], [
        'Welcome To The Final Phase! Adjust To Calling Stations, Nits And Maniacs.',
      ]),
      frame('Tournaments', [
        { type: 'tiles', items: [
          { label: 'Short Stack', value: 'All-In Or Fold', tone: 'green' },
          { label: 'Money Bubble', value: 'Protect Your Stack', tone: 'cyan' },
        ] },
      ], [
        'Learn Short-Stack All-In Or Fold Play And The Tournament Money Bubble.',
      ]),
      frame('Mindset', [
        { type: 'list', done: 3, items: ['Set A Play Budget', 'Spot Tilt Early', 'Review Your Decisions'] },
      ], [
        'Set A Play Budget, Spot Tilt Early, And Review Your Decisions.',
      ]),
      frame('Graduation', [
        { type: 'list', done: 2, items: ['A Ten-Hand Felt Lab Match', 'Your Graduate Certificate'] },
      ], [
        'Finish With A Ten-Hand Felt Lab Match And Earn Your Graduate Certificate.',
      ]),
    ],
  },

  'graduation-bridge-first-20-hands': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Day 30 Graduate Handoff: Your First 20 Live Play-Credit Hands',
    header: 'Academy Graduation · Kings Club Bridge',
    frames: [
      frame('You Graduated', [
        { type: 'tiles', items: [
          { label: 'Lessons Completed', value: '100', tone: 'green' },
          { label: 'Phase Exams Passed', value: '5', tone: 'cyan' },
        ] },
      ], [
        'You Completed All One Hundred Lessons And Passed Every Phase Exam!',
      ]),
      frame('Unlocked', [
        { type: 'list', done: 2, items: ['Graduate Certificate', 'Profile Badge'] },
      ], [
        'Your Smarter.Poker Graduate Certificate And Profile Badge Are Unlocked.',
      ]),
      frame('Your Next Step', [
        { type: 'buttons', items: [{ label: 'Play Your First 20 Hands', sub: 'Opens Kings Club In Club Arena', tone: 'green', on: true }] },
        { type: 'list', done: 2, items: ['Keep Your 20-Hand Checklist Open', 'One Decision At A Time'] },
      ], [
        'Tap Play Your First Twenty Hands To Open Kings Club In Club Arena.',
        'Keep Your Twenty-Hand Checklist Open, And Take One Decision At A Time.',
      ]),
    ],
  },

  'live-cam-shielded-peek-and-card-protector': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Live Table Procedure: Shielded Peek & Card Protector',
    header: 'Live Cardroom Guide · Hand Protection',
    frames: [
      frame('The Shielded Peek', [
        { type: 'list', done: 3, items: ['Cards Stay On The Table', 'Cup Both Hands Over Them', 'Bend Only The Near Corners'] },
      ], [
        'Never Lift Your Hole Cards Off The Table Where Neighbors Can See Them.',
        'Cup Both Hands Over The Cards And Bend Only The Near Corners Toward Your Eyes.',
      ]),
      frame('A Card Protector', [
        { type: 'tiles', items: [{ label: 'Card Protector', value: 'A Chip On Top', tone: 'green' }] },
      ], [
        'Rest A Chip On Top Of Your Cards To Protect Them.',
      ]),
      frame('Folding Cleanly', [
        { type: 'list', done: 3, items: ['Both Cards Face-Down', 'Slide Them Toward The Dealer', 'No Card Flips Over'] },
      ], [
        'When Folding, Slide Both Cards Face-Down Toward The Dealer So Neither Card Flips Over.',
      ]),
    ],
  },

  'live-cam-oversized-chip-call-vs-raise': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Live Table Rule: Oversized Chip Call Vs Verbal Raise',
    header: 'Live Cardroom Guide · One-Chip Rule',
    frames: [
      frame('One Silent Chip', [
        { type: 'table', pot: 'Facing A Bet Of 5', note: 'Live Cash Game', seats: [
          seat('', 'You', { hero: true, avatar: 'shark', action: 'One Silent 25 Chip', tone: 'blue', chips: 175, bet: 25 }),
          seat('', 'Opponent', { avatar: 'cowboy', action: 'Bet 5', tone: 'green', chips: 195, bet: 5 }),
        ] },
      ], [
        'Facing A Five-Chip Bet, You Toss In A Single Twenty-Five Chip Without Speaking.',
      ]),
      frame('The Ruling', [
        { type: 'tiles', items: [
          { label: 'Ruling In Most Rooms', value: 'Call 5', tone: 'green' },
          { label: 'Dealer Returns', value: '25 - 5 = 20', tone: 'cyan' },
        ] },
      ], [
        'In Most Rooms That Is Ruled A Call Of Five, And The Dealer Gives You Twenty Back.',
      ]),
      frame('Say It First', [
        { type: 'list', done: 2, items: ['Say: Raise To 25', 'Then Move The Chip'] },
      ], [
        'To Make It Twenty-Five, Say Raise To Twenty-Five Before Your Chip Crosses The Line.',
        'What You Say Out Loud Is Binding, So Say It First.',
      ]),
    ],
  },

  'live-cam-one-motion-vs-string-bet': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Live Table Rule: One Forward Motion Vs String Bet',
    header: 'Live Cardroom Guide · Clean Betting',
    frames: [
      frame('The String Bet', [
        { type: 'formula', lines: ['First Motion: 5 Chips', 'Second Motion: 10 More'] },
        { type: 'tiles', items: [{ label: 'Ruling: A String Bet', value: 'Call 5 Only', tone: 'red' }] },
      ], [
        'You Drop Five Chips To Call, Then Reach Back To Your Stack For Ten More.',
        'Without Saying Raise First, That Is A String Bet, And It Is Ruled A Call Only.',
      ]),
      frame('One Forward Motion', [
        { type: 'formula', lines: ['All Your Chips, One Motion', '5 + 10 = 15'] },
        { type: 'list', done: 1, items: ['Or Say Raise First'] },
      ], [
        'Instead, Say Raise, Or Stack All Fifteen Chips And Push Them Forward In One Motion.',
      ]),
    ],
  },

  'live-cam-twenty-chip-barrels-and-big-chips-front': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Live Table Procedure: Twenty-Chip Barrels & Big Chips Front',
    header: 'Live Cardroom Guide · Stack Visibility',
    frames: [
      frame('Stacks Of Twenty', [
        { type: 'tiles', items: [
          { label: 'Each Stack', value: '20 Chips', tone: 'cyan' },
          { label: 'Easy To Read', value: 'At A Glance', tone: 'green' },
        ] },
      ], [
        'Keep Your Chips In Neat Stacks Of Twenty, So Everyone Can Read Your Stack At A Glance.',
      ]),
      frame('Count By Stacks', [
        { type: 'formula', lines: ['20 Chips Worth 5 Each', '20 x 5 = 100'] },
      ], [
        'A Stack Of Twenty Chips Worth Five Each Is One Hundred.',
      ]),
      frame('Big Chips In Front', [
        { type: 'list', done: 2, items: ['Biggest Chips On Top Or In Front', 'Never Hidden Behind'] },
      ], [
        'Keep Your Biggest Chips On Top Or In Front, Never Hidden Behind.',
        'That Prevents Disputes And Lets Every Player Make Fair Decisions.',
      ]),
    ],
  },

  'live-cam-burn-and-turn-dealer-procedure': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Dealer Procedure: Burn Cards, Flop Spread & Uncalled Excess',
    header: 'Live Cardroom Guide · How The Dealer Runs The Hand',
    frames: [
      frame('Burn Cards', [
        { type: 'list', done: 3, items: ['Burn One, Then Deal The Flop', 'Burn One, Then Deal The Turn', 'Burn One, Then Deal The River'] },
      ], [
        'Before The Flop, The Turn And The River, The Dealer Sets One Card Aside Face-Down.',
        'That Is Called A Burn Card, And It Protects The Deck From Marked Cards.',
      ]),
      frame('The Flop Spread', [
        hand('The Flop: Three Cards Turned Up Together', ['Qs', '8d', '3c']),
      ], [
        'Then The Dealer Spreads The Three Flop Cards Face-Up Together.',
      ]),
      frame('An Uncalled Bet', [
        { type: 'formula', lines: ['Pot 30, You Bet 20, Nobody Calls', 'Your 20 Comes Back First', 'Then You Win The Pot Of 30'] },
      ], [
        'When A Bet Is Not Called, The Dealer Returns It To The Bettor, Then Pushes The Pot.',
      ]),
    ],
  },

  'live-cam-prompt-showdown-vs-slowroll': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Live Showdown: Table Both Cards Promptly & Odd-Chip Rule',
    header: 'Live Cardroom Guide · Showdown Etiquette',
    frames: [
      frame('Show Right Away', [
        { type: 'list', done: 2, items: ['Your Bet Is Called: Show Now', 'Both Cards Face-Up'] },
      ], [
        'When Your River Bet Is Called, Turn Both Hole Cards Face-Up Right Away.',
      ]),
      frame('Never Slowroll', [
        { type: 'tiles', items: [{ label: 'Stalling With A Very Strong Hand', value: 'A Slowroll', tone: 'red' }] },
      ], [
        'Never Stall With A Very Strong Hand. That Is Called A Slowroll, And It Is Bad Manners.',
      ]),
      frame('The Odd Chip', [
        { type: 'formula', lines: ['Two Players Split 21 Chips', '10 + 10 + 1 = 21'] },
        { type: 'list', done: 1, items: ['Odd Chip: First Tied Seat From The Button'] },
      ], [
        'In An Uneven Split Pot Like Twenty-One Chips, Both Players Receive Ten.',
        'The Odd Chip Goes To The First Tied Player Clockwise From The Button.',
      ]),
    ],
  },

  'live-cam-calling-floor-calmly': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Live Protection: Spotting Angle-Shoots & Calling Floor',
    header: 'Live Cardroom Guide · Player Safety',
    frames: [
      frame('Unfair Tricks', [
        { type: 'list', done: 0, items: ['Faking A Bet', 'Hiding Big Chips', 'Making You Show Early'] },
      ], [
        'Some Players Fake A Bet, Hide Big Chips, Or Try To Make You Show Your Cards Early.',
      ]),
      frame('Floor, Please', [
        { type: 'list', done: 3, items: ['Hands Off Your Cards', 'Stay Calm', 'Say: Floor, Please'] },
      ], [
        'If That Happens, Do Not Touch Your Cards. Calmly Say: Floor, Please.',
      ]),
      frame('The Ruling', [
        { type: 'list', done: 3, items: ['The Floor Makes The Ruling', 'Stay Polite', 'The Dealer Holds The Pot'] },
      ], [
        'The Floor Supervisor Enforces The Room\'s Rules And Makes The Ruling.',
        'Stay Polite, And Let The Dealer Hold The Pot Until It Is Settled.',
      ]),
    ],
  },

  'live-cam-cardroom-arrival-to-first-big-blind': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Cardroom Arrival: Poker Near Me To Your First Big Blind',
    header: 'Live Cardroom Guide · Step-By-Step Arrival',
    frames: [
      frame('Before You Go', [
        { type: 'list', done: 3, items: ['Open Poker Near Me', 'Check Tables And Stakes', 'Check The Waitlists'] },
      ], [
        'Open Poker Near Me In Smarter.Poker To Check Tables, Stakes And Waitlists Before You Go.',
      ]),
      frame('Buy Your Chips', [
        { type: 'formula', lines: ['About 100 Big Blinds', 'In A 1/2 Game: 100 x 2 = 200'] },
      ], [
        'Buy About One Hundred Big Blinds At The Cage. In A One-Two Game That Is Two Hundred.',
      ]),
      frame('Take Your Seat', [
        { type: 'list', done: 2, items: ['Take Your Assigned Seat', 'Say: I Will Wait For The Big Blind'] },
      ], [
        'Take Your Seat And Tell The Dealer: I Will Wait For The Big Blind.',
        'Then Relax, And Play One Good Decision At A Time.',
      ]),
    ],
  },

  'lab-demo-felt-lab-training-wheels': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Felt Lab Quick-Start: Five Levels Of Training Wheels',
    header: 'Interactive Mini-Lab · Guided Practice Table',
    frames: [
      frame('A Practice Table', [
        { type: 'tiles', items: [
          { label: 'Opponents', value: '4 AI Styles', tone: 'cyan' },
          { label: 'Hints', value: 'Training Wheels', tone: 'green' },
        ] },
      ], [
        'The Felt Lab Is A Practice Table Where You Play Hands Against Four AI Styles.',
      ]),
      frame('Hints That Fade', [
        { type: 'tiles', items: [
          { label: 'Phase 1', value: 'Most Hints', tone: 'green' },
          { label: 'Phase 5', value: 'Wheels Off', tone: 'white' },
        ] },
        { type: 'list', done: 2, items: ['Hand Naming Hints', 'Pot-Odds Hints'] },
      ], [
        'Training Wheels Give You Hints, And They Fade From Phase One To Phase Five.',
        'Start With Hand Naming And Pot-Odds Hints.',
      ]),
      frame('Graduate', [
        { type: 'tiles', items: [{ label: 'Training Wheels Off', value: 'A 10-Hand Match', tone: 'green' }] },
      ], [
        'Graduate With A Full Ten-Hand Match With The Training Wheels Off.',
      ]),
    ],
  },

  'lab-demo-showdown-judge-speed-arena': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Showdown Judge Speed Arena: Can You Score 3 Out Of 3?',
    header: 'Interactive Mini-Lab · Showdown Speed Drill',
    frames: [
      frame('Who Wins?', [
        { type: 'hands', board: ['Ks', 'Kd', '7h', '7c', 'Ah'], rows: [
          { label: 'The Board', cards: ['Ks', 'Kd', '7h', '7c', 'Ah'], isBoard: true },
          { label: 'Pocket Fives', note: 'Beats Ace-Two?', cards: ['5s', '5d'] },
          { label: 'Ace-Two', note: 'Or Does This Win?', cards: ['Ac', '2d'] },
        ] },
      ], [
        'Can You Beat The Showdown Judge? The Board Is King-King-Seven-Seven-Ace.',
        'Does A Pair Of Fives In Your Hand Beat Ace-Two? Think Fast!',
      ]),
      frame('The Answer', [
        { type: 'hands', board: ['Ks', 'Kd', '7h', '7c', 'Ah'], rows: [
          { label: 'The Board', cards: ['Ks', 'Kd', '7h', '7c', 'Ah'], isBoard: true },
          { label: 'Pocket Fives', note: 'Kings And Sevens: Plays The Board', cards: ['5s', '5d'], dim: [0, 1], makes: 'Two Pair', wins: false },
          { label: 'Ace-Two', note: 'Aces And Kings: Wins', tone: 'green', cards: ['Ac', '2d'], hi: [0], makes: 'Two Pair', wins: true },
        ] },
      ], [
        'Ace-Two Wins With Aces And Kings.',
        'The Fives Can Only Play The Board: Kings And Sevens.',
      ]),
      frame('Your Turn', [
        { type: 'list', done: 3, items: ['Tie-Breaks', 'Split Pots', 'Score 3 Out Of 3'] },
      ], [
        'Train Tie-Breaks And Split Pots Free In The Smarter.Poker Academy.',
      ]),
    ],
  },

  'lab-demo-chip-stack-five-second-count': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Five-Second Chip Count Challenge: Read The Pot Fast',
    header: 'Interactive Mini-Lab · Chip Stack Speed Drill',
    frames: [
      frame('Count It Fast', [
        { type: 'tiles', items: [
          { label: 'Green Chips Worth 25', value: '1 Chip', tone: 'green' },
          { label: 'Red Chips Worth 5', value: '3 Chips', tone: 'red' },
          { label: 'White Chips Worth 1', value: '4 Chips', tone: 'white' },
          { label: 'Shot Clock', value: '5 Seconds', tone: 'cyan' },
        ] },
      ], [
        'Can You Count One Green Twenty-Five, Three Red Fives And Four White Ones?',
        'You Have Five Seconds On The Shot Clock!',
      ]),
      frame('The Answer', [
        { type: 'formula', lines: ['1 x 25 = 25', '3 x 5 = 15', '4 x 1 = 4', '25 + 15 + 4 = 44'] },
      ], [
        'Twenty-Five Plus Fifteen Plus Four Is Forty-Four Chips.',
      ]),
      frame('Build Your Speed', [
        { type: 'tiles', items: [{ label: 'Academy Lab', value: 'Chip Stack Speed', tone: 'green' }] },
      ], [
        'Build Live-Table Chip Speed In The Academy Chip Stack Speed Lab.',
      ]),
    ],
  },

  'lab-demo-six-max-orbit-simulator': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Six-Max Orbit Simulator: Play All Six Seats',
    header: 'Interactive Mini-Lab · Full Orbit Practice',
    frames: [
      frame('One Full Orbit', [
        { type: 'table', pot: 'Six Hands, Six Seats', dealer: 'BTN', seats: sixSeats('UTG', { SB: { chips: 199, bet: 1 }, BB: { chips: 198, bet: 2 } }) },
      ], [
        'Play A Full Six-Hand Orbit, From Under The Gun To The Button.',
      ]),
      frame('Your Range Widens', [
        { type: 'tiles', items: [
          { label: 'Under The Gun', value: 'About 15%', tone: 'red' },
          { label: 'Button', value: 'About 45%', tone: 'green' },
        ] },
      ], [
        'Watch How Your Opening Range Widens With Every Seat You Move Clockwise.',
      ]),
      frame('Review Your Score', [
        { type: 'list', done: 2, items: ['A Decision Score For All Six Seats', 'Late Position: Your Biggest Edge'] },
      ], [
        'Review Your Decision Score Across All Six Seats.',
        'Then Turn Late Position Into Your Biggest Edge.',
      ]),
    ],
  },

  'lab-demo-position-radar-drill': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Position Radar Drill: Who Acts First Preflop Vs Postflop?',
    header: 'Interactive Mini-Lab · Turn Order Speed Quiz',
    frames: [
      frame('Quick Quiz', [
        { type: 'table', pot: 'Who Acts First?', dealer: 'BTN', seats: sixSeats('BTN', { SB: { chips: 199, bet: 1 }, BB: { chips: 198, bet: 2 } }) },
      ], [
        'Quick Quiz! At A Six-Player Table, Who Acts First Before The Flop?',
        'And Who Acts First After The Flop?',
      ]),
      frame('The Answer', [
        { type: 'tiles', items: [
          { label: 'First Before The Flop', value: 'Under The Gun', tone: 'green' },
          { label: 'First After The Flop', value: 'Small Blind', tone: 'cyan' },
        ] },
      ], [
        'Under The Gun Acts First Before The Flop. The Small Blind Acts First After The Flop.',
      ]),
      frame('Train It', [
        { type: 'tiles', items: [{ label: 'Academy Lab', value: 'Position Radar', tone: 'green' }] },
      ], [
        'Learn Every Seat\'s Turn In Seconds With Position Radar!',
      ]),
    ],
  },

  'lab-demo-lingo-decoder-challenge': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Lingo Decoder Challenge: Translate Real Table Talk In 15s',
    header: 'Interactive Mini-Lab · Poker Vocabulary',
    frames: [
      frame('Table Talk', [
        { type: 'list', done: 0, items: ['UTG Opens To 3 Big Blinds', 'Button Three-Bets', 'Dry Rainbow Flop, C-Bet'] },
      ], [
        'Under The Gun Opens To Three Big Blinds. The Button Three-Bets.',
        'Dry Rainbow Flop, Continuation Bet. Confused?',
      ]),
      frame('In Plain English', [
        { type: 'list', done: 3, items: ['The First Seat Raised', 'The Button Re-Raised', 'The Last Raiser Bet The Flop'] },
      ], [
        'It Means The First Seat Raised, The Button Re-Raised, And The Last Raiser Bet The Flop.',
      ]),
      frame('Decode Every Term', [
        { type: 'tiles', items: [{ label: 'Academy Lab', value: 'Lingo Decoder', tone: 'green' }] },
      ], [
        'Learn Every Term From Limp To Cooler In The Academy Lingo Decoder Lab!',
      ]),
    ],
  },

  'lab-demo-hand-matrix-snap-drill': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Hand Matrix Snap Drill: King-Jack Offsuit UTG Vs Button',
    header: 'Interactive Mini-Lab · Preflop Range Trainer',
    frames: [
      frame('King-Jack Offsuit', [
        { type: 'matrix', mark: [{ hand: 'KJo', tone: 'cyan' }] },
      ], [
        'You Look Down At King-Jack Offsuit.',
      ]),
      frame('Same Hand, Two Seats', [
        hand('King-Jack Offsuit', ['Ks', 'Jd']),
        { type: 'tiles', items: [
          { label: 'Under The Gun', value: 'Fold', tone: 'red' },
          { label: 'Button, Folded To You', value: 'Open-Raise', tone: 'green' },
        ] },
      ], [
        'Under The Gun, With Five Players Behind, It Is A Disciplined Fold.',
        'On The Button, When Everyone Folds To You, It Is A Clear Open-Raise!',
      ]),
      frame('Train Every Seat', [
        { type: 'tiles', items: [{ label: 'Academy Lab', value: 'Hand Matrix', tone: 'green' }] },
      ], [
        'Build Preflop Habits For Every Seat In The Hand Matrix Lab!',
      ]),
    ],
  },

  'lab-demo-pot-odds-rule-of-4-and-2': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Pot Odds Drill: Nine-Out Flush Draw Facing A Pot Bet',
    header: 'Interactive Mini-Lab · Rule Of 4 And 2',
    frames: [
      frame('Your Chance', [
        { type: 'cards', groups: [
          { label: 'Your Hand', cards: ['Kh', 'Qh'], hi: [0, 1] },
          { label: 'The Board On The Turn', cards: ['9h', '5h', '2c', 'Js'], hi: [0, 1] },
        ] },
        { type: 'tiles', items: [{ label: 'Nine Hearts Left, One Card To Come', value: '9 x 2 = 18%', tone: 'cyan' }] },
      ], [
        'On The Turn With A Nine-Out Flush Draw, Multiply Nine By Two: About Eighteen Percent.',
      ]),
      frame('The Price', [
        { type: 'formula', lines: ['Pot 30, Bet 30, Call 30', '30 / 90 = 33.3%'] },
      ], [
        'Facing A Full Pot-Sized Bet, You Need Thirty-Three Percent To Call.',
      ]),
      frame('Fold', [
        { type: 'tiles', items: [
          { label: 'Your Chance', value: '18%', tone: 'red' },
          { label: 'You Need', value: '33%', tone: 'cyan' },
        ] },
        { type: 'list', done: 1, items: ['18% Is Below 33%: Fold'] },
      ], [
        'Eighteen Percent Is Well Short Of Thirty-Three, So Fold And Save Your Stack!',
        'Drill Pot Odds Free In The Smarter.Poker Academy.',
      ]),
    ],
  },

  'reel-challenge-a-friend-five-hand-duel': {
    kind: 'bonus',
    migrated: '2026-12-11',
    title: 'Challenge A Friend: Five-Hand Poker Duel',
    header: 'Smarter.Poker Academy · Viral Friend Duel',
    frames: [
      frame('Challenge A Friend', [
        { type: 'tiles', items: [
          { label: 'Duel', value: '5 Hands', tone: 'cyan' },
          { label: 'Send It With', value: 'One Tap', tone: 'green' },
        ] },
      ], [
        'Think Your Friend Knows Poker Rules And Showdowns?',
        'Send Them A One-Tap Five-Hand Poker Duel From The Smarter.Poker Academy!',
      ]),
      frame('Compare And Rematch', [
        { type: 'list', done: 2, items: ['Compare Scores Side By Side', 'Tap Rematch'] },
      ], [
        'Compare Scores Side By Side, And Tap Rematch.',
      ]),
      frame('Learn Together', [
        { type: 'tiles', items: [{ label: 'Free', value: 'Zero-To-Hero Academy', tone: 'green' }] },
      ], [
        'Then Start The Free Zero-To-Hero Poker Academy Together!',
      ]),
    ],
  },
});

const card5 = (label, cards, extra = {}) => ({ type: 'cards', groups: [{ label, cards, ...extra }] });

export const COURSE1_FOUNDATION_CLIP_SCRIPTS = Object.freeze({
  'read-card': {
    kind: 'foundation',
    lesson: lessonIdForTopic('meet-the-cards'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'Meet The Cards',
    frames: [
      frame('Read the corner', [card5('One card', ['Qs'])], [
        'Start with the corner.',
        'The letter Q stands for queen.',
        'That is the rank of this card.',
      ]),
      frame('Find the suit', [card5('The symbol is the suit', ['Qs'])], [
        'Now look at the black symbol with a pointed top and a stem.',
        'That symbol is a spade.',
        'Spades is the suit.',
      ]),
      frame('Rank, then suit', [card5('Queen of spades', ['Qs'], { hi: [0] })], [
        'Put the rank and suit together.',
        'This card is the queen of spades.',
      ]),
      frame('Try another card', [card5('Eight of hearts', ['8h'], { hi: [0] })], [
        'Read this one the same way.',
        'The number eight gives its rank.',
        'The red heart gives its suit.',
        'Eight of hearts.',
      ]),
    ],
  },

  ranks: {
    kind: 'foundation',
    lesson: lessonIdForTopic('meet-the-cards'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'Reading Card Ranks',
    frames: [
      frame('Thirteen ranks', [card5('Two to six', ['2s', '3h', '4d', '5c', '6s'])], [
        'A deck has thirteen different ranks.',
        'The first five are two, three, four, five, and six.',
        'The printed number tells you the rank.',
      ]),
      frame('Seven to ten', [card5('Seven, eight, nine, ten', ['7h', '8d', '9c', 'Ts'], { hi: [3] })], [
        'Next come seven, eight, nine, and ten.',
        'After nine, look for the number ten printed in the corner.',
      ]),
      frame('Jack, queen, king, ace', [card5('J, Q, K and A', ['Jh', 'Qd', 'Kc', 'As'])], [
        'After ten come jack, queen, king, and ace.',
        'The letters are J, Q, K, and A.',
        'The ace usually plays high.',
      ]),
      frame('Same rank, different suit', [card5('Two queens', ['Qs', 'Qh'], { hi: [0, 1] })], [
        'The letter Q stays the same when the suit changes.',
        'These two cards have the same rank.',
        'Both are queens.',
      ]),
    ],
  },

  suits: {
    kind: 'foundation',
    // Its words name the suit colours of a printed deck, so it is drawn with the two-colour deck.
    deck: 'two-color',
    lesson: lessonIdForTopic('meet-the-cards'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'The Four Suits',
    frames: [
      frame('Four suits', [card5('Four queens', ['Qs', 'Qh', 'Qd', 'Qc'])], [
        'There are fifty-two cards in a regular deck.',
        'Each rank appears in four suits.',
        'Look at these four queens.',
      ]),
      frame('Spades and clubs', [card5('Both are black', ['Qs', 'Qc'], { hi: [0, 1] })], [
        'A spade has a pointed top and a small stem.',
        'A club looks like a three-leaf clover.',
        'Both are black.',
      ]),
      frame('Hearts and diamonds', [card5('Both are red', ['Qh', 'Qd'], { hi: [0, 1] })], [
        'A heart has two rounded lobes.',
        'A diamond has four pointed corners.',
        'Both are red.',
        'The symbol tells you the suit.',
      ]),
      frame('Five of one suit', [{ type: 'cards', groups: [{ label: 'Five hearts', cards: ['Ah', 'Jh', '8h', '4h', '2h'], makes: 'Flush' }] }], [
        'Five cards of one suit make a flush.',
        'Here all five have the same heart symbol.',
      ]),
    ],
  },

  deal: {
    kind: 'foundation',
    lesson: lessonIdForTopic('meet-the-cards'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'Your Cards And The Board',
    frames: [
      frame('Two private cards', [card5('Your hole cards', ['Ac', '4d'], { hi: [0, 1] })], [
        'In Texas Holdem you receive two private cards.',
        'These are your hole cards.',
        'Keep them separate from the shared cards.',
      ]),
      frame('The flop', [{ type: 'cards', groups: [
        { label: 'Your hole cards', cards: ['Ac', '4d'] },
        { label: 'The flop', cards: ['Ah', 'Ks', 'Kd'], hi: [0, 1, 2] },
      ] }], [
        'The dealer puts three shared cards face up.',
        'This is the flop.',
        'Everyone who is still in the hand may use these same cards.',
      ]),
      frame('The turn', [{ type: 'cards', groups: [
        { label: 'Your hole cards', cards: ['Ac', '4d'] },
        { label: 'The flop and the turn', cards: ['Ah', 'Ks', 'Kd', '7c'], hi: [3] },
      ] }], [
        'Next the dealer adds one card.',
        'The fourth shared card is called the turn.',
      ]),
      frame('The river', [{ type: 'cards', groups: [
        { label: 'Your hole cards', cards: ['Ac', '4d'] },
        { label: 'The flop, the turn and the river', cards: ['Ah', 'Ks', 'Kd', '7c', '2s'], hi: [4] },
      ] }], [
        'The last shared card is the river.',
        'You can now choose from your two private cards and all five shared cards.',
      ]),
    ],
  },

  'high-card': {
    kind: 'foundation',
    lesson: lessonIdForTopic('spot-a-pair'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'High Card',
    frames: [
      frame('Five different ranks', [{ type: 'cards', groups: [{ label: 'Five cards', cards: ['Ah', 'Jd', '8s', '5c', '2d'], makes: 'High Card' }] }], [
        'Here are five cards.',
        'Every rank is different.',
        'The cards do not form a straight or a flush.',
      ]),
      frame('Ace-high', [{ type: 'cards', groups: [{ label: 'High card, ace', cards: ['Ah', 'Jd', '8s', '5c', '2d'], hi: [0], makes: 'High Card' }] }], [
        'The ace is the highest card, so this is ace-high.',
        'The jack, eight, five, and two are still part of the five-card hand.',
      ]),
    ],
  },

  'two-pair': {
    kind: 'foundation',
    lesson: lessonIdForTopic('spot-a-pair'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'Two Pair',
    frames: [
      frame('Find the first pair', [card5('Two kings', ['Ks', 'Kh', '4d', '4c', '9s'], { hi: [0, 1] })], [
        'Find the two kings.',
        'They make one pair.',
      ]),
      frame('Find the second pair', [card5('Two fours', ['Ks', 'Kh', '4d', '4c', '9s'], { hi: [2, 3] })], [
        'Now look at the remaining three cards for a second pair.',
        'The two fours make a second pair.',
        'It uses a different rank from the first pair.',
      ]),
      frame('Two pair', [{ type: 'cards', groups: [{ label: 'Two pair, kings and fours', cards: ['Ks', 'Kh', '4d', '4c', '9s'], hi: [0, 1, 2, 3], makes: 'Two Pair' }] }], [
        'Count two kings and two fours.',
        'Add the nine as your fifth card, the kicker.',
        'Say the higher pair first: kings and fours.',
      ]),
    ],
  },

  'three-kind': {
    kind: 'foundation',
    lesson: lessonIdForTopic('spot-a-pair'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'Set Or Trips',
    frames: [
      frame('Three of one rank', [{ type: 'cards', makes: 'Three Of A Kind', groups: [
        { label: 'Your private cards', cards: ['7s', '7h'], hi: [0, 1] },
        { label: 'The board', cards: ['7d', 'Kc', '9h', '4s', '2d'], hi: [0] },
      ] }], [
        'Three cards of one rank make three of a kind.',
        'Here two sevens are private and one seven is shared.',
        'Start with a private pair.',
      ]),
      frame('A set', [{ type: 'cards', makes: 'Three Of A Kind', groups: [
        { label: 'A private pair of sevens', cards: ['7s', '7h'], hi: [0, 1] },
        { label: 'A set of sevens, with the king and nine', cards: ['7d', 'Kc', '9h', '4s', '2d'], hi: [0, 1, 2], dim: [3, 4] },
      ] }], [
        'When the board supplies a third matching card, players call it a set.',
        'This is a set of sevens.',
        'Keep the king and nine to finish the hand.',
      ]),
      frame('Trips', [{ type: 'cards', makes: 'Three Of A Kind', groups: [
        { label: 'Only one private seven', cards: ['7s', 'Ad'], hi: [0] },
        { label: 'Two sevens on the board', cards: ['7h', '7d', 'Kc', '9s', '3h'], hi: [0, 1] },
      ] }], [
        'This time only one seven is private.',
        'Two sevens are already on the board.',
        'Using your seven with that board pair is called trips.',
      ]),
      frame('Both are three of a kind', [{ type: 'cards', makes: 'Three Of A Kind', groups: [
        { label: 'Your seven and your ace', cards: ['7s', 'Ad'], hi: [0, 1] },
        { label: 'Two sevens and the king', cards: ['7h', '7d', 'Kc', '9s', '3h'], hi: [0, 1, 2], dim: [3, 4] },
      ] }], [
        'A set and trips are both three of a kind.',
        'For this trips example, finish with the ace and king as the two highest extra cards.',
      ]),
    ],
  },

  straight: {
    kind: 'foundation',
    lesson: lessonIdForTopic('stronger-hands'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'Straight',
    frames: [
      frame('Five ranks in a row', [{ type: 'cards', groups: [{ label: 'Five, six, seven, eight, nine', cards: ['5h', '6c', '7d', '8s', '9h'], makes: 'Straight' }] }], [
        'A straight uses five different ranks in a row.',
        'Count them.',
        'Five, six, seven, eight, nine.',
        'The suits can be mixed.',
      ]),
      frame('The ace can be low', [{ type: 'cards', groups: [{ label: 'A five-high straight', cards: ['Ad', '2c', '3h', '4s', '5d'], hi: [0], makes: 'Straight' }] }], [
        'An ace can stand below two.',
        'Ace, two, three, four, five is a five-high straight.',
      ]),
      frame('The ace can be high', [{ type: 'cards', groups: [{ label: 'An ace-high straight', cards: ['Ts', 'Jd', 'Qh', 'Kc', 'As'], hi: [4], makes: 'Straight' }] }], [
        'An ace can also stand above king.',
        'Ten, jack, queen, king, ace is an ace-high straight.',
      ]),
      frame('No wrapping around', [{ type: 'cards', groups: [{ label: 'Not a straight', cards: ['Qd', 'Kc', 'Ah', '2s', '3d'], dim: [3, 4], makes: 'High Card' }] }], [
        'A straight cannot wrap from king through ace to two.',
      ]),
    ],
  },

  flush: {
    kind: 'foundation',
    // Its words name the suit colours of a printed deck, so it is drawn with the two-colour deck.
    deck: 'two-color',
    lesson: lessonIdForTopic('stronger-hands'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'Flush',
    frames: [
      frame('Five cards of one suit', [{ type: 'cards', groups: [{ label: 'Five hearts', cards: ['Ah', 'Jh', '8h', '4h', '2h'], makes: 'Flush' }] }], [
        'A flush needs five cards of one suit.',
        'Count the heart symbols on these cards.',
        'There are five hearts.',
      ]),
      frame('A flush can skip ranks', [{ type: 'cards', groups: [{ label: 'An ace-high flush', cards: ['Ah', 'Jh', '8h', '4h', '2h'], hi: [0], makes: 'Flush' }] }], [
        'A flush can skip ranks.',
        'The ace, jack, eight, four, and two are all hearts.',
        'The highest is the ace, so this is an ace-high flush.',
      ]),
      frame('Four hearts are not enough', [{ type: 'cards', groups: [{ label: 'Four hearts and one diamond', cards: ['Ah', 'Jh', '8h', '4h', '2d'], hi: [4], makes: 'High Card' }] }], [
        'Change just the two of hearts to the two of diamonds.',
        'Both symbols are red, but only four cards are hearts.',
        'This hand no longer makes a flush.',
      ]),
    ],
  },

  'full-house': {
    kind: 'foundation',
    lesson: lessonIdForTopic('stronger-hands'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'Full House',
    frames: [
      frame('Three plus two', [{ type: 'cards', groups: [{ label: 'Five cards', cards: ['Qs', 'Qh', 'Qd', '5c', '5h'], makes: 'Full House' }] }], [
        'A full house combines three of one rank with two of another rank.',
      ]),
      frame('The three queens', [card5('Three queens', ['Qs', 'Qh', 'Qd', '5c', '5h'], { hi: [0, 1, 2] })], [
        'First pick out the three queens.',
      ]),
      frame('The two fives', [card5('A pair of fives', ['Qs', 'Qh', 'Qd', '5c', '5h'], { hi: [3, 4] })], [
        'The other two cards are both fives.',
      ]),
      frame('Queens full of fives', [{ type: 'cards', groups: [{ label: 'Queens full of fives', cards: ['Qs', 'Qh', 'Qd', '5c', '5h'], hi: [0, 1, 2, 3, 4], makes: 'Full House' }] }], [
        'The three queens and the pair of fives use all five cards.',
        'Name the group of three first.',
        'Three queens with two fives is called queens full of fives.',
      ]),
    ],
  },

  quads: {
    kind: 'foundation',
    lesson: lessonIdForTopic('stronger-hands'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'Four Of A Kind',
    frames: [
      frame('Four of one rank', [{ type: 'cards', groups: [{ label: 'Five cards', cards: ['8s', '8h', '8d', '8c', 'Kd'], makes: 'Four Of A Kind' }] }], [
        'Four cards of one rank make four of a kind.',
        'Players also call this quads.',
      ]),
      frame('All four eights', [card5('Four eights', ['8s', '8h', '8d', '8c', 'Kd'], { hi: [0, 1, 2, 3] })], [
        'Find all four eights in this hand.',
        'The deck has one eight in each suit.',
        'All four eights are in this hand.',
      ]),
      frame('The fifth card', [card5('Four eights and a king', ['8s', '8h', '8d', '8c', 'Kd'], { hi: [4] })], [
        'Add the king as the fifth card, called the kicker.',
      ]),
    ],
  },

  'straight-flush': {
    kind: 'foundation',
    lesson: lessonIdForTopic('stronger-hands'),
    migrated: '2026-12-11',
    spanish: true,
    title: 'Straight Flush',
    frames: [
      frame('Ranks in a row, one suit', [{ type: 'cards', groups: [{ label: 'Five, six, seven, eight, nine of spades', cards: ['5s', '6s', '7s', '8s', '9s'], makes: 'Straight Flush' }] }], [
        'For a straight flush, check both the ranks and the suit.',
        'Count the ranks: five, six, seven, eight, nine.',
        'Five ranks in order.',
        'All five are spades.',
      ]),
      frame('A nine-high straight flush', [{ type: 'cards', groups: [{ label: 'A nine-high straight flush', cards: ['5s', '6s', '7s', '8s', '9s'], hi: [0, 1, 2, 3, 4], makes: 'Straight Flush' }] }], [
        'Together the sequence and the matching suit make a nine-high straight flush.',
      ]),
      frame('The royal flush', [{ type: 'cards', groups: [{ label: 'Ten, jack, queen, king, ace of hearts', cards: ['Th', 'Jh', 'Qh', 'Kh', 'Ah'], hi: [0, 1, 2, 3, 4], makes: 'Royal Flush' }] }], [
        'The highest straight flush has a special name, a royal flush.',
        'Here it is: ten, jack, queen, king, ace, all hearts.',
        'Any one suit can form a royal flush.',
      ]),
    ],
  },
});
