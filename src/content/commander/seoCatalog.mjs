/**
 * Club Commander — B2B Poker Room Management Software SEO / AEO / GEO Catalog
 * ═══════════════════════════════════════════════════════════════════════════
 * Single source of truth for /club-commander, /club-commander/[slug],
 * Markdown mirrors (.md), sitemaps, llms.txt, and AI entity facts.
 * Copy is Title Case with zero em/en dashes.
 */

export const COMMANDER_SITE_URL = 'https://smarter.poker/club-commander';

export const COMMANDER_PAGES = [
  {
    slug: 'waitlist-software',
    category: 'Feature',
    title: 'Poker Room Waitlist Software',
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
    title: 'Poker Tournament Clock Software',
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
    title: 'Poker Room TV Displays & Kiosks',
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
    title: 'Poker Room Comps & High Hands',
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
  {
    slug: 'pricing',
    category: 'Comparison',
    title: 'Poker Room Software Pricing',
    heading: 'Club Commander Poker Room Software Pricing & Hardware ROI',
    description:
      'Compare Club Commander Cloud Poker Room Software Pricing Against Legacy Proprietary Hardware Systems. Free Venue Listing Claims, Free Website Embeds, And Zero Server Lock-In.',
    lead:
      'Stop Paying Thousands Upfront For Proprietary On-Premise Servers And Locked TV Display Boxes. Club Commander Deploys On Standard Tablets And Smart TVs In Minutes.',
    comparisonRows: [
      { feature: 'Monthly Price', commander: 'Home Game $49, Charity $199, Club $299 A Month; First Month $1', competitor: 'Quoted On Request' },
      { feature: 'Venue Directory Claim & Live Schedule', commander: 'Free On Smarter.Poker', competitor: 'Paid Enterprise Tier Only' },
      { feature: 'Proprietary Server Hardware', commander: '$0 (100% Cloud Browser)', competitor: '$5,000+ Upfront Server CapEx' },
      { feature: 'Floor TV Display Hardware', commander: 'Any Smart TV Or Browser Stick', competitor: 'Proprietary Display Boxes Per Screen' },
      { feature: 'Website Waitlist & Schedule Embeds', commander: 'Free Zero-Cookie Iframes', competitor: 'Custom Dev Or Add-On Fees' },
      { feature: 'Onboarding Speed', commander: 'Same-Day Self-Service Setup', competitor: 'Multi-Week Hardware Lead Time' },
    ],
    bullets: [
      'Free Self-Service Venue Claiming And Live Daily Schedule Publishing Across Smarter.Poker.',
      'Zero Proprietary On-Premise Server Costs Or Specialized TV Display Hardware.',
      'Transparent Scalable Plans For Home Games, Charity Rooms, Social Clubs, And Full Casino Floors.',
      'Instant Website Waitlist And Tournament Schedule Embeds Included At Zero Extra Cost.',
    ],
    faqs: [
      {
        q: 'What Does Club Commander Cost For Clubs And Venues?',
        a: 'The Floor Software Is A Paid Plan: Home Game $49, Charity $199, Club $299 A Month, And The First Month Is $1. Claiming A Listing, Publishing A Schedule And Website Embeds Are Free Without A Plan.',
      },
      {
        q: 'Why Does Club Commander Cost Less Than Legacy Casino Poker Systems?',
        a: 'Because Club Commander Runs 100% In Standard Cloud Browsers, Tablets, And Smart TVs, Eliminating Proprietary Server Racks, Specialized TV Boxes, And On-Site Hardware Maintenance.',
      },
    ],
  },
  {
    slug: 'charity-and-social-clubs',
    category: 'Feature',
    title: 'Charity & Social Poker Software',
    heading: 'Poker Room Management Software For Charity Rooms & Social Clubs',
    description:
      'Cloud Poker Room Software Built For Texas Social Poker Clubs, Charity Poker Rooms, And Private Cardrooms. Manage Waitlists, Tournament Clocks, Member Check-Ins, And TV Displays.',
    lead:
      'Purpose-Built Cloud Operations For Texas Card Houses, Michigan And Illinois Charity Poker Rooms, Florida Cardrooms, And Member-Driven Social Poker Clubs.',
    bullets: [
      'Launch Full Cash Game Waitlists And Tournament Clocks On Existing iPads And Smart TVs.',
      'Member Check-In, Seat-Ready Notifications, And Floor TV Waitlist Boards With Zero Server Racks.',
      'Publish Daily Tournaments, Guarantees, And Active Cash Games Directly To Smarter.Poker Local Players.',
      'Embed Live Waitlists And Tournament Schedules Directly On Your Club Website Free.',
    ],
    faqs: [
      {
        q: 'Can Texas Social Poker Clubs And Charity Rooms Use Club Commander?',
        a: 'Yes. Club Commander Is Designed For Social Poker Clubs, Charity Poker Rooms, And Independent Cardrooms That Need Fast Cloud Waitlists, Tournament Clocks, And TV Displays Without Casino Hardware Budgets.',
      },
      {
        q: 'How Quickly Can A Charity Room Or Social Club Go Live?',
        a: 'Most Rooms Claim Their Venue Listing, Configure Games And Blind Structures, And Launch Live Floor TV Displays In Under 30 Minutes Using Existing Tablets And Smart TVs.',
      },
    ],
  },
  {
    slug: 'migrate-from-bravo-poker-live',
    category: 'Comparison',
    title: 'Migrate From Bravo Poker Live',
    heading: 'Zero-Downtime Migration From Bravo Poker Live To Club Commander',
    description:
      'Switch Your Casino Or Cardroom From Bravo Poker Live To Club Commander Cloud Poker Room Software Without Hardware Downtime Or Lost Player Waitlists.',
    lead:
      'Retire Legacy On-Premise Windows Servers And Proprietary TV Boxes In One Afternoon. Run Club Commander In Parallel On Existing Tablets And Smart TVs Before Cutover.',
    comparisonRows: [
      { feature: 'Parallel Shadow Testing', commander: 'Run Free In Browser Alongside Bravo', competitor: 'Locked To On-Premise Server' },
      { feature: 'Floor TV Cutover', commander: 'Switch HDMI Input Or Smart TV URL', competitor: 'Proprietary Display Box Hardware' },
      { feature: 'Player Discovery Transition', commander: 'Instant Live Feed On Smarter.Poker', competitor: 'App-Only Closed Directory' },
      { feature: 'Room Website Widget', commander: 'Free Zero-Cookie Iframe Embed', competitor: 'No Built-In Public Embed' },
    ],
    howToSteps: [
      { name: 'Claim Your Venue On Smarter.Poker', text: 'Verify Your Cardroom Listing Free And Import Active Cash Stakes And Daily Tournament Schedules.' },
      { name: 'Configure Floor Tablets And Smart TV URLs', text: 'Open Club Commander On Existing Podium Tablets And Point Lobby TVs To Your Live Cloud Display URLs.' },
      { name: 'Run A Parallel Shift With Floor Staff', text: 'Mirror Active Waitlists And One Daily Tournament Clock Alongside Bravo To Train Brushes In Under 30 Minutes.' },
      { name: 'Cut Over And Embed Live Feeds On Your Website', text: 'Switch Live Floor Operations To Club Commander And Paste Your Free Zero-Cookie Waitlist Embed On Your Room Website.' },
    ],
    bullets: [
      'Zero Proprietary Server Procurement Or Multi-Week Hardware Installation Delays.',
      'Train Floor Brushes And Tournament Directors In One Shift Using Intuitive Tablet Controls.',
      'Preserve Every Daily Tournament Schedule And Active Game Mix Inside Your Verified Venue Page.',
      'Eliminate Ongoing Proprietary TV Display Box Replacements With Standard Smart TV Browsers.',
    ],
    faqs: [
      {
        q: 'Can We Test Club Commander Before Turning Off Bravo Poker Live?',
        a: 'Yes. Because Club Commander Runs In Any Cloud Browser, Your Floor Team Can Shadow-Test Waitlists, Tournament Clocks, And TV Displays Before Switching Over.',
      },
      {
        q: 'How Long Does A Full Cardroom Migration Take?',
        a: 'Most Rooms Complete Game Setup, Blind Structure Entry, Staff Walkthrough, And TV Display Cutover Within One To Two Operating Days.',
      },
    ],
  },
  {
    slug: 'migrate-from-pokeratlas-tablecaptain',
    category: 'Comparison',
    title: 'Migrate From TableCaptain',
    heading: 'Migrate From PokerAtlas TableCaptain To Club Commander',
    description:
      'Step-By-Step Migration Guide For Poker Rooms Moving From PokerAtlas TableCaptain To Club Commander Cloud Waitlists, Tournament Clocks, And Free Website Embeds.',
    lead:
      'Upgrade To Unified Cloud Poker Operations Connected Directly To Smarter.Poker Venue Discovery, Free Website Embeds, And Modern Browser Floor Displays.',
    comparisonRows: [
      { feature: 'Cloud Architecture', commander: '100% Browser & Tablet Native', competitor: 'Mixed Legacy Floor Setup' },
      { feature: 'Website Waitlist & Schedule Embeds', commander: 'Free Zero-Cookie Iframes Included', competitor: 'Paid Add-On Or Custom Integration' },
      { feature: 'AI & Search Discovery Feeds', commander: 'Built-In JSON-LD, Markdown & MCP', competitor: 'Standard Directory Listing Only' },
      { feature: 'Setup Lead Time', commander: 'Same-Day Self-Service Activation', competitor: 'Scheduled Hardware & Onboarding' },
    ],
    howToSteps: [
      { name: 'Audit Your Current Venue Profile', text: 'Run The Free Room Audit To Verify Your Active Games, Daily Tournaments, And Claim Status.' },
      { name: 'Load Blind Structures And Cash Stakes', text: 'Configure Your Room Cash Games, High-Hand Timers, And Daily Tournament Structures In Cloud Settings.' },
      { name: 'Launch Floor TV Displays And Check-In Kiosks', text: 'Open Your Live Waitlist And Tournament Clock URLs On Any Smart TV Or Lobby Tablet.' },
      { name: 'Publish Free Live Embeds On Your Website', text: 'Replace Static PDF Schedules With Auto-Updating Club Commander Waitlist And Tournament Iframes.' },
    ],
    bullets: [
      'Keep Your Existing Tablets And Lobby TVs With Zero New Proprietary Hardware.',
      'Unify Live Waitlists, Tournament Director Clocks, Comps, And Public SEO Discovery In One Platform.',
      'Automatic Attribution Backlinks And Structured Venue Schema Drive Direct Local Player Traffic.',
      'Transparent Pricing With Free Venue Claiming And Free Website Embeds.',
    ],
    faqs: [
      {
        q: 'Will We Lose Our Daily Tournament Visibility When Switching From TableCaptain?',
        a: 'No. Your Daily Tournaments, Guarantees, And Live Cash Tables Publish Directly To Smarter.Poker Search Pages, State Hubs, And Your Own Website Embeds.',
      },
      {
        q: 'Does Club Commander Support Both Cash Waitlists And Tournament Clocks?',
        a: 'Yes. Both Cash Game Waitlists And Multi-Table Tournament Clocks Run From One Unified Cloud Console.',
      },
    ],
  },
  {
    slug: 'dealer-management-software',
    category: 'Feature',
    title: 'Poker Dealer Shift Software',
    heading: 'Poker Room Dealer Rotation, Push & Floor Shift Software',
    description:
      'Manage Poker Dealer Down Rotations, Table Open And Close Sequences, Floor Break Tracking, And Shift Handovers In Real Time With Club Commander.',
    lead:
      'Eliminate Paper Dealer Strings And Missed Pushes. Coordinate Active Tables, Dealer Breaks, And Floor Manager Shift Notes From One Live Tablet View.',
    bullets: [
      'Track Active Table Assignments, 30-Minute Down Rotations, And Upcoming Dealer Breaks Live.',
      'Coordinate Table Openings, Must-Move Feeds, And Breakdowns Directly Alongside Waitlists.',
      'Maintain Clean Digital Shift Handover Logs Between Day, Swing, And Graveyard Floor Supervisors.',
      'Zero Extra Hardware Required: Runs On Existing Podium Tablets And Floor Desktops.',
    ],
    faqs: [
      {
        q: 'Can Floor Supervisors Manage Dealer Rotations From A Tablet?',
        a: 'Yes. Club Commander Runs In Any Modern Tablet Browser So Floor Staff Can Track Tables, Pushes, And Waitlists While Walking The Room.',
      },
      {
        q: 'Does Dealer Shift Tracking Connect To Active Cash Tables?',
        a: 'Yes. Opening Or Closing A Cash Table Immediately Updates Active Table Counts, Waitlist Routing, And Floor Operations.',
      },
    ],
  },
  {
    slug: 'home-game-and-league-software',
    category: 'Feature',
    title: 'Poker League & Home Game App',
    heading: 'Poker League & Home Game Waitlist And Clock Software',
    description:
      'Run Home Games, Bar Leagues And Club Series With Blind Clocks, Seat Requests And Waitlists. The Home Game Plan Is $49 A Month After A $1 First Month.',
    lead:
      'Run Waitlists, Tournaments And Up To Five Tables For $49 A Month After A $1 First Month. If You Only Host A Home Game, Listing It In The Home Games Directory Is Free.',
    bullets: [
      'A Home Game Plan For Up To Five Tables, $49 A Month After A $1 First Month.',
      'Broadcast Professional Tournament Blind Clocks And Payouts On Any Living Room Or Venue Smart TV.',
      'Manage RSVPs, Seat Caps, Waitlist Alternates, And Automated Seat-Open Alerts From Mobile.',
      'Publish Private Or Public League Schedules Without Spreadsheets Or Group-Text Chaos.',
    ],
    faqs: [
      {
        q: 'Is Club Commander Free For Home Games And Poker Leagues?',
        a: 'No. The Home Game Plan Is $49 A Month After A $1 First Month. Hosting In The Smarter.Poker Home Games Directory Is Free And Includes Seat Requests, A Waitlist And A Tournament Clock.',
      },
      {
        q: 'Can Players View The Tournament Clock On Their Phones?',
        a: 'Yes. Every Tournament Clock Can Be Broadcast On A Smart TV And Viewed Live From Players Mobile Browsers.',
      },
    ],
  },
];

export function findCommanderPage(slug) {
  return COMMANDER_PAGES.find((p) => p.slug === slug) || null;
}
