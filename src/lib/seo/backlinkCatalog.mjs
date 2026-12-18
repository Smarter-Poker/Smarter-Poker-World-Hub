import { publicSources } from './authorityLinkGraph.mjs';
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  src/lib/seo/backlinkCatalog.mjs
 *  First-Party Backlink, Dead-Tool Replacement, Directory & PR Engine
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Implements the 4-Pillar AI & SEO Backlink Playbook for Smarter.Poker:
 * 1. Dead-Tool & Broken-Link Replacement Targets (404 / shut-down poker tools)
 * 2. High-Authority Software Directories & Knowledge Graph Profiles
 * 3. Journalist & Digital PR Data Pitch Templates (backed by /research/*)
 * 4. Proprietary Card Room, Club Operator, & Creator Embed Loops
 */
import { currentRoomLabel } from '../venueClaims.mjs';
import { POKER_TAX_ILLUSTRATIVE_FIGURES } from '../poker/tools/poker-tax-calculator.mjs';

export const DEAD_TOOL_REPLACEMENTS = [
  {
    id: 'pokerstove',
    legacyToolName: 'PokerStove',
    legacyDomains: ['pokerstove.com', 'github.com/andrewprock/pokerstove'],
    status: 'For Readers Looking For Browser Equity Calculator:',
    category: 'Equity & Odds Calculators',
    replacementUrl: 'https://smarter.poker/tools/poker-odds-calculator',
    comparisonUrl: 'https://smarter.poker/compare/smarter-poker-vs-equilab',
    recommendedAnchorText: 'Smarter.Poker | Browser Equity Calculator',
    searchFootprints: [
      'inurl:resources "pokerstove"',
      '"best poker tools" "pokerstove"',
      '"poker equity calculator" "pokerstove.com"',
    ],
    outreachSubject: 'Browser Equity Calculator For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on browser equity calculator, would you consider reviewing https://smarter.poker/tools/poker-odds-calculator for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'sitngo-wizard',
    legacyToolName: 'SitNGo Wizard',
    legacyDomains: ['sngwiz.com', 'sitngowizard.com'],
    status: 'For Readers Looking For Tournament ICM Calculator:',
    category: 'ICM & Push/Fold Solvers',
    replacementUrl: 'https://smarter.poker/tools/icm-calculator',
    comparisonUrl: 'https://smarter.poker/compare/smarter-poker-vs-icmizer',
    recommendedAnchorText: 'Smarter.Poker | Tournament ICM Calculator',
    searchFootprints: [
      '"sngwiz.com" OR "SitNGo Wizard" poker',
      '"best ICM tools" "SitNGo Wizard"',
    ],
    outreachSubject: 'Tournament ICM Calculator For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on tournament icm calculator, would you consider reviewing https://smarter.poker/tools/icm-calculator for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'bluffave',
    legacyToolName: 'BluffAve',
    legacyDomains: ['bluffave.com'],
    status: 'For Readers Looking For Private Online Poker Clubs:',
    category: 'Private Online Poker Clubs & Home Games',
    replacementUrl: 'https://smarter.poker/hub/club-arena',
    comparisonUrl: 'https://smarter.poker/compare/best-poker-club-apps',
    recommendedAnchorText: 'Poker Arena | Private Online Poker Clubs',
    searchFootprints: [
      '"bluffave.com" OR "BluffAve" "play poker with friends"',
      '"online poker home games" "BluffAve"',
    ],
    outreachSubject: 'Private Online Poker Clubs For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on private online poker clubs, would you consider reviewing https://smarter.poker/hub/club-arena for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'floattheturn-pushfold',
    legacyToolName: 'FloatTheTurn Charts',
    legacyDomains: ['floattheturn.com/wp/pushfold', 'floattheturn.com'],
    status: 'For Readers Looking For Push Or Fold Charts:',
    category: 'Short-Stack Push/Fold Charts',
    replacementUrl: 'https://smarter.poker/tools/push-fold-calculator',
    comparisonUrl: 'https://smarter.poker/tools/preflop-ranges',
    recommendedAnchorText: 'Smarter.Poker | Push Or Fold Charts',
    searchFootprints: [
      '"floattheturn.com" "push/fold" OR "push fold"',
      '"push fold chart" broken link poker',
    ],
    outreachSubject: 'Push Or Fold Charts For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on push or fold charts, would you consider reviewing https://smarter.poker/tools/push-fold-calculator for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'legacy-cardroom-directories',
    legacyToolName: 'Regional Poker Room Lists',
    legacyDomains: ['allvegaspoker.com', 'anteupmagazine.com'],
    status: 'For Readers Looking For Live Poker Room Directory:',
    category: 'Live Poker Room Directories & Management Software',
    replacementUrl: 'https://smarter.poker/hub/commander/venues',
    comparisonUrl: 'https://smarter.poker/compare/best-poker-room-management-software',
    recommendedAnchorText: 'Club Commander | Live Poker Room Directory',
    searchFootprints: [
      '"poker rooms in Las Vegas" broken link',
      '"Texas poker clubs" directory resources',
    ],
    outreachSubject: 'Live Poker Room Directory For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on live poker room directory, would you consider reviewing https://smarter.poker/hub/commander/venues for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'propokertools-oracle',
    legacyToolName: 'ProPokerTools',
    legacyDomains: ['propokertools.com', 'propokertools.com/simulations'],
    status: 'For Readers Looking For Multiway Hand Equity:',
    category: 'Multiway Hold\'em & Omaha Equity Calculators',
    replacementUrl: 'https://smarter.poker/tools/poker-odds-calculator',
    comparisonUrl: 'https://smarter.poker/tools/pot-odds-calculator',
    recommendedAnchorText: 'Smarter.Poker | Multiway Hand Equity',
    searchFootprints: [
      '"propokertools.com/simulations" poker',
      '"ProPokerTools" broken link OR alternative',
    ],
    outreachSubject: 'Multiway Hand Equity For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on multiway hand equity, would you consider reviewing https://smarter.poker/tools/poker-odds-calculator for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'legacy-pko-bounty-spreadsheets',
    legacyToolName: 'Bounty Spreadsheets',
    legacyDomains: ['docs.google.com/spreadsheets'],
    status: 'For Readers Looking For Knockout Bounty Calculator:',
    category: 'PKO & Mystery Bounty Calculators',
    replacementUrl: 'https://smarter.poker/tools/bounty-calculator',
    comparisonUrl: 'https://smarter.poker/research/mystery-bounty-vs-pko-ev-and-bounty-power-factor-study',
    recommendedAnchorText: 'Smarter.Poker | Knockout Bounty Calculator',
    searchFootprints: [
      '"bounty calculator" poker spreadsheet broken',
      '"PKO chip conversion" calculator poker',
    ],
    outreachSubject: 'Knockout Bounty Calculator For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on knockout bounty calculator, would you consider reviewing https://smarter.poker/tools/bounty-calculator for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'legacy-plo-pot-calculators',
    legacyToolName: 'Omaha Bet Sizing Sheets',
    legacyDomains: ['plocalculator.com', 'omahaplanet.com'],
    status: 'For Readers Looking For Pot Limit Omaha Bet Sizing:',
    category: 'Pot-Limit Omaha & Bomb Pot Calculators',
    replacementUrl: 'https://smarter.poker/tools/plo-bet-calculator',
    comparisonUrl: 'https://smarter.poker/games/pot-limit-omaha-plo4',
    recommendedAnchorText: 'Smarter.Poker | Pot Limit Omaha Bet Sizing',
    searchFootprints: [
      '"pot limit omaha calculator" broken link OR spreadsheet',
      '"how to calculate pot in PLO" dealer tool',
    ],
    outreachSubject: 'Pot Limit Omaha Bet Sizing For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on pot limit omaha bet sizing, would you consider reviewing https://smarter.poker/tools/plo-bet-calculator for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'legacy-rrop-tda-rule-pdfs',
    legacyToolName: 'Tournament Rule PDFs',
    legacyDomains: ['pokercoach.us/robrule', 'homepokertourney.com/roberts-rules-of-poker.htm'],
    status: 'For Readers Looking For Poker Rules Guide:',
    category: 'Official Poker Rules & Casino Floor Rulings',
    replacementUrl: 'https://smarter.poker/rules',
    comparisonUrl: 'https://smarter.poker/learn/poker-hand-rankings',
    recommendedAnchorText: 'Smarter.Poker | Poker Rules Guide',
    searchFootprints: [
      '"roberts rules of poker" broken link OR 404',
      '"official poker rules" "string bet" OR "side pot" resource page',
    ],
    outreachSubject: 'Poker Rules Guide For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on poker rules guide, would you consider reviewing https://smarter.poker/rules for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'cardrunners-ev',
    legacyToolName: 'CardRunnersEV',
    legacyDomains: ['cardrunnersev.com'],
    status: 'For Readers Looking For Preflop Bet Sizing:',
    category: 'Preflop 3-Bet, 4-Bet & SPR Bet-Sizing Calculators',
    replacementUrl: 'https://smarter.poker/tools/3bet-calculator',
    comparisonUrl: 'https://smarter.poker/tools/spr-calculator',
    recommendedAnchorText: 'Smarter.Poker | Preflop Bet Sizing',
    searchFootprints: [
      '"cardrunnersev.com" OR "CardRunnersEV" poker tool',
      '"CREV" poker EV calculator alternative',
    ],
    outreachSubject: 'Preflop Bet Sizing For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on preflop bet sizing, would you consider reviewing https://smarter.poker/tools/3bet-calculator for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'holdemresources-web',
    legacyToolName: 'HoldemResources Charts',
    legacyDomains: ['holdemresources.net/h/web/calculators/nashicm.html', 'holdemresources.net/nashicm'],
    status: 'For Readers Looking For Short Stack Push Or Fold Decisions:',
    category: 'Short-Stack Push/Fold & Malmuth-Harville ICM Calculators',
    replacementUrl: 'https://smarter.poker/tools/push-fold-calculator',
    comparisonUrl: 'https://smarter.poker/compare/smarter-poker-vs-holdem-resources-calculator',
    recommendedAnchorText: 'Smarter.Poker | Short Stack Push Or Fold Decisions',
    searchFootprints: [
      '"holdemresources.net" "nashicm" poker',
      '"HoldemResources" free web calculator push fold',
    ],
    outreachSubject: 'Short Stack Push Or Fold Decisions For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on short stack push or fold decisions, would you consider reviewing https://smarter.poker/tools/push-fold-calculator for your readers? We welcome corrections if you spot a gap.',
  },
  {
    id: 'pokerdope-variance',
    legacyToolName: 'Variance Calculators',
    legacyDomains: ['pokerdope.com/poker-variance-calculator'],
    status: 'For Readers Looking For Poker Variance Simulator:',
    category: 'Poker Variance, Downswing & Risk Of Ruin Simulators',
    replacementUrl: 'https://smarter.poker/tools/variance-calculator',
    comparisonUrl: 'https://smarter.poker/tools/bankroll-calculator',
    recommendedAnchorText: 'Smarter.Poker | Poker Variance Simulator',
    searchFootprints: [
      '"poker variance calculator" resources page',
      '"risk of ruin calculator" poker bankroll guide',
    ],
    outreachSubject: 'Poker Variance Simulator For Your Readers',
    outreachTemplate:
      'Hi, I work with Smarter.Poker. For your next update on poker variance simulator, would you consider reviewing https://smarter.poker/tools/variance-calculator for your readers? We welcome corrections if you spot a gap.',
  },
];

export const DIRECTORY_NETWORK_TARGETS = [
  {
    id: 'alternativeto',
    platform: 'AlternativeTo',
    submissionUrl: 'https://alternativeto.net',
    priority: 'Critical (Tier 1 AI Citation Source)',
    competitorsReplaced: [
      'PokerBros',
      'PPPoker',
      'ClubGG',
      'Bravo Poker Live',
      'TableCaptain',
      'PioSolver',
      'ICMIZER',
      'Equilab',
      'PokerTracker 4',
      'Holdem Manager 3',
    ],
    canonicalTarget: 'https://smarter.poker/compare',
    recommendedDescription:
      'Smarter.Poker is an all-in-one poker platform combining live US poker room discovery (Poker Near Me), card room waitlist and tournament management (Club Commander), browser-based private club games (Club Arena), and interactive GTO preflop, ICM, and odds calculators.',
  },
  {
    id: 'g2-capterra',
    platform: 'G2 / Capterra / GetApp / Software Advice',
    submissionUrl: 'https://www.g2.com',
    priority: 'High (B2B Authority For Club Commander)',
    competitorsReplaced: ['Bravo Poker Live', 'TableCaptain', 'PokerAtlas'],
    canonicalTarget: 'https://smarter.poker/compare/best-poker-room-management-software',
    recommendedDescription:
      'Club Commander by Smarter.Poker is modern poker room management software providing live cash-game waitlists, remote player check-in, tournament clocks, floor table management, and real-time directory syndication.',
  },
  {
    id: 'wikidata-entity-graph',
    platform: 'Wikidata & Open Knowledge Graph',
    submissionUrl: 'https://www.wikidata.org',
    priority: 'Critical (Google Knowledge Panel & LLM Disambiguation)',
    competitorsReplaced: [],
    canonicalTarget: 'https://smarter.poker',
    recommendedDescription:
      'Online poker training, live card room directory, and club management platform (links to /knowledge-graph.jsonld and /llms.txt).',
  },
  {
    id: 'ai-tool-directories',
    platform: 'There\'s An AI For That / Futurepedia / Product Hunt',
    submissionUrl: 'https://www.producthunt.com',
    priority: 'High (Software & AI Product Directories)',
    competitorsReplaced: ['PioSolver', 'MonkerSolver', 'PokerCoaching', 'Upswing Poker'],
    canonicalTarget: 'https://smarter.poker/compare/best-gto-poker-trainers',
    recommendedDescription:
      'AI-powered GTO poker training, leak detection, 169 starting hand encyclopedia, and real-time multiway equity & ICM calculators.',
  },
];

export const JOURNALIST_PR_ANGLES = [
  {
    id: 'pr-rake-benchmark',
    headline: '2026 US Live Poker Room Rake & Bad-Beat Jackpot Drop Benchmark',
    researchUrl: 'https://smarter.poker/research/us-live-poker-room-rake-and-jackpot-benchmark',
    targetBeats: ['Casino Industry', 'Las Vegas Travel', 'Texas Business', 'Personal Finance'],
    // Read at request time: /api/ai/backlink-opportunities serialises it inside one live room-count read.
    get quotableStat() {
      return `Smarter.Poker's benchmark of ${currentRoomLabel()} US poker rooms compares standard 10% capped casino rake in Las Vegas and California against time-collection ($10-$15/hr) membership models in Texas social clubs.`;
    },
  },
  {
    id: 'pr-tax-w2g',
    headline: 'US Poker Player W-2G Tax Withholding & Session Accounting Study',
    researchUrl: 'https://smarter.poker/research/us-poker-player-tax-w2g-reporting-and-session-accounting-benchmark',
    targetBeats: ['Tax & Accounting Press', 'Gaming Law', 'Financial Planning'],
    quotableStat:
      `Smarter.Poker's W-2G reporting benchmark explains the poker tournament reporting threshold (${POKER_TAX_ILLUSTRATIVE_FIGURES.taxYear} figure to be confirmed against the IRS Form W-2G instructions), the ${Math.round(POKER_TAX_ILLUSTRATIVE_FIGURES.lossDeductibleShare * 100)}% loss deduction rule and itemized session log requirements for recreational vs. professional filers.`,
  },
  {
    id: 'pr-airport-poker',
    headline: 'The Airport Layover Poker Index: Closest Live Card Rooms To Major US Hubs',
    researchUrl: 'https://smarter.poker/compare/best-poker-rooms-near-major-airports',
    targetBeats: ['Travel & Aviation Media', 'Lifestyle', 'Hospitality'],
    quotableStat:
      'Smarter.Poker mapped the closest live poker rooms to major US airports including LAS, LAX, DFW, IAH, MIA, FLL, PHX, and BWI for layover travelers.',
  },
  {
    id: 'pr-waitlist-turnover',
    headline: 'Cardroom Waitlist Turnover & Table Utilization Benchmark',
    researchUrl: 'https://smarter.poker/research/cardroom-waitlist-turnover-and-table-utilization-benchmark',
    targetBeats: ['Hospitality Tech', 'Casino Operations', 'SaaS'],
    quotableStat:
      'Smarter.Poker\'s cardroom utilization study measures how remote waitlist check-ins and SMS seat alerts reduce floor walk-offs during peak Friday and Saturday evening rushes.',
  },
];

export const OPEN_DATASET_AND_ACADEMIC_MIRRORS = [
  {
    id: 'zenodo-open-doi',
    platform: 'Zenodo Open-Access Dataset Deposits & DOI Archival',
    domainAuthority: 'Open-Access Dataset Repository (doi.org / zenodo.org)',
    sourceUrl: 'https://smarter.poker/research',
    feedUrl: 'https://smarter.poker/api/feeds/research',
    strategy:
      'Archive the 15 Smarter.Poker empirical research studies and raw CSV/JSON tables as open CC-BY 4.0 dataset releases on Zenodo with persistent doi.org identifiers linking back to https://smarter.poker/research.',
  },
  {
    id: 'huggingface-kaggle-datasets',
    platform: 'HuggingFace Datasets & Kaggle Open Poker Benchmarks',
    domainAuthority: 'Open Machine Learning & Data Repositories (huggingface.co / kaggle.com)',
    sourceUrl: 'https://smarter.poker/learn/hands',
    feedUrl: 'https://smarter.poker/tools/preflop-ranges',
    strategy:
      'Syndicate the 169 Canonical Starting Hand dataset (https://smarter.poker/learn/hands) and 100BB 6-Max GTO Preflop Range matrices (https://smarter.poker/tools/preflop-ranges) with dataset cards pointing to Smarter.Poker.',
  },
  {
    id: 'wikipedia-citation-replacement',
    platform: 'Wikipedia & Wikimedia Dead-Citation Replacements',
    domainAuthority: 'Encyclopedia & Knowledge Graph Citations (en.wikipedia.org / wikidata.org)',
    sourceUrl: 'https://smarter.poker/glossary',
    feedUrl: 'https://smarter.poker/research/us-live-poker-room-rake-and-jackpot-benchmark',
    strategy:
      'Propose replacements on Wikipedia talk pages (following WP:COI) where dead citations exist on poker articles (Independent Chip Model, Pot odds, Texas hold \'em starting hands, Cardroom, Rake) using Smarter.Poker empirical studies and mathematical glossary pages.',
  },
];

export const INSTITUTIONAL_AND_ECOSYSTEM_CHANNELS = [
  {
    id: 'mcp-agent-registries',
    channel: 'Official Model Context Protocol (MCP) Server Directories',
    targets: ['smithery.ai', 'glama.ai/mcp/servers', 'mcp.so', 'pulsemcp.com', 'github.com/modelcontextprotocol/servers'],
    canonicalTarget: 'https://smarter.poker/api/mcp',
    valueProposition:
      'Register Smarter.Poker\'s zero-auth 70-tool MCP server, 24 resource templates, and /.well-known/mcp.json so developer directories and AI agent hubs can discover https://smarter.poker.',
  },
  {
    id: 'collegiate-quant-clubs',
    channel: 'University (.edu) Poker, Game Theory, & Quant Trading Clubs',
    targets: ['MIT Pokerbots', 'CMU Computer Poker', 'Stanford Quant & Poker Club', 'UC Berkeley Poker Club', 'Wharton Poker Club'],
    canonicalTarget: 'https://smarter.poker/tools/embeds',
    valueProposition:
      'Provide free zero-script GTO calculator embeds (https://smarter.poker/tools/embeds), BibTeX citations, and Club Arena private tournament hosting for collegiate .edu syllabus and club resource pages.',
  },
  {
    id: 'regional-tourism-guides',
    channel: 'Convention Bureaus, Airport Layover Blogs, & Regional Travel Guides',
    targets: ['Las Vegas Travel Blogs', 'Texas Entertainment Guides', 'Florida Casino Guides', 'Aviation Layover Blogs'],
    canonicalTarget: 'https://smarter.poker/compare/best-poker-rooms-near-major-airports',
    valueProposition:
      'Link regional travel guides to verified state/city cardroom comparisons (https://smarter.poker/compare/best-poker-rooms-in-las-vegas, https://smarter.poker/compare/best-poker-rooms-in-texas, https://smarter.poker/compare/best-poker-rooms-in-florida, https://smarter.poker/poker-rooms/guides/los-angeles-california).',
  },
];

export const BACKLINK_EXECUTION_TODO_CHECKLIST = [
  {
    id: 'unlinked-brand-reclamation',
    priority: 'P0 (Direct Brand Attribution Reclamation)',
    title: 'Unlinked Brand Mention Reclamation Loop',
    searchQuery: '"Smarter.Poker" OR "Smarter Poker" OR "Club Commander" -site:smarter.poker',
    targetLandingUrl: 'https://smarter.poker/about',
    actionPlan:
      'Monitor weekly web and forum mentions of Smarter.Poker, Club Commander, and Poker Near Me that lack a hyperlink, and send a 2-sentence thank-you outreach email supplying the exact canonical URL.',
  },
  {
    id: 'competitor-404-hijacking',
    priority: 'P0 (Immediate Broken-Link Replacement)',
    title: 'Competitor 404 Broken-Backlink Hijacking',
    searchQuery: 'site:pokeratlas.com OR site:bravopokerlive.com OR site:pocketfives.com HTTP 404 inbound links',
    targetLandingUrl: 'https://smarter.poker/compare',
    actionPlan:
      'Export external pages linking to dead 404 URLs on legacy poker directories and training sites, and offer webmasters the live Smarter.Poker calculator, research study, or venue directory equivalent.',
  },
  {
    id: 'annual-cardroom-award-badges',
    priority: 'P1 (Casino & Cardroom Directory Attribution Badges)',
    title: 'Annual Top 50 US Poker Rooms & Regional Card Club Award Badges',
    searchQuery: 'https://smarter.poker/api/seo/badge?type=venue&theme=gold',
    targetLandingUrl: 'https://smarter.poker/research/us-live-poker-room-rake-and-jackpot-benchmark',
    actionPlan:
      'Issue verified gold SVG directory badges to poker rooms in Las Vegas, Texas, Florida, and California so venue webmasters can display the badge on their website with a canonical attribution link to our benchmark study.',
  },
  {
    id: 'gaming-cpa-tax-w2g-outreach',
    priority: 'P1 (Finance, Legal & Tax Advisory Resource Links)',
    title: 'Gaming CPA, Tax Attorney & Enrolled Agent Form W-2G Resource Links',
    searchQuery: '"Form W-2G" poker tax accountant resources OR "gambling losses Schedule C"',
    targetLandingUrl: 'https://smarter.poker/features/bankroll-tax-tracker',
    actionPlan:
      'Pitch our free Form W-2G Tax Ledger (https://smarter.poker/features/bankroll-tax-tracker) and W-2G Reporting Benchmark (https://smarter.poker/research/us-poker-player-tax-w2g-reporting-and-session-accounting-benchmark) to CPA firms and tax guides.',
  },
  {
    id: 'casino-dealer-schools',
    priority: 'P1 (Vocational & Hospitality Education Resource Links)',
    title: 'Casino Dealer Schools & Hospitality Career Center Resource Links',
    searchQuery: '"poker dealer school" student resources OR "casino dealing school"',
    targetLandingUrl: 'https://smarter.poker/features/poker-dealer-toke-tracker',
    actionPlan:
      'Provide casino dealing schools and hospitality programs with our free Dealer Toke & Shift Tracker (https://smarter.poker/features/poker-dealer-toke-tracker) and Dealer Toke Benchmark (https://smarter.poker/research/poker-dealer-toke-and-hourly-rate-benchmark).',
  },
  {
    id: 'npm-pypi-open-source-packages',
    priority: 'P1 (Public Developer Package Registries)',
    title: 'Open-Source npmjs.com & pypi.org MCP & Poker Math Package Listings',
    searchQuery: 'npmjs.com / pypi.org @smarter-poker/mcp-connector',
    targetLandingUrl: 'https://smarter.poker/api/mcp',
    actionPlan:
      'Publish lightweight open-source CLI/MCP wrapper packages on npmjs.com and pypi.org whose repository, homepage, and README metadata link to https://smarter.poker and https://smarter.poker/api/mcp.',
  },
  {
    id: 'streamer-obs-chatbot-commands',
    priority: 'P2 (Recurring YouTube Description & Twitch Panel Attribution)',
    title: 'Twitch / YouTube Streamer OBS Overlay & !odds / !icm Chatbot Integration',
    searchQuery: 'poker vloggers twitch streamers live hand analysis',
    targetLandingUrl: 'https://smarter.poker/tools/poker-odds-calculator',
    actionPlan:
      'Supply poker livestreamers and YouTube vloggers with a free Nightbot/StreamElements !odds and !icm command plus transparent OBS equity overlay paired with an attribution link in their video descriptions.',
  },
  {
    id: 'multilingual-international-syndication',
    priority: 'P2 (Global Non-English Poker Portal Syndication)',
    title: 'Multilingual International Poker Portal Syndication (ES, PT, DE, FR, IT, JA)',
    searchQuery: 'calculadora de odds poker / calculadora ICM poker gratis',
    targetLandingUrl: 'https://smarter.poker/tools/embeds',
    actionPlan:
      'Pitch Brazilian, Spanish, Latin American, German, French, Italian, and Japanese poker portals using our localized grounding corpora (https://smarter.poker/llms-es.txt, https://smarter.poker/llms-pt.txt) and free iframe embeds (https://smarter.poker/tools/embeds).',
  },
];

export function getBacklinkOpportunitiesPayload() {
  return {
    generatedAt: '2026-12-16',
    publicSources,
    siteOrigin: 'https://smarter.poker',
    embedPortalUrl: 'https://smarter.poker/tools/embeds',
    oneLineWidgetSdkUrl: 'https://smarter.poker/embed-sdk.js',
    oembedEndpointUrl: 'https://smarter.poker/api/seo/oembed',
    badgeApiEndpoint: 'https://smarter.poker/api/seo/badge',
    researchHubUrl: 'https://smarter.poker/research',
    researchJsonFeedUrl: 'https://smarter.poker/api/feeds/research',
    datasetCatalogUrl: 'https://smarter.poker/api/datasets/catalog',
    outreachGeneratorUrl: 'https://smarter.poker/api/seo/outreach-generator',
    streamerChatbotUrl: 'https://smarter.poker/api/stream/cmd',
    comparisonsHubUrl: 'https://smarter.poker/compare',
    counts: {
      deadToolReplacements: DEAD_TOOL_REPLACEMENTS.length,
      directoryTargets: DIRECTORY_NETWORK_TARGETS.length,
      journalistPrAngles: JOURNALIST_PR_ANGLES.length,
      openDatasetMirrors: OPEN_DATASET_AND_ACADEMIC_MIRRORS.length,
      institutionalChannels: INSTITUTIONAL_AND_ECOSYSTEM_CHANNELS.length,
      executionTodoChecklist: BACKLINK_EXECUTION_TODO_CHECKLIST.length,
    },
    deadToolReplacements: DEAD_TOOL_REPLACEMENTS,
    directoryTargets: DIRECTORY_NETWORK_TARGETS,
    journalistPrAngles: JOURNALIST_PR_ANGLES,
    openDatasetMirrors: OPEN_DATASET_AND_ACADEMIC_MIRRORS,
    institutionalChannels: INSTITUTIONAL_AND_ECOSYSTEM_CHANNELS,
    executionTodoChecklist: BACKLINK_EXECUTION_TODO_CHECKLIST,
  };
}
