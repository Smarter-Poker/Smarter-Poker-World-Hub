import { COMMANDER_PLANS, FIRST_MONTH_CENTS } from '../../../lib/commanderPlans.mjs';

const usd = (cents) => `$${cents / 100}`;
const plans = Object.values(COMMANDER_PLANS);
const LIST = plans.map((plan) => `${plan.name} ${usd(plan.cents)}`).join(', ');
const HOME = COMMANDER_PLANS.home_game;
const FIRST = `First Month ${usd(FIRST_MONTH_CENTS)} (Home Game ${usd(FIRST_MONTH_CENTS)} A Month For ${HOME.introMonths} Months)`;

export default Object.freeze({
  id: 'club-commander',
  access: 'paid',
  name: 'Club Commander Live Poker Room Management',
  price: `${LIST} A Month; ${FIRST}`,
  priceRange: `${usd(Math.min(...plans.map((p) => p.cents)))} To ${usd(Math.max(...plans.map((p) => p.cents)))} A Month`,
  summary: 'Waitlists, Tournament Clocks, TV Displays, Text Alerts And Dealer Rotation For Poker Rooms, In A Browser. Players Use It Free.',
  answer: `Club Commander Is A Monthly Plan: ${LIST}. The First Month Of Any Plan Is ${usd(FIRST_MONTH_CENTS)}, And Home Game Stays ${usd(FIRST_MONTH_CENTS)} A Month For The First ${HOME.introMonths} Months. Players Use It Free.`,
  homeGameAnswer: `Yes. The Home Game Plan Covers Up To Five Tables For ${usd(COMMANDER_PLANS.home_game.cents)} A Month, With The First ${HOME.introMonths} Months At ${usd(FIRST_MONTH_CENTS)} A Month. It Includes Your Listing In The Home Games Directory.`,
  features: Object.freeze([
    { title: 'Digital Waitlists', description: 'Players Join Online, At The Kiosk Or At The Desk. The Floor Calls A Seat From A Tablet.' },
    { title: 'TV Displays', description: 'Show Tables, Waitlists And Tournament Clocks On Any Smart TV With A Browser. Included With The Charity And Club Plans.' },
    { title: 'Two-Way Text Alerts', description: 'Text A Player When A Seat Opens. A Reply Checks Them In, Holds The Seat Longer Or Drops Them From The List. Each Plan Has A Monthly Text Allowance.' },
    { title: 'Tournament Clocks', description: 'Set Blind Levels, Breaks And Payouts, With Sound When The Level Changes.' },
    { title: 'Dealer Rotation And Floor Map', description: 'Rotate Dealers And Open Or Close Tables From One Screen. Included With The Charity And Club Plans.' },
    { title: 'FinCEN CTR, IRS IRIS & Form 8027 Vault', description: 'Generate FinCEN CTR XML, IRS IRIS XML (W-2G & $600+ 1099-MISC), Form 8027 Tip Reporting, And IRS FIRE Pub. 1220 E-Filing Batches, Enforce OFAC Sanctions Screening At The Cage, And Seal Confidential 30-Day SAR Records.' },
    { title: '4-Hour LAN Offline Continuity Relay', description: 'Keep Brush Desks, Waitlists And Tournament Clocks Running During A Venue Internet Outage With A 4-Hour LAN Offline Relay And Tamper-Evident IndexedDB Cryptographic Queue.' },
    { title: 'Signed 1080p RFID OBS Stream Overlay', description: 'Drive A Cryptographically Signed 1920x1080 RFID OBS Broadcast Overlay For Feature Tables While Enforcing A 15-Minute Security Embargo Before Publishing Hole-Card Replays.' },
    { title: '5-Locale Kiosk And Live Wallet Passes', description: 'Serve Players In English, Spanish, Vietnamese, Chinese And Korean (EN/ES/VI/ZH/KO) At Walk-Up Kiosks, With Apple Wallet And Google Wallet Live Push Updates And 250m Geofence Arrival Alerts.' },
    { title: '10-Minute Bravo And PokerAtlas Importer', description: 'Import Existing Member Lists, Blind Structures And TDT Tournament Templates From Bravo Poker Live, PokerAtlas TableCaptain Or The Tournament Director In 10 Minutes.' },
    { title: `First Month ${usd(FIRST_MONTH_CENTS)}`, description: `${LIST} A Month After That. Players Never Pay To Join A List.` },
  ]),
});
