/**
 * COMPARISON FACTS (AEO programme section 3.3, 2026-09-22).
 *
 * Every statement the /compare pages make about a named product lives here,
 * once, beside the page it was read from and the day it was read. A page
 * never types a competitor fact inline: it names a product and an attribute,
 * and the cell, the Sources list and the "Checked" line all come from this
 * file. A wrong claim about a named competitor is worse than no page, so a
 * fact that could not be read from a primary or reputable source is not
 * guessed. It is NOT_PUBLISHED, and the page prints "Not Published".
 *
 * How this was checked: each source below was fetched on AS_OF and the value
 * was copied from what that page said on that day (app store listings for
 * sellers, prices and in-app purchase ranges, the maker's own site for
 * features, trade press only where the maker's page could not be loaded,
 * and then the press date is recorded). Smarter.Poker's own facts come from
 * the live product pages, not from plans or code comments.
 *
 * Refresh quarterly: fetch every source again, change what changed, move
 * AS_OF. __tests__/a-comparison-cites-what-it-claims.law.test.mjs fails if a
 * fact loses its source or date.
 *
 * Copy is Title Case with no em dashes (house rule). Product names keep
 * their own casing.
 *
 * Plain JS, no JSX, no imports, so a law test can run it under node.
 */

/** The day every source below was fetched and read. */
export const AS_OF = '2026-09-22';

/**
 * The day the prices, platforms and limits in ./competitors were read again.
 * A fact carries the day it was last read, so one that changed says so.
 */
export const RECHECKED = '2026-12-23';

/** Shown on a page that prints at least one fact read again that day. */
export const RECHECKED_NOTE = 'Competitor Details Checked December 23, 2026.';

/** Shown on every page, derived from AS_OF so the two cannot disagree. */
export const CHECKED_LABEL = 'Checked September 2026';

/** The line above every Sources list, derived from the same day. */
export const SOURCES_NOTE = 'Each Source Below Was Read On September 22, 2026.';

/** What a cell says when no source we could read publishes the fact. */
export const NOT_PUBLISHED = 'Not Published';

/**
 * Sources. kind: 'listing' (an app store listing), 'maker' (the product's
 * own site), 'press' (reputable trade press, with its own date), 'own'
 * (a live Smarter.Poker page).
 */
export const SOURCES = {
  // Club apps
  pokerbrosAppStore: {
    url: 'https://apps.apple.com/us/app/pokerbros-your-poker-app/id1463376042',
    title: 'PokerBros On The Apple App Store',
    kind: 'listing',
  },
  pokerbrosGooglePlay: {
    url: 'https://play.google.com/store/apps/details?id=com.kpgame.PokerBros&hl=en_US',
    title: 'PokerBros On Google Play',
    kind: 'listing',
  },
  pppokerAppStore: {
    url: 'https://apps.apple.com/us/app/pppoker-usa-holdem-omaha/id1554633611',
    title: 'PPPoker USA On The Apple App Store',
    kind: 'listing',
  },
  pppokerGooglePlay: {
    url: 'https://play.google.com/store/apps/details?id=com.gameusa.pppoker.android&hl=en_US',
    title: 'PPPoker USA On Google Play',
    kind: 'listing',
  },
  clubggSite: { url: 'https://www.clubgg.com/', title: 'ClubGG Official Site', kind: 'maker' },
  clubggAppStore: {
    url: 'https://apps.apple.com/us/app/clubgg-poker/id1529839330',
    title: 'ClubGG Poker On The Apple App Store',
    kind: 'listing',
  },
  clubggGooglePlay: {
    url: 'https://play.google.com/store/apps/details?id=com.nsus.clubgg&hl=en&gl=US',
    title: 'ClubGG Poker On Google Play',
    kind: 'listing',
  },
  xpokerAppStore: {
    url: 'https://apps.apple.com/us/app/x-poker-holdem-omaha-ofc/id1534470447',
    title: 'X-Poker On The Apple App Store',
    kind: 'listing',
  },
  supremaAppStore: {
    url: 'https://apps.apple.com/us/app/suprema-poker/id1583176410',
    title: 'Suprema Poker On The Apple App Store',
    kind: 'listing',
  },
  supremaGooglePlay: {
    url: 'https://play.google.com/store/apps/details?id=com.opt.supremapoker',
    title: 'Suprema Poker On Google Play',
    kind: 'listing',
  },

  // Play with friends
  easypokerAppStore: {
    url: 'https://apps.apple.com/us/app/poker-with-friends-easypoker/id1317006618',
    title: 'EasyPoker On The Apple App Store',
    kind: 'listing',
  },
  easypokerSite: { url: 'https://easy.poker/', title: 'EasyPoker Official Site', kind: 'maker' },
  pokerrrrAppStore: {
    url: 'https://apps.apple.com/us/app/pokerrrr-2-texas-holdem-poker/id592081067',
    title: 'Pokerrrr 2 On The Apple App Store',
    kind: 'listing',
  },
  pokernewsHomeGamesGuide: {
    url: 'https://www.pokernews.com/news/2020/03/pokerstars-home-games-36819.htm',
    title: 'PokerNews: Quick Guide To PokerStars Home Games (Updated November 2023)',
    kind: 'press',
    published: '2023-11-17',
  },
  pokernewsHomeGamesMobile: {
    url: 'https://www.pokernews.com/news/2020/06/pokerstars-home-games-now-on-mobile-mixed-games-added-37465.htm',
    title: 'PokerNews: PokerStars Home Games Now On Mobile (Updated January 2022)',
    kind: 'press',
    published: '2022-01-17',
  },

  // Room management
  tablecaptainPokerAtlas: {
    url: 'https://www.pokeratlas.com/info/table-captain',
    title: 'PokerAtlas TableCaptain',
    kind: 'maker',
  },
  bravoGenesis: {
    url: 'https://www.genesisgaming.com/new-page',
    title: 'Genesis Gaming: Bravo Poker',
    kind: 'maker',
  },
  bravoAppStore: {
    url: 'https://apps.apple.com/us/app/bravopokerlive/id470322257',
    title: 'BravoPokerLive On The Apple App Store',
    kind: 'listing',
  },
  tablesreadyPoker: {
    url: 'https://www.tablesready.com/poker-casinos/',
    title: 'TablesReady For Poker Rooms And Casinos',
    kind: 'maker',
  },
  tablesreadyPricing: { url: 'https://www.tablesready.com/pricing/', title: 'TablesReady Pricing', kind: 'maker' },
  pokeriqSite: { url: 'https://www.pokeriq.us/', title: 'PokerIQ Official Site', kind: 'maker' },
  pokerpyRoom: {
    url: 'https://www.pokerpy.com/poker-room',
    title: 'Pokerpy Poker Room Waiting List Software',
    kind: 'maker',
  },
  nextupSite: { url: 'https://nextuppoker.com/', title: 'Next Up Poker Official Site', kind: 'maker' },

  // GTO trainers
  gtowizardSite: { url: 'https://gtowizard.com/', title: 'GTO Wizard Official Site', kind: 'maker' },
  gtowizardHelp: {
    url: 'https://help.gtowizard.com/subscription/',
    title: 'GTO Wizard Help: Subscription',
    kind: 'maker',
  },
  pokernewsGtoWizardPricing: {
    url: 'https://www.pokernews.com/news/2026/03/gto-wizard-subscription-plans-new-features-pricing-50908.htm',
    title: 'PokerNews: GTO Wizard New Pricing And Plans (Updated June 2026)',
    kind: 'press',
    published: '2026-06-19',
  },
  dtoCashPricing: {
    url: 'https://www.dto.poker/pricing-dto-cash/',
    title: 'DTO Cash Pricing',
    kind: 'maker',
  },
  dtoCashAppStore: {
    url: 'https://apps.apple.com/us/app/dto-cash-gto-poker-trainer/id6471915869',
    title: 'DTO Cash On The Apple App Store',
    kind: 'listing',
  },
  odinSite: { url: 'https://odinpoker.io/', title: 'Odin Official Site', kind: 'maker' },
  pokernewsOdin: {
    url: 'https://www.pokernews.com/news/2023/03/poker-real-time-assistance-rta-debate-rages-on-43177.htm',
    title: 'PokerNews: RTA Debate Rages On As Poker Training Tool Removes 20 Second Delay (March 2023)',
    kind: 'press',
    // The article's month, from its URL; the day was not shown to us.
    published: '2023-03',
  },
  deepsolverPricing: { url: 'https://deepsolver.com/pricing', title: 'Deepsolver Pricing', kind: 'maker' },

  // Bankroll trackers
  pbtSite: {
    url: 'https://pokerbankrolltracker.net/',
    title: 'Poker Bankroll Tracker Official Site',
    kind: 'maker',
  },
  pbtAppStore: {
    url: 'https://apps.apple.com/us/app/poker-bankroll-tracker/id999514771',
    title: 'Poker Bankroll Tracker On The Apple App Store',
    kind: 'listing',
  },
  pokerIncomeAppStore: {
    url: 'https://apps.apple.com/us/app/poker-income-bankroll-tracker/id316520188',
    title: 'Poker Income Bankroll Tracker On The Apple App Store',
    kind: 'listing',
  },
  pokerbaseSite: {
    url: 'https://pokerbase.app',
    title: 'Pokerbase Poker Tracker App',
    kind: 'maker',
  },
  downcountSite: {
    url: 'https://apps.apple.com/us/app/downcount-poker-dealer-tracker/id1450283088',
    title: 'DownCount Poker Dealer Tracker On Apple App Store',
    kind: 'listing',
  },
  sharpSite: {
    url: 'https://sharppoker.io',
    title: 'Sharp Poker AI Training And Hand Analysis',
    kind: 'maker',
  },
  pokercoachingSite: {
    url: 'https://pokercoaching.com',
    title: 'PokerCoaching Official Site',
    kind: 'maker',
  },
  icmizerSite: {
    url: 'https://www.icmizer.com/icmizer/',
    title: 'ICMIZER Official Site',
    kind: 'maker',
  },
  pokercoachingPricing: { url: 'https://pokercoaching.com/pricing/', title: 'PokerCoaching Pricing', kind: 'maker' },
  runItOncePlans: { url: 'https://www.runitonce.com/register/plans-and-pricing/', title: 'Run It Once Plans And Pricing', kind: 'maker' },
  pt4Purchase: { url: 'https://www.pokertracker.com/products/PT4/purchase.php', title: 'PokerTracker 4 Purchase', kind: 'maker' },
  piosolverProducts: { url: 'https://piosolver.com/products/', title: 'PioSOLVER Products', kind: 'maker' },
  hrcPricing: { url: 'https://www.holdemresources.net/hrc/pricing', title: 'HRC Pricing', kind: 'maker' },
  flopzillaPurchase: { url: 'https://www.flopzilla.com/purchase/', title: 'Flopzilla Purchase', kind: 'maker' },
  pokercodeMembership: { url: 'https://www.pokercode.com/membership', title: 'Pokercode Membership', kind: 'maker' },
  equilabBrowser: {
    url: 'https://www.pokerstrategy.com/news/content/equilab-is-now-available-for-free-on-browser/',
    title: 'PokerStrategy.com: Equilab Now In A Browser',
    kind: 'maker',
  },
  equilabOmaha: {
    url: 'https://www.pokerstrategy.com/poker-software-tools/equilab-omaha/',
    title: 'PokerStrategy.com Equilab Omaha',
    kind: 'maker',
  },
  icmizerPricing: { url: 'https://www.icmizer.com/icmizer/pricing/', title: 'ICMIZER Pricing', kind: 'maker' },
  pokerbaseAppStore: {
    url: 'https://apps.apple.com/us/app/pokerbase-tracking-staking/id1387987786',
    title: 'Pokerbase On The Apple App Store',
    kind: 'listing',
  },
  upswingLab: { url: 'https://upswingpoker.com/the-poker-lab-coaching/', title: 'Upswing Lab', kind: 'maker' },
  lucidPricing: { url: 'https://lucidpoker.com/try-lucid', title: 'Lucid Poker Pricing', kind: 'maker' },
  hrcDownload: { url: 'https://www.holdemresources.net/hrc/download', title: 'HRC Download', kind: 'maker' },
  flopzillaDownload: { url: 'https://www.flopzilla.com/download/', title: 'Flopzilla Download', kind: 'maker' },
  equilabSite: {
    url: 'https://www.pokerstrategy.com/poker-software-tools/equilab-holdem/',
    title: 'PokerStrategy.com Equilab Official Page',
    kind: 'maker',
  },

  // Venues and cardrooms
  bellagioSite: {
    url: 'https://www.bellagio.com/en/casino/poker.html',
    title: 'Bellagio Poker Room Official Site',
    kind: 'maker',
  },
  ariaSite: {
    url: 'https://www.aria.com/en/casino/poker.html',
    title: 'Aria Poker Room Official Site',
    kind: 'maker',
  },
  bikeSite: {
    url: 'https://www.thebike.com/',
    title: 'The Bicycle Hotel And Casino Official Site',
    kind: 'maker',
  },
  tchDallasSite: {
    url: 'https://texascardhouse.com/dallas/',
    title: 'Texas Card House Dallas Official Site',
    kind: 'maker',
  },
  southpointSite: {
    url: 'https://southpointcasino.com/casino/poker',
    title: 'South Point Hotel And Casino Poker Room Official Site',
    kind: 'maker',
  },
  liveCasinoMdSite: {
    url: 'https://maryland.livecasinohotel.com/casino/poker-room',
    title: 'Live! Casino And Hotel Maryland Poker Room Official Site',
    kind: 'maker',
  },
  miamiJaiAlaiSite: {
    url: 'https://casinomiami.com/',
    title: 'Casino Miami Jai-Alai Official Site',
    kind: 'maker',
  },
  pokeratlasSite: {
    url: 'https://www.pokeratlas.com/',
    title: 'PokerAtlas Official Site',
    kind: 'maker',
  },
  pokeratlasDirectory: {
    url: 'https://www.pokeratlas.com/poker-rooms/united-states',
    title: 'PokerAtlas United States Poker Room Directory',
    kind: 'press',
    published: '2026-08',
  },
  hendonMobSite: {
    url: 'https://www.thehendonmob.com/',
    title: 'The Hendon Mob Official Site',
    kind: 'maker',
  },
  runItOnceSite: {
    url: 'https://www.runitonce.com/',
    title: 'Run It Once Poker Training Official Site',
    kind: 'maker',
  },
  upswingSite: {
    url: 'https://upswingpoker.com/',
    title: 'Upswing Poker Training Official Site',
    kind: 'maker',
  },
  pt4Site: {
    url: 'https://www.pokertracker.com/',
    title: 'PokerTracker 4 Official Site',
    kind: 'maker',
  },
  hm3Site: {
    url: 'https://www.holdemmanager.com/',
    title: 'Holdem Manager 3 Official Site',
    kind: 'maker',
  },
  piosolverSite: {
    url: 'https://www.piosolver.com/',
    title: 'PioSolver Official Site',
    kind: 'maker',
  },
  monkersolverSite: {
    url: 'https://monkerware.com/',
    title: 'MonkerSolver Multiway Solver Official Site',
    kind: 'maker',
  },
  hrcSite: {
    url: 'https://www.holdemresources.net/',
    title: 'HoldemResources Calculator Official Site',
    kind: 'maker',
  },
  flopzillaSite: {
    url: 'https://www.flopzilla.com/',
    title: 'Flopzilla Range Analysis Software Official Site',
    kind: 'maker',
  },
  pokercodeSite: {
    url: 'https://www.pokercode.com/',
    title: 'PokerCode Official Site',
    kind: 'maker',
  },
  cardschatSite: {
    url: 'https://www.cardschat.com/',
    title: 'CardsChat Official Site',
    kind: 'maker',
  },
  wynnSite: {
    url: 'https://www.wynnlasvegas.com/casino/poker',
    title: 'Wynn Las Vegas Poker Room Official Site',
    kind: 'maker',
  },
  venetianSite: {
    url: 'https://www.venetianlasvegas.com/casino/poker.html',
    title: 'The Venetian Las Vegas Poker Room Official Site',
    kind: 'maker',
  },
  borgataSite: {
    url: 'https://borgata.mgmresorts.com/en/casino/poker.html',
    title: 'Borgata Hotel Casino And Spa Poker Room Official Site',
    kind: 'maker',
  },
  parxSite: {
    url: 'https://www.parxcasino.com/poker',
    title: 'Parx Casino Poker Room Official Site',
    kind: 'maker',
  },
  seminoleHardRockSite: {
    url: 'https://casino.hardrock.com/hollywood/casino/poker',
    title: 'Seminole Hard Rock Hollywood Poker Room Official Site',
    kind: 'maker',
  },
  bestbetJaxSite: {
    url: 'https://www.bestbetjax.com/',
    title: 'Bestbet Jacksonville Poker Room Official Site',
    kind: 'maker',
  },

  // Smarter.Poker, read from the live site
  spHome: { url: 'https://smarter.poker/', title: 'Smarter.Poker Home Page', kind: 'own' },
  spPokerNearMe: { url: 'https://smarter.poker/hub/poker-near-me/lobby', title: 'Poker Near Me Directory', kind: 'own' },
  spPokerArena: { url: 'https://smarter.poker/hub/club-arena', title: 'Poker Arena', kind: 'own' },
  spPokerArenaHelp: {
    url: 'https://smarter.poker/hub/club-arena/help',
    title: 'Poker Arena Help Center',
    kind: 'own',
  },
  spPokerArenaFairGaming: {
    url: 'https://smarter.poker/hub/club-arena/legal/fair-gaming',
    title: 'Poker Arena Fair Gaming Standards',
    kind: 'own',
  },
  spCommander: { url: 'https://smarter.poker/hub/commander', title: 'Club Commander', kind: 'own' },
  spCommanderPlans: { url: 'https://smarter.poker/features/club-commander', title: 'Club Commander Plans', kind: 'own' },
  spTraining: { url: 'https://smarter.poker/hub/training', title: 'Smarter.Poker GTO Training', kind: 'own' },
  spSolutions: {
    url: 'https://smarter.poker/hub/training/solutions',
    title: 'Smarter.Poker GTO Solutions Browser',
    kind: 'own',
  },
  spHandHistory: {
    url: 'https://smarter.poker/hub/training/hand-history-upload',
    title: 'Smarter.Poker Hand History Review',
    kind: 'own',
  },
  spBankroll: {
    url: 'https://smarter.poker/hub/bankroll-manager',
    title: 'Smarter.Poker Bankroll Manager',
    kind: 'own',
  },
  spOddsCalculator: {
    url: 'https://smarter.poker/tools/poker-odds-calculator',
    title: 'Smarter.Poker Multiway Poker Odds Calculator',
    kind: 'own',
  },
  spIcmCalculator: {
    url: 'https://smarter.poker/tools/icm-calculator',
    title: 'Smarter.Poker Tournament ICM Calculator',
    kind: 'own',
  },
  spPreflopRanges: {
    url: 'https://smarter.poker/tools/preflop-ranges',
    title: 'Smarter.Poker GTO Preflop Range Matrix',
    kind: 'own',
  },
  spPokerSeries: {
    url: 'https://smarter.poker/hub/poker-near-me/series',
    title: 'Smarter.Poker Live Tournament Series Directory',
    kind: 'own',
  },
  spEventsCalendar: {
    url: 'https://smarter.poker/hub/events-calendar',
    title: 'Smarter.Poker Live Events Calendar',
    kind: 'own',
  },
  spPloStudy: {
    url: 'https://smarter.poker/research/pot-limit-omaha-plo4-plo5-plo6-equity-and-variance-study',
    title: 'Smarter.Poker PLO4, PLO5 And PLO6 Equity And Variance Study',
    kind: 'own',
  },
};

/**
 * A fact: a value, the source key (or keys, when two pages together state
 * it) it was read from, and the day it was last read.
 */
function fact(value, source, asOf = AS_OF) {
  return { value, source, asOf };
}

/**
 * A fact no source we could read publishes. `why` says what was tried, so
 * the gap is explained rather than hidden. It never carries a number.
 */
function notPublished(why) {
  return { value: NOT_PUBLISHED, unknown: true, why, asOf: AS_OF };
}

/**
 * The play-credit disclosure. Read from the Smarter.Poker home page, where
 * it is stated in these words. Every club and app page prints it.
 */
export const PLAY_CREDIT_DISCLOSURE = fact(
  'There Is No Real-Money Gambling On Smarter.Poker: Club Chips Are Play Credits With No Cash Value, And Diamonds Are Play-Money Virtual Currency With No Cash Value.',
  'spHome'
);

/**
 * Products. `own` marks a Smarter.Poker product, which carries `href` to its
 * live page. `facts` is keyed by attribute; a page picks the attributes its
 * table shows, and a missing attribute renders as Not Published.
 */
export const PRODUCTS = {
  // ─── Club apps ────────────────────────────────────────────────────────────
  pokerArena: {
    name: 'Poker Arena',
    own: true,
    href: '/hub/club-arena',
    facts: {
      maker: fact('Smarter.Poker', 'spPokerArena'),
      price: fact('Free To Play', 'spHome'),
      purchases: notPublished('The Poker Arena Page Lists No Purchases, And The Site States Diamonds Are Play-Money Virtual Currency With No Cash Value.'),
      games: fact("Hold'em, Omaha, Short Deck And Pineapple, With Multi Table Tournaments (Custom Blinds, Rebuys, Bounties)", 'spPokerArena'),
      tableOptions: fact('Straddles, Bomb Pots, Run It Twice And Insurance', 'spPokerArena'),
      clubs: fact('Private Clubs With Your Own Stakes And Rules, Unions For Shared Player Pools, And An Agent System', 'spPokerArena'),
      operatorTools: fact('Cashier, Chip Ledger, Agent System, Rake Settings, Reports And Settlement Tools', 'spPokerArena'),
      feeModel: fact('Rake Settings Are A Club Operator Tool; Chips Are Play Credits', ['spPokerArena', 'spHome']),
      platforms: fact('Browser Or The Mobile App', 'spPokerArena'),
      money: fact('No Real-Money Gambling; Club Chips Have No Cash Value', 'spHome'),
      fairness: fact('Cryptographically Secure Random Values And An Unbiased Fisher-Yates Shuffle', 'spPokerArenaFairGaming'),
      handHistory: fact('Every Hand Is Recorded To Replay, Share And Study', 'spPokerArena'),
      friends: fact('Private Clubs With Your Own Stakes And Rules; A Private Club Needs Approval Or An Invite To Join', ['spPokerArena', 'spPokerArenaHelp']),
    },
  },
  pokerbros: {
    name: 'PokerBros',
    facts: {
      maker: fact('Thinklean Limited (App Store Seller)', 'pokerbrosAppStore'),
      price: fact('Free With In-App Purchases', 'pokerbrosAppStore'),
      purchases: fact('Diamonds, From $0.99 For 60 To $99.99 For 6,468', 'pokerbrosAppStore'),
      games: fact("Texas Hold'em, Omaha, Short Deck And Open Face Chinese, With MTTs And SNGs", 'pokerbrosAppStore', RECHECKED),
      tableOptions: notPublished('The Listing Does Not Name Table Options Such As Straddles Or Run It Twice.'),
      clubs: fact('Create A Private Poker Club', 'pokerbrosAppStore'),
      operatorTools: notPublished('The Listing Does Not Describe Club Operator Tools.'),
      feeModel: notPublished('Neither Listing Publishes How Club Or Table Fees Work.'),
      platforms: fact('Apple App Store And Google Play', ['pokerbrosAppStore', 'pokerbrosGooglePlay']),
      ageRating: fact('18+ On The Apple App Store', 'pokerbrosAppStore'),
      money: fact('Listing Says Chips Have No Monetary Value And Real Money Use Violates Its Terms', 'pokerbrosAppStore'),
    },
  },
  pppoker: {
    name: 'PPPoker',
    facts: {
      maker: fact('Green Shield Digital Limited (App Store Seller, USA App)', 'pppokerAppStore'),
      price: fact('Free With In-App Purchases', 'pppokerAppStore'),
      purchases: fact('Diamonds, From $0.99 For 60 To $99.99 For 6,280, Plus Item Combos At $4.99', 'pppokerAppStore'),
      games: fact('NLH, PLO, OFC And Short Deck, With Tournaments And Up To Three Tables At Once', 'pppokerAppStore', RECHECKED),
      tableOptions: notPublished('The Listing Does Not Name Table Options Such As Straddles Or Run It Twice.'),
      clubs: fact('Create And Play In A Private Club', 'pppokerAppStore'),
      operatorTools: notPublished('The Listing Does Not Describe Club Operator Tools.'),
      feeModel: notPublished('Neither Listing Publishes How Club Or Table Fees Work.'),
      platforms: fact('Apple App Store (iPhone, iPad And Mac With Apple Silicon) And Google Play', ['pppokerAppStore', 'pppokerGooglePlay']),
      ageRating: fact('18+ On The Apple App Store', 'pppokerAppStore'),
      money: fact('Google Play Listing Says It Does Not Offer Real-Money Gambling Or A Chance To Win Real Money', 'pppokerGooglePlay'),
    },
  },
  clubgg: {
    name: 'ClubGG',
    facts: {
      maker: fact('NSUS Ltd (App Store Seller); The Site Names NSUS Group Inc. As Operator', 'clubggAppStore'),
      price: fact('Free With In-App Purchases', 'clubggAppStore'),
      purchases: fact('Diamonds From $0.99 To $99.99, WSOP+ Basic $9.99, WSOP+ Premium $49.99, Club Levels $19.99 And $49.99', 'clubggAppStore', RECHECKED),
      games: fact("Hold'em, Omaha, 5 Card Omaha And Tournaments, Up To 4 Tables At Once", 'clubggAppStore'),
      tableOptions: notPublished('The Listing Does Not Name Table Options Such As Straddles Or Run It Twice.'),
      clubs: fact('Create Or Join A Club, With Union Tools And A Union Back Office', 'clubggSite'),
      operatorTools: fact('Union Tools And Union Back Office', 'clubggSite'),
      feeModel: notPublished('The Site Calls ClubGG A Subscription Poker Platform But Publishes No Club Fee Schedule.'),
      platforms: fact('Apple App Store, Google Play, Windows And macOS', 'clubggSite'),
      ageRating: fact('18+ On The Apple App Store', 'clubggAppStore'),
      money: fact('Site Says Tournament Tickets Have No Monetary Value; Google Play Rates It For Simulated Gambling', 'clubggSite'),
    },
  },
  xpoker: {
    name: 'X-Poker',
    facts: {
      maker: fact('Future Entertainment Ltd (App Store Seller)', 'xpokerAppStore'),
      price: fact('Free With In-App Purchases', 'xpokerAppStore'),
      purchases: fact('Diamonds, From $0.99 For 120 To $99.99 For 13,000, Plus Golds From $0.99', 'xpokerAppStore'),
      games: fact("Texas Hold'em, Pot Limit Omaha (4, 5 And 6 Card, Hi/Lo, Double Board, Bomb Pot) And OFC, Up To 3 Tables", 'xpokerAppStore'),
      tableOptions: fact('Bomb Pot And Double Board Omaha', 'xpokerAppStore'),
      clubs: fact('Create A Private Club And Invite Friends', 'xpokerAppStore'),
      operatorTools: notPublished('The Listing Does Not Describe Club Operator Tools.'),
      feeModel: notPublished('The Listing Publishes No Club Or Table Fee Schedule.'),
      platforms: fact('Apple App Store', 'xpokerAppStore'),
      ageRating: fact('18+ On The Apple App Store', 'xpokerAppStore'),
      money: notPublished('We Found No Statement About Real Money On The Listing We Read.'),
    },
  },
  suprema: {
    name: 'Suprema Poker',
    facts: {
      maker: fact('Suprema Promocao De Eventos Ltda (App Store Seller)', 'supremaAppStore'),
      price: fact('Free With In-App Purchases', 'supremaAppStore'),
      purchases: fact('Diamonds, From $0.99 For 60 To $99.99 For 6,280+188', 'supremaAppStore'),
      games: fact("Texas Hold'em, Omaha, Open Face Chinese And More", 'supremaAppStore'),
      tableOptions: notPublished('The Listing Does Not Name Table Options Such As Straddles Or Run It Twice.'),
      clubs: fact('Create A Private Club And Connect To Larger Player Networks (Unions)', 'supremaAppStore'),
      operatorTools: fact('Create And Manage Tables For Free', 'supremaAppStore'),
      feeModel: notPublished('The Listing Publishes No Club Or Table Fee Schedule.'),
      platforms: fact('Apple App Store And Google Play', ['supremaAppStore', 'supremaGooglePlay']),
      ageRating: fact('18+ On The Apple App Store', 'supremaAppStore'),
      money: fact('Google Play Listing Says It Is For Entertainment Purposes Only, With Simulated Gambling', 'supremaGooglePlay'),
    },
  },

  // ─── Play with friends ───────────────────────────────────────────────────
  easypoker: {
    name: 'EasyPoker',
    facts: {
      maker: fact('Appex ApS (App Store Seller)', 'easypokerAppStore'),
      price: fact('Free To Play', 'easypokerSite'),
      purchases: fact('EasyPoker Plus: $3.99 A Week, $5.99 A Month Or $29.99 A Year', 'easypokerAppStore'),
      games: fact("Texas Hold'em, Omaha, Short Deck And Reverse Hold'em", 'easypokerSite'),
      seats: fact('Up To 12 Players At One Table', 'easypokerSite'),
      friends: fact('Private Table With A 4 Digit PIN, Free Voice Chat', 'easypokerSite'),
      platforms: fact('Apple App Store And Google Play', 'easypokerSite'),
      money: fact('No Real Money Play, No Cash Prizes And No Chips To Buy', 'easypokerSite'),
    },
  },
  pokerrrr2: {
    name: 'Pokerrrr 2',
    facts: {
      maker: fact('Mondraw Limited (App Store Seller)', 'pokerrrrAppStore'),
      price: fact('Free With In-App Purchases', 'pokerrrrAppStore'),
      purchases: fact('Gold From $2.99 To $99.99, Sapphire VIP $9.99', 'pokerrrrAppStore'),
      games: fact("Texas Hold'em, Omaha And PLO, OFC, Blackjack 21 And Rummy", 'pokerrrrAppStore'),
      seats: notPublished('The Listing Does Not State A Table Size.'),
      friends: fact('Private Tables For Your Crew, And Player-Hosted Tournaments', 'pokerrrrAppStore', RECHECKED),
      platforms: fact('Apple App Store (iPhone, iPad And Mac With Apple Silicon)', 'pokerrrrAppStore'),
      money: fact('Listing Says It Does Not Offer Real-Money Gambling', 'pokerrrrAppStore'),
    },
  },
  pokerstarsHomeGames: {
    name: 'PokerStars Home Games',
    facts: {
      maker: fact('PokerStars', 'pokernewsHomeGamesGuide'),
      price: notPublished('The PokerStars Home Games Page Redirected Away When We Tried To Read It From The United States, So No Price Is Taken From It.'),
      purchases: notPublished('Not Read From A Primary Source.'),
      games: fact("Hold'em, Omaha, Omaha Hi/Lo, 5 Card Omaha, Stud, Razz, Draw Games, H.O.R.S.E., 8-Game And Badugi", 'pokernewsHomeGamesMobile'),
      seats: notPublished('PokerNews Does Not State A Club Or Table Size.'),
      friends: fact('Private Clubs Joined With An Invite Code, With Scheduled Tournaments And Cash Tables', 'pokernewsHomeGamesMobile'),
      platforms: fact('PokerStars Desktop Software And The PokerStars Mobile App', 'pokernewsHomeGamesMobile'),
      money: fact('PokerNews Reports Games Can Be For Play Money Or Real Money', 'pokernewsHomeGamesGuide'),
      account: fact('A PokerStars Account Is Required', 'pokernewsHomeGamesGuide'),
    },
  },

  // ─── Room management software ────────────────────────────────────────────
  clubCommander: {
    name: 'Club Commander',
    own: true,
    href: '/hub/commander',
    facts: {
      maker: fact('Smarter.Poker', 'spCommander'),
      pricing: fact('From $199 To $299 A Month After A $1 First Month, And Nothing For Home Games', 'spCommanderPlans'),
      waitlist: fact('Digital Waitlists; Players Join From Anywhere And Get Called When A Seat Is Ready', 'spCommander'),
      alerts: fact('SMS And Push Seat Alerts', 'spHome'),
      tournaments: fact('Tournament Registration And Tournament Clocks', 'spCommander'),
      playerApp: fact('Player Hub On The Web: Waitlists, Tournaments, Desk Check In, Leagues And Comps', 'spCommander'),
      reporting: fact('Table Tracking, Promotions And Analytics', 'spHome'),
      extras: fact('Season Leagues, And Spending Limits, Cooling Off Periods And Self Exclusion For Players', 'spCommander'),
      network: notPublished('We Publish No Audience Figure For The Player Hub.'),
    },
  },
  tablecaptain: {
    name: 'TableCaptain',
    facts: {
      maker: fact('PokerAtlas (Overlay Gaming Corp.)', 'tablecaptainPokerAtlas'),
      pricing: fact('Quote On Request', 'tablecaptainPokerAtlas'),
      waitlist: fact('Real Time Waitlists Broadcast To PokerAtlas', 'tablecaptainPokerAtlas'),
      alerts: notPublished('The Page We Read Does Not Describe Seat Alerts.'),
      tournaments: fact('Tournament Broadcasting To PokerAtlas', 'tablecaptainPokerAtlas'),
      playerApp: fact('Player App Integration Through PokerAtlas', 'tablecaptainPokerAtlas'),
      reporting: notPublished('The Page We Read Does Not List Reports.'),
      extras: fact('Sized For Rooms From 2 Tables To 200 Tables', 'tablecaptainPokerAtlas'),
      network: fact('Rooms Are Broadcast To PokerAtlas', 'tablecaptainPokerAtlas'),
    },
  },
  bravo: {
    name: 'Bravo Poker Live',
    facts: {
      maker: fact('Genesis Gaming Solutions, Inc. (Spring, Texas)', 'bravoGenesis'),
      pricing: notPublished('Genesis Gaming Publishes No Price On The Page We Read.'),
      waitlist: fact('Waiting List Displays For Live And Interest Games; Players Can Add Themselves Remotely', 'bravoGenesis'),
      alerts: fact('Staff Are Notified When Seats Open', 'bravoGenesis'),
      tournaments: fact('Tournament Registration With Buy-In, Rebuy And Add-On Tracking, And Online Seat Purchase', 'bravoGenesis'),
      playerApp: fact('BravoPokerLive: Free For iPhone, iPad And Android, Or In Any Browser At BravoPokerLive.com', 'bravoGenesis', RECHECKED),
      reporting: fact('Point Tracking, Table Drop Analysis, Room Statistics And Player Session History', 'bravoGenesis'),
      extras: fact('Covers Operations, Marketing And Payments', 'bravoGenesis'),
      network: notPublished('Genesis Gaming Publishes No Room Count On The Page We Read.'),
      venues: fact('BravoPokerLive App Shows Live Cash Tables And Waitlists Only For Participating Bravo Rooms', ['bravoAppStore', 'bravoGenesis']),
      series: fact('Tournament Registration And Online Seat Purchase For Participating Bravo Rooms', 'bravoGenesis'),
      roomSoftware: fact('Bravo Poker Operations, Marketing And Payments Suite For Casinos', 'bravoGenesis'),
      gtoTraining: notPublished('The Genesis Gaming And BravoPokerLive Pages We Read Do Not List GTO Training Games Or Odds Calculators.'),
      bankroll: notPublished('The Genesis Gaming And BravoPokerLive Pages We Read Do Not List A Player Bankroll Manager.'),
      platforms: fact('BravoPokerLive Free App On The Apple App Store And Venue Lobby Systems', ['bravoAppStore', 'bravoGenesis']),
    },
  },
  smarterLiveHub: {
    name: 'Smarter.Poker Live Poker Hub',
    own: true,
    href: '/hub/poker-near-me/lobby',
    facts: {
      maker: fact('Smarter.Poker', 'spHome'),
      pricing: fact('Free For Players; Club Commander Free For Home Games, From $199 To $299 A Month For Rooms', ['spHome', 'spCommanderPlans']),
      venues: fact('Verified Live Cardroom Directory, Active Cash Games, Digital Waitlists And Local Home Games', ['spPokerNearMe', 'spCommander']),
      series: fact('Major Poker Tours, Daily Tournaments And Live Series Schedules With Calendar Export', ['spPokerSeries', 'spEventsCalendar']),
      roomSoftware: fact('Club Commander Room Management With Digital Waitlists, SMS Seat Alerts And Tournament Clocks', ['spCommander', 'spHome']),
      gtoTraining: fact('107 Interactive GTO Training Games, Free Preflop Range Matrix, Odds And ICM Calculators', ['spTraining', 'spPreflopRanges', 'spOddsCalculator', 'spIcmCalculator']),
      bankroll: fact('Free Session Logging; Trips, Receipt Scanning And Tax Reports With VIP Or A Day Pass', 'spBankroll'),
      platforms: fact('Web Browser On Desktop And Mobile With Zero App Store Paywalls', ['spPokerNearMe', 'spHome']),
    },
  },
  pokeratlas: {
    name: 'PokerAtlas',
    facts: {
      maker: fact('PokerAtlas (Overlay Gaming Corp.)', 'tablecaptainPokerAtlas'),
      pricing: fact('Free To Browse; PRO $7.99 A Month Or $69.99 A Year; TableCaptain Is Quoted On Request', ['pokeratlasSite', 'tablecaptainPokerAtlas'], RECHECKED),
      venues: fact('United States And International Poker Room Directory With Live Waitlist Feeds From Participating Rooms', ['pokeratlasSite', 'pokeratlasDirectory']),
      series: fact('Casino Tournament Series Schedules, Daily Tournament Listings And Event Guides', ['pokeratlasSite', 'pokeratlasDirectory']),
      roomSoftware: fact('TableCaptain Poker Room Management System Quoted On Request For Rooms From 2 To 200 Tables', 'tablecaptainPokerAtlas'),
      gtoTraining: notPublished('The PokerAtlas Pages We Read Focus On Live Room Directories And Waitlists, Not Interactive GTO Trainers Or Equity Calculators.'),
      bankroll: notPublished('The PokerAtlas Pages We Read Do Not List An Integrated Bankroll Or Tax Ledger.'),
      platforms: fact('Website, Apple App Store And Google Play', 'pokeratlasSite', RECHECKED),
    },
  },
  hendonMob: {
    name: 'The Hendon Mob',
    facts: {
      maker: fact('The Hendon Mob And Global Poker Index (GPI)', 'hendonMobSite'),
      pricing: fact('Free Public Historical Live Tournament Results Database And Leaderboards', 'hendonMobSite'),
      venues: fact('Global Archive Of Live Poker Venues And Historical Festival Locations Rather Than Digital Cash Waitlists', 'hendonMobSite'),
      series: fact('Historical Live Tournament Results, Player Career Cashes, All-Time Money Lists, FlagHunter Leaderboards And Festival Schedules', 'hendonMobSite'),
      roomSoftware: notPublished('The Hendon Mob Site We Read Publishes Historical Tournament Results And Festivals, Not Poker Room Waitlist Management Software.'),
      gtoTraining: notPublished('The Hendon Mob Site We Read Does Not List Interactive GTO Training Games, Preflop Range Matrices Or Odds Calculators.'),
      bankroll: notPublished('The Hendon Mob Tracks Public Live Tournament Cashes Rather Than Private Cash Sessions, Expenses Or Tax Ledgers.'),
      platforms: fact('Web Browser Database And Leaderboards', 'hendonMobSite'),
    },
  },
  tablesready: {
    name: 'TablesReady',
    facts: {
      maker: fact('TablesReady (A General Waitlist Service With A Poker Room Offering)', 'tablesreadyPoker'),
      pricing: fact('Free $0 A Month (150 Messages), Starter $39 And Business $79 A Month Billed Annually, Enterprise Custom', 'tablesreadyPricing'),
      waitlist: fact('Add Players To A Waitlist And Mark Them Seated', 'tablesreadyPoker'),
      alerts: fact('Text Alerts When A Seat Opens, Plus A Next In Line Alert', 'tablesreadyPoker'),
      tournaments: notPublished('The Poker Page Mentions Follow Up Texts About Tournaments, Not Tournament Management.'),
      playerApp: fact('Real Time Public Waitlist Display', 'tablesreadyPoker'),
      reporting: notPublished('The Poker Page Does Not List Reports.'),
      extras: fact('14 Day Free Trial, No Credit Card Required', 'tablesreadyPoker'),
      network: notPublished('Not Applicable Or Not Published.'),
    },
  },
  pokeriq: {
    name: 'PokerIQ',
    facts: {
      maker: fact('The Team Behind PlayerIQ And EmployeeIQ', 'pokeriqSite'),
      pricing: fact('Listed As Coming Soon; The Product Is Taking A Pre Launch Waitlist', 'pokeriqSite'),
      waitlist: fact('Real Time Game Tracking With Waitlist Counts', 'pokeriqSite'),
      alerts: fact('Push Notifications', 'pokeriqSite'),
      tournaments: fact('Tournament Management With Blind Structures, Automated Payouts And Leaderboards', 'pokeriqSite'),
      playerApp: fact('Branded Progressive Web App For Players', 'pokeriqSite'),
      reporting: fact('Revenue, Player Activity And Game Performance Reports With Exports', 'pokeriqSite'),
      extras: fact('Email Campaigns, Promotions And Player Segmentation', 'pokeriqSite'),
      network: notPublished('Not Published.'),
    },
  },
  pokerpy: {
    name: 'Pokerpy',
    facts: {
      maker: fact('Pokerpy', 'pokerpyRoom'),
      pricing: fact('Free, With No Licensing Fees', 'pokerpyRoom'),
      waitlist: fact('Player Queue With A Main List And A Move List', 'pokerpyRoom'),
      alerts: notPublished('The Page We Read Does Not Describe Seat Alerts.'),
      tournaments: fact('Tournament Scheduling', 'pokerpyRoom'),
      playerApp: notPublished('The Page We Read Does Not Describe A Player App.'),
      reporting: notPublished('The Page We Read Does Not List Reports.'),
      extras: fact('Web Based, With Desktop And Horizontal Layouts', 'pokerpyRoom'),
      network: notPublished('Not Published.'),
    },
  },
  nextup: {
    name: 'Next Up Poker',
    facts: {
      maker: fact('Next Up Poker', 'nextupSite'),
      pricing: notPublished('The Site We Read Publishes No Price.'),
      waitlist: fact('Cash Game Scheduling, Waitlist And Seat Tracking', 'nextupSite'),
      alerts: fact('SMS Notifications For Seats And Game Updates', 'nextupSite'),
      tournaments: fact('Tournament Management And A Live Clock For A Tablet Or TV', 'nextupSite'),
      playerApp: notPublished('The Site We Read Does Not Describe A Player App.'),
      reporting: notPublished('The Site We Read Does Not List Reports.'),
      extras: fact('Membership Management, Player Time Tracking For Billing And A Website Builder, For Local Rooms And Social Clubs', 'nextupSite'),
      network: notPublished('Not Published.'),
    },
  },

  // ─── GTO trainers ────────────────────────────────────────────────────────
  smarterTraining: {
    name: 'Smarter.Poker GTO Training',
    own: true,
    href: '/hub/training',
    facts: {
      pricing: fact('Free To Play', 'spHome'),
      freeTier: fact('The Solutions Library Is Free To Read And Hand History Review Is Free To Use', ['spSolutions', 'spHandHistory']),
      training: fact('107 Games Across Tournaments, Cash Games, Spins And SNGs, Mental Game And Advanced, Coached By Jarvis', 'spTraining'),
      solver: fact('A Browsable Library Of Solver Baselines For Opening, Three Betting And Defending By Position And Stack Depth', ['spSolutions', 'spPreflopRanges']),
      handReview: fact('Upload TXT Hand Histories From PokerStars, GGPoker, 888 And ACR To Replay And Grade', 'spHandHistory'),
      ecosystem: fact('Includes Live Poker Near Me Venue Directory, Cloud Bankroll Manager, And Free Odds And ICM Calculators', ['spPokerNearMe', 'spBankroll', 'spOddsCalculator', 'spIcmCalculator']),
      platforms: fact('Web', 'spTraining'),
    },
  },
  gtowizard: {
    name: 'GTO Wizard',
    facts: {
      pricing: fact('Starter $49, Premium $99, Elite $169 A Month, With A Higher Tier At $279; $39, $79, $139 And $229 A Month Billed Annually', 'pokernewsGtoWizardPricing', RECHECKED),
      freeTier: fact('A Free Version: One Postflop Spot A Day, 10 Practice Hands A Day, 5 Analyzed Hands A Month', 'gtowizardHelp', RECHECKED),
      training: fact('Practice Any Spot Preflop To River With Instant GTO And EV Feedback', 'gtowizardSite'),
      solver: fact('GTO Wizard AI Solver For Custom Spots', 'gtowizardSite'),
      handReview: fact('Upload Hand Histories To Find Leaks And Track Progress', 'gtowizardSite'),
      ecosystem: notPublished('The GTO Wizard Pages We Read Focus On Solver And Training Tools, Not Live Room Directories Or Bankroll Tracking.'),
      platforms: fact('Web App', 'gtowizardSite'),
    },
  },
  dto: {
    name: 'DTO',
    facts: {
      pricing: fact('DTO Cash On The Web: Beginner $9.99 A Month Or $89.99 A Year; Pro $39.99 A Month Or $359.99 A Year', 'dtoCashPricing'),
      pricingApp: fact('DTO Cash In The App Store: Beginner $9.99 A Month; Pro $29.99 A Month Or $299.99 A Year', 'dtoCashAppStore'),
      freeTier: fact('One Free Spot On The Web', 'dtoCashPricing'),
      training: fact('Play Against GTO Bots With Instant Feedback, At 100 Big Blinds', 'dtoCashPricing'),
      solver: notPublished('The Pricing Page Describes A Trainer, Not A Custom Spot Solver.'),
      handReview: notPublished('The Pages We Read Do Not Describe Hand History Upload.'),
      platforms: fact('Web, And An Apple App Store App (iPhone, iPad And Mac With Apple Silicon)', 'dtoCashAppStore'),
    },
  },
  odin: {
    name: 'Odin',
    facts: {
      pricing: notPublished('The Odin Site Needs JavaScript And Showed Us No Prices.'),
      freeTier: notPublished('The Odin Site Needs JavaScript And Showed Us No Plans.'),
      training: fact('Simulations To Analyze Spots And Compare Betting Strategies', 'pokernewsOdin'),
      solver: fact('Advertised Instant Solutions With No Delay, As Reported In March 2023', 'pokernewsOdin'),
      handReview: notPublished('Not Published On A Page We Could Read.'),
      platforms: notPublished('Not Published On A Page We Could Read.'),
      tagline: fact('Site Tagline: Never Use A Solver Again', 'odinSite'),
      note: fact('PokerNews Reported In March 2023 That Odin Removed A 20 Second Delay, And Its Founder Said It Could Be Used To Cheat But That Cheaters Would Be Caught', 'pokernewsOdin'),
    },
  },
  deepsolver: {
    name: 'Deepsolver',
    facts: {
      pricing: fact('Essential $49 And Pro $69 A Month Billed Yearly, With 40% Off The First Payment', 'deepsolverPricing', RECHECKED),
      freeTier: fact('A 2 Day Free Trial; A Subscription Is Needed To Run Calculations', 'deepsolverPricing'),
      training: fact('GTO Trainer Included In Every Plan', 'deepsolverPricing'),
      solver: fact("Cloud Solver For Heads Up No-Limit Hold'em Postflop; PLO And Short Deck In Development", 'deepsolverPricing'),
      handReview: notPublished('The Pricing Page Does Not Describe Hand History Upload.'),
      platforms: fact('Web Browser Only; Mobile Not Supported', 'deepsolverPricing'),
    },
  },
  sharp: {
    name: 'Sharp Poker',
    facts: {
      pricing: fact('Free Download With Premium Subscription Tiers', 'sharpSite'),
      freeTier: fact('Basic Solved Preflop Ranges And Daily Spot Training', 'sharpSite'),
      training: fact("AI Hand History Analysis And GTO Spot Practice For Hold'em", 'sharpSite'),
      solver: fact('Preflop And Postflop AI Neural Solver Recommendations', 'sharpSite'),
      handReview: fact('Automated Hand History Import And Leak Detection Feedback', 'sharpSite'),
      platforms: fact('Apple App Store (iPhone, iPad And Mac With Apple Silicon) And Google Play', 'sharpSite'),
    },
  },
  pokercoaching: {
    name: 'PokerCoaching',
    facts: {
      pricing: fact('Premium $999 A Year ($83 A Month)', 'pokercoachingPricing', RECHECKED),
      freeTier: fact('30-Day Money-Back Guarantee', 'pokercoachingPricing', RECHECKED),
      training: fact('Interactive Hand Quizzes, Video Courses, Webinars And Coaching Homework By Jonathan Little And Pros', 'pokercoachingSite'),
      solver: fact('Preflop And Postflop GTO Charts And Range Viewer', 'pokercoachingSite'),
      handReview: fact('Community And Coach Hand History Review Webinars', 'pokercoachingSite'),
      ecosystem: notPublished('The PokerCoaching Site Focuses On Video Courses, Quizzes And Coaching Memberships, Not Live Poker Room Directories Or Bankroll Tracking.'),
      platforms: fact('Web Browser And Mobile App', 'pokercoachingSite'),
    },
  },
  icmizer: {
    name: 'ICMIZER',
    facts: {
      pricing: fact('Basic $99.99 Or Pro $179.99 A Year Before Tax', 'icmizerPricing', RECHECKED),
      freeTier: fact('One Free Calculation A Day, Plus A 7-Day Trial', 'icmizerPricing', RECHECKED),
      training: fact('SNG Coach Push Or Fold Quiz Trainer For Tournament Spots', 'icmizerSite'),
      solver: fact('Preflop ICM, Chip EV And FGS (Future Game Simulation) Nash Equilibrium Calculator', 'icmizerSite'),
      handReview: fact('Hand History Analysis That Ranks Preflop Mistakes By The EV They Cost', 'icmizerSite', RECHECKED),
      ecosystem: notPublished('The ICMIZER Site Focuses On Tournament Push-Fold And ICM Calculation, Not Live Poker Room Directories Or Bankroll Tracking.'),
      platforms: fact('ICMIZER 3 In A Browser; ICMIZER 4 On Windows And Mac', 'icmizerSite', RECHECKED),
    },
  },
  equilab: {
    name: 'PokerStrategy.com Equilab',
    facts: {
      pricing: fact('Free', 'equilabSite', RECHECKED),
      freeTier: fact('The Whole Equity Calculator Is Free, In A Browser Or On Windows', ['equilabSite', 'equilabBrowser'], RECHECKED),
      training: fact('Equity Trainer Quiz Tool To Estimate Range Versus Range Equity', 'equilabSite'),
      solver: fact("Hand And Range Equity For Hold'em, With Equilab Omaha As A Separate Free Download", ['equilabSite', 'equilabOmaha'], RECHECKED),
      handReview: fact('Scenario Analyser To Evaluate Postflop Turn And River Equity Cards', 'equilabSite'),
      platforms: fact('Any Browser On A Phone, Tablet, Mac Or PC, Plus A Windows Download', ['equilabSite', 'equilabBrowser'], RECHECKED),
    },
  },
  runItOnce: {
    name: 'Run It Once',
    facts: {
      pricing: fact('Free Basic Plan; Essential $24.99 And Elite $199.99 A Month', 'runItOncePlans', RECHECKED),
      freeTier: fact('Free Basic Plan', 'runItOncePlans', RECHECKED),
      training: fact('3,775 Essential And 6,343 Elite Strategy Videos', 'runItOncePlans', RECHECKED),
      solver: fact('Vision GTO Trainer Add-On For Pot-Limit Omaha And No-Limit Hold\'em Study', 'runItOnceSite'),
      handReview: fact('Community Hand Discussion Forums And Coach Hand History Breakdowns', 'runItOnceSite'),
      ecosystem: notPublished('The Run It Once Site Focuses On Strategy Videos, Courses And Vision GTO Training, Not Live Poker Room Directories Or Bankroll Tracking.'),
      platforms: fact('Web Browser', 'runItOnceSite'),
    },
  },
  upswingPoker: {
    name: 'Upswing Poker',
    facts: {
      pricing: fact('Upswing Lab $99 A Month Or $699 A Year, Plus Separate Courses', 'upswingLab', RECHECKED),
      freeTier: fact('No Free Trial On The Lab; 30-Day Guarantee', 'upswingLab', RECHECKED),
      training: fact('Upswing Lab Core Strategy Modules, Play And Explain Videos And Quiz Drills', 'upswingSite'),
      solver: fact('Preflop Prodigy Browser Charts In The Lab; Lucid Poker Is A Separate GTO Trainer With A Free Plan', ['upswingLab', 'lucidPricing'], RECHECKED),
      handReview: fact('Member Group Hand Analysis And Instructor Session Reviews', 'upswingSite'),
      ecosystem: notPublished('The Upswing Poker Site Focuses On Video Courses And Training Modules, Not Live Venue Directories Or Bankroll Tracking.'),
      platforms: fact('Any Device With A Browser', 'upswingLab', RECHECKED),
    },
  },
  pokerTracker4: {
    name: 'PokerTracker 4',
    facts: {
      pricing: fact('One-Time License From $64.99 To $159.99 With One Year Of Updates', 'pt4Purchase', RECHECKED),
      freeTier: fact('14-Day Free Trial On Windows And Mac', 'pt4Site'),
      training: fact('LeakTracker Automated Statistical Analysis And Equity Calculator', 'pt4Site'),
      solver: fact('ICM Quiz Generator And Preflop All-In Equity Modeling', 'pt4Site'),
      handReview: fact('Local SQL Database Hand History Import, Heads-Up Display (HUD) And Visual Hand Replayer', 'pt4Site'),
      platforms: fact('Windows And Mac Desktop Software', 'pt4Site'),
    },
  },
  holdemManager3: {
    name: 'Holdem Manager 3',
    facts: {
      pricing: fact('One-Time License From $65 To $160 With One Year Of Updates', 'hm3Site', RECHECKED),
      freeTier: fact('14-Day Free Trial, Then A Limited Free Version', 'hm3Site', RECHECKED),
      training: fact('Situational Views For 3-Bet Pots, C-Bets And Red-Line Non-Showdown Analysis', 'hm3Site'),
      solver: fact('Integrated Equity Calculator And Tournament ICM Hand Replayer', 'hm3Site'),
      handReview: fact('Real-Time Graphical HUD Overlay, Hand History Database And Opponent NoteCaddy Tagging', 'hm3Site'),
      platforms: fact('Windows Desktop Software', 'hm3Site'),
    },
  },
  piosolver: {
    name: 'PioSolver',
    facts: {
      pricing: fact('Pro €450 And Edge €800, Plus Tax', 'piosolverProducts', RECHECKED),
      freeTier: notPublished('The Products Page Mentions No Free Version.'),
      training: fact('PioViewer Node-Locking Interface And Trainer Drill Mode', 'piosolverSite'),
      solver: fact("Heads-Up Hold'em Solver; Edge Adds A Heads-Up Preflop Solver", 'piosolverProducts', RECHECKED),
      handReview: fact('Custom Scripted Game Tree Solving For Individual Hand Spots', 'piosolverSite'),
      ecosystem: notPublished('The PioSolver Site Focuses On Standalone Windows Postflop Game Tree Solving, Not Live Poker Room Directories Or Bankroll Tracking.'),
      platforms: notPublished('The Products Page Does Not Name An Operating System.'),
    },
  },
  monkersolver: {
    name: 'MonkerSolver',
    facts: {
      pricing: notPublished('The MonkerSolver Page Lists No Price And Says To Email.'),
      freeTier: notPublished('The MonkerSolver Page Mentions No Free Version Or Trial.'),
      training: fact('Range Tree Explorer For Multiway Preflop And Postflop Equilibrium', 'monkersolverSite'),
      solver: fact("Hold'em And Omaha From Any Street With Any Number Of Players", 'monkersolverSite', RECHECKED),
      handReview: fact('Custom Multi-Street Tree Solving With ICM And Rake Configurations', 'monkersolverSite'),
      platforms: notPublished('The MonkerSolver Page Does Not Name Operating Systems.'),
    },
  },
  holdemResources: {
    name: 'HoldemResources Calculator',
    facts: {
      pricing: fact('Classic $16.66 Or Pro $49.99 A Month; $119.90 Or $359.90 A Year', 'hrcPricing', RECHECKED),
      freeTier: fact('14-Day Free Trial Of HRC Classic', 'hrcDownload', RECHECKED),
      training: fact('Preflop Nash Equilibrium Push-Fold, 3-Bet And Postflop Monte Carlo Tree Modes', 'hrcSite'),
      solver: fact('Multi-Table Tournament ICM, PKO Bounty And Future Game Simulation (FGS) Solver', 'hrcSite'),
      handReview: fact('Batch Hand History Import For Tournament Push-Fold And ICM Leak Detection', 'hrcSite'),
      platforms: fact('Windows, Mac And Linux Desktop Software', 'hrcDownload', RECHECKED),
    },
  },
  flopzilla: {
    name: 'Flopzilla',
    facts: {
      pricing: fact('$25 One Time For Two Computers, Including FlopzillaPro', 'flopzillaPurchase', RECHECKED),
      freeTier: notPublished('The Purchase And Download Pages State No Trial.'),
      training: fact('Interactive Board Texture Hit-Frequency And Range Filtering Explorer', 'flopzillaSite'),
      solver: fact('Range-Versus-Board And Multiway Range-Versus-Range Combinatorial Equity Matrix', 'flopzillaSite'),
      handReview: fact('Custom Hand-Versus-Range Street-By-Street Equity Breakdown And Pie Charts', 'flopzillaSite'),
      ecosystem: notPublished('The Flopzilla Site Focuses On Windows Range-Versus-Board Equity Analysis, Not Live Poker Room Directories Or Bankroll Tracking.'),
      platforms: fact('Windows 7 Or Later', 'flopzillaDownload', RECHECKED),
    },
  },
  pokercode: {
    name: 'PokerCode',
    facts: {
      pricing: fact('€59 To €119 A Month, Billed Quarterly Or Yearly, Plus A Separate MTT Masterclass', 'pokercodeMembership', RECHECKED),
      freeTier: fact('Free Plan With 22+ Quizzes And No Card Needed', 'pokercodeMembership', RECHECKED),
      training: fact('MTT And Cash Game Video Masterclasses Co-Founded By Fedor Holz With Live Coaching Sessions And Quizzes', 'pokercodeSite'),
      solver: fact('PokerCode Rangeviewer For Autonomous Preflop And Postflop Range Studying', 'pokercodeSite'),
      handReview: fact('Private Member Discord Community Hand Reviews And Live Coach Feedback Sessions', 'pokercodeSite'),
      ecosystem: notPublished('The PokerCode Site Focuses On Paid Coaching Courses, Rangeviewer And Community Access, Not Live Poker Room Directories Or Bankroll Tracking.'),
      platforms: fact('Web Browser And Private Discord Community', 'pokercodeSite'),
    },
  },
  cardschat: {
    name: 'CardsChat',
    facts: {
      pricing: fact('Free Community Poker Forum, Strategy Guides And Online Poker Room Reviews', 'cardschatSite'),
      freeTier: fact('Free Account Registration With Forum Access, Strategy School Articles And Community Freeroll Listings', 'cardschatSite'),
      training: fact('Static Strategy Articles, Beginner Poker School Modules And Community Forum Hand Threads', 'cardschatSite'),
      solver: fact('Browser Poker Odds Calculator And Written Hand Strategy Guides; No Interactive GTO Solver Trainer Published', 'cardschatSite'),
      handReview: fact('Peer-Driven Forum Discussions Where Community Members Critique Posted Hand Histories', 'cardschatSite'),
      ecosystem: notPublished('The CardsChat Site Focuses On Community Forums, Static Guides And Online Room Reviews, Not Live Poker Room Directories Or Cloud Bankroll Tracking.'),
      platforms: fact('Web Browser Forum And Resource Site', 'cardschatSite'),
    },
  },

  // ─── Bankroll trackers ───────────────────────────────────────────────────
  bankrollManager: {
    name: 'Smarter.Poker Bankroll Manager',
    own: true,
    href: '/hub/bankroll-manager',
    facts: {
      maker: fact('Smarter.Poker', 'spBankroll'),
      pricing: fact('Free Session Logging; Pro Tools With VIP Or A 24-Hour Pass For 25 Diamonds', 'spBankroll'),
      sessions: fact('Cash Game And Tournament Sessions With Stakes, Venue, Duration And Result, Grouped Into Trips And Series', 'spBankroll'),
      analysis: fact('Win Rate, Hourly, Variance And Bankroll Over Time, Plus Projections And Tax Reports', 'spBankroll'),
      export: fact('CSV Export With Bankroll Pro', 'spBankroll'),
      extras: fact('Receipt Scanning, Staking Tracker, Toke Tracker, Player Notes And A Tournament Calendar', 'spBankroll'),
      ecosystem: fact('Integrated With 107 GTO Training Games, Live Venue Directory, Series Calendar And Free Odds Calculators', ['spTraining', 'spPokerNearMe', 'spPokerSeries', 'spOddsCalculator']),
      platforms: fact('Web', 'spBankroll'),
    },
  },
  pokerBankrollTracker: {
    name: 'Poker Bankroll Tracker',
    facts: {
      maker: fact('Pixelnomads Ltd', 'pbtAppStore'),
      pricing: fact('Free With In-App Purchases: Pro $29.99 A Year Or $199.99 Lifetime', 'pbtAppStore'),
      sessions: fact('Live Or Online Sessions, With A Hand Replayer', 'pbtSite'),
      analysis: fact('Chip Graphs, Statistics And Variance, With Player Stats Such As VPIP And PFR', 'pbtAppStore'),
      export: fact('CSV Import; The App Store Listing Places CSV Export In Pro', 'pbtAppStore'),
      extras: fact('Cloud Sync, Odds And ICM Calculators, 40 Currencies And A Public API', 'pbtSite'),
      ecosystem: fact('Standalone Bankroll App With Built-In Hand Replayer And Calculators; No GTO Trainer Or Live Venue Directory Published', ['pbtSite', 'pbtAppStore']),
      platforms: fact('Apple App Store, Google Play And Desktop', 'pbtSite'),
    },
  },
  pokerIncome: {
    name: 'Poker Income',
    facts: {
      maker: fact('Poker Chang Ltd', 'pokerIncomeAppStore'),
      pricing: fact('$9.99 To Download', 'pokerIncomeAppStore'),
      sessions: fact('Cash Games And Tournaments With Format, Stake, Location, Time, Profit And Notes', 'pokerIncomeAppStore'),
      analysis: fact('Charts And Monthly Reports By Year, With Bankroll And Withdrawal Management', 'pokerIncomeAppStore'),
      export: fact('Tab Separated Export For A Spreadsheet', 'pokerIncomeAppStore'),
      extras: fact('Cloud Backup And Restore At Pokerincome.com', 'pokerIncomeAppStore'),
      platforms: fact('Apple App Store (iPhone, iPad And Mac With Apple Silicon)', 'pokerIncomeAppStore'),
    },
  },
  pokerbase: {
    name: 'Pokerbase',
    facts: {
      maker: fact('Pokerbase App', 'pokerbaseSite'),
      pricing: fact('Free To Use; Pro $12.99 A Month Or $99.99 A Year; Elite $39.99 A Month Or $299.99 A Year', 'pokerbaseAppStore', RECHECKED),
      sessions: fact('Session Logging With Stakes, Locations, Bankrolls And Notes', 'pokerbaseSite'),
      analysis: fact('Graphing, Hourly Rate And Statistical Analytics For Live Sessions', 'pokerbaseSite'),
      export: fact('Tax-Ready PDF Accounting Export', 'pokerbaseSite', RECHECKED),
      extras: fact('Tournament Staking And Receipt Photos', 'pokerbaseSite', RECHECKED),
      platforms: fact('Apple App Store (iPhone, iPad And Mac With Apple Silicon) And Google Play', 'pokerbaseSite'),
    },
  },
  downcount: {
    name: 'DownCount',
    facts: {
      maker: fact('DownCount App', 'downcountSite'),
      pricing: fact('Free To Download On The Apple App Store', 'downcountSite'),
      sessions: fact('Dealer Down Tracking And Shift Logging For Casino Dealing Staff', 'downcountSite'),
      analysis: fact('Average Down Value, Shift Earnings And Weekly Tip Totals', 'downcountSite'),
      export: notPublished('The DownCount Listing Publishes No Export Format.'),
      extras: fact('Down Timer And Tip Calculator For Poker Dealers', 'downcountSite'),
      platforms: fact('Apple App Store (iPhone, iPad And Mac With Apple Silicon)', 'downcountSite'),
    },
  },

  // ─── Live Poker Rooms And Cardrooms ──────────────────────────────────────
  bellagio: {
    name: 'Bellagio Poker Room',
    facts: {
      location: fact('3600 South Las Vegas Boulevard, Las Vegas, Nevada', 'bellagioSite'),
      tables: fact('40 Dedicated Poker Tables', 'bellagioSite'),
      games: fact("No-Limit Hold'em, Pot-Limit Omaha And Mixed Games", 'bellagioSite'),
      stakes: fact('$1/$3, $2/$5, $5/$10 And High-Stakes Mixed Rotations', 'bellagioSite'),
      tournaments: fact('Daily Tournaments And Major Tournament Series Events', 'bellagioSite'),
      feeModel: fact('Traditional Pot Rake With No Hourly Membership Fees', 'bellagioSite'),
      hours: fact('Open 24 Hours Daily', 'bellagioSite'),
      amenities: fact('Bobby\'s Room High-Stakes Area, Tableside Dining And Mobile Device Charging', 'bellagioSite'),
    },
  },
  aria: {
    name: 'Aria Poker Room',
    facts: {
      location: fact('3730 Las Vegas Boulevard, Las Vegas, Nevada', 'ariaSite'),
      tables: fact('24 Poker Tables', 'ariaSite'),
      games: fact("No-Limit Hold'em, Pot-Limit Omaha And Mixed Games", 'ariaSite'),
      stakes: fact('$1/$3, $2/$5, $5/$10, $10/$20 And Higher On Request', 'ariaSite'),
      tournaments: fact('Daily No-Limit Hold\'em Tournaments And High Roller Series', 'ariaSite'),
      feeModel: fact('Traditional Pot Rake With No Hourly Membership Fees', 'ariaSite'),
      hours: fact('Open 24 Hours Daily', 'ariaSite'),
      amenities: fact('Table I High-Stakes Area, Modern Lighting And In-Room Cashier', 'ariaSite'),
    },
  },
  bike: {
    name: 'The Bicycle Hotel And Casino',
    facts: {
      location: fact('888 Bicycle Casino Drive, Bell Gardens, California', 'bikeSite'),
      tables: fact('185 Dedicated Poker Tables', 'bikeSite'),
      games: fact("No-Limit Hold'em, Pot-Limit Omaha, Mixed Games And Asian Card Games", 'bikeSite'),
      stakes: fact('1/2, 2/3, 3/5, 5/5, 5/10 And High-Limit Action', 'bikeSite'),
      tournaments: fact('Major Tournament Series Including Mega Millions And Card Player Poker Tour', 'bikeSite'),
      feeModel: fact('California Table Collection Per Hand', 'bikeSite'),
      hours: fact('Open 24 Hours Daily', 'bikeSite'),
      amenities: fact('Live Streaming Studio, On-Site Luxury Hotel, Valet And Full Dining Service', 'bikeSite'),
    },
  },
  commerce: {
    name: 'Commerce Casino',
    facts: {
      location: fact('6131 Telegraph Road, Commerce, California', 'pokeratlasDirectory'),
      tables: fact('Over 200 Dedicated Poker Tables', 'pokeratlasDirectory'),
      games: fact("No-Limit Hold'em, Limit Hold'em, Omaha, Stud And Mixed Games", 'pokeratlasDirectory'),
      stakes: fact('Low Stakes Up To World Class High-Limit Mixed Games', 'pokeratlasDirectory'),
      tournaments: fact('Home Of The LA Poker Classic And Regular Major Championship Series', 'pokeratlasDirectory'),
      feeModel: fact('California Hand Collection Drops', 'pokeratlasDirectory'),
      hours: fact('Open 24 Hours Daily', 'pokeratlasDirectory'),
      amenities: fact('Full Service Hotel, Spa, Crowne Plaza Amenities And Multiple Restaurants', 'pokeratlasDirectory'),
    },
  },
  lodge: {
    name: 'The Lodge Card Club',
    facts: {
      location: fact('1401 South IH 35, Round Rock / Austin, Texas', 'pokeratlasDirectory'),
      tables: fact('Over 60 Dedicated Poker Tables', 'pokeratlasDirectory'),
      games: fact("No-Limit Hold'em, Pot-Limit Omaha, Big O And Mixed Games", 'pokeratlasDirectory'),
      stakes: fact('$1/$2, $1/$3, $2/$5, $5/$10 And Livestream Matchup Games', 'pokeratlasDirectory'),
      tournaments: fact('Weekly Guaranteed Tournaments And The Lodge Championship Series', 'pokeratlasDirectory'),
      feeModel: fact('Rake-Free Private Social Club With Membership And Hourly Seat Rental', 'pokeratlasDirectory'),
      hours: fact('Open 24 Hours Daily', 'pokeratlasDirectory'),
      amenities: fact('Featured Livestream Table, Private Security, Full Bar And Food Delivery', 'pokeratlasDirectory'),
    },
  },
  tchDallas: {
    name: 'Texas Card House Dallas',
    facts: {
      location: fact('11834 Harry Hines Boulevard, Dallas, Texas', 'tchDallasSite'),
      tables: fact('30 Dedicated Poker Tables', 'tchDallasSite'),
      games: fact("Texas Hold'em, Pot-Limit Omaha And Mixed Games", 'tchDallasSite'),
      stakes: fact('$1/$2, $2/$5 And Regular Bomb Pot Action', 'tchDallasSite'),
      tournaments: fact('Daily Tournaments And Multi-Flight Main Event Series', 'tchDallasSite'),
      feeModel: fact('Rake-Free Model With Daily, Monthly Or Annual Access Pass Plus Hourly Seat Rental', 'tchDallasSite'),
      hours: fact('Open 24 Hours Daily On Weekends And Extended Weekday Hours', 'tchDallasSite'),
      amenities: fact('Player Lounge, High-Definition Sports Displays And Tableside Food Ordering', 'tchDallasSite'),
    },
  },
  southPoint: {
    name: 'South Point Hotel And Casino',
    facts: {
      location: fact('9777 South Las Vegas Boulevard, Las Vegas, Nevada', 'southpointSite'),
      tables: fact('30 Dedicated Poker Tables', 'southpointSite'),
      games: fact("No-Limit Hold'em, Omaha Hi-Lo And Mixed Games", 'southpointSite'),
      stakes: fact('$1/$2, $2/$4, $3/$6 And Low-Stakes Omaha', 'southpointSite'),
      tournaments: fact('Multiple Daily Guaranteed Tournaments Seven Days A Week', 'southpointSite'),
      feeModel: fact('Traditional Pot Rake With High Hand And Bad Beat Jackpots', 'southpointSite'),
      hours: fact('Open 24 Hours Daily', 'southpointSite'),
      amenities: fact('Ten Minutes From Harry Reid Airport, Free Valet, Bowling Center And Equestrian Arena', 'southpointSite'),
    },
  },
  liveMaryland: {
    name: 'Live! Casino And Hotel Maryland',
    facts: {
      location: fact('7002 Arundel Mills Circle, Hanover, Maryland', 'liveCasinoMdSite'),
      tables: fact('50 Dedicated Poker Tables', 'liveCasinoMdSite'),
      games: fact("No-Limit Hold'em, Pot-Limit Omaha And Big O", 'liveCasinoMdSite'),
      stakes: fact('$1/$3, $2/$5, $5/$10 And High Roller Mixed Games', 'liveCasinoMdSite'),
      tournaments: fact('Major Championship Series And Daily Tournaments', 'liveCasinoMdSite'),
      feeModel: fact('Standard Mid-Atlantic Pot Rake', 'liveCasinoMdSite'),
      hours: fact('Open 24 Hours Daily', 'liveCasinoMdSite'),
      amenities: fact('Adjacent To BWI Thurgood Marshall Airport, Direct Mall Access And Luxury Hotel', 'liveCasinoMdSite'),
    },
  },
  wynn: {
    name: 'Wynn Las Vegas Poker Room',
    facts: {
      location: fact('3131 Las Vegas Boulevard South, Las Vegas, Nevada', 'wynnSite'),
      tables: fact('28 Dedicated Poker Tables At Encore', 'wynnSite'),
      games: fact("No-Limit Hold'em, Pot-Limit Omaha And Mixed Games", 'wynnSite'),
      stakes: fact('$1/$3, $2/$5, $5/$10 And High-Stakes Cash Games', 'wynnSite'),
      tournaments: fact('Home Of The Wynn Millions, Wynn Classic And WPT World Championship', 'wynnSite'),
      feeModel: fact('Traditional Nevada Pot Rake With No Hourly Seat Fee', 'wynnSite'),
      hours: fact('Open 24 Hours Daily', 'wynnSite'),
      amenities: fact('Encore Luxury Resort Setting, Tableside Dining, Valet Parking And USB Charging', 'wynnSite'),
    },
  },
  venetian: {
    name: 'The Venetian Poker Room',
    facts: {
      location: fact('3355 Las Vegas Boulevard South, Las Vegas, Nevada', 'venetianSite'),
      tables: fact('50 Dedicated Poker Tables At Grand Canal Shoppes', 'venetianSite'),
      games: fact("No-Limit Hold'em, Pot-Limit Omaha And Omaha Hi-Lo", 'venetianSite'),
      stakes: fact('$1/$3, $2/$5, $5/$10 And Regular Promotions', 'venetianSite'),
      tournaments: fact('DeepStack Extravaganza Series And Daily Multi-Table Tournaments', 'venetianSite'),
      feeModel: fact('Traditional Nevada Pot Rake With High Hand Promotions', 'venetianSite'),
      hours: fact('Open 24 Hours Daily', 'venetianSite'),
      amenities: fact('Dedicated Streaming Studio, Self-Serve Beverage Station, Restrooms And Sports Screens', 'venetianSite'),
    },
  },
  borgata: {
    name: 'Borgata Poker Room',
    facts: {
      location: fact('1 Borgata Way, Atlantic City, New Jersey', 'borgataSite'),
      tables: fact('50+ Dedicated Poker Tables', 'borgataSite'),
      games: fact("No-Limit Hold'em, Limit Hold'em, Pot-Limit Omaha And Stud", 'borgataSite'),
      stakes: fact('$1/$3, $2/$5, $5/$10 And High-Limit Mixed Games', 'borgataSite'),
      tournaments: fact('Borgata Poker Open, Daily Guaranteed Tournaments And East Coast Series', 'borgataSite'),
      feeModel: fact('Standard New Jersey Casino Pot Rake And MGM Rewards Comps', 'borgataSite'),
      hours: fact('Open 24 Hours Daily', 'borgataSite'),
      amenities: fact('East Coast Flagship Poker Room, Tableside Service And MGM Resort Dining', 'borgataSite'),
    },
  },
  parx: {
    name: 'Parx Casino Poker Room',
    facts: {
      location: fact('2999 Street Road, Bensalem, Pennsylvania', 'parxSite'),
      tables: fact('48 Dedicated Poker Tables', 'parxSite'),
      games: fact("No-Limit Hold'em, Pot-Limit Omaha And High-Stakes Mixed Games", 'parxSite'),
      stakes: fact('$1/$3, $2/$5, $10/$10 PLO And Tuesday Big Stax Action', 'parxSite'),
      tournaments: fact('Big Stax Championship Series And Weekly Guaranteed Tournaments', 'parxSite'),
      feeModel: fact('Standard Pennsylvania Casino Pot Rake', 'parxSite'),
      hours: fact('Open 24 Hours Daily', 'parxSite'),
      amenities: fact('Premier Greater Philadelphia Poker Room, Dedicated Cashier And Dining Lounge', 'parxSite'),
    },
  },
  seminoleHardRock: {
    name: 'Seminole Hard Rock Hollywood Poker Room',
    facts: {
      location: fact('1 Seminole Way, Hollywood, Florida', 'seminoleHardRockSite'),
      tables: fact('45 Dedicated Poker Tables', 'seminoleHardRockSite'),
      games: fact("No-Limit Hold'em, Limit Hold'em, Pot-Limit Omaha And Big O", 'seminoleHardRockSite'),
      stakes: fact('$1/$2, $2/$5, $5/$10 And High-Stakes PLO', 'seminoleHardRockSite'),
      tournaments: fact('Showdown, Rock N Roll Poker Open, Lucky Hearts Open And Daily Events', 'seminoleHardRockSite'),
      feeModel: fact('Florida Pot Rake With High Hand Promotional Drops', 'seminoleHardRockSite'),
      hours: fact('Open 24 Hours Daily', 'seminoleHardRockSite'),
      amenities: fact('Guitar Hotel Resort Complex, Private Cage, Free Wi-Fi And Tableside Service', 'seminoleHardRockSite'),
    },
  },
  bestbetJax: {
    name: 'Bestbet Jacksonville Poker Room',
    facts: {
      location: fact('201 Monument Road, Jacksonville, Florida', 'bestbetJaxSite'),
      tables: fact('60+ Dedicated Poker Tables', 'bestbetJaxSite'),
      games: fact("No-Limit Hold'em, Pot-Limit Omaha, Omaha Hi-Lo And 7-Card Stud", 'bestbetJaxSite'),
      stakes: fact('$1/$2, $2/$5, $5/$10 And Livestreamed High-Stakes Cash Games', 'bestbetJaxSite'),
      tournaments: fact('WPT Bestbet Scramble, Seasonal Series And Daily Tournaments', 'bestbetJaxSite'),
      feeModel: fact('Florida Cardroom Pot Rake With Jackpot And High Hand Promotions', 'bestbetJaxSite'),
      hours: fact('Open 24 Hours Daily', 'bestbetJaxSite'),
      amenities: fact('Broadcast Studio, Sushi Bar, Full Restaurant And Simulcast Racing', 'bestbetJaxSite'),
    },
  },

  // ─── Poker Tools And Omaha Formats ───────────────────────────────────────
  smarterOddsCalculator: {
    name: 'Smarter.Poker Multi-Variant Odds Calculator',
    own: true,
    href: '/tools/poker-odds-calculator',
    facts: {
      pricing: fact('Free, No Account Needed', 'spOddsCalculator'),
      games: fact("Hold'em, PLO4, PLO5, PLO6, 7-Card Stud And Razz", 'spOddsCalculator'),
    },
  },
  plo4Format: {
    name: '4-Card Pot-Limit Omaha (PLO4)',
    facts: {
      holeCards: fact('4 Hole Cards (Must Use Exactly Two With Three Board Cards)', 'spPloStudy'),
      twoCardCombos: fact('6 Two-Card Combinations Per Starting Hand', 'spPloStudy'),
      startingHands: fact('270,725 Total Starting Hands (16,432 Strategically Distinct)', 'spPloStudy'),
      topHandVsRandom: fact('68.8% Equity (AAKK Double-Suited Vs Random Hand)', ['spPloStudy', 'spOddsCalculator']),
      aaVsRundown: fact('53.6% Vs 46.4% (AAxx Vs Prime Double-Suited Rundown)', ['spPloStudy', 'spOddsCalculator']),
      stdDev: fact('120 To 145 BB/100 Hands', 'spPloStudy'),
      bankroll: fact('65 To 85 Buy-Ins For Sub-5% Risk Of Ruin', 'spPloStudy'),
    },
  },
  plo5Format: {
    name: '5-Card Pot-Limit Omaha (PLO5)',
    facts: {
      holeCards: fact('5 Hole Cards (Must Use Exactly Two With Three Board Cards)', 'spPloStudy'),
      twoCardCombos: fact('10 Two-Card Combinations Per Starting Hand (+67% Over PLO4)', 'spPloStudy'),
      startingHands: fact('2,598,960 Total Starting Hands (134,459 Strategically Distinct)', 'spPloStudy'),
      topHandVsRandom: fact('64.2% Equity (AAKKQ Double-Suited Vs Random Hand)', ['spPloStudy', 'spOddsCalculator']),
      aaVsRundown: fact('51.4% Vs 48.6% (AAxxx Vs Prime Double-Suited Rundown)', ['spPloStudy', 'spOddsCalculator']),
      stdDev: fact('155 To 185 BB/100 Hands', 'spPloStudy'),
      bankroll: fact('100 To 130 Buy-Ins For Sub-5% Risk Of Ruin', 'spPloStudy'),
    },
  },
};
