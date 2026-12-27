import { FIRST_HAND } from './firstHand.js';
import { topicForLessonId } from './lessonRegistry.mjs';

// These examples introduce the specific concept named on the opening page.
// Keyed by lesson topic (lessonRegistry.mjs), so they follow a reordered lesson.
// Cards are supplied in display order. Section diagrams stay on the page that explains them.
const cardExamples = {
  'how-a-hand-is-won': { hero: FIRST_HAND.hero, board: FIRST_HAND.board.slice(0, 3), caption: 'A Queen In Your Hand And A Queen On The Flop Make A Pair.' },
  'spot-a-pair': { hero: ['3h','3c'], villain: ['As','Kd'], board: ['Jh','9d','7s','4c','2h'], caption: 'One Pair Beats Ace High.' },
  'stronger-hands': { hero: ['Ah','8h'], villain: ['9c','7s'], board: ['Th','6h','5d','2h','8s'], caption: 'Five Hearts Beat The Ten-High Straight.' },
  'best-five-cards': { hero: ['3d','4s'], board: ['Th','Jd','Qc','Ks','Ah'], caption: 'The Five Shared Cards Already Make An Ace-High Straight.' },
  'break-a-tie': { hero: ['Ac','5h'], villain: ['Ks','Th'], board: ['Qc','Qd','8c','6d','3s'], caption: 'Compare The Aces And Kings After Matching The Pair Of Queens.' },
  'where-an-ace-fits': { hero: ['Ad','3s'], villain: ['6c','3d'], board: ['5h','4c','2s','Kd','9h'], caption: 'Five High Versus Six High. The Ace Counts As One In The Lower Straight.' },
  'follow-the-deal': { hero: ['9h','8c'], board: ['Qd','6s','2h','Tc','3d'], caption: 'The First Three Shared Cards Are The Flop. The Fourth Is The Turn. The Fifth Is The River.' },
  'read-a-hand-name': { hero: ['Kh','Qh'], caption: 'KQs Means King And Queen Of The Same Suit.' },
  'describe-the-board': { board: ['Kh','7c','2s'], caption: 'Three Different Suits Make A Rainbow Flop.' },
  'show-for-the-pot': { hero: ['8h','9c'], board: ['5s','6d','7c','8d','Ks'], caption: 'The River Betting Is Over And You Want This Pot.' },
  'read-a-starting-hand-chart': { hero: ['As','Ks'], caption: 'Look For AKs On The Starting-Hand Chart.' },
  'compare-starting-hands': { hero: ['Ac','Ah'], villain: ['7s','2h'], caption: 'Aces Begin With A Pair. Seven-Two Begins Unpaired.' },
  'connected-cards': { hero: ['8h','7h'], caption: 'These Neighbors Can Make A Straight Or A Flush With Help From The Board.' },
  'second-best-pair': { hero: ['Ad','5s'], villain: ['Ah','Kc'], board: ['As','9c','3d','2h','8s'], caption: 'The King Kicker Beats The Weaker Ace.' },
  'fold-and-wait': { hero: ['7c','2d'], caption: 'Neither A Matching Suit Nor Connected Ranks Help This Hand.' },
  'be-first-to-raise': { hero: ['Qd','Qc'], caption: 'The Pot Is Unopened. You Can Be The First Player To Raise.' },
  'open-early-position': { hero: ['Kc','8d'], caption: 'In An Early Seat, Several Players Could Wake Up With A Better King.' },
  'open-middle-position': { hero: ['9c','9d'], caption: 'Consider How Many Players Still Have A Decision Behind You.' },
  'open-late-position': { hero: ['Ac','7c'], caption: 'On The Button You Have Only The Blinds Left To Act.' },
  'face-an-opening-raise': { hero: ['Kc','Jd'], caption: 'A Stronger King In The Opening Range Can Dominate King-Jack.' },
  'count-helpful-cards': { hero: ['Ah','4h'], board: ['Kh','8h','2s'], caption: 'Four Hearts Are Visible. Nine More Remain Unseen.' },
  'what-the-flop-gave-you': { hero: ['Ac','Qd'], board: ['Qh','7c','2s'], caption: 'Your Queen Pairs The Highest Card On The Flop.' },
  'read-the-flop': { board: ['Jh','Th','9c'], caption: 'Connected Ranks And Two Hearts Allow Several Draws.' },
  'paired-and-single-suit-boards': { board: ['Kc','8c','3c'], caption: 'A Player Holding Two Clubs Already Has A Flush.' },
  'strongest-possible-hand': { board: ['6h','5s','4c'], caption: 'A Player Holding Seven-Eight Has A Straight On This Flop.' },
  'groups-of-hands': { board: ['Ks','7c','2d'], caption: 'A Bet Here Can Come From Different Kings, Other Pairs, Or Bluffs.' },
  'bet-again': { hero: ['Ac','Qd'], board: ['7h','6c','4s'], caption: 'Ace-Queen Missed. Which Hands In The Caller’s Range Connected?' },
  'larger-bet': { hero: ['8c','8s'], board: ['8h','Kh','2c'], caption: 'Your Set Can Get Paid By A King Or A Heart Draw.' },
  'check-behind': { hero: ['8s','9h'], board: ['Qc','8h','2s'], caption: 'Middle Pair Can Check Behind When The Opponent Checks.' },
  'several-opponents': { hero: ['As','Jc'], board: ['8d','7c','6h'], caption: 'You Missed Against Three Opponents. Consider Who Might Continue.' },
  'bet-with-a-purpose': { hero: ['As','Qh'], board: ['Qc','7d','4h'], caption: 'A Weaker Queen Can Pay Your Strong Pair.' },
  'build-a-pot': { hero: ['5c','5d'], board: ['Kh','5h','2s'], caption: 'Three Fives Can Start Building A Pot Against A King.' },
  'small-river-value-bet': { hero: ['Qh','Tc'], board: ['Qd','8h','6s','3d','2c'], caption: 'Which Worse Hands Might Pay A Small River Bet?' },
  'medium-hand-control': { hero: ['Jc','9h'], board: ['Ks','Jh','6c','2d'], caption: 'Second Pair May Prefer To See The River For Free.' },
  'big-raise-reconsider': { hero: ['Ac','Kh'], board: ['Kd','9s','7d','8c'], caption: 'A Large Raise On This Turn Deserves A Fresh Look At One Pair.' },
  'bluff-with-a-draw': { hero: ['Ah','6h'], board: ['Jh','5h','3c','Ks'], caption: 'Four Hearts Leave A Possible River Flush If Your Bet Gets Called.' },
  'bluff-candidate': { hero: ['8c','7d'], board: ['Ks','6c','5h','2d','Qh'], caption: 'Neither A Four Nor A Nine Arrived. Which Better Hand Could Fold?' },
  'read-the-turn-card': { board: ['Ac','8c','4d','Jc'], caption: 'The Third Club Changes Which Hands Can Already Have A Flush.' },
  'frequent-callers': { hero: ['Ah','Kd'], board: ['Ad','7h','2c'], caption: 'Which Worse Pairs Will This Opponent Call With?' },
  'ups-and-downs': { hero: ['As','Ac'], villain: ['8d','8h'], board: ['8s','Qc','5d','3c','2s'], caption: 'Aces Were Ahead Before The Flop. A Smaller Pair Still Won This Deal.' },
};

const situations = {
  'count-your-chips': ['Your Stack', '40 Chips', 'Big Blind', '2 Chips · Your Stack Is 20 BB'],
  'read-a-stack': ['Two Stacks Of Twenty', '40 Chips Worth 5 Each', 'Two More Chips', '42 × 5 = 210'],
  'find-button-and-blinds': ['Button', 'Find The Dealer Marker', 'Next Two Seats Clockwise', 'Small Blind, Then Big Blind At A Six-Handed Table'],
  'what-all-in-means': ['Three Players Invest', '8, 20 And 20 Chips', 'Two Pots', '24 Main · 24 Side'],
  'size-a-legal-raise': ['Blind 2 · Raise To 6', 'The Raise Adds 4', 'Minimum Full Re-Raise', '6 + 4 = 10'],
  'whose-turn-is-it': ['Before The Flop', 'First Seat After The Big Blind, Six-Handed', 'After The Flop', 'First Active Seat After The Button'],
  'why-acting-last-helps': ['Opponent Checks', 'You Are Last To Act', 'You Check Behind', 'The Turn Costs No Additional Chips'],
  'play-from-the-button': ['Button Versus Big Blind', 'Both Saw The Flop', 'Postflop Order', 'Big Blind First · Button Last'],
  'hands-by-position': ['Six-Handed, Earliest Seat', 'Five Players Behind', 'On The Button', 'Two Players Behind'],
  'name-the-first-bets': ['Big Blind Is 2', 'First Player Limps For 2', 'Next Player Raises', 'New Price Is 8'],
  'call-with-one-chip': ['Facing 5', 'Silently Put Out One Chip Worth 25', 'Usual Live Ruling', 'Call 5 · Receive 20 In Change'],
  'stack-and-count-chips': ['Twenty Chips Worth 5', 'Worth 100 In All', 'One Visible 25', 'Total Stack Is 125'],
  'opening-size': ['Blinds', '1 And 2', 'Open To 6', 'Three Big Blinds'],
  'understand-a-re-raise': ['Big Blind 2 · Open To 6', 'First Raise', 'Raise Again To 18', 'Three-Bet'],
  'defend-the-big-blind': ['You Posted 2', 'New Price Is 5', 'To Call', 'Add 3 More'],
  'raise-after-raise-and-call': ['Open 6 · Call 6', 'Two Players Have Already Entered', 'You Raise To 24', 'Both Players Face A New Price'],
  'think-before-calling': ['Small Blind Calls', 'Big Blind Still Has Cards', 'Next Decision', 'The Big Blind Can Raise'],
  'estimate-a-draw': ['Nine Outs · One Card To Come', 'Multiply By Two', 'Quick Estimate', 'About 18 Percent'],
  'price-of-a-call': ['30 Already In The Pot', 'Call Costs 10', 'Break-Even Share', '10 Out Of 40 = 25 Percent'],
  'beyond-one-result': ['Before Calling', 'Compare Price With Winning Chances', 'After This Hand', 'A Loss Can Follow A Profitable Call'],
  'stacks-and-the-pot': ['Shorter Remaining Stack', '60 Chips', 'Pot Of 20', 'Stack-To-Pot Ratio Is 3'],
  'small-flop-bet': ['Pot Before Your Bet', '30 Chips', 'One-Third Pot', 'Bet 10'],
  'who-to-bluff': ['Recent River Decisions', 'This Opponent Called With Weak Pairs', 'A Bluff Needs Folds', 'Which Better Hands Will They Release?'],
  'decide-on-the-river': ['Pot Including Their Bet', '60 Chips · 20 To Call', 'Break-Even Share', '20 Out Of 80 = 25 Percent'],
  'selective-opponents': ['Observed Pattern', 'This Player Folds Often', 'New Action', 'They Re-Raised · Reassess Their Range'],
  'frequent-raisers': ['Observed Pattern', 'Several Raises In Recent Hands', 'Facing Another Bet', 'Consider Value Hands And Bluffs'],
  'comfortable-table': ['Same Blinds', 'Two Available Tables', 'Compare Pace', 'Can You Follow Every Action?'],
  'tournament-stack': ['3,000 Chips At BB 100', '30 Big Blinds', 'Same Stack At BB 200', '15 Big Blinds'],
  'short-stack': ['Start With Eight Big Blinds', 'Raise To Three', 'Still Behind', 'Five Big Blinds'],
  'money-bubble': ['Six Players Left', 'Five Places Pay', 'Before Risking Your Stack', 'Compare The Other Stack Sizes'],
  'final-table': ['Nine-Handed Table', 'Post The Big Blind Once Per Nine Hands', 'Four-Handed Table', 'Post The Big Blind Once Per Four Hands'],
  'play-budget': ['Before The Session', 'Set A Play-Credit Limit', 'At The Limit', 'End The Session'],
  'record-a-hand': ['Who Acted?', 'Button Raised · Big Blind Called', 'How Much?', 'Both Put In 6'],
  'five-common-decisions': ['First', 'Name Your Best Five-Card Hand', 'Next', 'Read The Price To Continue'],
  'five-new-situations': ['A Frequent Caller Checks', 'Compare With Their Earlier Actions', 'A Selective Player Raises', 'Reassess Their Plausible Hands'],
  'first-real-session': ['Before You Sit Down', 'Budget · Stop Time · Stop-Loss · One Focus', 'At The Table', 'Run Your Checklist Every Hand'],
};

export function introIllustration(id) {
  const key = topicForLessonId(id);
  if (!key) return null;
  if (key === 'find-your-seat') return { tableHighlight: { seats: ['CO', 'BTN'], label: '6-Max Table Positions',
    note: 'Find The Dealer Button. The Cutoff Is The Seat Immediately Before It In Clockwise Order.' } };
  if (Object.hasOwn(cardExamples, key)) return { cards: cardExamples[key] };
  const situation = Object.hasOwn(situations, key) ? situations[key] : null;
  return situation ? { situation: [situation.slice(0, 2), situation.slice(2)] } : null;
}
