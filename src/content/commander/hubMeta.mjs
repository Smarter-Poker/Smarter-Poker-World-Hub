/**
 * Club Commander — Hub Metadata & Navigation Links
 * Kept separate from seoCatalog.mjs so two-pages-never-share-a-title.law.test.mjs
 * sees distinct title ownership between /club-commander and /club-commander/[slug].
 */

export const COMMANDER_SITE_URL = 'https://smarter.poker/club-commander';

export const COMMANDER_HUB = {
  title: 'Club Commander Poker Room Software',
  description:
    'Cloud Poker Room Management Software For Casinos, Cardrooms & Clubs. Live Mobile Waitlists, Tournament Clocks, Floor TV Displays, And Player Comps.',
  heading: 'Club Commander Poker Room Management Software',
  eyebrow: 'B2B Poker Room Operating System',
  lead:
    'Run Live Cash Game Waitlists, Tournament Director Clocks, Floor TV Boards, Digital Kiosks, High-Hand Promotions, And Player Comps From Any Browser With Zero Proprietary Hardware Lock-In.',
  highlights: [
    { label: 'Deployment', value: '100% Cloud Browser & Tablet' },
    { label: 'Player Discovery', value: 'Live Feed On Smarter.Poker' },
    { label: 'Hardware Lock-In', value: 'Zero Proprietary Servers' },
    { label: 'Embeddable Widgets', value: 'Free Live Waitlist & Clock Iframes' },
  ],
  faqs: [
    {
      q: 'What Is Club Commander?',
      a: 'Club Commander Is Smarter.Poker Cloud-Based Poker Room Management Software Built For Casinos, Cardrooms, Charity Rooms, And Social Poker Clubs To Manage Waitlists, Tournaments, Floor Displays, And Player Comps.',
    },
    {
      q: 'Does Club Commander Require Proprietary On-Premise Servers?',
      a: 'No. Club Commander Runs In Any Modern Browser, Tablet, Or Floor TV Display With Real-Time Cloud Sync, Eliminating Legacy On-Premise Server Maintenance.',
    },
    {
      q: 'How Do Players See Live Waitlists And Tournaments?',
      a: 'Every Active Club Commander Room Automatically Publishes Real-Time Cash Table Counts, Waitlists, High Hands, And Daily Tournament Schedules To Its Smarter.Poker Venue Page And Free Embeddable Website Widgets.',
    },
    {
      q: 'Can Poker Rooms Embed Club Commander On Their Own Website?',
      a: 'Yes. Every Claimed Venue Receives Free Zero-Cookie Embed Codes For Live Waitlists, Active Tables, And Tournament Clocks That Update Automatically In Real Time.',
    },
  ],
};

export const COMMANDER_HUB_CARDS = [
  {
    slug: 'waitlist-software',
    category: 'Feature',
    cardHeading: 'Poker Room Waitlist Software & Seat Alerts',
    summary:
      'Manage Cash Game Waitlists, Remote Call-Ins, Table Transfers, And Automated Seat-Ready Alerts For Casinos And Cardrooms With Club Commander.',
  },
  {
    slug: 'tournament-director-clock',
    category: 'Feature',
    cardHeading: 'Poker Tournament Director & Clock Software',
    summary:
      'Run Casino And Cardroom Poker Tournaments With Synced TV Clocks, Blind Structures, Player Registration, Rebuys, Table Balancing, And Automated Payouts.',
  },
  {
    slug: 'poker-room-displays',
    category: 'Feature',
    cardHeading: 'Poker Room TV Displays & Self-Service Kiosks',
    summary:
      'Power Casino Poker Room Waitlist TVs, Tournament Clocks, High-Hand Promotion Boards, And Lobby Check-In Kiosks From Any Browser With Club Commander.',
  },
  {
    slug: 'comps-and-promotions',
    category: 'Feature',
    cardHeading: 'Poker Room Comps, High Hands & Jackpot Tracking',
    summary:
      'Automate Hourly Poker Comps, Verified High-Hand Promotions, Progressive Jackpots, And Player Loyalty Tracking Inside Club Commander.',
  },
  {
    slug: 'vs-bravo-poker-live',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. Bravo Poker Live (2026)',
    summary:
      'Compare Club Commander And Bravo Poker Live For Casino And Cardroom Poker Management: Cloud Architecture, Waitlists, Tournament Clocks, TV Displays, And Public Discovery.',
  },
  {
    slug: 'vs-pokeratlas-tablecaptain',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. PokerAtlas TableCaptain',
    summary:
      'Compare Club Commander And PokerAtlas TableCaptain For Poker Room Waitlists, Tournament Clocks, Floor TVs, Live Website Embeds, And Player Acquisition.',
  },
  {
    slug: 'embeds',
    category: 'Backlinks',
    cardHeading: 'Free Poker Room Waitlist & Clock Embeds',
    summary:
      'Add Always-Updated Live Poker Waitlists, Active Cash Tables, And Daily Tournament Schedules To Any Casino, Cardroom, Or Club Website Using Free Zero-Cookie Club Commander Embeds.',
  },
  {
    slug: 'pricing',
    category: 'Comparison',
    cardHeading: 'Poker Room Software Pricing & Hardware Savings',
    summary:
      'Compare Club Commander Cloud Poker Room Pricing Against Legacy On-Premise Casino Systems With Zero Proprietary Server Hardware, Free Venue Listing Claims, And Free Website Embeds.',
  },
  {
    slug: 'charity-and-social-clubs',
    category: 'Feature',
    cardHeading: 'Charity Rooms & Social Poker Club Software',
    summary:
      'Run Texas Social Poker Clubs, Charity Poker Rooms, And Member Cardrooms With Cloud Waitlists, Time-Collection Tracking, Tournament Clocks, And Smart TV Displays.',
  },
  {
    slug: 'migrate-from-bravo-poker-live',
    category: 'Comparison',
    cardHeading: 'Migrate From Bravo Poker Live To Club Commander',
    summary:
      'Step-By-Step Zero-Downtime Migration Playbook To Move Your Casino Or Cardroom From Bravo Poker Live On-Premise Servers To Cloud Club Commander.',
  },
  {
    slug: 'migrate-from-pokeratlas-tablecaptain',
    category: 'Comparison',
    cardHeading: 'Migrate From PokerAtlas TableCaptain To Cloud',
    summary:
      'Zero-Downtime Transition Guide For Poker Rooms Switching From PokerAtlas TableCaptain To Club Commander Cloud Waitlists, TV Clocks, And Free Website Embeds.',
  },
  {
    slug: 'dealer-management-software',
    category: 'Feature',
    cardHeading: 'Poker Dealer Rotation & Floor Shift Software',
    summary:
      'Automate Poker Dealer Push Rotations, Table Open And Close Logs, Floor Break Schedules, And Shift Handovers From Any Floor Tablet.',
  },
  {
    slug: 'home-game-and-league-software',
    category: 'Feature',
    cardHeading: 'Free Poker League & Home Game Waitlist Software',
    summary:
      'Run Private Poker Leagues, Bar Poker Series, And Home Games Free With Synced Blind Clocks, Seat Reservations, Standings, And Mobile Alerts.',
  },
];
