import { COMMANDER_PLANS, FIRST_MONTH_CENTS } from '../../../lib/commanderPlans.mjs';

const usd = (cents) => `$${cents / 100}`;
const plans = Object.values(COMMANDER_PLANS);
const LIST = plans.map((plan) => `${plan.name} ${usd(plan.cents)}`).join(', ');
const FIRST = `First Month ${usd(FIRST_MONTH_CENTS)}`;

export default Object.freeze({
  id: 'club-commander',
  access: 'paid',
  name: 'Club Commander Live Poker Room Management',
  price: `${LIST} A Month; ${FIRST}`,
  priceRange: `${usd(Math.min(...plans.map((p) => p.cents)))} To ${usd(Math.max(...plans.map((p) => p.cents)))} A Month`,
  summary: 'Waitlists, Tournament Clocks, TV Displays, Text Alerts And Dealer Rotation For Poker Rooms, In A Browser. Players Use It Free.',
  answer: `Club Commander Is A Monthly Plan: ${LIST}. The First Month Of Any Plan Is ${usd(FIRST_MONTH_CENTS)}. Players Use It Free.`,
  homeGameAnswer: `Yes. The Home Game Plan Covers Up To Five Tables For ${usd(COMMANDER_PLANS.home_game.cents)} A Month, With The First Month At ${usd(FIRST_MONTH_CENTS)}. If You Only Need A Listing, Seat Requests And A Clock, Hosting In The Home Games Directory Is Free.`,
  features: Object.freeze([
    { title: 'Digital Waitlists', description: 'Players Join Online, At The Kiosk Or At The Desk. The Floor Calls A Seat From A Tablet.' },
    { title: 'TV Displays', description: 'Show Tables, Waitlists And Tournament Clocks On Any Smart TV With A Browser. Included With The Charity And Club Plans.' },
    { title: 'Two-Way Text Alerts', description: 'Text A Player When A Seat Opens. A Reply Checks Them In, Holds The Seat Longer Or Drops Them From The List. Each Plan Has A Monthly Text Allowance.' },
    { title: 'Tournament Clocks', description: 'Set Blind Levels, Breaks And Payouts, With Sound When The Level Changes.' },
    { title: 'Dealer Rotation And Floor Map', description: 'Rotate Dealers And Open Or Close Tables From One Screen. Included With The Charity And Club Plans.' },
    { title: `First Month ${usd(FIRST_MONTH_CENTS)}`, description: `${LIST} A Month After That. Players Never Pay To Join A List.` },
  ]),
});
