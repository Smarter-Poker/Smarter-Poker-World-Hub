import { COMMANDER_PLANS, FIRST_MONTH_CENTS } from '../../../lib/commanderPlans.mjs';

const plan = COMMANDER_PLANS.home_game;
const HOST_PRICE = `$${FIRST_MONTH_CENTS / 100} A Month For ${plan.introMonths} Months, Then $${plan.cents / 100} A Month`;

/** "Verified Host" means a confirmed phone number: src/components/home-games/VerifiedHostBadge.jsx. */
export default Object.freeze({
  id: 'home-poker-games',
  access: 'free',
  name: 'Home Poker Game Directory & Host Tools',
  price: `Free For Players; Hosts Pay ${HOST_PRICE}`,
  summary: `Find Home Games By City And State, Ask For A Seat, And Host Your Own With A Waitlist And A Tournament Clock. Free For Players; Hosts Pay ${HOST_PRICE}.`,
  answer: `Players Join Free. Hosts Pay ${HOST_PRICE} To List A Game. Smarter.Poker Takes No Rake And Handles No Money.`,
  features: Object.freeze([
    { title: 'Verified Host Badge', description: 'The Badge Means The Host Confirmed A Phone Number With Smarter.Poker. It Is Not An Identity Check, So Meet In A Way You Are Comfortable With.' },
    { title: 'Game Details Up Front', description: 'See The Stakes, Format, Schedule And House Rules The Host Published.' },
    { title: 'Search By City And State', description: 'Find Games Near You, Or Save A Search And Get An Alert When A Match Is Listed.' },
    { title: 'Seat Requests And Waitlist', description: 'Ask For A Seat And Get A Notification When The Host Answers Or A Spot Opens.' },
    { title: 'Host Tools', description: 'Run The Night With A Roster, A Tournament Clock, Blind Structures And A Chip Calculator.' },
    { title: 'Free For Players, No Rake', description: `Players Pay No Booking Fee. Hosts Pay ${HOST_PRICE}.` },
  ]),
});
