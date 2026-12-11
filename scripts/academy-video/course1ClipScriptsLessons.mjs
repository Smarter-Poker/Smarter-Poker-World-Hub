/**
 * COURSE 1 WORKED-EXAMPLE CLIPS MOVED IN-HOUSE (2026-12-11)
 * ===========================================================================
 * The nineteen worked-example clips that the 2026-12-10 audit found to match
 * their lesson pages were still the recordings of a Remotion project that is
 * not in this repository, so a lesson edit could never update its video.
 * Each is scripted here in the format of course1ClipScripts.mjs, from the
 * words of the published clip (the audit read every one against its page) and
 * the lesson it plays on, so the same pipeline draws, narrates and publishes
 * it: renderCourse1Clips.mjs, narrateCourse1Clips.py and
 * .github/workflows/academy-course1-clips.yml.
 *
 * Inventory: .agent/audits/2026-12-11-academy-clip-pipeline-inventory.md.
 *
 * Every number on screen is checked before release by
 * scripts/ci/check-academy-clips.mjs: table stacks, bets and pots; every sum
 * written out ("20 / 60 = 33.3%"); and every showdown, where `makes` (the
 * hand a row's cards make) and `wins` are computed from the cards drawn.
 * ===========================================================================
 */

const frame = (step, visuals, cues) => ({ step, visuals, cues });
const seat = (tag, name, extra = {}) => ({ tag, name, chips: 200, ...extra });

const SIX_SEATS = (hero) => {
  const order = ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'];
  const names = { BTN: 'Button', SB: 'Small Blind', BB: 'Big Blind', UTG: 'Under The Gun', HJ: 'Hijack', CO: 'Cutoff' };
  const avatars = { BTN: 'shark', SB: 'cowboy', BB: 'detective', UTG: 'knight', HJ: 'fox', CO: 'viking' };
  const at = order.indexOf(hero);
  return [...order.slice(at), ...order.slice(0, at)].map((tag) => ({ tag, name: names[tag], avatar: avatars[tag] }));
};
/** Six seats clockwise from the hero's seat, each with `extra[tag]` merged in. */
export const sixSeats = (hero, extra = {}) => SIX_SEATS(hero).map(({ tag, name, avatar }) => seat(tag, tag === hero ? 'You' : name, { avatar, ...(tag === hero ? { hero: true } : {}), ...(extra[tag] || {}) }));

export const COURSE1_LESSON_CLIP_SCRIPTS = Object.freeze({
  'meet-the-cards': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    // Its words say hearts and diamonds are both red, so it is drawn with the printed two-colour deck.
    deck: 'two-color',
    title: 'Meet The Cards: Rank, Suit And Your Best Five',
    topics: ['meet-the-cards'],
    frames: [
      frame('Fifty-Two Cards', [
        { type: 'tiles', items: [
          { label: 'Ranks', value: '13', tone: 'cyan' },
          { label: 'Suits', value: '4', tone: 'green' },
        ] },
        { type: 'formula', lines: ['Two Up To Ace, In Every Suit', '13 x 4 = 52 Cards'] },
      ], [
        'A Deck Has Fifty-Two Cards.',
        'There Are Thirteen Ranks, From Two Up To Ace, In Each Of Four Suits.',
      ]),
      frame('Rank First, Then Suit', [
        { type: 'cards', groups: [
          { label: 'Q With A Spade: The Queen Of Spades', cards: ['Qs'], hi: [0] },
          { label: 'Ten Is Written As T', cards: ['Td'] },
        ] },
      ], [
        'Read The Rank In The Corner First, Then The Suit.',
        'Q With A Spade Is The Queen Of Spades, And Ten Is Written As T.',
      ]),
      frame('No Suit Is Higher', [
        { type: 'cards', groups: [{ label: 'Four Suits, All Equal', cards: ['As', 'Ah', 'Ad', 'Ac'] }] },
      ], [
        'No Suit Ranks Above Another. Hearts And Diamonds Are Both Red.',
      ]),
      frame('Your Cards And The Board', [
        { type: 'cards', groups: [
          { label: 'Your Two Private Cards', cards: ['Ac', '4d'] },
          { label: 'Five Shared Cards On The Board', cards: ['Ah', 'Ks', 'Kd', '7c', '2s'] },
        ] },
      ], [
        'You Get Two Private Cards. The Dealer Turns Up Five Shared Cards On The Board.',
        'You Hold The Ace Of Clubs And Four Of Diamonds. The Board Is Ace, King, King, Seven, Two.',
      ]),
      frame('Exactly Five Cards', [
        { type: 'cards', makes: 'Two Pair', groups: [
          { label: 'Keep Your Ace', cards: ['Ac', '4d'], hi: [0], dim: [1] },
          { label: 'Keep The Ace, Both Kings And The Seven', cards: ['Ah', 'Ks', 'Kd', '7c', '2s'], hi: [0, 1, 2, 3], dim: [4] },
        ] },
      ], [
        'Keep Both Aces, Both Kings And The Seven. Leave Out Your Four And The Shared Two.',
        'A Hand Is Exactly Five Cards. Two Cards Of The Same Rank Make A Pair.',
      ]),
    ],
  },

  'deal-to-pot': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'One Hand From Deal To Pot',
    topics: ['how-a-hand-is-won', 'find-button-and-blinds', 'follow-the-deal'],
    frames: [
      frame('The Button And The Blinds', [
        { type: 'table', pot: 'Pot: 3 Chips', note: 'The Blinds Are Posted', dealer: 'BTN', seats: [
          seat('BTN', 'You', { hero: true, avatar: 'shark' }),
          seat('SB', 'Small Blind', { avatar: 'cowboy', chips: 199, bet: 1 }),
          seat('BB', 'Big Blind', { avatar: 'detective', chips: 198, bet: 2 }),
        ] },
      ], [
        'A Round Disc Called The Dealer Button Marks The Dealer\'s Seat.',
        'The Next Two Seats Clockwise Post Forced Bets Called Blinds.',
        'The Small Blind Is The First Seat And Posts One. The Big Blind Is The Second And Posts Two.',
      ]),
      frame('Before The Flop', [
        { type: 'table', pot: 'Pot: 6 Chips', note: 'Nobody Raised', dealer: 'BTN', seats: [
          seat('BTN', 'You', { hero: true, avatar: 'shark', action: 'Call 2', tone: 'blue', chips: 198, bet: 2, heroCards: ['As', 'Kd'] }),
          seat('SB', 'Small Blind', { avatar: 'cowboy', action: 'Call 2', tone: 'blue', chips: 198, bet: 2 }),
          seat('BB', 'Big Blind', { avatar: 'detective', action: 'Check', tone: 'gray', chips: 198, bet: 2 }),
        ] },
      ], [
        'You Hold Ace-King On The Button. You Put In Two, And The Small Blind Adds One.',
        'The Big Blind Checks. Six Chips Are In The Pot.',
      ]),
      frame('The Flop And The Turn', [
        { type: 'table', pot: 'Pot: 6 Chips', board: ['Ah', '7c', '2d', '4s'], dealer: 'BTN', seats: [
          seat('BTN', 'You', { hero: true, avatar: 'shark', chips: 198, inPot: 2, heroCards: ['As', 'Kd'] }),
          seat('SB', 'Small Blind', { avatar: 'cowboy', chips: 198, inPot: 2 }),
          seat('BB', 'Big Blind', { avatar: 'detective', chips: 198, inPot: 2 }),
        ] },
      ], [
        'The Flop Brings Three Shared Cards: Ace, Seven, Two. The Turn Adds A Four.',
      ]),
      frame('The River', [
        { type: 'table', pot: 'Pot: 6 Chips', board: ['Ah', '7c', '2d', '4s', '9h'], dealer: 'BTN', seats: [
          seat('BTN', 'You', { hero: true, avatar: 'shark', action: 'Check', tone: 'gray', chips: 198, inPot: 2, heroCards: ['As', 'Kd'] }),
          seat('SB', 'Small Blind', { avatar: 'cowboy', action: 'Check', tone: 'gray', chips: 198, inPot: 2 }),
          seat('BB', 'Big Blind', { avatar: 'detective', action: 'Check', tone: 'gray', chips: 198, inPot: 2 }),
        ] },
      ], [
        'The River Adds A Nine. Nobody Bets.',
      ]),
      frame('Showdown', [
        { type: 'hands', board: ['Ah', '7c', '2d', '4s', '9h'], rows: [
          { label: 'The Board', cards: ['Ah', '7c', '2d', '4s', '9h'], isBoard: true },
          { label: 'You', note: 'Pair Of Aces: Wins 6 Chips', tone: 'green', cards: ['As', 'Kd'], makes: 'One Pair', wins: true },
          { label: 'Small Blind', note: 'Pair Of Fives', cards: ['5s', '5c'], makes: 'One Pair', wins: false },
          { label: 'Big Blind', note: 'Pair Of Sevens', cards: ['7d', '6d'], makes: 'One Pair', wins: false },
        ] },
      ], [
        'At Showdown, Your Pair Of Aces Beats A Pair Of Fives And A Pair Of Sevens.',
      ]),
      frame('Win Without A Showdown', [
        { type: 'table', pot: 'Pot: 10 Chips', board: ['Ah', '7c', '2d'], dealer: 'BTN', seats: [
          seat('BTN', 'You', { hero: true, avatar: 'shark', action: 'Bet 4', tone: 'green', chips: 194, bet: 4, inPot: 2, heroCards: ['As', 'Kd'] }),
          seat('SB', 'Small Blind', { avatar: 'cowboy', action: 'Fold', tone: 'gray', folded: true, chips: 198, inPot: 2 }),
          seat('BB', 'Big Blind', { avatar: 'detective', action: 'Fold', tone: 'gray', folded: true, chips: 198, inPot: 2 }),
        ] },
      ], [
        'Replay The Flop: You Bet Four, Both Opponents Fold, And You Win Without Showing.',
      ]),
    ],
  },

  // Its public file is clips/best-five.mp4; the card clip foundations/best-five.mp4 already owns that key.
  'best-five-lesson': {
    kind: 'lesson',
    file: 'best-five',
    migrated: '2026-12-11',
    spanish: true,
    title: 'Which Five Cards Win?',
    topics: ['best-five-cards', 'break-a-tie'],
    frames: [
      frame('Seven Cards, Best Five', [
        { type: 'cards', groups: [
          { label: 'Your Two Private Cards', cards: ['Ad', 'Qs'] },
          { label: 'The Five On The Board', cards: ['Kh', 'Kc', '7d', '5s', '2c'] },
        ] },
      ], [
        'At Showdown You Can Use Seven Cards: Your Two Private Cards And The Five On The Board.',
      ]),
      frame('The Next Card Breaks The Tie', [
        { type: 'hands', board: ['Kh', 'Kc', '7d', '5s', '2c'], rows: [
          { label: 'The Board', cards: ['Kh', 'Kc', '7d', '5s', '2c'], isBoard: true },
          { label: 'You: Ace-Queen', note: 'Kings, Ace, Then A Queen', tone: 'green', cards: ['Ad', 'Qs'], hi: [1], makes: 'One Pair', wins: true },
          { label: 'Opponent: Ace-Jack', note: 'Kings, Ace, Then A Jack', cards: ['Ac', 'Js'], hi: [1], makes: 'One Pair', wins: false },
        ] },
      ], [
        'Only Your Best Five Count. On King, King, Seven, Five, Two, Ace-Queen Faces Ace-Jack.',
        'Both Have A Pair Of Kings And An Ace. Compare The Next Card: Your Queen Beats The Jack.',
      ]),
      frame('Playing The Board', [
        { type: 'hands', board: ['Td', 'Jc', 'Qh', 'Ks', 'Ad'], rows: [
          { label: 'The Board', cards: ['Td', 'Jc', 'Qh', 'Ks', 'Ad'], isBoard: true },
          { label: 'Nine-Eight', note: 'Plays The Board', tone: 'green', cards: ['9s', '8s'], dim: [0, 1], makes: 'Straight', wins: true },
          { label: 'Six-Four', note: 'Plays The Board', tone: 'green', cards: ['6h', '4c'], dim: [0, 1], makes: 'Straight', wins: true },
        ] },
        { type: 'tiles', items: [
          { label: 'Pot To Split', value: '20 Chips', tone: 'white' },
          { label: 'Each Player Gets', value: '20 / 2 = 10', tone: 'green' },
        ] },
      ], [
        'On Ten, Jack, Queen, King, Ace In Mixed Suits, Neither Nine-Eight Nor Six-Four Wins.',
        'Both Players Play The Board And Split Twenty Chips, Ten Each.',
      ]),
      frame('One Heart Makes A Flush', [
        { type: 'hands', board: ['Kh', '9h', '6h', '2h', 'Qc'], rows: [
          { label: 'The Board', cards: ['Kh', '9h', '6h', '2h', 'Qc'], isBoard: true, hi: [0, 1, 2, 3] },
          { label: 'Ace Of Hearts', note: 'The Highest Flush', tone: 'green', cards: ['Ah', '8s'], hi: [0], makes: 'Flush', wins: true },
          { label: 'Seven Of Hearts', note: 'A Lower Flush', cards: ['7h', 'Jd'], hi: [0], makes: 'Flush', wins: false },
        ] },
      ], [
        'On King, Nine, Six And Two Of Hearts With The Queen Of Clubs, One Heart Makes A Flush.',
        'The Ace Of Hearts Makes The Highest Flush.',
      ]),
      frame('The Odd Chip', [
        { type: 'formula', lines: ['Two Tied Players Split 21 Chips', '10 + 10 + 1 = 21'] },
        { type: 'list', done: 1, items: ['Odd Chip: First Tied Seat From The Button'] },
      ], [
        'Here, An Odd Chip Goes To The First Tied Player Clockwise From The Button.',
      ]),
    ],
  },

  'chips-and-side-pots': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'Count Chips And Build A Side Pot',
    topics: ['count-your-chips', 'read-a-stack', 'what-all-in-means'],
    frames: [
      frame('Read The Printed Value', [
        { type: 'tiles', items: [
          { label: 'White Chip', value: '1', tone: 'white' },
          { label: 'Red Chip', value: '5', tone: 'red' },
          { label: 'Green Chip', value: '25', tone: 'green' },
          { label: 'Other Rooms', value: 'Colors Differ', tone: 'cyan' },
        ] },
      ], [
        'Check The Value Printed On Each Chip, Because Colors Differ Between Rooms.',
        'Here White Is One, Red Is Five, And Green Is Twenty-Five.',
      ]),
      frame('Count A Stack', [
        { type: 'formula', lines: ['3 Reds: 3 x 5 = 15', '2 Whites: 2 x 1 = 2', '15 + 2 = 17'] },
        { type: 'tiles', items: [{ label: 'A Column Of 20 Reds', value: '20 x 5 = 100', tone: 'cyan' }] },
      ], [
        'Three Reds Plus Two Whites Make Seventeen. A Column Of Twenty Reds Is One Hundred.',
      ]),
      frame('All-In', [
        { type: 'table', pot: 'Pot: 40 Chips', note: 'Your Turn', seats: [
          seat('', 'You', { hero: true, avatar: 'shark', start: 50, chips: 50 }),
          seat('', 'Seat Two', { avatar: 'cowboy', action: 'All In 10', tone: 'red', start: 10, chips: 0, bet: 10 }),
          seat('', 'Seat Three', { avatar: 'detective', action: 'All In 30', tone: 'red', start: 30, chips: 0, bet: 30 }),
        ] },
      ], [
        'Going All-In Means Putting In Every Chip You Have Left.',
        'Seat Two Is All-In For Ten. Seat Three Puts In Thirty, And You Have Fifty.',
      ]),
      frame('Main Pot And Side Pot', [
        { type: 'formula', lines: ['Main Pot: 10 + 10 + 10 = 30', 'Side Pot: 20 + 20 = 40', 'Back To You: 50 - 30 = 20'] },
        { type: 'tiles', items: [
          { label: 'Main Pot Of 30', value: 'All Three Can Win', tone: 'cyan' },
          { label: 'Side Pot Of 40', value: 'You Or Seat Three', tone: 'green' },
        ] },
      ], [
        'Ten From Each Player Builds A Thirty-Chip Main Pot That All Three Can Win.',
        'Your Next Twenty And Seat Three\'s Next Twenty Build A Forty-Chip Side Pot.',
        'Only You And Seat Three Can Win It. Your Unmatched Twenty Comes Back To You.',
      ]),
    ],
  },

  'hand-rankings-ladder': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'The Ten Poker Hands And Where An Ace Fits',
    topics: ['spot-a-pair', 'stronger-hands', 'where-an-ace-fits'],
    frames: [
      frame('Weakest First', [
        { type: 'hands', rows: [
          { label: '1. High Card', cards: ['Ah', 'Jd', '8s', '5c', '2d'], makes: 'High Card' },
          { label: '2. One Pair', cards: ['9s', '9h', 'Kd', '6c', '2h'], hi: [0, 1], makes: 'One Pair' },
          { label: '3. Two Pair', cards: ['Ks', 'Kh', '4d', '4c', '9s'], hi: [0, 1, 2, 3], makes: 'Two Pair' },
          { label: '4. Three Of A Kind', cards: ['7s', '7h', '7d', 'Kc', '9h'], hi: [0, 1, 2], makes: 'Three Of A Kind' },
          { label: '5. Straight', cards: ['5h', '6c', '7d', '8s', '9h'], makes: 'Straight' },
          { label: '6. Flush', cards: ['Ah', 'Jh', '8h', '4h', '2h'], makes: 'Flush' },
        ] },
      ], [
        'At Showdown Compare The Hands From Weakest To Strongest.',
        'High Card, One Pair, Two Pair, Three Of A Kind, Straight, Flush.',
      ]),
      frame('The Strongest Hands', [
        { type: 'hands', rows: [
          { label: '7. Full House', cards: ['Qs', 'Qh', 'Qd', '5c', '5h'], makes: 'Full House' },
          { label: '8. Four Of A Kind', cards: ['8s', '8h', '8d', '8c', 'Kd'], hi: [0, 1, 2, 3], makes: 'Four Of A Kind' },
          { label: '9. Straight Flush', cards: ['5s', '6s', '7s', '8s', '9s'], makes: 'Straight Flush' },
          { label: '10. Royal Flush', note: 'Ten Through Ace In One Suit', tone: 'green', cards: ['Th', 'Jh', 'Qh', 'Kh', 'Ah'], makes: 'Royal Flush' },
        ] },
      ], [
        'Full House, Four Of A Kind, Straight Flush, And The Royal Flush At The Top.',
        'A Royal Flush Is The Highest Straight Flush: Ten Through Ace In One Suit.',
      ]),
      frame('A Flush Beats A Straight', [
        { type: 'hands', rows: [
          { label: 'Flush', note: 'Five Cards Of One Suit: Wins', tone: 'green', cards: ['Ah', 'Jh', '8h', '4h', '2h'], makes: 'Flush', wins: true },
          { label: 'Straight', note: 'Five Ranks In A Row', cards: ['5d', '6c', '7d', '8s', '9c'], makes: 'Straight', wins: false },
        ] },
      ], [
        'A Flush Beats A Straight: Five Cards Of One Suit Are Harder To Make Than Five In A Row.',
      ]),
      frame('Where An Ace Fits', [
        { type: 'hands', rows: [
          { label: 'Ace Plays Low', note: 'The Wheel: A Straight', tone: 'green', cards: ['Ad', '2c', '3h', '4s', '5d'], makes: 'Straight' },
          { label: 'Ace Plays High', note: 'Ten To Ace: A Straight', tone: 'green', cards: ['Ts', 'Jd', 'Qh', 'Kc', 'As'], makes: 'Straight' },
          { label: 'No Wrap-Around', note: 'Just Ace-High', tone: 'red', cards: ['Qd', 'Kc', 'Ah', '2s', '3d'], makes: 'High Card' },
        ] },
      ], [
        'An Ace Plays Low In Ace-Two-Three-Four-Five, Called The Wheel.',
        'It Plays High In Ten-Jack-Queen-King-Ace. It Never Wraps Around.',
        'Queen-King-Ace-Two-Three In Mixed Suits Is Just Ace-High.',
      ]),
    ],
  },

  'table-talk-decoded': {
    kind: 'lesson',
    migrated: '2026-12-11',
    title: 'Plain-English Table Talk From Deal To River',
    topics: ['read-a-hand-name', 'name-the-first-bets', 'name-bets-after-the-flop', 'describe-the-board', 'table-talk'],
    frames: [
      frame('Hand Names', [
        { type: 'cards', groups: [
          { label: 'AKs: Suited, One Suit', cards: ['As', 'Ks'], hi: [0, 1] },
          { label: 'AKo: Offsuit, Two Suits', cards: ['Ah', 'Kc'] },
        ] },
      ], [
        'Suited Hands End With A Lowercase “s”, And Offsuit Hands With A Lowercase “o”.',
      ]),
      frame('The First Bets', [
        { type: 'list', done: 3, items: ['Limp: Just Call The Big Blind', 'Open: The First Raise', 'Three-Bet: A Re-Raise'] },
      ], [
        'Calling The Blind Is A Limp. Raising First Is An Open. Re-Raising Is A Three-Bet.',
      ]),
      frame('Describe The Board', [
        { type: 'cards', groups: [
          { label: 'Dry: King-Seven-Two Rainbow', cards: ['Ks', '7d', '2c'] },
          { label: 'Wet: Jack-Ten-Eight, Two Hearts', cards: ['Jh', 'Th', '8c'], hi: [0, 1] },
        ] },
      ], [
        'King-Seven-Two Rainbow Is Dry, With Few Draws.',
        'Jack-Ten-Eight With Two Hearts Is Wet, With Many Draws.',
      ]),
      frame('After The Flop', [
        { type: 'tiles', items: [{ label: 'A Flop Bet By The Preflop Raiser', value: 'Continuation Bet', tone: 'green' }] },
      ], [
        'Betting As The Preflop Raiser Is A Continuation Bet.',
      ]),
      frame('Table Talk', [
        { type: 'list', done: 2, items: ['Muck: Fold Face-Down, No Show', 'Cooler: Two Monster Hands Collide'] },
      ], [
        'Mucking Means Folding Face-Down Without Showing.',
        'A Cooler Is Two Monster Hands Colliding, Where Losing Chips Was Unavoidable.',
      ]),
    ],
  },

  'first-live-table': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'Your First Live Table',
    topics: ['call-with-one-chip', 'bet-in-one-motion', 'say-what-you-mean', 'protect-your-cards', 'show-for-the-pot', 'move-chips-clearly', 'before-your-first-visit', 'join-a-live-table', 'rehearse-first-session'],
    frames: [
      frame('Before You Go', [
        { type: 'list', done: 3, items: ['The Game: No-Limit Hold\'em', 'Know The Buy-In', 'Bring Photo ID'] },
      ], [
        'Before You Go, Check The Game Is No-Limit Hold\'em, Know The Buy-In, And Bring Photo ID.',
      ]),
      frame('Arrive And Sit Down', [
        { type: 'list', done: 3, items: ['Give Your Name At The Desk', 'Buy Chips At The Cage', 'Wait For The Big Blind'] },
      ], [
        'Give Your Name At The Desk, Buy Chips At The Cage, And Wait For The Big Blind.',
      ]),
      frame('One Oversized Chip', [
        { type: 'table', pot: 'Facing A Bet Of 5', note: 'In Most Rooms: A Call', seats: [
          seat('', 'You', { hero: true, avatar: 'shark', action: 'One Silent 25 Chip', tone: 'blue', chips: 175, bet: 25 }),
          seat('', 'Opponent', { avatar: 'cowboy', action: 'Bet 5', tone: 'green', chips: 195, bet: 5 }),
        ] },
      ], [
        'Facing A Bet, One Oversized Chip Put Out Silently Is A Call.',
      ]),
      frame('What One Silent Chip Means', [
        { type: 'tiles', items: [
          { label: 'Facing A Bet Of 5', value: 'A Call Of 5', tone: 'cyan' },
          { label: 'Nobody Has Bet', value: 'A Bet Of 25', tone: 'green' },
        ] },
        { type: 'formula', lines: ['After A Call, Your Change Is', '25 - 5 = 20'] },
      ], [
        'When Nobody Has Bet After The Flop, That Same Chip Bets Its Full Value.',
      ]),
      frame('Raise Out Loud', [
        { type: 'list', done: 2, items: ['Say: Raise To, And The Total', 'Move Your Chips In One Motion'] },
      ], [
        'To Raise, Say Raise To And The Total First. Then Move Your Chips In One Motion.',
      ]),
      frame('Protect Your Cards', [
        { type: 'list', done: 3, items: ['Keep Your Cards On The Felt', 'Peek At The Near Corners', 'Rest A Chip On Top'] },
      ], [
        'Keep Your Cards On The Felt. Peek At The Near Corners And Rest A Chip On Top.',
      ]),
      frame('Bet And Show Clearly', [
        { type: 'list', done: 3, items: ['Stack Your Bet In Front Of You', 'Showdown: Both Cards Face Up', 'Let The Dealer Read Them'] },
      ], [
        'Stack Your Bet In Front Of You. At Showdown, Table Both Cards Face Up.',
        'Let The Dealer Read Them.',
      ]),
    ],
  },

  'price-a-draw': {
    kind: 'lesson',
    migrated: '2026-12-11',
    title: 'Price A Draw On The Turn',
    topics: ['count-helpful-cards', 'estimate-a-draw', 'price-of-a-call', 'beyond-one-result'],
    frames: [
      frame('Count Your Outs', [
        { type: 'cards', groups: [
          { label: 'Your Hand', cards: ['Ah', '5h'], hi: [0, 1] },
          { label: 'The Board On The Turn', cards: ['Ks', '9h', '3h', '2c'], hi: [1, 2] },
        ] },
        { type: 'tiles', items: [{ label: 'Hearts Left + Fours That Are Not Hearts', value: '9 + 3 = 12 Outs', tone: 'green' }] },
      ], [
        'You Hold Ace-Five Of Hearts On King-Nine-Three-Two With Two Hearts.',
        'Nine Remaining Hearts Plus Three Non-Heart Fours Give Twelve Clean Outs.',
      ]),
      frame('Outs To A Percent', [
        { type: 'formula', lines: ['12 Outs, 1 Card To Come', '12 x 2 = 24%'] },
      ], [
        'With One Card To Come, Twelve Outs Times Two Is About Twenty-Four Percent.',
      ]),
      frame('The Bet You Face', [
        { type: 'table', pot: 'Pot: 40 Chips', note: 'Facing A Bet Of 20', board: ['Ks', '9h', '3h', '2c'], seats: [
          seat('', 'You', { hero: true, avatar: 'shark', chips: 190, inPot: 10, heroCards: ['Ah', '5h'] }),
          seat('', 'Opponent', { avatar: 'cowboy', action: 'Bet 20', tone: 'green', chips: 170, bet: 20, inPot: 10 }),
        ] },
      ], [
        'Facing A Twenty-Chip Bet Into Twenty, Calling Twenty Builds A Sixty-Chip Final Pot.',
      ]),
      frame('Price Against Chance', [
        { type: 'formula', lines: ['Call 20 For A Final Pot Of 60', '20 / 60 = 33.3%'] },
        { type: 'tiles', items: [
          { label: 'Your Chance', value: '24%', tone: 'red' },
          { label: 'The Price', value: '33.3%', tone: 'cyan' },
        ] },
        { type: 'list', done: 1, items: ['24% Is Below 33.3%: Fold'] },
      ], [
        'Twenty Divided By Sixty Means The Price Is Thirty-Three Point Three Percent.',
        'Twenty-Four Percent Is Below That Price, So Folding Saves Chips In The Long Term.',
        'Discipline Beats Chasing Bad Prices.',
      ]),
    ],
  },

  'starting-hand-chart-and-dominance': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'Reading The 13x13 Chart And Avoiding Dominated Hands',
    topics: ['read-a-starting-hand-chart', 'compare-starting-hands', 'connected-cards', 'second-best-pair', 'fold-and-wait'],
    frames: [
      frame('Pairs On The Diagonal', [
        { type: 'matrix', shade: ['pairs'] },
      ], [
        'On The Thirteen-By-Thirteen Chart, Pocket Pairs Run Down The Diagonal.',
      ]),
      frame('Suited Above, Offsuit Below', [
        { type: 'matrix', shade: ['pairs', 'suited', 'offsuit'] },
      ], [
        'Suited Hands Sit Above It, And Offsuit Hands Sit Below It.',
      ]),
      frame('A Dominated Ace', [
        { type: 'hands', board: ['Ah', '9s', '4c', 'Jd', '2s'], rows: [
          { label: 'The Board', cards: ['Ah', '9s', '4c', 'Jd', '2s'], isBoard: true, hi: [0] },
          { label: 'You: Ace-Seven Offsuit', note: 'Pair Of Aces, Seven Kicker', cards: ['As', '7d'], hi: [1], makes: 'One Pair', wins: false },
          { label: 'Opponent: Ace-Queen', note: 'Pair Of Aces, Queen Kicker: Wins', tone: 'green', cards: ['Ac', 'Qh'], hi: [1], makes: 'One Pair', wins: true },
        ] },
      ], [
        'Ace-Seven Offsuit Looks Tempting, But Against Ace-Queen It Is Dominated.',
        'When You Both Pair The Ace, Their Queen Beats Your Seven.',
      ]),
      frame('Connected And Suited', [
        { type: 'cards', groups: [
          { label: 'Nine-Eight Of Spades: Connected, Suited', cards: ['9s', '8s'], hi: [0, 1] },
          { label: 'Nine-Three: Rarely Connects', cards: ['9d', '3c'], dim: [0, 1] },
        ] },
      ], [
        'Connected Suited Hands Like Nine-Eight Of Spades Can Make Straights And Flushes.',
        'Nine-Three Rarely Connects. From Early Seats, Fold Weak Offsuit Aces.',
      ]),
      frame('Fold And Wait', [
        { type: 'list', done: 3, items: ['Early Seat, Weak Offsuit Ace: Fold', 'Watch The Table', 'Wait For A Better Spot'] },
      ], [
        'Watch The Table And Wait For A Better Spot.',
      ]),
    ],
  },

  'open-raising-by-position': {
    kind: 'lesson',
    migrated: '2026-12-11',
    title: 'First In: Expanding Ranges From UTG To Button',
    topics: ['be-first-to-raise', 'open-early-position', 'open-middle-position', 'open-late-position', 'opening-size'],
    frames: [
      frame('Raise First In', [
        { type: 'tiles', items: [
          { label: 'Everyone Folded To You', value: 'Open-Raise', tone: 'green' },
          { label: 'Just Calling The Blind', value: 'Skip The Limp', tone: 'red' },
        ] },
      ], [
        'When Folded To You, Open-Raise Instead Of Limping.',
      ]),
      frame('Under The Gun: Tight', [
        { type: 'table', pot: 'Open About 15% Of Hands', note: '5 Players Act Behind You', dealer: 'BTN', seats: sixSeats('UTG', {
          SB: { chips: 199, bet: 1 }, BB: { chips: 198, bet: 2 },
        }) },
      ], [
        'From Under The Gun, Open Only Your Top Fifteen Percent, Because Five Players Act Behind.',
      ]),
      frame('The Button: Wide', [
        { type: 'table', pot: 'Open About 45% Of Hands', note: 'Only 2 Blinds Behind You', dealer: 'BTN', seats: sixSeats('BTN', {
          SB: { chips: 199, bet: 1 }, BB: { chips: 198, bet: 2 },
          UTG: { folded: true }, HJ: { folded: true }, CO: { folded: true },
        }) },
      ], [
        'When Action Folds To The Button, Only Two Blinds Remain.',
        'Expand Smoothly To Forty-Five Percent, Stealing Blinds And Playing Postflop In Position.',
      ]),
      frame('Choose A Size', [
        { type: 'tiles', items: [
          { label: 'Online', value: '2.5 Big Blinds', tone: 'cyan' },
          { label: 'Live', value: '3 Big Blinds', tone: 'green' },
        ] },
        { type: 'formula', lines: ['Add 1 Big Blind For Each Limper', 'Live, 2 Limpers: 3 + 2 = 5'] },
      ], [
        'Open To Two-Point-Five Big Blinds Online Or Three Big Blinds Live.',
        'Add One Extra Big Blind For Every Limper Already In The Pot.',
      ]),
    ],
  },

  'facing-raises-3bets-and-squeezes': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'Facing An Open: Fold, Call In Position, 3-Bet Or Squeeze',
    topics: ['face-an-opening-raise', 'understand-a-re-raise', 'raise-after-raise-and-call', 'think-before-calling'],
    frames: [
      frame('Facing A Raise', [
        { type: 'tiles', items: [
          { label: 'To Call A Raise You Need', value: 'A Stronger Hand', tone: 'cyan' },
          { label: 'An Early-Position Raise', value: 'Most Respect', tone: 'red' },
        ] },
      ], [
        'Facing A Raise, You Need A Stronger Hand To Call Than To Open.',
        'An Early-Position Raise Deserves The Most Respect.',
      ]),
      frame('Count The Bets', [
        { type: 'list', done: 3, items: ['First Bet: The Big Blind', 'Second Bet: The Open', 'Third Bet: The Three-Bet'] },
      ], [
        'The Big Blind Is The First Bet, The Open Is The Second, And The Re-Raise Is A Three-Bet.',
      ]),
      frame('Three-Bet For Value', [
        { type: 'hands', rows: [
          { label: 'Pocket Aces', cards: ['As', 'Ah'] },
          { label: 'Pocket Kings', cards: ['Kd', 'Kc'] },
          { label: 'Pocket Queens', cards: ['Qs', 'Qh'] },
          { label: 'Ace-King', cards: ['Ad', 'Kh'] },
        ] },
      ], [
        'Three-Bet Queens Or Better And Ace-King For Value In This Example.',
      ]),
      frame('Size The Three-Bet', [
        { type: 'tiles', items: [
          { label: 'In Position', value: '3 Times The Open', tone: 'green' },
          { label: 'Out Of Position', value: '4 Times The Open', tone: 'cyan' },
        ] },
      ], [
        'Make It About Three Times The Open In Position And Four Times Out Of Position.',
      ]),
      frame('The Squeeze', [
        { type: 'formula', lines: ['Open 2.5, One Caller', '2.5 x 3 = 7.5', '7.5 + 2.5 = 10 Big Blinds'] },
        { type: 'list', done: 2, items: ['An Open, Then A Call', 'Your Three-Bet Is A Squeeze'] },
      ], [
        'After An Open And A Call, A Three-Bet Is A Squeeze. Add Two To Three Big Blinds Per Caller.',
        'Over A Two-And-A-Half Open And One Caller, Squeeze To About Ten In Position.',
      ]),
      frame('In The Small Blind', [
        { type: 'tiles', items: [
          { label: 'Small Blind', value: 'Three-Bet Or Fold', tone: 'red' },
          { label: 'Save Most Calls For', value: 'Button And Big Blind', tone: 'green' },
        ] },
      ], [
        'In The Small Blind, Three-Bet Or Fold. Save Most Calls For The Button And Big Blind.',
      ]),
    ],
  },

  'stack-to-pot-ratio-commitment': {
    kind: 'lesson',
    migrated: '2026-12-11',
    title: 'Stack-To-Pot Ratio (SPR): When One Pair Is Committed',
    topics: ['stacks-and-the-pot'],
    frames: [
      frame('What SPR Means', [
        { type: 'formula', lines: ['Stack-To-Pot Ratio (SPR)', 'Smaller Stack / Flop Pot'] },
      ], [
        'Stack-To-Pot Ratio, Or SPR, Divides The Smaller Active Stack By The Flop Pot.',
      ]),
      frame('SPR 2: Committed', [
        { type: 'table', start: 50, pot: 'Pot: 20 Chips', note: 'SPR: 40 / 20 = 2', board: ['Ah', '8c', '3d'], seats: [
          seat('', 'You', { hero: true, avatar: 'shark', chips: 40, inPot: 10, heroCards: ['As', 'Jd'] }),
          seat('', 'Opponent', { avatar: 'cowboy', chips: 40, inPot: 10 }),
        ] },
      ], [
        'With Forty Chips Behind And A Twenty-Chip Pot, SPR Is Two.',
        'At SPR Two, Top Pair Is Happily Committed.',
      ]),
      frame('SPR 10: Slow Down', [
        { type: 'table', start: 210, pot: 'Pot: 20 Chips', note: 'SPR: 200 / 20 = 10', board: ['Ah', '8c', '3d'], seats: [
          seat('', 'You', { hero: true, avatar: 'shark', chips: 200, inPot: 10, heroCards: ['As', 'Jd'] }),
          seat('', 'Opponent', { avatar: 'cowboy', chips: 200, inPot: 10 }),
        ] },
      ], [
        'Hold The Same Top Pair With Two Hundred Chips Behind And Twenty In The Pot.',
        'At SPR Ten, Slow Down Against Big Raises, Because Deep Stacks Favor Sets And Two Pair.',
      ]),
    ],
  },

  'player-archetypes-and-exploits': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'Spotting Player Types And Adjusting Cleanly',
    topics: ['playing-patterns', 'frequent-callers', 'selective-opponents', 'frequent-raisers', 'comfortable-table'],
    frames: [
      frame('Two Questions', [
        { type: 'list', done: 2, items: ['How Many Hands Do They Play?', 'Do They Call, Or Bet And Raise?'] },
      ], [
        'How Many Hands Does A Player Play? Do They Mostly Call, Or Bet And Raise?',
      ]),
      frame('Four Player Types', [
        { type: 'tiles', items: [
          { label: 'Calling Station', value: 'Calls Too Much', tone: 'cyan' },
          { label: 'Nit', value: 'Folds Too Much', tone: 'white' },
          { label: 'Maniac', value: 'Raises Anything', tone: 'red' },
          { label: 'TAG', value: 'Few Hands, Aggressive', tone: 'green' },
        ] },
      ], [
        'A Calling Station Calls Too Much. A Nit Folds Too Much.',
        'A Maniac Bets And Raises With Almost Anything. A TAG Plays Few Hands Aggressively.',
      ]),
      frame('Adjust To Each', [
        { type: 'list', done: 3, items: ['Calling Station: Value Bet', 'Nit: Steal, Believe Their Raises', 'Maniac: Let Them Bet Into You'] },
      ], [
        'Value Bet The Calling Station. Avoid Bluffs They Are Likely To Call.',
        'Steal From The Nit, But Believe Their Raises.',
        'Against A Maniac, Play Stronger Hands And Let Them Bet Into You.',
      ]),
      frame('Pick Your Seat', [
        { type: 'table', pot: 'Sit To Their Left', seats: [
          seat('', 'You', { hero: true, avatar: 'shark', action: 'You Act After Them', tone: 'green' }),
          seat('', 'Player', { avatar: 'cowboy' }),
          seat('', 'Player', { avatar: 'detective' }),
          seat('', 'Player', { avatar: 'knight' }),
          seat('', 'Player', { avatar: 'fox' }),
          seat('', 'Loose Player', { avatar: 'viking', action: 'Acts Before You', tone: 'red' }),
        ] },
      ], [
        'Sit To Their Left When You Can So They Usually Act Before You.',
        'Treat Every Label As A Clue You Can Revise.',
      ]),
    ],
  },

  'tournament-stacks-and-push-fold': {
    kind: 'lesson',
    migrated: '2026-12-11',
    title: 'Tournament Stacks In Big Blinds And Short-Stack Push/Fold',
    topics: ['cash-games-and-tournaments', 'tournament-stack', 'short-stack'],
    frames: [
      frame('Measure In Big Blinds', [
        { type: 'formula', lines: ['15,000 / 500 = 30 Big Blinds', '15,000 / 1,000 = 15 Big Blinds', '15,000 / 1,500 = 10 Big Blinds'] },
        { type: 'tiles', items: [{ label: 'Same Chips, Rising Blinds', value: '30, Then 15, Then 10', tone: 'cyan' }] },
      ], [
        'In A Tournament, Fifteen Thousand Chips Is Thirty Big Blinds At Five Hundred.',
        'It Is Fifteen Big Blinds At One Thousand, Then Ten At Fifteen Hundred.',
        'Your Stack Shrank Without Losing A Hand.',
      ]),
      frame('Twelve Big Blinds', [
        { type: 'formula', lines: ['Raise To 3, Then Fold', '3 / 12 = 25% Of Your Stack'] },
        { type: 'tiles', items: [{ label: 'With A Short Stack', value: 'All-In Or Fold', tone: 'green' }] },
      ], [
        'With Twelve Big Blinds, Raising To Three And Folding Wastes A Quarter Of Your Stack.',
        'Moving All-In Makes Opponents Fold More Often And Can Win The Blinds Right Away.',
      ]),
    ],
  },

  'icm-money-bubble-and-final-tables': {
    kind: 'lesson',
    migrated: '2026-12-11',
    title: 'ICM Survival: The Money Bubble And Final Tables',
    topics: ['money-bubble', 'final-table'],
    frames: [
      frame('The Money Bubble', [
        { type: 'tiles', items: [
          { label: 'Players Left', value: '6', tone: 'white' },
          { label: 'Places Paid', value: '5', tone: 'green' },
        ] },
        { type: 'list', done: 1, items: ['The Next Player Out Wins Nothing'] },
      ], [
        'With Six Players Left And Five Paid, The Next Player Out Wins Nothing.',
        'That Point Is Called The Money Bubble.',
      ]),
      frame('Chips Are Not Prize Money', [
        { type: 'tiles', items: [
          { label: 'Lose Your Stack', value: 'You Are Out', tone: 'red' },
          { label: 'Double Your Stack', value: 'Not Double The Prize', tone: 'cyan' },
        ] },
        { type: 'list', done: 1, items: ['ICM: The Independent Chip Model'] },
      ], [
        'Near The Prizes, Losing Your Stack Can Cost More Prize Value Than Doubling It Adds.',
        'The Independent Chip Model, Or ICM, Puts Numbers On That.',
        'So Calling An All-In Near The Bubble Needs A Much Stronger Hand Than Usual.',
      ]),
      frame('At The Final Table', [
        { type: 'list', done: 3, items: ['Chip Leader: Applies Pressure', 'Medium Stack: Avoids Close All-Ins', 'Very Short Stack: Shoves First'] },
      ], [
        'At A Final Table, Medium Stacks Avoid Close All-Ins While A Short Stack Is Still In.',
        'The Leader Applies Pressure, And A Very Short Stack Shoves Before It Runs Out.',
      ]),
    ],
  },

  'play-budget-variance-and-ev-review': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'Play Budget, Variance And Decision-First Review',
    topics: ['play-budget', 'ups-and-downs', 'review-the-decision'],
    frames: [
      frame('Play Responsibly', [
        { type: 'list', done: 3, items: ['Adults Only, Where The Law Allows', 'Money You Can Afford To Lose', 'Smarter.Poker: Play Credits Only'] },
      ], [
        'Only Play For Real Money As An Adult Where Local Law Allows It.',
        'Use Money You Can Afford To Lose. Smarter.Poker Itself Uses Play Credits Only.',
      ]),
      frame('Common Budget Guidelines', [
        { type: 'tiles', items: [
          { label: 'Cash Games', value: '20 To 30 Buy-Ins', tone: 'cyan' },
          { label: 'Tournaments', value: '50 To 100 Buy-Ins', tone: 'green' },
        ] },
        { type: 'list', done: 1, items: ['No Guideline Is A Guarantee'] },
      ], [
        'Common Guidelines Are Twenty To Thirty Buy-Ins For Cash Games.',
        'For Tournaments, Fifty To One Hundred Is A Common Starting Range.',
        'No Guideline Guarantees Your Money Will Last.',
      ]),
      frame('Ups And Downs', [
        { type: 'hands', rows: [
          { label: 'Pocket Aces', note: 'Win About 82 Times In 100', tone: 'green', cards: ['As', 'Ah'] },
          { label: 'Pocket Kings', note: 'Win About 18 Times In 100', cards: ['Kd', 'Kc'] },
        ] },
        { type: 'formula', lines: ['All The Chips In Before The Flop', '82 + 18 = 100'] },
      ], [
        'Pocket Aces Against Pocket Kings Before The Flop Win About Eighty-Two Percent.',
        'Kings Still Win Almost One Time In Five. A King On The River Can Cost You The Pot.',
      ]),
      frame('Judge The Decision', [
        { type: 'tiles', items: [
          { label: 'Judge', value: 'The Decision', tone: 'green' },
          { label: 'Not', value: 'The Result', tone: 'red' },
        ] },
      ], [
        'Judge The Decision By What You Knew When You Made It.',
      ]),
    ],
  },

  'four-step-hand-checklist-and-logging': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'Your Hand Checklist And Fifteen-Second Hand Notes',
    topics: ['hand-checklist', 'record-a-hand'],
    frames: [
      frame('Before The Flop', [
        { type: 'list', done: 4, items: ['Your Seat', 'The Action Before You', 'Your Hand', 'The Stacks'] },
      ], [
        'Before The Flop, Check Your Seat, The Action Before You, Your Hand, And The Stacks.',
      ]),
      frame('On Every New Card', [
        { type: 'list', done: 5, items: ['What Do You Have?', 'What Could Beat You?', 'What Does It Cost?', 'Who Are You Playing?', 'Why Would You Bet?'] },
      ], [
        'On Every New Card, Ask What You Have, What Could Beat You, And What It Costs.',
        'Who Are You Playing, And Why Would You Bet?',
      ]),
      frame('A Fifteen-Second Hand Note', [
        { type: 'list', done: 4, items: ['Stakes, Stacks And Seats', 'Your Cards And The Board', 'Every Bet In Order', 'The Result, Last'] },
      ], [
        'After The Hand, Take Fifteen Seconds To Note The Stakes, Both Stacks And The Seats.',
        'Write Your Cards, The Board, And Every Bet In Order.',
        'Log The Hands Where You Were Unsure, Even If The Pot Was Small.',
        'Write The Result Last.',
      ]),
    ],
  },

  'ten-graduation-spot-rehearsals': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'Final Rehearsal: Five Common Decisions And Five New Situations',
    topics: ['five-common-decisions', 'five-new-situations'],
    frames: [
      frame('Five Common Decisions', [
        { type: 'list', done: 5, items: ['Price A Flush Draw', 'Bet Small On A Dry Flop', 'Raise Three Of A Kind, Busy Board', 'Check Back A Medium Top Pair', 'Value Bet The River'] },
      ], [
        'Try These Ten Course Examples. First, Price A Flush Draw Before You Call.',
        'Bet Small On A Dry Flop. Raise Three Of A Kind On A Busy Board.',
        'Check Back A Medium Top Pair. Value Bet The River When Worse Hands Can Call.',
      ]),
      frame('Five New Situations', [
        { type: 'list', done: 5, items: ['Nothing, Three Opponents: Give Up', 'Calling Station: Bet Big For Value', 'Quiet Check-Raise: Fold Kings', 'Ten Big Blinds, Button: Shove', 'On The Bubble: Fold Ace-Jack'] },
      ], [
        'With Nothing Against Three Opponents, Give Up. Bet Big For Value Against A Calling Station.',
        'In The Course\'s Turn Example, Fold Kings To A Quiet Player\'s Check-Raise.',
        'In The Short-Stack Example, Shove Ten Big Blinds From The Button.',
        'In The Bubble Example, Fold Ace-Jack. The Stacks And Prizes Change The Answer.',
      ]),
    ],
  },

  'first-real-session': {
    kind: 'lesson',
    migrated: '2026-12-11',
    spanish: true,
    title: 'Play Your First Real Session',
    topics: ['first-real-session'],
    frames: [
      frame('Plan Before You Play', [
        { type: 'list', done: 3, items: ['A Budget You Can Afford To Lose', 'The Smallest Stakes', 'One Focus'] },
      ], [
        'Plan A Budget You Can Afford To Lose. Choose The Smallest Stakes And One Focus.',
      ]),
      frame('Set Your Limits', [
        { type: 'tiles', items: [
          { label: 'Stop Time', value: 'After 2 Hours', tone: 'cyan' },
          { label: 'Stop-Loss', value: '1 Buy-In', tone: 'red' },
        ] },
      ], [
        'Set A Stop Time And A Stop-Loss Before You Play.',
        'At A One-Two Cash Game, You Might Stop After Two Hours Or After Losing One Buy-In.',
      ]),
      frame('Adults Only', [
        { type: 'list', done: 3, items: ['Real Money Is For Adults Only', 'Check The Local Law', 'Bring Photo ID'] },
      ], [
        'Real-Money Poker Is For Adults Only. Check The Local Law And Bring Photo ID.',
      ]),
      frame('At The Table', [
        { type: 'list', done: 4, items: ['Run Your Checklist Every Hand', 'Play Tight From Early Seats', 'Value Bet Callers', 'Respect Big Raises'] },
      ], [
        'At The Table, Run Your Checklist Every Hand. Play Tight From Early Seats.',
        'Value Bet Callers And Respect Big Raises. Stop At Your Limits Or At The First Sign Of Tilt.',
      ]),
      frame('Afterward', [
        { type: 'list', done: 2, items: ['Grade Two Or Three Hands', 'Judge The Decision, Not The Result'] },
      ], [
        'Afterward, Grade Two Or Three Hands By The Decision, Whatever The Result.',
        'Nobody Wins Every Session, And No Course Can Promise Profit.',
      ]),
    ],
  },
});
