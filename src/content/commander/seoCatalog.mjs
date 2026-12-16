/**
 * Club Commander — B2B Poker Room Management Software SEO / AEO / GEO Catalog
 * ═══════════════════════════════════════════════════════════════════════════
 * Single source of truth for /club-commander, /club-commander/[slug],
 * Markdown mirrors (.md), sitemaps, llms.txt, and AI entity facts.
 * Copy is Title Case with zero em/en dashes.
 */

export const COMMANDER_SITE_URL = 'https://smarter.poker/club-commander';

export const COMMANDER_HUB = {
  title: 'Club Commander: Poker Room Management Software',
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

export const COMMANDER_PAGES = [
  {
    slug: 'waitlist-software',
    category: 'Feature',
    title: 'Poker Room Waitlist Software & Seat Alerts',
    heading: 'Live Poker Room Waitlist Software & Mobile Seat Alerts',
    description:
      'Manage Cash Game Waitlists, Remote Call-Ins, Table Transfers, And Automated Seat-Ready Alerts For Casinos And Cardrooms With Club Commander.',
    lead:
      'Replace Clipboards And Legacy Waitlist Terminals With Real-Time Mobile Check-Ins, Automated Player Notifications, And Live Floor Synchronization.',
    bullets: [
      'Real-Time Cash Game Waitlists By Stakes, Game Type (NLH, PLO, Mixed), And Table Capacity.',
      'One-Tap Floor Desk Check-In, Call-In Queueing, And Automated Seat-Ready SMS/Push Notifications.',
      'Live Public Waitlist Feed Automatically Synced To Smarter.Poker Poker Near Me And Your Room Website.',
      'Multi-Table Interest Lists And Instant Table-Change Queue Management For Floor Staff.',
    ],
    faqs: [
      {
        q: 'Can Players Join The Poker Waitlist From Their Phone?',
        a: 'Yes. Rooms Can Enable Remote Call-In And Mobile Check-In So Players See Live Waitlist Counts Before Arriving At The Poker Room.',
      },
      {
        q: 'Does The Waitlist Sync Automatically To Floor TVs?',
        a: 'Yes. Every Waitlist Add, Seat Assignment, And Table Open Updates Connected Floor TV Boards In Real Time.',
      },
    ],
  },
  {
    slug: 'tournament-director-clock',
    category: 'Feature',
    title: 'Poker Tournament Director & Clock Software',
    heading: 'Club Commander Poker Tournament Director & Clock Software',
    description:
      'Run Casino And Cardroom Poker Tournaments With Synced TV Clocks, Blind Structures, Player Registration, Rebuys, Table Balancing, And Automated Payouts.',
    lead:
      'Built For Tournament Directors Running Nightly Daily Tournaments, Weekend Guarantees, And Multi-Day Series With Full Floor Display Sync.',
    bullets: [
      'TDA-Aligned Blind Level Timers, Big Blind Ante Schedules, Color-Up Alerts, And Audio Announcements.',
      'Fast Registration, Re-Entry, Add-On, Bounty Tracking, And Automated Seat Assignment Cards.',
      'Live Prize Pool And Payout Ladder Calculation With Instant ICM And Chop Support.',
      'Public Live Tournament Clock Links And Embeddable Schedule Widgets For Players.',
    ],
    faqs: [
      {
        q: 'Can Multiple Floor TVs Display The Same Tournament Clock?',
        a: 'Yes. Open The Club Commander Display URL On Any Smart TV Or Streaming Stick To Sync All Tournament Clocks Across The Floor.',
      },
      {
        q: 'Does Club Commander Support Nightly And Multi-Day Series?',
        a: 'Yes. Tournament Directors Can Save Reusable Blind Templates For Daily Events, Weekly Guarantees, And Multi-Flight Series.',
      },
    ],
  },
  {
    slug: 'poker-room-displays',
    category: 'Feature',
    title: 'Poker Room TV Displays & Self-Service Kiosks',
    heading: 'Poker Room Floor TV Displays, Kiosks & High-Hand Boards',
    description:
      'Power Casino Poker Room Waitlist TVs, Tournament Clocks, High-Hand Promotion Boards, And Lobby Check-In Kiosks From Any Browser With Club Commander.',
    lead:
      'Turn Any Off-The-Shelf Smart TV Or Tablet Into A High-Contrast, Always-Synced Poker Room Floor Display With Zero Proprietary Media Boxes.',
    bullets: [
      'Dedicated Fullscreen Waitlist, Active Games, And Interest-List TV Board Layouts.',
      'Live High-Hand, Bad Beat Jackpot, And Splash-Pot Promotion Displays With Countdown Timers.',
      'Self-Service Lobby Check-In Kiosk Mode For Fast Player Registration And Waitlist Entry.',
      'Remote Layout Switching And Instant Floor Announcements From The Brush Desk.',
    ],
    faqs: [
      {
        q: 'What Hardware Is Needed For Club Commander TV Displays?',
        a: 'Any Modern Smart TV, Mini PC, Tablet, Or Browser-Capable HDMI Stick Can Run Club Commander Displays At Full Resolution.',
      },
      {
        q: 'Can Rooms Rotate High-Hand Promos And Waitlists On One Screen?',
        a: 'Yes. Rooms Can Run Dedicated Boards Or Combined Views Showing Active Cash Games, Waitlists, And Live High-Hand Qualifiers.',
      },
    ],
  },
  {
    slug: 'comps-and-promotions',
    category: 'Feature',
    title: 'Poker Room Comps, High Hands & Jackpot Tracking',
    heading: 'Poker Room Player Comps, High Hands & Promotions Management',
    description:
      'Automate Hourly Poker Comps, Verified High-Hand Promotions, Progressive Jackpots, And Player Loyalty Tracking Inside Club Commander.',
    lead:
      'Increase Cash Game Retention And Table Hours With Transparent Hourly Comp Accrual, Live High-Hand Leaderboards, And Auditable Promotion Payouts.',
    bullets: [
      'Automated Hourly Comp Accrual Linked Directly To Seated Cash Game Sessions.',
      'Verified High-Hand Qualification Logging With Automatic Public Feed And TV Board Publishing.',
      'Progressive Bad Beat Jackpot And Splash-Pot Promotion Tracking With Audit History.',
      'Player Loyalty Milestones And Direct Club Announcements To Opted-In Room Members.',
    ],
    faqs: [
      {
        q: 'Do High-Hand Promotions Publish Automatically Online?',
        a: 'Yes. Verified High Hands And Active Promotions Can Publish Directly To Your Smarter.Poker Venue Page To Drive Local Player Traffic.',
      },
      {
        q: 'Can Floor Staff Audit Comp And Promotion Payouts?',
        a: 'Yes. Every Comp Credit, Redemption, And Promotion Payout Is Logged With Staff Attribution And Timestamps.',
      },
    ],
  },
  {
    slug: 'vs-bravo-poker-live',
    category: 'Comparison',
    title: 'Club Commander Vs. Bravo Poker Live (2026)',
    heading: 'Club Commander Vs. Bravo Poker Live: Poker Room Software Comparison',
    description:
      'Compare Club Commander And Bravo Poker Live For Casino And Cardroom Poker Management: Cloud Architecture, Waitlists, Tournament Clocks, TV Displays, And Public Discovery.',
    lead:
      'An Architectural Comparison For Poker Room Managers Evaluating Modern Cloud Poker Room Management Software Versus Legacy On-Premise Systems.',
    comparisonRows: [
      { feature: 'Architecture', commander: '100% Cloud Web & Tablet Native', competitor: 'Legacy Casino-Floor Client/Server Architecture' },
      { feature: 'Floor TV Displays', commander: 'Any Smart TV Or Browser Stick', competitor: 'Dedicated On-Premise Display Setup' },
      { feature: 'Live Public Venue Discovery', commander: 'Built-In Smarter.Poker SEO, Maps & AI Feeds', competitor: 'Bravo Poker Live App Listing' },
      { feature: 'Free Website Embeds', commander: 'Zero-Cookie Live Waitlist & Clock Iframes Included', competitor: 'Not Published As Free Open Embeds' },
      { feature: 'Tournament Clock & Registration', commander: 'Integrated Cloud TD Clock, Reg & Payouts', competitor: 'Separate Module Configuration' },
      { feature: 'Player Ecosystem Integration', commander: 'Connected To Smarter.Poker Academy, Tools & Near Me', competitor: 'Waitlist & Floor Tracking Focus' },
    ],
    bullets: [
      'Zero Proprietary On-Premise Hardware Required To Launch Waitlists, Clocks, And TV Boards.',
      'Automatic SEO, GEO, And Live Schedule Distribution Across Smarter.Poker Poker Near Me.',
      'Free Embeddable Live Waitlist And Daily Tournament Widgets For Your Casino Or Club Website.',
    ],
    faqs: [
      {
        q: 'Why Do Poker Rooms Evaluate Alternatives To Bravo Poker Live?',
        a: 'Independent Cardrooms, Social Poker Clubs, And Modern Casinos Often Seek Cloud-Native Software Without Legacy Hardware Contracts, Plus Stronger Web SEO And Embeddable Live Floor Widgets.',
      },
      {
        q: 'Can A Room Migrate Waitlists And Daily Schedules To Club Commander Quickly?',
        a: 'Yes. Claiming Your Existing Smarter.Poker Venue Listing Lets Staff Configure Stakes, Waitlists, And Daily Tournament Templates In Minutes.',
      },
    ],
  },
  {
    slug: 'vs-pokeratlas-tablecaptain',
    category: 'Comparison',
    title: 'Club Commander Vs. PokerAtlas TableCaptain',
    heading: 'Club Commander Vs. PokerAtlas TableCaptain: Feature Comparison',
    description:
      'Compare Club Commander And PokerAtlas TableCaptain For Poker Room Waitlists, Tournament Clocks, Floor TVs, Live Website Embeds, And Player Acquisition.',
    lead:
      'Side-By-Side Breakdown For Cardroom Operators And Tournament Directors Comparing Club Commander Against PokerAtlas TableCaptain.',
    comparisonRows: [
      { feature: 'Cloud Waitlist & Floor Desk', commander: 'Real-Time Browser & Tablet Floor Console', competitor: 'TableCaptain Poker Room Management System' },
      { feature: 'Tournament Director Suite', commander: 'Synced Clocks, Reg, Payouts & Public Links', competitor: 'Tournament Management Module' },
      { feature: 'Website Embeds & Backlinks', commander: 'Free Zero-Cookie Live Venue & Schedule Iframes', competitor: 'PokerAtlas Listing Integration' },
      { feature: 'AI & Search Discovery (GEO/AEO)', commander: 'Full JSON-LD, Markdown Mirrors, Sitemaps & MCP Feed', competitor: 'Traditional Web Directory Pages' },
      { feature: 'Player Training & Retention Loop', commander: 'Integrated 100-Lesson Free Academy & 52 Calculators', competitor: 'Directory & Waitlist Focus' },
    ],
    bullets: [
      'Built-In Player Acquisition Through Smarter.Poker Live Schedules, State/City Guides, And AI Discovery.',
      'Unified Cash Waitlists, Tournament Clocks, High-Hand Boards, And Comps In One Cloud Console.',
      'Free Zero-Cookie Website Widgets That Keep Your Own Poker Room Site Updated Automatically.',
    ],
    faqs: [
      {
        q: 'How Does Club Commander Differ From PokerAtlas TableCaptain?',
        a: 'Club Commander Combines Cloud Poker Room Operations With Smarter.Poker Full Player Ecosystem, Free Website Embeds, And Structured AI/Search Discovery Feeds.',
      },
      {
        q: 'Can Cardrooms Test Club Commander Without Long Hardware Lead Times?',
        a: 'Yes. Because Club Commander Runs In Standard Browsers And Tablets, Rooms Can Claim Their Listing And Test Floor Workflows Immediately.',
      },
    ],
  },
  {
    slug: 'embeds',
    category: 'Backlinks',
    title: 'Free Poker Room Waitlist & Clock Embeds',
    heading: 'Free Embeddable Poker Room Waitlist & Tournament Clock Widgets',
    description:
      'Add Always-Updated Live Poker Waitlists, Active Cash Tables, And Daily Tournament Schedules To Any Casino, Cardroom, Or Club Website Using Free Zero-Cookie Club Commander Embeds.',
    lead:
      'Give Players Live Floor Visibility Directly On Your Own Website. Paste One Zero-Cookie Iframe And Club Commander Keeps Your Tables And Schedules Updated Automatically.',
    bullets: [
      'Zero Cookies, Zero Tracking Popups, And Responsive Full-Width Iframe Sizing.',
      'Live Venue Widget (/embed/poker-venue/[slug]) Displays Active Tables, Waitlists, And Daily Tournaments.',
      'Daily Tournament Widget (/embed/daily-tournaments) Supports State, City, And Under-$100 Filters.',
      'Automatic Attribution Link Back To Your Verified Smarter.Poker Venue Directory Page.',
    ],
    faqs: [
      {
        q: 'Are Club Commander Website Embeds Free To Use?',
        a: 'Yes. Any Casino, Cardroom, Social Poker Club, Or Poker Blog Can Embed Live Smarter.Poker And Club Commander Widgets Free.',
      },
      {
        q: 'Do The Embedded Widgets Update Automatically?',
        a: 'Yes. Whenever Floor Staff Update Active Games, Waitlists, Or Daily Tournament Schedules In Club Commander, Every Embedded Widget Updates Automatically.',
      },
    ],
  },
];

export function findCommanderPage(slug) {
  return COMMANDER_PAGES.find((p) => p.slug === slug) || null;
}
