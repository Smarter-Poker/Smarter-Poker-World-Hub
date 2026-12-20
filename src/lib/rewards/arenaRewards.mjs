// Consume only the current player's server decision. This screen never awards
// Diamonds, deals a hand or marks a spin used on the strength of a click.
const flags = ['phone_verified', 'phone_eligible', 'phone_reward_paid', 'first_hand',
  'first_freeroll', 'wheel_available', 'free_spin_available', 'free_spin_used', 'reminders_enabled'];
const clubId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export async function readArenaRewards(client, userId) {
  const { data, error } = await client.rpc('fn_my_arena_rewards');
  if (error || !userId || data?.user_id !== userId ||
      !flags.every(key => typeof data[key] === 'boolean') ||
      !Number.isFinite(data.diamond_balance) ||
      !(data.club_id === null || clubId.test(data.club_id))) {
    throw new Error('Could not confirm your rewards.');
  }
  return data;
}

export function arenaDestinations(snapshot) {
  const club = snapshot?.club_id;
  const lobby = clubId.test(club) ? '/hub/club-arena/clubs/' + club : null;
  // The welcome tier can be active even while paid spins are unavailable.
  const freeSpin = snapshot?.free_spin_available && !snapshot.free_spin_used;
  return {
    lobby: lobby || '/hub/club-arena/',
    wheel: lobby && (freeSpin || snapshot.wheel_available) ? lobby + '/wheel' : null,
    cashier: lobby ? lobby + '/cashier' : '/hub/club-arena/cashier',
    tournaments: lobby ? lobby + '/tournaments' : '/freerolls',
  };
}

export function afterPhoneReward(snapshot, nextPath, choice, granted, promoChips) {
  // Keep outstanding invites, checkout, tools, promo chips and deep links intact.
  if (choice !== 'phone' || !granted || promoChips > 0 || !snapshot?.phone_verified ||
      (nextPath && !['/hub', '/hub/club-arena', '/hub/club-arena/'].includes(nextPath))) return null;
  return arenaDestinations(snapshot).wheel;
}

export function arenaSteps(snapshot) {
  const { lobby, wheel, tournaments } = arenaDestinations(snapshot);
  const offer = !snapshot.phone_verified && !snapshot.phone_reward_paid && snapshot.phone_eligible;
  const free = wheel && snapshot.free_spin_available && !snapshot.free_spin_used;
  return [
    { title: 'Create Your Account', done: true, detail: 'Your Account Is Ready.' },
    {
      title: 'Verify Your Phone', done: snapshot.phone_verified,
      detail: offer ? 'Get 500 Diamonds When You Verify Your Number.'
        : snapshot.phone_reward_paid ? 'Your Welcome Reward Was Already Credited.'
        : snapshot.phone_verified ? 'Your Phone Number Is Verified.'
        : 'The Phone Reward Is Unavailable On This Account.',
      href: offer ? '/hub/verify-phone?choice=phone&from=rewards' : null,
      action: 'Verify Phone', unavailable: !snapshot.phone_verified && !offer,
    },
    {
      title: 'Diamond Spins', done: snapshot.free_spin_used,
      detail: free ? 'Your Free 100-Diamond Spin Is Ready.'
        : snapshot.free_spin_used ? 'You Used Your Free Spin.'
        : !snapshot.club_id ? 'Join A Club To Check For A Free Spin.'
        : 'No Free Spin Is Available Right Now.',
      href: wheel || (!snapshot.club_id ? lobby : null),
      action: free ? 'Play Free Spin' : wheel ? 'View Spins' : 'Find A Club',
      unavailable: !free && !snapshot.free_spin_used,
    },
    {
      title: 'Play Your First Hand', done: snapshot.first_hand,
      detail: snapshot.first_hand ? 'Your First Hand Is On Record.' : 'Choose A Table And Take A Seat.',
      href: lobby, action: 'Open Lobby',
    },
    {
      title: 'Enter A Freeroll', done: snapshot.first_freeroll,
      detail: snapshot.first_freeroll ? 'You Entered Your First Freeroll.' : 'Look For Tournaments With Free Entry.',
      href: tournaments, action: 'Find A Game',
    },
  ];
}

// The signed-in StoreImageHeader renders these steps and questions in its help dialog.
export const arenaRewardsHelp = {
  steps: [
    'Check Your Available Rewards Here. Return After Each Step To See Your Progress.',
    'Use Diamonds In Diamond Spins For A Chance To Win Chips. Check The Cost And Prizes Before Spinning. Your Club Chip Balance Appears In Cashier.',
    'Phone Verification Is Optional. Eligible Accounts Get The Welcome Reward Once. Never Share Your Verification Code.',
  ],
  faqs: [
    { question: 'Where Is My Free Spin?', answer: 'Availability Depends On Your Club And Whether You Already Used The Welcome Spin. If It Is Available, Choose Play Free Spin To Open The Wheel.' },
    { question: 'What If A Reward Is Missing?', answer: 'Visit Help And Support With Your Club Name And The Time Of The Action. Keep Your Password And Code Private.' },
  ],
};
