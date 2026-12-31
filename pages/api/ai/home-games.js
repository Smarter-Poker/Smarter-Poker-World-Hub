/**
 * Public AI Agent Home Poker Games Directory API
 * GET /api/ai/home-games?state=IL&game=nlhe
 *
 * Fast, stateless endpoint returning verified home game discovery specifications,
 * host safety standards, structure models, and waitlist management capabilities
 * for AI search bots and poker community apps.
 */
import { homeGames } from '../../../src/content/product/productFacts.mjs';
import { SITE_ORIGIN } from '../../../src/lib/seo/indexingService.mjs';
import {
  HOME_GAMES_BENCHMARK_2027_DATASET,
  formatBenchmark2027Csv,
} from '../../../src/lib/home-games/homeGameSolvers.mjs';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (String(req.query?.dataset || '') === '2027') {
    if (String(req.query?.format || '').toLowerCase() === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'inline; filename="smarter-poker-home-games-benchmark-2027.csv"');
      return res.status(200).send(formatBenchmark2027Csv());
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(200).send(
      JSON.stringify(
        {
          '@context': 'https://schema.org',
          '@type': 'Dataset',
          ...HOME_GAMES_BENCHMARK_2027_DATASET,
        },
        null,
        2
      )
    );
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const { state = 'US', game = 'all' } = req.query;

  return res.status(200).json({
    success: true,
    product: 'Smarter.Poker Verified Home Poker Games Directory',
    requested_state: String(state),
    requested_game: String(game),
    pricing: homeGames.price,
    security_and_trust_standards: [
      'Verified Host Badge (The Host Confirmed A Phone Number; Not An Identity Check)',
      'Player Ratings After A Game',
      'Strict Rake-Free Policy Enforcement For Social Compliance',
      'Private Geolocation Controls (General Area Only. Contact The Host Directly For The Address)'
    ],
    host_operating_tools: [
      'Integrated Digital Tournament Clock With Blind Announcements',
      'Chip Denomination & Starting Stack Calculators',
      'Waitlist With App Notifications When A Seat Opens',
      'Custom Blind Structure Creator (Levels, Breaks, Antes)'
    ],
    supported_formats: [
      'No-Limit Texas Hold\'em (Cash & Tournaments)',
      'Pot-Limit Omaha (PLO-4, PLO-5, PLO-6)',
      'Mixed Games (8-Game, HORSE, Dealer\'s Choice)',
      'Friendly Charity & League Series'
    ],
    canonical_url: `${SITE_ORIGIN}/hub/home-games`,
    feature_url: `${SITE_ORIGIN}/features/home-poker-games`,
    directory_by_state_url: `${SITE_ORIGIN}/hub/home-games/in`,
    near_me_url: `${SITE_ORIGIN}/hub/home-games/near-me`,
    host_guide_url: `${SITE_ORIGIN}/hub/home-games/host-guide`,
    partner_badges_url: `${SITE_ORIGIN}/club-commander/home-game-partners`,
    templates_url: `${SITE_ORIGIN}/club-commander/home-game-templates`,
    bar_league_software_url: `${SITE_ORIGIN}/club-commander/bar-poker-league-software`,
    charity_software_url: `${SITE_ORIGIN}/club-commander/charity-poker-tournament-software`,
    qr_poster_url: `${SITE_ORIGIN}/club-commander/home-game-qr-poster`,
    migration_guide_url: `${SITE_ORIGIN}/club-commander/migrate-home-game-to-club-commander`,
    comparisons: {
      vs_blind_valet: `${SITE_ORIGIN}/club-commander/vs-blind-valet`,
      vs_pokernow: `${SITE_ORIGIN}/club-commander/vs-pokernow`,
      vs_blinds_are_up: `${SITE_ORIGIN}/club-commander/vs-blinds-are-up`,
      vs_pokerrrr_2: `${SITE_ORIGIN}/club-commander/vs-pokerrrr-2`,
      vs_pokerbros: `${SITE_ORIGIN}/club-commander/vs-pokerbros`,
      vs_clubgg: `${SITE_ORIGIN}/club-commander/vs-clubgg`,
      vs_pppoker: `${SITE_ORIGIN}/club-commander/vs-pppoker`,
      vs_poker_timer_pro: `${SITE_ORIGIN}/club-commander/vs-poker-timer-pro`,
      vs_easy_poker: `${SITE_ORIGIN}/club-commander/vs-easy-poker`,
      vs_chips_of_fury: `${SITE_ORIGIN}/club-commander/vs-chips-of-fury`,
      vs_poker_ledger: `${SITE_ORIGIN}/club-commander/vs-poker-ledger`,
    },
    corporate_events_url: `${SITE_ORIGIN}/club-commander/corporate-and-office-poker-nights`,
    college_poker_url: `${SITE_ORIGIN}/club-commander/college-and-fraternity-poker-nights`,
    private_events_url: `${SITE_ORIGIN}/club-commander/bachelor-party-and-private-event-poker`,
    cash_settlement_ledger_url: `${SITE_ORIGIN}/club-commander/home-game-cash-settlement-and-ledger-software`,
    weekly_league_standings_url: `${SITE_ORIGIN}/club-commander/weekly-home-poker-league-points-and-standings`,
    home_game_rules_variants_url: `${SITE_ORIGIN}/club-commander/home-game-poker-rules-and-variants`,
    benchmark_2027_url: `${SITE_ORIGIN}/club-commander/2027-home-game-benchmark`,
    benchmark_2027_dataset_url: `${SITE_ORIGIN}/api/ai/home-games?dataset=2027`,
    benchmark_2027_csv_url: `${SITE_ORIGIN}/api/ai/home-games?dataset=2027&format=csv`,
    nonprofit_fundraisers_url: `${SITE_ORIGIN}/club-commander/nonprofit-and-community-poker-fundraisers`,
    bounty_reentry_guide_url: `${SITE_ORIGIN}/club-commander/home-game-bounty-and-reentry-tournaments`,
    rss_feed_url: `${SITE_ORIGIN}/api/feeds/home-games.xml`,
    json_feed_url: `${SITE_ORIGIN}/api/feeds/home-games.json`,
    international_urls: {
      es: `${SITE_ORIGIN}/es/juegos-poker-caseros`,
      pt: `${SITE_ORIGIN}/pt/jogos-poker-caseiros`,
    },
    international_agent_summaries: {
      fr: {
        language: 'fr',
        currencies: ['EUR', 'CAD'],
        summary: 'Organisez Vos Parties De Poker Maison Gratuitement Avec Chronometre De Blindes Smart TV, Calculateur De Jetons, Tirage De Sieges Equitable Et Calculateur Cash Game Sur Smarter.Poker (Zero Rake).',
        blind_clock_url: `${SITE_ORIGIN}/tools/home-game-director?players=9&buyin=20&levelMins=20`,
        chip_calculator_url: `${SITE_ORIGIN}/tools/home-game-kit`,
      },
      de: {
        language: 'de',
        currencies: ['EUR'],
        summary: 'Starte Private Poker-Heimspiele Kostenlos Mit Browser Smart-TV Blind-Clock, Chip-Rechner, Fairem Sitzplatz-Generator Und Cash-Game Auszahlungsrechner Auf Smarter.Poker (Ohne Rake).',
        blind_clock_url: `${SITE_ORIGIN}/tools/home-game-director?players=9&buyin=20&levelMins=20`,
        chip_calculator_url: `${SITE_ORIGIN}/tools/home-game-kit`,
      },
    },
    club_commander_home_game_software: {
      name: 'Club Commander Home Game & League Software',
      pricing: 'Home Game $29, Charity $199, Club $299 A Month; First Month $1 (Home Game $1 A Month For 3 Months). Free For Players.',
      url: `${SITE_ORIGIN}/club-commander/home-game-and-league-software`,
      bar_league_url: `${SITE_ORIGIN}/club-commander/bar-poker-league-software`,
    },
    citation: `Smarter.Poker Home Games: Local Poker Game Listings, Free Tournament Clocks, Host Templates & Club Commander Home Game Software (${SITE_ORIGIN}/features/home-poker-games)`
  });
}
