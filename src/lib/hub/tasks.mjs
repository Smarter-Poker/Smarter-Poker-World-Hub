// The twelve things players ask how to do. Each step names a button that is on
// the screen it opens, taken from the published guides, and every task stops
// before anything that spends, joins or changes an account.
import { getHubDestination } from './navigation.mjs';

const GUIDE = '/guides/features/';
const task = (id, label, open, guide, ...steps) => Object.freeze({
  id, label, open, guide: guide ? GUIDE + guide : null, steps: Object.freeze(steps),
});

export const HUB_TASKS = Object.freeze([
  task('join-a-club', 'Join A Club', 'join-club', 'finding-your-first-table/invitation-codes',
    'Type The Club Code You Were Sent.', 'Check The Club Name That Appears.', 'Tap Enter Club. Some Clubs Approve New Players First.'),
  task('find-a-table', 'Find A Table And Sit Down', 'my-clubs', 'finding-your-first-table/lobby',
    'Open Your Club.', 'Tap View Table On A Game To See Its Blinds, Buy-In And Open Seats.', 'Tap Join Table, Then Choose A Seat.'),
  task('enter-a-tournament', 'Enter A Tournament', 'tournaments', 'planning-a-club-night/tournament-lobby',
    'Choose A Tournament From The List.', 'Read When It Starts And What It Costs.', 'Register From Its Lobby While Entry Is Open.'),
  task('find-a-freeroll', 'Play A Free Tournament', 'freerolls', 'following-a-tournament-calendar/freerolls',
    'Look At Access Tier To See Who Can Enter.', 'Tap Register Free On The One You Want.', 'Come Back At The Start Time To Play.'),
  task('get-club-chips', 'Ask My Club For Chips', 'cashier', 'reading-a-wallet-or-cashier-record/cashier',
    'Check That The Club Name At The Top Is Yours.', 'Open Chip Requests.', 'Your Club Decides Each Request.'),
  task('see-my-balance', 'See My Chips And Diamonds', 'player-wallet', 'reading-a-wallet-or-cashier-record/wallet',
    'Playable Now Is What You Can Take To A Table.', 'Promo Wallet Holds Bonuses And Rewards.', 'Diamonds Are Separate From Club Chips.'),
  task('invite-a-friend', 'Invite A Friend To My Club', 'invite', 'how-club-members-stay-in-touch/invitations',
    'Open Share & Invite Inside Your Club.', 'Tap Send Link To Share It From Your Phone.', 'A Friend Next To You Can Scan The QR Code.'),
  task('change-my-avatar', 'Change My Picture', 'settings', 'getting-oriented-in-world-hub/avatars',
    'Go To Your Avatar.', 'Tap Browse Avatar Library.', 'Tap A Picture, Then Tap Equip Now.'),
  task('turn-on-alerts', 'Turn On Alerts', 'notification-settings', 'getting-oriented-in-world-hub/notification-settings',
    'Turn On Device Notifications.', 'Tap Allow When Your Phone Asks.', 'Set Quiet Hours So Alerts Can Wait Overnight.'),
  task('replay-a-hand', 'Watch A Hand I Played', 'hand-history', 'replaying-hands-and-finding-patterns/hand-history',
    'Choose Cash Games Or Tournaments.', 'Find The Hand By Date, Player Or Hand Number.', 'Tap Replay To Step Through It.'),
  task('practice-at-a-table', 'Practice At A Table', 'practice-table', null,
    'You Get A Hand And A Seat Right Away.', 'Read What Each Choice Costs, Then Fold, Call Or Raise.', 'Nothing You Do Here Uses Your Chips.'),
  task('choose-my-cards', 'Choose The Cards On My Hub', 'customize', null,
    'Tap Hide Or Show Beside Any Card.', 'Tap Done.', 'Hidden Features Still Appear In Search.'),
]);

export function hubTask(id) { return HUB_TASKS.find(item => item.id === id); }
export function taskDestination(id) { return getHubDestination(hubTask(id)?.open); }
