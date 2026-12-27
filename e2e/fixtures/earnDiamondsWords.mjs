// The words the Earn Diamonds live check looks for, and the component that draws
// each. The live check runs after a release, so a redesign could leave it behind
// (2026-12-25, #4808). `the-earn-list-is-one-row-of-keys.law` reads this file
// before a merge: a word that leaves its component fails there first.
const FEED = 'src/components/diamond-store/UnifiedEarnFeed.jsx';
const CARD = 'src/components/diamond-store/TournamentStyleOfferCard.jsx';
const SHEET = 'src/components/diamond-store/TaskSheet.jsx';
const PROGRESS = 'src/components/diamond-store/TaskProgress.jsx';

export const EARN_WORDS = {
  start: { says: 'Start', drawnBy: CARD, as: "started ? 'Continue' : 'Start'" },
  startName: { says: ': ', drawnBy: CARD, as: 'aria-label={`${act}: ${offer.title}`}' },
  inProgressKey: { says: 'In Progress (1)', drawnBy: FEED, as: '`In Progress (${inProgressItems.length.toLocaleString()})`' },
  inProgressList: { says: 'Tasks In Progress', drawnBy: PROGRESS, as: 'aria-label="Tasks In Progress"' },
  goals: { says: 'Goals That Pay', drawnBy: SHEET, as: 'aria-label="Goals That Pay"' },
  goalPay: { says: 'Diamonds)', drawnBy: SHEET, as: '` (+${goal.payoutDiamonds.toLocaleString()} Diamonds)`' },
  goalPaid: { says: 'Paid', drawnBy: SHEET, as: '>Paid</span>' },
  continueTask: { says: 'Continue ', drawnBy: PROGRESS, as: 'aria-label={`Continue ${item.title}`}' },
  credited: { says: 'Diamonds Credited!', drawnBy: FEED, as: '+{creditToast.amount.toLocaleString()} Diamonds Credited!' },
  dismiss: { says: 'Dismiss', drawnBy: FEED, as: 'onClick={() => setCreditToast(null)}>Dismiss</button>' },
};
