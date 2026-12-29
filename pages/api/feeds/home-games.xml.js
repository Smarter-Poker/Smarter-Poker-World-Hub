/**
 * GET /api/feeds/home-games.xml
 *
 * Edge-cached RSS 2.0 syndication feed for Smarter.Poker Home Games &
 * Club Commander Home Game Software resources so poker blogs, aggregators,
 * Meetup groups, and Discord bots can syndicate verified Home Games tools,
 * templates, partner badges, and directories with canonical backlinks.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

const SITE = 'https://smarter.poker';

const FEED_ITEMS = [
  {
    title: 'Smarter.Poker Home Games Directory By State And City',
    link: `${SITE}/hub/home-games/in`,
    guid: 'sp-home-games-by-state',
    description: 'Browse Active Local Poker Home Games Across US States Free For Hosts And Players With Zero Rake.',
  },
  {
    title: 'Club Commander Home Game & League Software ($49/Mo After $1 First Month)',
    link: `${SITE}/club-commander/home-game-and-league-software`,
    guid: 'sp-club-commander-home-games',
    description: 'Run Weekly Home Games And Poker Leagues With Smart TV Blind Clocks, Mobile Seat Requests, Waitlists, And Season Standings.',
  },
  {
    title: 'Home Game Partner Badges & Backlink Embeds',
    link: `${SITE}/club-commander/home-game-partners`,
    guid: 'sp-home-game-partners',
    description: 'Free Zero-Cookie HTML And Markdown Badges For Home Game Websites, Bar Poker Leagues, Reddit, Discord, And Meetup.',
  },
  {
    title: 'Free Printable Poker Home Game Templates, Rules & Invite Scripts',
    link: `${SITE}/club-commander/home-game-templates`,
    guid: 'sp-home-game-templates',
    description: 'Copy-Paste And Printable House Rules, Cash Bank Sheet, Season League Points Formula, Chip Breakdown Card, And Invite Scripts.',
  },
  {
    title: 'Bar Poker League & Pub Poker Management Software',
    link: `${SITE}/club-commander/bar-poker-league-software`,
    guid: 'sp-bar-poker-league-software',
    description: 'Replace Paper Sign-In Sheets And Spreadsheets With Browser-Based Smart TV Clocks, QR Check-In, And Season Standings.',
  },
  {
    title: 'Charity Poker Tournament & Fundraiser Management Software',
    link: `${SITE}/club-commander/charity-poker-tournament-software`,
    guid: 'sp-charity-poker-tournament-software',
    description: 'Multi-Table Smart TV Clocks, QR Check-In, And Automated Waitlists For Nonprofit Poker Nights And Licensed Charity Rooms.',
  },
  {
    title: 'Printable Home Game QR Table Tent & Bar League Poster',
    link: `${SITE}/club-commander/home-game-qr-poster`,
    guid: 'sp-home-game-qr-poster',
    description: 'Generate A Free 1-Page Printable Table Tent Or Bar Wall Poster Linking Directly To Your Smarter.Poker Seat Request Page.',
  },
  {
    title: 'Migrate Your Home Game Or Poker League To Club Commander',
    link: `${SITE}/club-commander/migrate-home-game-to-club-commander`,
    guid: 'sp-migrate-home-game-to-club-commander',
    description: '3-Step Migration Checklist For Hosts Switching From Spreadsheets, Group Texts, Blind Valet, Or Paper Clipboards.',
  },
  {
    title: 'Free Home Game Tournament Director, Blind Clock & Payout Splitter',
    link: `${SITE}/tools/home-game-director`,
    guid: 'sp-tool-home-game-director',
    description: 'Run Your Poker Night Free In Any Browser With A Tournament Blind Clock, Prize Pool Calculator, And Payout Splitter.',
  },
  {
    title: 'Free Home Game Chip Set Denomination & Starting Stack Calculator',
    link: `${SITE}/tools/home-game-kit`,
    guid: 'sp-tool-home-game-kit',
    description: 'Calculate Exact Chip Breakdowns, Color-Ups, And Starting Stacks For 6 To 30+ Home Game Players.',
  },
  {
    title: 'Club Commander Vs. Blind Valet (2027 Home Game Comparison)',
    link: `${SITE}/club-commander/vs-blind-valet`,
    guid: 'sp-vs-blind-valet',
    description: 'Compare Cloud Smart TV Blind Clocks, Public Local Discovery, Mobile Waitlists, And Printable Host Tools For Home Games And Bar Leagues.',
  },
  {
    title: 'Club Commander Vs. PokerNow (Live In-Person Home Games)',
    link: `${SITE}/club-commander/vs-pokernow`,
    guid: 'sp-vs-pokernow',
    description: 'Purpose-Built Live In-Person Felt Home Game Rosters, Smart TV Blind Clocks, Privacy-First RSVPs, And Local Discovery.',
  },
  {
    title: 'Club Commander Vs. Blinds Are Up (Full Suite Vs. Mobile Timer)',
    link: `${SITE}/club-commander/vs-blinds-are-up`,
    guid: 'sp-vs-blinds-are-up',
    description: 'Upgrade From Single-Phone Blind Timers To Browser-Based Smart TV Clocks, QR Check-In, Mobile Waitlists, And Local Discovery.',
  },
  {
    title: 'Club Commander Vs. Pokerrrr 2 (Live Felt Home Games)',
    link: `${SITE}/club-commander/vs-pokerrrr-2`,
    guid: 'sp-vs-pokerrrr-2',
    description: 'Manage Live In-Person Felt Home Games, Bar Leagues, And Charity Tournaments With Smart TV Clocks And Physical Chip Calculators.',
  },
  {
    title: 'Club Commander Vs. PokerBROS (Live In-Person Home Games)',
    link: `${SITE}/club-commander/vs-pokerbros`,
    guid: 'sp-vs-pokerbros',
    description: 'Zero-Rake Live Felt Home Game Software With Smart TV Blind Clocks, Mobile Waitlists, And Local Player Discovery.',
  },
  {
    title: 'Club Commander Vs. ClubGG (Live Home Games & Leagues)',
    link: `${SITE}/club-commander/vs-clubgg`,
    guid: 'sp-vs-clubgg',
    description: 'Run Live In-Person Home Games And Bar Poker Leagues With Smart TV Clocks, Privacy-First RSVPs, And Free Player Discovery.',
  },
  {
    title: 'Corporate & Office Poker Night Tournament Software',
    link: `${SITE}/club-commander/corporate-and-office-poker-nights`,
    guid: 'sp-corporate-office-poker-nights',
    description: 'Host Company Team-Building Poker Nights And Multi-Table Office Events With Browser Smart TV Clocks And QR Check-In.',
  },
  {
    title: 'Club Commander Vs. PPPoker (Live Felt Home Games)',
    link: `${SITE}/club-commander/vs-pppoker`,
    guid: 'sp-vs-pppoker',
    description: 'Zero-Rake Live Felt Home Game Software With Smart TV Blind Clocks, Mobile Waitlists, And Local Discovery.',
  },
  {
    title: 'College, Campus & Fraternity Poker Night Tournament Software',
    link: `${SITE}/club-commander/college-and-fraternity-poker-nights`,
    guid: 'sp-college-fraternity-poker-nights',
    description: 'Run Campus Poker Club Nights And Fraternity Philanthropy Tournaments With Browser Smart TV Clocks And Printable QR Posters.',
  },
  {
    title: 'Bachelor Party & Private Event Poker Tournament Software',
    link: `${SITE}/club-commander/bachelor-party-and-private-event-poker`,
    guid: 'sp-bachelor-party-private-event-poker',
    description: 'Cast A Pro Smart TV Blind Clock, Calculate Starting Chip Stacks, And Split Payouts Automatically For Private Poker Events.',
  },
  {
    title: 'Club Commander Vs. Poker Timer Pro (Cloud Smart TV Clock & Roster Suite)',
    link: `${SITE}/club-commander/vs-poker-timer-pro`,
    guid: 'sp-vs-poker-timer-pro',
    description: 'Compare Browser Smart TV Blind Clocks, Cash-Game Payout Calculators, Mobile Waitlists, And Free Local Discovery.',
  },
  {
    title: 'Club Commander Vs. EasyPoker (Real Felt Home Games)',
    link: `${SITE}/club-commander/vs-easy-poker`,
    guid: 'sp-vs-easy-poker',
    description: 'Purpose-Built Software For Real-World In-Person Physical Chip Home Games, Smart TV Clocks, And Cash Ledgers.',
  },
  {
    title: 'Home Game Cash-Game Settlement & Buy-In Ledger Software',
    link: `${SITE}/club-commander/home-game-cash-settlement-and-ledger-software`,
    guid: 'sp-home-game-cash-settlement-ledger',
    description: 'Exact Integer-Cent Zero-Sum Verification And Minimum-Transfer Venmo/Zelle Settlements For Home Cash Games.',
  },
  {
    title: 'Weekly Home Poker League Points Formula & Standings',
    link: `${SITE}/club-commander/weekly-home-poker-league-points-and-standings`,
    guid: 'sp-weekly-home-poker-league-standings',
    description: 'Run Weekly Or Monthly Home Poker Leagues With Attendance Points, Season Leaderboards, And Smart TV Displays.',
  },
  {
    title: 'Printable Home Game Poker Rules & Variants (Bomb Pots, 7-2, Stand-Up)',
    link: `${SITE}/club-commander/home-game-poker-rules-and-variants`,
    guid: 'sp-home-game-poker-rules-variants',
    description: 'Official Home Game Floor Rules Plus Complete Guides For Double-Board Bomb Pots, The 7-2 Game, Stand-Up Game, And Dealer Choice.',
  },
  {
    title: '2027 State Of Home Poker Games Open-Data Benchmark Report',
    link: `${SITE}/club-commander/2027-home-game-benchmark`,
    guid: 'sp-2027-home-game-benchmark',
    description: 'Open-Data Benchmark Covering Optimal Blind Pacing, 300 Vs. 500 Chip Set Allocations, Big Blind Ante Adoption, And Buy-In Tiers.',
  },
  {
    title: 'Club Commander Vs. Chips Of Fury (Live Felt Home Games)',
    link: `${SITE}/club-commander/vs-chips-of-fury`,
    guid: 'sp-vs-chips-of-fury',
    description: 'Compare Purpose-Built Live In-Person Felt Home Game Software, Smart TV Clocks, And Cash Payout Calculators Against Virtual Table Apps.',
  },
  {
    title: 'Club Commander Vs. Poker Ledger (Cash & League Suite)',
    link: `${SITE}/club-commander/vs-poker-ledger`,
    guid: 'sp-vs-poker-ledger',
    description: 'Compare All-In-One Live Home Game Software With Free Cash Payout Calculators, Smart TV Clocks, And Local Discovery.',
  },
  {
    title: 'Nonprofit & Community Poker Fundraiser Software',
    link: `${SITE}/club-commander/nonprofit-and-community-poker-fundraisers`,
    guid: 'sp-nonprofit-community-poker-fundraisers',
    description: 'Run Multi-Table Community And Nonprofit Poker Fundraisers With Browser Smart TV Clocks, QR Posters, And Automated Waitlists.',
  },
  {
    title: 'Home Game Bounty, PKO & Re-Entry Tournament Guide',
    link: `${SITE}/club-commander/home-game-bounty-and-reentry-tournaments`,
    guid: 'sp-home-game-bounty-reentry-tournaments',
    description: 'Structure Exciting Knockout, Mystery Bounty, And Re-Entry Home Poker Tournaments With Exact Prize Pool And Bounty Splits.',
  },
];

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildHomeGamesRssXml() {
  const pubDate = new Date().toUTCString();
  const itemsXml = FEED_ITEMS.map((item) => [
    '    <item>',
    `      <title>${escapeXml(item.title)}</title>`,
    `      <link>${escapeXml(item.link)}</link>`,
    `      <guid isPermaLink="false">${escapeXml(item.guid)}</guid>`,
    `      <description>${escapeXml(item.description)}</description>`,
    `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
    '    </item>',
  ].join('\n')).join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>Smarter.Poker Home Games &amp; Club Commander Feed</title>',
    `    <link>${SITE}/hub/home-games</link>`,
    `    <atom:link href="${SITE}/api/feeds/home-games.xml" rel="self" type="application/rss+xml" />`,
    '    <description>Verified Home Poker Game Directories, Free Host Tools, Printable Templates, Partner Badges, And Club Commander Home Game Software.</description>',
    '    <language>en-us</language>',
    `    <lastBuildDate>${escapeXml(pubDate)}</lastBuildDate>`,
    itemsXml,
    '  </channel>',
    '</rss>',
  ].join('\n');
}

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).end('Method Not Allowed');
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400');
  if (req.method === 'HEAD') {
    return res.status(200).end();
  }
  return res.status(200).send(buildHomeGamesRssXml());
}
