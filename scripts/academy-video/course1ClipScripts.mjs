/**
 * COURSE 1 CLIP RE-SHOOT SCRIPTS (2026-12-10 video-to-page audit, R1 to R14)
 * ===========================================================================
 * .agent/audits/2026-12-10-academy-video-page-audit.md lists fourteen Course 1
 * clips (fifteen lesson pairings) whose narration, captions or burned-in
 * header did not match the page they play on. The originals were made with a
 * Remotion project that is not in this repository, so each clip is re-made
 * here from a script that teaches exactly what its page teaches.
 *
 * Every frame is a full picture drawn by renderCourse1Clips.mjs (SVG,
 * rasterized with rsvg-convert) and holds while its cues are spoken. Each cue
 * is one caption cue and one narration recording (narrateCourse1Clips.py,
 * Kokoro-82M voice af_heart), so the captions, the transcript and the voice
 * are the same words.
 *
 * Kinds:
 *   lesson      public/academy/clips, listed in lessonVideos.json; `topics`
 *               are the lessons it plays in (lessonRegistry.mjs). Captions are
 *               Title Case, like every published worked-example clip.
 *   bonus       public/academy/clips, listed in academyBonusVideos.json.
 *   foundation  public/academy/foundations, a narrated card clip on a lesson
 *               1.1.1 reader page. Captions are sentence case, like the other
 *               foundation clips, and the picture is the 720x540 card layout.
 *
 * Visual types (renderCourse1Clips.mjs): table, buttons, cards, tiles, list,
 * formula, online. Card codes are rank + suit (As, Td, 9h) and are drawn
 * with the real card art in public/cards.
 *
 * Re-made clips carry English captions only (owner: no Spanish work now). The
 * slugs here are the English-only clips in src/content/academy/englishOnlyClips.mjs,
 * so no Spanish track recorded for an older cut is ever served out of sync.
 * ===========================================================================
 */

const frame = (step, visuals, cues) => ({ step, visuals, cues });

const seat = (tag, name, extra = {}) => ({ tag, name, chips: 198, ...extra });

export const COURSE1_CLIP_SCRIPTS = Object.freeze({
  'your-turn': {
    kind: 'lesson',
    audit: 'R1',
    title: 'Your Turn And Your Price',
    topics: ['the-five-actions', 'size-a-legal-raise', 'defend-the-big-blind'],
    frames: [
      frame('When Nobody Has Bet', [
        { type: 'table', pot: 'Pot: 6 Chips', note: 'No Raise Yet', dealer: 'BTN', seats: [
          seat('BB', 'You', { hero: true, avatar: 'shark', bet: 2, heroCards: ['Ad', '9d'] }),
          seat('BTN', 'Button', { avatar: 'cowboy', action: 'Call 2', tone: 'blue', bet: 2 }),
          seat('SB', 'Small Blind', { avatar: 'detective', action: 'Call 2', tone: 'blue', bet: 2 }),
        ] },
        { type: 'buttons', items: [
          { label: 'Fold', sub: 'Never When Checking Is Free', tone: 'red' },
          { label: 'Check', sub: 'Costs Nothing', tone: 'blue', on: true },
          { label: 'Bet', sub: 'At Least 1 Big Blind', tone: 'green' },
        ] },
      ], [
        'When It Is Your Turn, Ask: Has Anyone Bet This Round That I Have Not Matched?',
        'In The Big Blind With Two Chips Posted, Both Opponents Call Two. Nobody Has Raised.',
        'So You Can Check For Free Or Bet. Never Fold When Checking Is Free.',
      ]),
      frame('Facing A Raise', [
        { type: 'table', pot: 'Pot: 9 Chips', note: 'Facing A Bet Of 6', dealer: 'BTN', seats: [
          seat('BB', 'You', { hero: true, avatar: 'shark', bet: 2, heroCards: ['Ad', '9d'] }),
          seat('BTN', 'Button', { avatar: 'cowboy', action: 'Raise To 6', tone: 'blue', bet: 6, chips: 194 }),
          seat('SB', 'Small Blind', { avatar: 'detective', action: 'Fold', tone: 'gray', folded: true, chips: 199 }),
        ] },
        { type: 'buttons', items: [
          { label: 'Fold', sub: 'Your 2 Stay In The Pot', tone: 'red' },
          { label: 'Call', sub: '4 More Chips', tone: 'blue', on: true },
          { label: 'Raise', sub: 'Lesson 1.3.3', tone: 'green' },
        ] },
      ], [
        'Replay It: The Button Raises To Six And The Small Blind Folds.',
        'Facing A Bet, You Can No Longer Check. You Fold, Call Or Raise.',
        'Your Posted Two Counts Toward The Call, So Calling Six Costs Just Four More.',
      ]),
      frame('Lesson 1.3.3 · The Smallest Re-Raise', [
        { type: 'formula', lines: ['Last Raise: 2 To 6', 'The Jump Was 4', 'Smallest Re-Raise: 6 + 4 = 10'] },
        { type: 'tiles', items: [
          { label: 'Your New Chips', value: '8', tone: 'green' },
          { label: 'Your Total Bet', value: '10', tone: 'cyan' },
        ] },
      ], [
        'In A Later Lesson: The Raise Went From Two To Six, A Jump Of Four.',
        'So The Minimum Re-Raise Adds Four More, To Ten In Total.',
      ]),
    ],
  },

  'poker-formats-and-goals': {
    kind: 'lesson',
    audit: 'R2',
    title: 'Cash Tables, Tournaments, And Good Decisions',
    topics: ['choose-a-game-format'],
    frames: [
      frame('Two Ways To Play', [
        { type: 'tiles', items: [
          { label: 'Cash Game', value: 'Same Blinds', tone: 'green' },
          { label: 'Tournament', value: 'Rising Blinds', tone: 'cyan' },
        ] },
      ], [
        'Before You Sit Down, Check Whether The Game Is A Cash Game Or A Tournament.',
      ]),
      frame('Cash Game', [
        { type: 'list', done: 3, items: ['The Blinds Stay The Same', 'Your Chips Keep Their Value', 'Join Or Leave Between Hands'] },
      ], [
        'In A Cash Game, The Blinds Stay The Same And Your Chips Keep Their Value.',
        'You Can Join Or Leave Between Hands, And You Take Your Chips With You.',
      ]),
      frame('Tournament', [
        { type: 'list', done: 3, items: ['The Blinds Rise Over Time', 'Prizes Go By Finishing Place', 'Tournament Chips Cannot Be Cashed In'] },
      ], [
        'In A Tournament, The Blinds Rise Over Time Until You Are Out Or The Event Ends.',
        'Prizes Go By Finishing Place, And Tournament Chips Cannot Be Cashed In.',
      ]),
      frame('Choose What Fits', [
        { type: 'tiles', items: [
          { label: 'Plan For', value: 'Your Time', tone: 'cyan' },
          { label: 'Judge Yourself On', value: 'Decisions', tone: 'green' },
        ] },
      ], [
        'Pick The Format That Fits The Time You Have.',
        'Then Judge Yourself On Good Decisions, Not On One Lucky Or Unlucky Card.',
      ]),
    ],
  },

  'six-max-positions': {
    kind: 'lesson',
    audit: 'R3',
    title: 'Six Seats And The Power Of Acting Last',
    topics: ['find-your-seat', 'whose-turn-is-it', 'why-acting-last-helps', 'play-from-the-button', 'hands-by-position'],
    frames: [
      frame('Six Seat Names', [
        { type: 'table', pot: 'Six-Player Table', dealer: 'BTN', seats: [
          seat('BTN', 'Button', { hero: true, avatar: 'shark' }),
          seat('SB', 'Small Blind', { avatar: 'cowboy' }),
          seat('BB', 'Big Blind', { avatar: 'detective' }),
          seat('UTG', 'Under The Gun', { avatar: 'knight' }),
          seat('HJ', 'Hijack', { avatar: 'fox' }),
          seat('CO', 'Cutoff', { avatar: 'viking' }),
        ] },
      ], [
        'Your Seat Name Comes From The Dealer Button, Not The Number On Your Chair.',
        'Clockwise From The Button Sit The Small Blind, Big Blind, Under The Gun, Hijack And Cutoff.',
        'After Every Hand The Button Moves One Seat Clockwise, And The Seat Names Move With It.',
      ]),
      frame('Before The Flop', [
        { type: 'table', pot: 'Before The Flop', dealer: 'BTN', seats: [
          seat('BTN', 'Button', { hero: true, avatar: 'shark' }),
          seat('SB', 'Small Blind', { avatar: 'cowboy', bet: 1 }),
          seat('BB', 'Big Blind', { avatar: 'detective', bet: 2, action: 'Acts Last', tone: 'gray' }),
          seat('UTG', 'Under The Gun', { avatar: 'knight', action: 'Acts First', tone: 'green' }),
          seat('HJ', 'Hijack', { avatar: 'fox' }),
          seat('CO', 'Cutoff', { avatar: 'viking' }),
        ] },
      ], [
        'Before The Flop, Under The Gun Acts First And The Big Blind Acts Last.',
      ]),
      frame('After The Flop', [
        { type: 'table', pot: 'After The Flop', board: ['Qs', '8d', '3c'], dealer: 'BTN', seats: [
          seat('BTN', 'Button', { hero: true, avatar: 'shark', action: 'Acts Last', tone: 'green' }),
          seat('SB', 'Small Blind', { avatar: 'cowboy', action: 'Acts First', tone: 'blue' }),
          seat('BB', 'Big Blind', { avatar: 'detective' }),
          seat('UTG', 'Under The Gun', { avatar: 'knight' }),
          seat('HJ', 'Hijack', { avatar: 'fox' }),
          seat('CO', 'Cutoff', { avatar: 'viking' }),
        ] },
      ], [
        'After The Flop, The Small Blind Acts First And The Button Acts Last On Every Street.',
        'Acting Last Lets You See Whether The Others Check Or Bet Before You Decide.',
      ]),
      frame('Choose Hands By Seat', [
        { type: 'tiles', items: [
          { label: 'Under The Gun', value: '5 Players Behind', tone: 'red' },
          { label: 'Button', value: 'Only 2 Blinds Behind', tone: 'green' },
        ] },
        { type: 'list', done: 2, items: ['Early Seats: Fewer, Stronger Hands', 'Late Seats: More Hands When Folded To'] },
      ], [
        'Under The Gun Still Has Five Players Behind, So Play Only Your Strongest Hands There.',
        'On The Button Only The Blinds Remain, So You Can Play More Hands When Everyone Folds.',
      ]),
    ],
  },

  'etiquette-and-floor-safety': {
    kind: 'lesson',
    audit: 'R4',
    title: 'Clean Etiquette, Straddles, Calling The Floor And Playing Online',
    topics: ['let-each-player-decide', 'ask-for-a-ruling', 'keep-the-game-moving', 'take-your-seat-online', 'stack-and-count-chips', 'optional-rules'],
    frames: [
      frame('Wait For The Action', [
        { type: 'list', done: 3, items: ['Wait Until It Is Your Turn', 'Stay Quiet About Folded Cards', 'No Advice During A Hand'] },
      ], [
        'Wait Until The Action Reaches Your Seat, And Stay Quiet About Hands You Folded.',
        'Never Mention A Folded Card While Other Players Are Still In The Hand.',
      ]),
      frame('Big Chips In Front', [
        { type: 'tiles', items: [
          { label: 'Keep In Front', value: 'Big Chips', tone: 'green' },
          { label: 'Columns Of', value: '20 Chips', tone: 'cyan' },
        ] },
      ], [
        'Keep Your High-Denomination Chips Visible In Front Of Your Stack.',
      ]),
      frame('An Optional Straddle', [
        { type: 'tiles', items: [
          { label: 'Blinds In A 1/2 Game', value: '1 · 2', tone: 'white' },
          { label: 'With A Straddle', value: '1 · 2 · 4', tone: 'cyan' },
        ] },
      ], [
        'A Straddle Is An Optional Extra Blind, Usually Two Big Blinds, Posted Before The Deal.',
        'You Never Have To Straddle. Ask The Dealer How It Works First.',
      ]),
      frame('Floor, Please', [
        { type: 'list', done: 3, items: ['Hands Off Your Cards', 'Stay Calm', 'Say: Floor, Please'] },
      ], [
        'If An Action Is Unclear, Keep Your Hands Off Your Cards And Say: Floor, Please.',
      ]),
      frame('Playing Online', [
        { type: 'online', toCall: 4, raiseTo: 12, timeBank: 0.65 },
      ], [
        'Online, Check That Your Seat Is Highlighted And Read The Amount To Call Before You Tap.',
        'If You Need Longer, Use Your Extra Thinking Time, Called A Time Bank.',
      ]),
    ],
  },

  'flop-textures-and-range-advantage': {
    kind: 'lesson',
    audit: 'R5',
    title: 'Dry Vs Wet Flops, Range Advantage And Hand Buckets',
    topics: ['what-the-flop-gave-you', 'read-the-flop', 'paired-and-single-suit-boards', 'strongest-possible-hand', 'groups-of-hands'],
    frames: [
      frame('Four Hand Buckets', [
        { type: 'list', done: 4, items: ['Very Strong: Build The Pot', 'Strong One Pair: Bet For Value', 'Medium: Keep The Pot Small', 'Draws And Nothing: Usually Check'] },
      ], [
        'Name Your Hand, Then Sort It Into One Of Four Buckets.',
        'Very Strong, Strong One Pair, Medium, Or Draws And Nothing.',
        'Very Strong Hands Build The Pot. Strong One Pair Bets For Value.',
        'Medium Hands Keep The Pot Small, And Weak Hands Usually Check.',
      ]),
      frame('Dry Or Wet', [
        { type: 'cards', groups: [
          { label: 'Dry: Suits The Preflop Raiser', cards: ['Ks', '7d', '2c'] },
          { label: 'Wet: Suits The Big Blind', cards: ['9h', '8h', '6c'], hi: [0, 1, 2] },
        ] },
      ], [
        'King-Seven-Two Rainbow Is Dry And Suits The Preflop Raiser.',
        'Nine-Eight-Six Two-Tone Is Wet And Suits The Big Blind\'s Calling Hands.',
      ]),
      frame('Paired And Single-Suit Flops', [
        { type: 'cards', groups: [
          { label: 'Paired: Full Houses Possible', cards: ['Qs', 'Qd', '5h'], hi: [0, 1] },
          { label: 'Three Clubs: A Flush Is Possible', cards: ['Jc', '8c', '4c'], hi: [0, 1, 2] },
        ] },
      ], [
        'A Paired Flop Like Queen-Queen-Five Makes Full Houses Possible.',
        'Three Cards Of One Suit Mean Someone May Already Have A Flush.',
      ]),
      frame('Think In Ranges', [
        { type: 'list', done: 3, items: ['Start With Many Possible Hands', 'Remove What Their Actions Rule Out', 'Narrow It On Every Street'] },
      ], [
        'Picture The Range Your Opponent Could Hold. Narrow It With Every Check, Call, Or Raise.',
      ]),
    ],
  },

  'value-betting-pot-control-and-raises': {
    kind: 'lesson',
    audit: 'R6',
    title: 'Every Bet Needs A Job: Value, Pot Control & Facing Raises',
    topics: ['bet-with-a-purpose', 'build-a-pot', 'small-river-value-bet', 'medium-hand-control', 'big-raise-reconsider'],
    frames: [
      frame('Two Questions Before You Bet', [
        { type: 'tiles', items: [
          { label: 'Can A Worse Hand Call?', value: 'Value Bet', tone: 'green' },
          { label: 'Can A Better Hand Fold?', value: 'Bluff', tone: 'cyan' },
        ] },
        { type: 'list', done: 1, items: ['Neither? Check'] },
      ], [
        'Before You Bet, Ask Two Questions. Can A Worse Hand Call, So You Bet For Value?',
        'Or Can A Better Hand Fold, So Your Bet Is A Bluff? If Neither, Check.',
      ]),
      frame('Build The Pot', [
        { type: 'cards', groups: [
          { label: 'You Flop Three Of A Kind', cards: ['7s', '7h'], hi: [0, 1] },
          { label: 'The Flop', cards: ['Kd', '7c', '2s'], hi: [1] },
        ] },
      ], [
        'With A Strong Hand Against A Player Who Calls With Any Pair, Bet So Worse Hands Pay You.',
      ]),
      frame('A Small River Value Bet', [
        { type: 'cards', groups: [
          { label: 'Your Hand', cards: ['Kh', 'Qc'], hi: [0] },
          { label: 'The Board', cards: ['Ks', '9d', '5c', '2h', '4s'], hi: [0] },
        ] },
        { type: 'tiles', items: [{ label: 'Bet About', value: '40% Of The Pot', tone: 'green' }] },
      ], [
        'With King-Queen On King-Nine-Five-Two-Four, Your Opponent Checks The River To You.',
        'Bet About Forty Percent Of The Pot, A Size That Worse Kings And Nines Will Call.',
      ]),
      frame('Keep A Medium Hand Small', [
        { type: 'list', done: 2, items: ['Medium Hand, Acting Last', 'Check Behind: See The Next Card'] },
      ], [
        'With A Medium Hand When You Act Last, Checking Behind Keeps The Pot Small.',
      ]),
      frame('Facing A Big Raise', [
        { type: 'tiles', items: [
          { label: 'A Passive Player Check-Raises', value: 'Big On The Turn', tone: 'red' },
          { label: 'Your One Pair', value: 'Fold', tone: 'cyan' },
        ] },
      ], [
        'When A Passive Player Suddenly Check-Raises Big On The Turn, One Pair Is Usually Beaten.',
        'Two Pair Or Three Of A Kind Is Likely, So Save Your Stack And Fold.',
      ]),
    ],
  },

  'continuation-betting-and-multiway': {
    kind: 'lesson',
    audit: 'R7',
    title: 'Continuation Betting: Small Bets, Big Bets And Several Opponents',
    topics: ['small-flop-bet', 'larger-bet', 'check-behind', 'several-opponents', 'bet-again'],
    frames: [
      frame('Bet Again Or Check?', [
        { type: 'list', done: 2, items: ['You Raised Before The Flop', 'Which Hands Did They Call With?'] },
      ], [
        'You Raised Before The Flop. Before You Bet Again, Ask Which Hands Your Opponent Called.',
        'A Bet By The Preflop Raiser Is Called A Continuation Bet. Checking Is Allowed Too.',
      ]),
      frame('Dry Flop: Bet Small', [
        { type: 'cards', groups: [{ label: 'Ace-Eight-Three Rainbow', cards: ['Ac', '8d', '3s'] }] },
        { type: 'tiles', items: [
          { label: 'Pot', value: '30', tone: 'white' },
          { label: 'One-Third Bet', value: '10', tone: 'green' },
        ] },
      ], [
        'On Dry Ace-Eight-Three Rainbow, Your Range Holds More Aces, So A Small Bet Works.',
        'With Thirty In The Pot, Bet About Ten, A Third Of The Pot.',
      ]),
      frame('Wet Flop: Bet Bigger', [
        { type: 'cards', groups: [{ label: 'Jack-Ten-Six, Two Hearts', cards: ['Jh', 'Th', '6c'], hi: [0, 1] }] },
        { type: 'tiles', items: [
          { label: 'Strong Hands And Draws', value: 'Bet About 70%', tone: 'green' },
          { label: 'Medium Hands', value: 'Check Behind', tone: 'cyan' },
        ] },
      ], [
        'On Wet Jack-Ten-Six With Two Hearts, Bet About Seventy Percent With Strong Hands And Draws.',
        'With Medium Hands On Wet Boards, Check Behind And Keep The Pot Small.',
      ]),
      frame('Several Opponents', [
        { type: 'table', pot: 'Pot: 32 Chips', board: ['Kd', '9s', '4h'], dealer: 'BTN', seats: [
          seat('BTN', 'You', { hero: true, avatar: 'shark', heroCards: ['Qc', 'Jc'] }),
          seat('BB', 'Big Blind', { avatar: 'detective', action: 'Check', tone: 'gray' }),
          seat('HJ', 'Hijack', { avatar: 'fox', action: 'Check', tone: 'gray' }),
          seat('CO', 'Cutoff', { avatar: 'viking', action: 'Check', tone: 'gray' }),
        ] },
      ], [
        'Against Two Or More Opponents, Someone Usually Connected. Bluff Less And Bet Mostly Value.',
      ]),
    ],
  },

  'semi-bluffs-blockers-and-river-reads': {
    kind: 'lesson',
    audit: 'R8',
    title: 'Semi-Bluffs, Blockers, Turn Shifts & River Verdicts',
    topics: ['read-the-turn-card', 'bluff-with-a-draw', 'bluff-candidate', 'who-to-bluff', 'decide-on-the-river'],
    frames: [
      frame('Read The Turn Card', [
        { type: 'cards', groups: [
          { label: 'Flop: Two Clubs', cards: ['Jc', '8c', '3d'], hi: [0, 1] },
          { label: 'Turn: A Third Club', cards: ['Jc', '8c', '3d', '5c'], hi: [0, 1, 3] },
        ] },
      ], [
        'Compare The Turn Card With The Flop. The Flop Has Two Clubs And The Turn Brings A Third.',
        'A Flush Is Now Possible, So Recheck Who Could Have It And Slow Down With One Pair.',
      ]),
      frame('Bet With A Draw', [
        { type: 'cards', groups: [
          { label: 'Your Hand', cards: ['Qh', 'Jh'], hi: [0, 1] },
          { label: 'Flop: Two Hearts', cards: ['Th', '4c', '2h'], hi: [0, 2] },
        ] },
        { type: 'tiles', items: [{ label: 'Hearts Left To Make Your Flush', value: '9 Outs', tone: 'green' }] },
      ], [
        'Betting Queen-Jack Of Hearts On Ten-Four-Two With Two Hearts Can Win Now If They Fold.',
        'If Called, Any Of Nine Hearts Can Still Make Your Flush. That Bet Is Called A Semi-Bluff.',
      ]),
      frame('Choose A Bluff Candidate', [
        { type: 'cards', groups: [
          { label: 'River: Three Spades', cards: ['Ks', '9d', '6s', '3c', '2s'], hi: [0, 2, 4] },
          { label: 'You Hold The Ace Of Spades', cards: ['As', '7h'], hi: [0] },
        ] },
      ], [
        'On A River With Three Spades, Holding The Ace Of Spades Means Nobody Has The Best Flush.',
        'That Makes It Your Best Bluff Candidate.',
      ]),
      frame('Choose Who To Bluff', [
        { type: 'tiles', items: [
          { label: 'Calling Station', value: 'Never Bluff', tone: 'red' },
          { label: 'Tight Player', value: 'Bluff More', tone: 'green' },
        ] },
      ], [
        'Never Bluff A Calling Station, A Player Who Will Not Fold.',
      ]),
      frame('Decide On The River', [
        { type: 'list', done: 3, items: ['Flop', 'Turn', 'River: Does The Story Make Sense?'] },
      ], [
        'On The River, Check That Their Flop, Turn And River Story Makes Sense Before You Call.',
      ]),
    ],
  },

  'tilt-reset-and-session-ritual': {
    kind: 'lesson',
    audit: 'R9',
    title: 'Spot Tilt Early, Set Your Limits And Pick One Focus',
    topics: ['know-when-to-pause', 'prepare-and-reflect'],
    frames: [
      frame('Early Signs Of Tilt', [
        { type: 'list', done: 3, items: ['Rushing Your Decisions', 'Calling Out Of Frustration', 'Wanting To Get Even Fast'] },
      ], [
        'Rushing, Calling Out Of Frustration And Wanting To Get Even Fast Are Early Signs Of Tilt.',
        'When You Notice One, Click Sit Out Next Big Blind And Take A Short Break.',
      ]),
      frame('Reset Your Breathing', [
        { type: 'tiles', items: [
          { label: 'Breathe In', value: '4 Seconds', tone: 'cyan' },
          { label: 'Hold', value: '4 Seconds', tone: 'white' },
          { label: 'Breathe Out', value: '4 Seconds', tone: 'green' },
          { label: 'Hold', value: '4 Seconds', tone: 'white' },
        ] },
      ], [
        'Breathe In For Four Seconds, Hold For Four, Breathe Out For Four, And Hold For Four.',
      ]),
      frame('Set Your Limits First', [
        { type: 'tiles', items: [
          { label: 'Stop-Loss', value: 'Set Before You Play', tone: 'red' },
          { label: 'Time Limit', value: 'Set Before You Play', tone: 'cyan' },
        ] },
      ], [
        'Before Every Session, Set A Stop-Loss And A Time Limit, And Stop When You Reach Either One.',
      ]),
      frame('Prepare And Reflect', [
        { type: 'list', done: 2, items: ['Before: Pick One Focus', 'After: Write Down One Hand'] },
      ], [
        'Before You Play, Pick One Focus To Practice, Like Counting The Pot Before Every Call.',
        'Afterwards, Write Down One Hand Where That Habit Mattered.',
      ]),
      frame('Help Is Always Available', [
        { type: 'tiles', items: [{ label: 'Free, Confidential Help', value: '1-800-GAMBLER', tone: 'cyan' }] },
      ], [
        'Keep Poker Fun, And Remember 1-800-GAMBLER Is Always There If You Need Help.',
      ]),
    ],
  },

  'lab-demo-floor-director-ruling-quiz': {
    kind: 'bonus',
    audit: 'R12',
    title: 'Floor Director Quiz: Silent 100 Chip Facing A 10 Bet!',
    header: 'Interactive Mini-Lab · Live Casino Rulings',
    frames: [
      frame('The Spot', [
        { type: 'table', pot: 'Facing A Bet Of 10', note: 'Live Cash Game', seats: [
          seat('', 'Player', { hero: true, avatar: 'shark', action: 'One Silent 100 Chip', tone: 'blue', bet: 100 }),
          seat('', 'Opponent', { avatar: 'cowboy', action: 'Bet 10', tone: 'green', bet: 10 }),
        ] },
      ], [
        'Facing A Ten-Chip Bet, A Player Silently Puts A Single One-Hundred Chip Across The Line.',
        'Is That A Call Or A Raise?',
      ]),
      frame('The Ruling', [
        { type: 'tiles', items: [
          { label: 'Ruling', value: 'Call 10', tone: 'green' },
          { label: 'Dealer Returns', value: '90', tone: 'cyan' },
        ] },
        { type: 'list', done: 2, items: ['Facing A Bet: One Silent Chip Is A Call', 'Nobody Has Bet: It Is A Bet Of Its Value'] },
      ], [
        'In Most Rooms, One Silent Oversized Chip Is A Call, And The Dealer Returns Ninety.',
        'When Nobody Has Bet Yet, One Silent Chip Is A Bet Of Its Full Value.',
      ]),
      frame('Say It First', [
        { type: 'list', done: 2, items: ['Say: Raise To 100', 'Then Move The Chip'] },
      ], [
        'To Raise, Say Raise To And The Total Before The Chip Leaves Your Hand.',
        'Test Ten Real Floor Rulings Free In The Academy Lab.',
      ]),
    ],
  },

  'omaha-two-cards': {
    kind: 'bonus',
    audit: 'R13',
    title: 'Know Your Game: Omaha\'s Two-Card Rule',
    header: 'Graduate Bonus · PLO Trap Lab',
    frames: [
      frame('Four Cards, Use Exactly Two', [
        { type: 'cards', groups: [
          { label: 'Your Four Private Cards', cards: ['As', 'Kd', 'Jh', '8c'] },
          { label: 'The Board', cards: ['Qs', '9s', '4s', '7d', '2c'] },
        ] },
      ], [
        'In Pot-Limit Omaha You Get Four Private Cards And Must Use Exactly Two Of Them.',
        'Your Hand Is Two Cards From Your Hand Plus Three From The Board.',
      ]),
      frame('The Trap', [
        { type: 'cards', groups: [
          { label: 'Only One Spade In Your Hand', cards: ['As', 'Kd', 'Jh', '8c'], hi: [0], dim: [1, 2, 3] },
          { label: 'Three Spades On The Board', cards: ['Qs', '9s', '4s', '7d', '2c'], hi: [0, 1, 2] },
        ] },
        { type: 'tiles', items: [{ label: 'Flush?', value: 'No', tone: 'red' }] },
      ], [
        'The Board Has Three Spades, But You Hold Only One. One Spade Never Makes A Flush.',
      ]),
      frame('The Real Flush', [
        { type: 'cards', groups: [
          { label: 'Swap The King Of Diamonds For The King Of Spades', cards: ['As', 'Ks', 'Jh', '8c'], hi: [0, 1], dim: [2, 3] },
          { label: 'Plus Three Board Spades', cards: ['Qs', '9s', '4s', '7d', '2c'], hi: [0, 1, 2], dim: [3, 4] },
        ] },
        { type: 'tiles', items: [{ label: 'Ace-King Of Spades', value: 'Best Possible Flush', tone: 'green' }] },
      ], [
        'Swap The King Of Diamonds For The King Of Spades. Now You Use Exactly Two Spades.',
        'With Three Board Spades, Ace-King Of Spades Makes The Best Possible Flush.',
      ]),
    ],
  },

  'academy-welcome-zero-to-hero': {
    kind: 'bonus',
    audit: 'R14',
    title: 'Welcome To Zero-To-Hero: Learn Poker In 30 Days',
    header: 'Smarter.Poker Academy · Official Overview',
    frames: [
      frame('Never Played? Start Here', [
        { type: 'cards', groups: [{ label: 'Your First Hand Starts Here', cards: ['Ah', 'Kh'], hi: [0, 1] }] },
      ], [
        'Never Played A Hand Of Poker? Welcome To The Smarter.Poker Zero-To-Hero Academy.',
        'It Is Built To Take Complete Beginners To Confident, Well-Prepared Players.',
      ]),
      frame('How It Works', [
        { type: 'tiles', items: [
          { label: 'Phases', value: '5', tone: 'cyan' },
          { label: 'Short Lessons', value: '100', tone: 'green' },
          { label: 'Days', value: '30', tone: 'white' },
          { label: 'Practice', value: 'Hands-On Labs', tone: 'cyan' },
        ] },
      ], [
        'Five Phases And One Hundred Short Lessons Teach One Idea At A Time Over Thirty Days.',
        'Hands-On Labs And The Felt Lab Practice Table Let You Learn By Actually Playing.',
      ]),
      frame('Finish Strong', [
        { type: 'list', done: 3, items: ['Pass Each Phase Exam', 'Earn Your Graduate Certificate', 'Practice With Play Credits Only'] },
      ], [
        'Pass Each Phase Exam, Earn Your Certificate, And Practice With Play Credits Only.',
        'No Course Can Promise Profit, But Every Lesson Makes Your Next Decision Clearer.',
      ]),
    ],
  },

  'best-five': {
    kind: 'foundation',
    audit: 'R10',
    title: 'Build A Hand Of Exactly Five',
    frames: [
      frame('Seven cards, best five', [
        { type: 'cards', groups: [
          { label: 'Your private cards', cards: ['Ac', '4d'] },
          { label: 'The board', cards: ['Ah', 'Ks', 'Kd', '7c', '2s'] },
        ] },
      ], [
        'At the river you have seven available cards.',
        'Build your best five-card hand.',
        'You may use both private cards, just one, or neither.',
      ]),
      frame('Use one private card', [
        { type: 'cards', groups: [
          { label: 'Your private cards', cards: ['Ac', '4d'], hi: [0], dim: [1] },
          { label: 'The board', cards: ['Ah', 'Ks', 'Kd', '7c', '2s'], hi: [0, 1, 2, 3], dim: [4] },
        ] },
      ], [
        'Here your private ace pairs the board ace.',
        'Keep both kings and the shared seven.',
        'Your private four and the shared two stay out.',
      ]),
      frame('Use both private cards', [
        { type: 'cards', groups: [
          { label: 'Your private cards', cards: ['7s', '7h'], hi: [0, 1] },
          { label: 'The board', cards: ['Kc', 'Kh', '7d', '9s', '3c'], hi: [0, 1, 2], dim: [3, 4] },
        ] },
      ], [
        'Here both private sevens help.',
        'Add the shared seven and both shared kings.',
        'The shared nine and three stay out.',
      ]),
      frame('Use neither private card', [
        { type: 'cards', groups: [
          { label: 'Your private cards', cards: ['3d', '2h'], dim: [0, 1] },
          { label: 'The board', cards: ['Ad', 'Kc', 'Qh', 'Js', 'Tc'], hi: [0, 1, 2, 3, 4] },
        ] },
      ], [
        'Here the five shared cards are already your best five.',
        'Your three and two add nothing.',
        'Use all five board cards.',
      ]),
    ],
  },

  pair: {
    kind: 'foundation',
    audit: 'R11',
    title: 'Hands Climb A Ladder',
    frames: [
      frame('Find the repeated rank', [
        { type: 'cards', groups: [{ label: 'Five cards', cards: ['9s', '9h', 'Kd', '6c', '2h'] }] },
      ], [
        'Look at the corner ranks.',
        'Two of these cards are nines.',
      ]),
      frame('Same rank, different suits', [
        { type: 'cards', groups: [{ label: 'Two nines', cards: ['9s', '9h', 'Kd', '6c', '2h'], hi: [0, 1], dim: [2, 3, 4] }] },
      ], [
        'Their suits are different, but their ranks match.',
      ]),
      frame('Build one pair', [
        { type: 'cards', groups: [{ label: 'One pair, nines', cards: ['9s', '9h', 'Kd', '6c', '2h'], hi: [0, 1] }] },
      ], [
        'Select the king, six, and two along with the nines.',
        'That makes a five-card hand called one pair, nines.',
        'The king, six and two fill the other three spots.',
      ]),
    ],
  },

  // ── Batch 2 (2026-12-11): the remaining Course 1 lesson clips and the
  // Phase 1 intro, moved from the retired outside project into this pipeline.
  // Audit ids B1 to B5: .agent/audits/2026-12-11-academy-clip-pipeline-batch-1.md.

  'meet-the-cards': {
    kind: 'lesson',
    audit: 'B1',
    title: 'Meet The Cards: Rank, Suit And Your Best Five',
    topics: ['meet-the-cards'],
    frames: [
      frame('Rank And Suit', [
        { type: 'cards', groups: [{ label: 'Rank In The Corner, Then Suit', cards: ['Qs'], hi: [0] }] },
        { type: 'tiles', items: [
          { label: 'Rank', value: 'Q = Queen', tone: 'cyan' },
          { label: 'Suit', value: 'Spades', tone: 'white' },
        ] },
      ], [
        'A Deck Has Fifty-Two Cards: Thirteen Ranks In Each Of Four Suits.',
        'Read The Rank In The Corner, Then The Suit: The Queen Of Spades.',
      ]),
      frame('Thirteen Ranks', [
        { type: 'cards', groups: [
          { label: 'Number Cards: Two Up To Ten', cards: ['2c', '5d', '9s', 'Tc'] },
          { label: 'Letter Cards: Jack, Queen, King, Ace', cards: ['Jd', 'Qs', 'Kh', 'Ac'], hi: [3] },
        ] },
      ], [
        'The Ranks Run From Two Up To Ten, Then Jack, Queen, King And Ace.',
        'The Ace Is The Highest Rank, And Ten Is Written As T.',
      ]),
      frame('Four Equal Suits', [
        { type: 'cards', groups: [{ label: 'Spades, Hearts, Diamonds, Clubs', cards: ['Qs', 'Qh', 'Qd', 'Qc'] }] },
      ], [
        'The Four Suits Are Spades, Hearts, Diamonds And Clubs. No Suit Ranks Above Another.',
        'Name A Suit By Its Shape: Spade, Heart, Diamond Or Club.',
      ]),
      frame('Two Private, Five Shared', [
        { type: 'cards', groups: [
          { label: 'Your Two Private Cards', cards: ['Ac', '4d'] },
          { label: 'Five Shared Cards', cards: ['Ah', 'Ks', 'Kd', '7c', '2s'] },
        ] },
      ], [
        'You Get Two Private Cards, And Five Shared Cards Everyone Can Use.',
        'Your Hand Is The Best Five Of These Seven Cards.',
      ]),
      frame('Keep The Best Five', [
        { type: 'cards', groups: [
          { label: 'Keep The Ace, Leave The Four', cards: ['Ac', '4d'], hi: [0], dim: [1] },
          { label: 'Keep Ace, King, King, Seven', cards: ['Ah', 'Ks', 'Kd', '7c', '2s'], hi: [0, 1, 2, 3], dim: [4] },
        ] },
      ], [
        'Keep Both Aces, Both Kings And The Seven.',
        'Leave Out Your Four And The Shared Two. A Hand Is Always Exactly Five Cards.',
      ]),
    ],
  },

  'deal-to-pot': {
    kind: 'lesson',
    audit: 'B2',
    title: 'One Hand From Deal To Pot',
    topics: ['how-a-hand-is-won', 'find-button-and-blinds', 'follow-the-deal'],
    frames: [
      frame('Button And Blinds', [
        { type: 'table', pot: 'Pot: 3 Chips', note: 'Before The Cards', dealer: 'BTN', seats: [
          seat('BTN', 'You', { hero: true, avatar: 'shark', chips: 200 }),
          seat('SB', 'Small Blind', { avatar: 'detective', bet: 1, chips: 199 }),
          seat('BB', 'Big Blind', { avatar: 'cowboy', bet: 2, chips: 198 }),
        ] },
      ], [
        'A Round Disc Called The Dealer Button Marks The Dealer Seat.',
        'The Small Blind Is The Next Seat Clockwise, And Posts One Chip.',
        'The Big Blind Is The Seat After, And Posts Two. These Forced Bets Start The Pot.',
      ]),
      frame('Before The Shared Cards', [
        { type: 'table', pot: 'Pot: 6 Chips', note: 'Everyone Is In For 2', dealer: 'BTN', seats: [
          seat('BTN', 'You', { hero: true, avatar: 'shark', bet: 2, action: 'Call 2', tone: 'blue', heroCards: ['Ah', 'Kd'] }),
          seat('SB', 'Small Blind', { avatar: 'detective', bet: 2, action: 'Call', tone: 'blue' }),
          seat('BB', 'Big Blind', { avatar: 'cowboy', bet: 2, action: 'Check', tone: 'gray' }),
        ] },
      ], [
        'You Hold Ace-King And Match The Two. The Small Blind Adds One More.',
        'The Big Blind Adds Nothing. Six Chips Are In The Pot.',
      ]),
      frame('Flop, Turn And River', [
        { type: 'table', pot: 'Pot: 6 Chips', note: 'Nobody Bets', board: ['As', '7h', '2c', '4d', '9s'], dealer: 'BTN', seats: [
          seat('BTN', 'You', { hero: true, avatar: 'shark', heroCards: ['Ah', 'Kd'] }),
          seat('SB', 'Small Blind', { avatar: 'detective' }),
          seat('BB', 'Big Blind', { avatar: 'cowboy' }),
        ] },
      ], [
        'The Flop Brings Three Shared Cards: Ace, Seven, Two. The Turn Adds A Four.',
        'The River Adds A Nine. Nobody Bets, So Everyone Shows.',
      ]),
      frame('Showdown', [
        { type: 'cards', groups: [
          { label: 'You: A Pair Of Aces', cards: ['Ah', 'Kd'], hi: [0] },
          { label: 'Big Blind: A Pair Of Sevens', cards: ['7s', '6s'], hi: [0] },
          { label: 'Small Blind: A Pair Of Fives', cards: ['5c', '5h'], hi: [0, 1] },
        ] },
        { type: 'tiles', items: [{ label: 'You Win', value: 'The 6-Chip Pot', tone: 'green' }] },
      ], [
        'At Showdown, Your Pair Of Aces Beats Sevens And Fives. You Take The Pot.',
      ]),
      frame('Or Win Without Showing', [
        { type: 'table', pot: 'Pot: 10 Chips', note: 'Both Opponents Fold', board: ['As', '7h', '2c'], dealer: 'BTN', seats: [
          seat('BTN', 'You', { hero: true, avatar: 'shark', bet: 4, chips: 194, action: 'Bet 4', tone: 'green', heroCards: ['Ah', 'Kd'] }),
          seat('SB', 'Small Blind', { avatar: 'detective', action: 'Fold', tone: 'gray', folded: true }),
          seat('BB', 'Big Blind', { avatar: 'cowboy', action: 'Fold', tone: 'gray', folded: true }),
        ] },
      ], [
        'Replay The Flop: You Bet Four, And Both Opponents Fold.',
        'The Hand Ends, And You Take The Pot Without Showing.',
      ]),
    ],
  },

  'chips-and-side-pots': {
    kind: 'lesson',
    audit: 'B3',
    title: 'Count Chips And Build A Side Pot',
    topics: ['count-your-chips', 'read-a-stack', 'what-all-in-means'],
    frames: [
      frame('Read The Value', [
        { type: 'tiles', items: [
          { label: 'White', value: '1', tone: 'white' },
          { label: 'Red', value: '5', tone: 'red' },
          { label: 'Green', value: '25', tone: 'green' },
        ] },
      ], [
        'Check The Value Printed On Each Chip, Because Colors Differ Between Rooms.',
        'Here White Is One, Red Is Five, And Green Is Twenty-Five.',
      ]),
      frame('Count The Stack', [
        { type: 'formula', lines: ['3 Reds = 15', '2 Whites = 2', 'Total: 17 Chips'] },
        { type: 'tiles', items: [{ label: 'A Column Of 20 Reds', value: '100', tone: 'cyan' }] },
      ], [
        'Three Reds Plus Two Whites Make Seventeen.',
        'A Column Of Twenty Reds Is One Hundred.',
      ]),
      frame('Measure It In Big Blinds', [
        { type: 'formula', lines: ['Your Stack: 100 Chips', 'Big Blind: 2 Chips', '100 ÷ 2 = 50 Big Blinds'] },
      ], [
        'Divide Your Stack By The Big Blind: One Hundred Chips At Two Is Fifty Big Blinds.',
      ]),
      frame('Two Players All-In', [
        { type: 'table', pot: 'In The Middle: 90 Chips', note: 'Three Players, Three Stack Sizes', seats: [
          seat('', 'You', { hero: true, avatar: 'shark', bet: 50, chips: 150, action: 'Bet 50', tone: 'green' }),
          seat('', 'Seat Two', { avatar: 'detective', bet: 10, chips: 0, action: 'All-In 10', tone: 'red' }),
          seat('', 'Seat Three', { avatar: 'cowboy', bet: 30, chips: 0, action: 'All-In 30', tone: 'red' }),
        ] },
      ], [
        'Going All-In Means Putting In Every Chip You Have Left.',
        'You Bet Fifty. Seat Two Calls All-In For Ten, And Seat Three Calls All-In For Thirty.',
      ]),
      frame('Main Pot And Side Pot', [
        { type: 'formula', lines: ['Main Pot: 10 x 3 = 30', 'Side Pot: 20 x 2 = 40', 'Back To You: 20'] },
        { type: 'tiles', items: [
          { label: 'Main Pot: All Three Can Win', value: '30', tone: 'cyan' },
          { label: 'Side Pot: You Or Seat Three', value: '40', tone: 'green' },
        ] },
      ], [
        'Ten From Each Player Builds Thirty Chips Called The Main Pot. All Three Can Win It.',
        'The Next Twenty From You And Seat Three Is Called The Side Pot: Forty Chips.',
        'Nobody Matched Your Last Twenty, So It Comes Back To You.',
      ]),
    ],
  },

  'hand-rankings-ladder': {
    kind: 'lesson',
    audit: 'B4',
    title: 'The Ten Poker Hands And Where An Ace Fits',
    topics: ['spot-a-pair', 'stronger-hands', 'where-an-ace-fits'],
    frames: [
      frame('The First Four Steps', [
        { type: 'list', done: 4, items: ['High Card', 'One Pair', 'Two Pair', 'Three Of A Kind'] },
      ], [
        'From Weakest Up: High Card, One Pair, Two Pair, Three Of A Kind.',
      ]),
      frame('Straight And Flush', [
        { type: 'cards', groups: [
          { label: 'Straight: Five Ranks In A Row', cards: ['9s', '8d', '7c', '6h', '5s'] },
          { label: 'Flush: Five Cards Of One Suit', cards: ['Ah', 'Jh', '9h', '5h', '2h'] },
        ] },
      ], [
        'A Straight Is Five Ranks In A Row. A Flush Is Five Cards Of One Suit.',
        'A Flush Is Harder To Make, So It Beats A Straight.',
      ]),
      frame('Full House And Four Of A Kind', [
        { type: 'cards', groups: [
          { label: 'Full House: Kings Full Of Sixes', cards: ['Ks', 'Kd', 'Kc', '6h', '6s'] },
          { label: 'Four Of A Kind: Four Jacks', cards: ['Js', 'Jh', 'Jd', 'Jc', 'As'], hi: [0, 1, 2, 3] },
        ] },
      ], [
        'A Full House Is Three Of One Rank Plus Two Of Another.',
        'Four Of A Kind Is All Four Cards Of One Rank, And It Beats A Full House.',
      ]),
      frame('The Top Two', [
        { type: 'cards', groups: [
          { label: 'Straight Flush', cards: ['8d', '7d', '6d', '5d', '4d'] },
          { label: 'Royal Flush', cards: ['As', 'Ks', 'Qs', 'Js', 'Ts'], hi: [0, 1, 2, 3, 4] },
        ] },
      ], [
        'A Straight Flush Is A Straight In One Suit.',
        'A Royal Flush Is The Ace-High Straight Flush. No Hand Beats It.',
      ]),
      frame('Where An Ace Fits', [
        { type: 'cards', groups: [
          { label: 'The Lowest Straight: Five-High', cards: ['5c', '4d', '3h', '2s', 'Ac'], hi: [4] },
          { label: 'Not A Straight: Just Ace-High', cards: ['Qh', 'Kd', 'Ac', '2s', '3c'], dim: [0, 1, 3, 4] },
        ] },
      ], [
        'An Ace Can Start A Straight. Five-Four-Three-Two-Ace Is Called The Wheel.',
        'The Wheel Is Five-High, So A Six-High Straight Beats It.',
        'A Straight Never Wraps: Queen-King-Ace-Two-Three Is Just Ace-High.',
      ]),
    ],
  },

  'phase-1-intro-absolute-basics': {
    kind: 'bonus',
    audit: 'B5',
    title: 'Phase 1 Kickoff: Cards, Hands, Chips And Seats',
    header: 'Phase 1 · The Absolute Basics',
    frames: [
      frame('Your First Five Days', [
        { type: 'tiles', items: [
          { label: 'Days', value: '1 To 5', tone: 'cyan' },
          { label: 'Courses', value: '4', tone: 'green' },
          { label: 'Short Lessons', value: '20', tone: 'white' },
          { label: 'Practice', value: 'Every Page', tone: 'cyan' },
        ] },
      ], [
        'Welcome To Phase One, The Absolute Basics. It Covers Your First Five Days.',
        'Four Short Courses Hold Twenty Lessons, One Idea At A Time.',
      ]),
      frame('What You Will Learn', [
        { type: 'list', done: 4, items: ['Read Every Card', 'Rank All Ten Hands', 'Count Chips, Raise And Go All-In', 'Name Every Seat'] },
      ], [
        'You Will Read Every Card, Rank All Ten Hands And Break A Tie.',
        'Then Count Chips, Size A Legal Raise, And Name Every Seat At The Table.',
      ]),
      frame('Practice, Then Prove It', [
        { type: 'list', done: 2, items: ['Practice At The Felt Lab Table', 'Pass The Phase 1 Exam'] },
      ], [
        'Try Check, Bet, Call, Raise And Fold At The Felt Lab Practice Table.',
        'Then Pass The Phase One Exam To Move On To Phase Two.',
      ]),
    ],
  },
});

/** Slugs of the re-made clips by kind. */
export const COURSE1_CLIP_SLUGS = Object.freeze(Object.keys(COURSE1_CLIP_SCRIPTS));

/** The cue texts of a script, in order: the captions, transcript and narration. */
export function clipCues(script) {
  return script.frames.flatMap((f) => f.cues);
}
