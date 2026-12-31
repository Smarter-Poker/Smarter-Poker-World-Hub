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
      a: 'Club Commander Is Smarter.Poker Poker Room Software For Casinos, Card Rooms, Charity Rooms And Social Poker Clubs. It Manages Waitlists, Tournaments, Floor Displays And Player Comps.',
    },
    {
      q: 'How Do I Manage A Poker Club?',
      a: 'Open A Club Commander Room, Add Your Games, Stakes And Tables, Then Let Players Join The Waitlist From Their Phones. Seat Players From A Tablet And Run The Tournament Clock From The Same Floor View.',
    },
    {
      q: 'Does Club Commander Require Proprietary On Premise Servers?',
      a: 'No. Club Commander Runs In Any Modern Browser, Tablet Or Floor TV Display With Real Time Cloud Sync, So There Is No Server To Maintain.',
    },
    {
      q: 'How Do Players See Live Waitlists And Tournaments?',
      a: 'Every Active Club Commander Room Automatically Publishes Real Time Cash Table Counts, Waitlists, High Hands And Daily Tournament Schedules To Its Smarter.Poker Venue Page And Free Embeddable Website Widgets.',
    },
    {
      q: 'Can Poker Rooms Embed Club Commander On Their Own Website?',
      a: 'Yes. Every Claimed Venue Receives Free Embed Codes For Live Waitlists, Active Tables And Tournament Clocks That Update Automatically In Real Time.',
    },
    {
      q: 'How Much Does Club Commander Cost?',
      a: 'Home Game $29, Charity $199, Club $299 A Month. The First Month Of Any Plan Is $1, And Home Game Stays $1 A Month For The First 3 Months. Players Use It Free.',
    },
    {
      q: 'Can I Use Club Commander For A Home Game Or Private Club?',
      a: 'Yes. The Home Game Plan Covers Up To Five Tables. If You Only Need A Listing, Seat Requests And A Clock, Listing A Game Costs The Host $1 A Month For 3 Months, Then $29 A Month.',
    },
    {
      q: 'Do I Need Special Hardware To Display Waitlists On A TV?',
      a: 'No. Any Smart TV Or Streaming Device With A Web Browser Can Open A Display. Displays Come With The Charity And Club Plans.',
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
      'Compare Club Commander And Bravo Poker Live For Casino And Cardroom Poker Management: Pricing, Waitlists, Tournaments, And Where Players Look.',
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
      'Compare Club Commander Cloud Poker Room Pricing With Other Poker Room Systems, Free Venue Listing Claims, And Free Website Embeds.',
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
      'Step-By-Step Zero-Downtime Migration Playbook To Move Your Casino Or Cardroom From Bravo Poker Live To Club Commander.',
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
    cardHeading: 'Poker League & Home Game Waitlist Software',
    summary:
      'Run Private Poker Leagues, Bar Poker Series, And Home Games With Synced Blind Clocks, Seat Reservations, Standings, And Mobile Alerts.',
  },
  {
    slug: 'migrate-home-game-to-club-commander',
    category: 'Feature',
    cardHeading: 'Migrate A Home Game To Club Commander',
    summary:
      'Move A Weekly Home Game Or Bar League Off Spreadsheets And Group Texts In 3 Steps, With A Free Directory Listing Or The Home Game Plan.',
  },
  {
    slug: 'vs-blind-valet',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. Blind Valet (2027)',
    summary:
      'Compare Club Commander And Blind Valet For Home Poker Games And Bar Leagues: Smart TV Blind Clocks, Public Local Discovery, Mobile Waitlists, And Printable Host Tools.',
  },
  {
    slug: 'vs-pokernow',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. PokerNow (Live Home Games)',
    summary:
      'Compare Club Commander And PokerNow: Purpose-Built Live In-Person Home Game Waitlists, Smart TV Blind Clocks, Privacy-First RSVPs, And Local Discovery.',
  },
  {
    slug: 'vs-blinds-are-up',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. Blinds Are Up',
    summary:
      'Compare Browser Smart TV Blind Clocks, Mobile Waitlists, QR Check-In, And Local Player Discovery Against Standalone Mobile Timer Apps.',
  },
  {
    slug: 'vs-pokerrrr-2',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. Pokerrrr 2 (Live Felt Games)',
    summary:
      'Compare Purpose-Built Live In-Person Felt Home Game Software, Smart TV Clocks, And Physical Chip Calculators Against Virtual Phone Poker Apps.',
  },
  {
    slug: 'vs-pokerbros',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. PokerBROS (Live Home Games)',
    summary:
      'Compare Zero-Rake Live In-Person Felt Home Game Operations, Smart TV Clocks, And Local Discovery Against Virtual Club Apps.',
  },
  {
    slug: 'vs-clubgg',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. ClubGG (Live League Software)',
    summary:
      'Compare Live In-Person Home Game Rosters, Smart TV Blind Clocks, Waitlists, And Free Local Discovery Against Subscription Online Club Apps.',
  },
  {
    slug: 'corporate-and-office-poker-nights',
    category: 'Feature',
    cardHeading: 'Corporate & Office Poker Night Software',
    summary:
      'Run Company Team-Building Poker Nights And Multi-Table Office Tournaments With Browser Smart TV Clocks, QR Check-In, And Printable Rules.',
  },
  {
    slug: 'vs-pppoker',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. PPPoker (Live Home Games)',
    summary:
      'Compare Zero-Rake Live In-Person Felt Home Game Software, Smart TV Clocks, And Local Discovery Against Virtual Club Apps.',
  },
  {
    slug: 'college-and-fraternity-poker-nights',
    category: 'Feature',
    cardHeading: 'College & Campus Poker Night Software',
    summary:
      'Run Campus Poker Club Nights And Fraternity Philanthropy Tournaments With Browser Smart TV Clocks, QR Check-In, And Printable Rules.',
  },
  {
    slug: 'bachelor-party-and-private-event-poker',
    category: 'Feature',
    cardHeading: 'Bachelor Party & Private Event Poker',
    summary:
      'Host Bachelor Party And Private Event Poker Tournaments With Pro Smart TV Blind Clocks, Chip Setup Guides, And Automatic Payout Splits.',
  },
  {
    slug: 'vs-poker-timer-pro',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. Poker Timer Pro',
    summary:
      'Compare Browser Smart TV Blind Clocks, Cash-Game Settlement Ledgers, Mobile Waitlists, And Free Local Discovery Against Mobile Timer Apps.',
  },
  {
    slug: 'vs-easy-poker',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. EasyPoker (Live Felt Games)',
    summary:
      'Compare Real-World In-Person Physical Chip Home Game Software, Smart TV Clocks, And Cash Ledgers Against Digital Phone-Dealt Apps.',
  },
  {
    slug: 'home-game-cash-settlement-and-ledger-software',
    category: 'Feature',
    cardHeading: 'Home Game Cash Settlement & Ledger',
    summary:
      'Track Home Cash Game Buy-Ins, Rebuys, And Final Chip Counts With Exact Zero-Sum Verification And Minimum-Transfer Venmo/Zelle Settlements.',
  },
  {
    slug: 'weekly-home-poker-league-points-and-standings',
    category: 'Feature',
    cardHeading: 'Weekly Home Poker League Standings',
    summary:
      'Run A Recurring Weekly Or Monthly Home Poker League With Attendance Points, Finish-Position Leaderboards, And Smart TV Displays.',
  },
  {
    slug: 'home-game-poker-rules-and-variants',
    category: 'Feature',
    cardHeading: 'Home Game Poker Rules & Variants',
    summary:
      'Printable Home Game Floor Rules Plus Complete Guides For Double-Board Bomb Pots, The 7-2 Game, Stand-Up Game, And Dealer\'s Choice.',
  },
  {
    slug: '2027-home-game-benchmark',
    category: 'Feature',
    cardHeading: '2027 Home Poker Games Benchmark',
    summary:
      'Open-Data 2027 Benchmark Covering Optimal Home Game Blind Pacing, 300 Vs. 500 Chip Set Standards, Big Blind Ante Adoption, And Buy-In Tiers.',
  },
  {
    slug: 'vs-chips-of-fury',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. Chips Of Fury',
    summary:
      'Compare Real-World Physical Chip Home Game Software, Smart TV Blind Clocks, And Cash Payout Calculators Against Virtual Chip Apps.',
  },
  {
    slug: 'vs-poker-ledger',
    category: 'Comparison',
    cardHeading: 'Club Commander Vs. Poker Ledger',
    summary:
      'Compare Free Multi-Currency Cash Payout Calculators, CSV Exports, Smart TV Clocks, And Fair Seat Draws Against Single-Phone Ledger Apps.',
  },
  {
    slug: 'nonprofit-and-community-poker-fundraisers',
    category: 'Feature',
    cardHeading: 'Nonprofit Poker Fundraiser Software',
    summary:
      'Run Multi-Table Nonprofit, Church, And Community Poker Fundraisers With Browser Smart TV Clocks, Fair Seat Draws, And Printable QR Posters.',
  },
  {
    slug: 'home-game-bounty-and-reentry-tournaments',
    category: 'Feature',
    cardHeading: 'Home Game Bounty & Re-Entry Guide',
    summary:
      'Structure Knockout, Progressive Bounty (PKO), Mystery Bounty, And Re-Entry Home Poker Tournaments With Exact Bounty Splits And Rebuy Cutoffs.',
  },
];
