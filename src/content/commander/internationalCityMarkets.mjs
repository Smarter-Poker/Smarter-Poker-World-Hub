/**
 * Club Commander - Top 8 International Poker Metro B2B Markets
 * Dedicated hyper-local B2B landing data for /club-commander/global/[city].
 * House style: Title Case, zero em/en dashes, <= 44c unique titles.
 */

export const COMMANDER_INTL_CITY_MARKETS = [
  {
    slug: 'toronto',
    city: 'Toronto',
    country: 'Canada',
    countryCode: 'CA',
    title: 'Toronto Poker Room Software',
    heading: 'Toronto & Ontario Poker Room Management Software',
    description:
      'Cloud Poker Room Waitlists, Synced Tournament Clocks, And Smart TV Displays Built For Toronto, GTA, And Ontario Cardrooms And Casino Floors.',
    highlights: [
      'Zero Cross-Border Hardware Shipping With 100% Cloud Browser Deployment.',
      'Manage High-Turnover Greater Toronto Area Cash Waitlists And Weekend Deepstacks.',
      'Sync Lobby Smart TVs And Floor Tablets Instantly With Zero Proprietary Boxes.',
      'Free Zero-Cookie Live Schedule And Waitlist Embeds For Your Ontario Website.',
    ],
  },
  {
    slug: 'montreal',
    city: 'Montreal',
    country: 'Canada',
    countryCode: 'CA',
    title: 'Montreal Poker Room Software',
    heading: 'Montreal & Quebec Poker Room Management Software',
    description:
      'Cloud Waitlists, Multi-Flight Festival Clocks, And Smart TV Floor Displays Built For Montreal And Quebec Poker Rooms And Major Canadian Series.',
    highlights: [
      'Built For High-Volume Montreal Cash Floors And International Festival Schedules.',
      'Instant Tablet Brush Controls, Automated Seat Alerts, And High-Hand Boards.',
      'Eliminate On-Premise Server Maintenance With Browser-Native Cloud Sync.',
      'Printable Blind Structures, Payout Sheets, And Operator Floor Checklists Included.',
    ],
  },
  {
    slug: 'calgary',
    city: 'Calgary',
    country: 'Canada',
    countryCode: 'CA',
    title: 'Calgary Poker Room Software',
    heading: 'Calgary & Alberta Casino Poker Room Software',
    description:
      'Cloud Poker Room Waitlists, Tournament Director Clocks, And Smart TV Floor Boards Built For Calgary, Edmonton, And Alberta Casino Rooms.',
    highlights: [
      'Handle Peak Alberta Charity Casino Schedules And Multi-Table Cash Waitlists.',
      'Sync Tournament Clocks Across Standard Smart TVs Without Proprietary Boxes.',
      'Deploy On Existing Floor Tablets In Under 30 Minutes With Zero Server CapEx.',
      'Free Embeddable Live Schedule Widgets For Alberta Poker Room Websites.',
    ],
  },
  {
    slug: 'vancouver',
    city: 'Vancouver',
    country: 'Canada',
    countryCode: 'CA',
    title: 'Vancouver Poker Room Software',
    heading: 'Vancouver & British Columbia Poker Room Software',
    description:
      'Modern Cloud Waitlist, High-Hand, And Tournament Clock Software Built For Vancouver, Lower Mainland, And British Columbia Casino Poker Floors.',
    highlights: [
      'Real-Time Cash Game Waitlists, Must-Move Feeds, And Tablet Floor Brush Controls.',
      'Automated High-Hand Timers And Multi-Screen Smart TV Lobby Displays.',
      'Zero Legacy Server Hardware Contracts With 100% Cloud Browser Architecture.',
      'Free Zero-Cookie Schedule Embeds For British Columbia Cardroom Websites.',
    ],
  },
  {
    slug: 'london',
    city: 'London',
    country: 'United Kingdom',
    countryCode: 'UK',
    title: 'London Poker Room Software',
    heading: 'London & UK Casino Poker Room Management Software',
    description:
      'Cloud Waitlists, Synced Festival Tournament Clocks, And Smart TV Displays Built For London West End And United Kingdom Casino Poker Rooms.',
    highlights: [
      'Engineered For 24/7 London Cash Action And Major UK Multi-Day Festivals.',
      'Run Synced Browser Clocks And Lobby Waitlist Boards On Existing Smart TVs.',
      'Zero Proprietary Display Boxes Or On-Premise Server Racks Required.',
      'Instant Setup For Floor Supervisors, Brush Staff, And Tournament Directors.',
    ],
  },
  {
    slug: 'manchester',
    city: 'Manchester',
    country: 'United Kingdom',
    countryCode: 'UK',
    title: 'Manchester Poker Room Software',
    heading: 'Manchester & Northern UK Poker Room Operations Software',
    description:
      'Cloud Poker Room Waitlist, Tournament Clock, And Smart TV Floor Display Software For Manchester And Northern England Cardrooms And Casinos.',
    highlights: [
      'Streamline Nightly Guaranteed Tournaments, Late Registration, And Cash Waitlists.',
      'Publish Live Schedules And Printable Payout Sheets Directly From Any Browser.',
      'Zero Proprietary Hardware CapEx Across Any Number Of Floor Smart TVs.',
      'Free Zero-Cookie Website Embeds Keep Local Players Updated Automatically.',
    ],
  },
  {
    slug: 'dublin',
    city: 'Dublin',
    country: 'Ireland',
    countryCode: 'IE',
    title: 'Dublin Poker Room Software',
    heading: 'Dublin & Ireland Poker Club Management Software',
    description:
      'Cloud Waitlists, Member Check-In, Festival Clocks, And Smart TV Floor Displays Built For Dublin Card Clubs And Irish Poker Festivals.',
    highlights: [
      'Purpose-Built For Irish Card Clubs And High-Attendance Dublin Festival Stops.',
      'Launch Live Cash Waitlists And Synced Clocks On Standard Tablets In Minutes.',
      'Printable Blind Structures, Dealer Rotation Logs, And Operator Checklists Included.',
      'Free Embeddable Live Schedule Widgets For Irish Poker Club Websites.',
    ],
  },
  {
    slug: 'sydney',
    city: 'Sydney',
    country: 'Australia',
    countryCode: 'AU',
    title: 'Sydney Poker Room Software',
    heading: 'Sydney & Australia Poker League & Room Software',
    description:
      'Cloud Waitlists, Pub League Clocks, And Casino Poker Room Software Built For Sydney, Melbourne, Brisbane, And Australian Poker Operators.',
    highlights: [
      'Scale From Weekly Australian Pub Poker Leagues To Multi-Table Casino Floors.',
      'Zero Proprietary Hardware Required With Instant Tablet And Smart TV Browser Sync.',
      'Automated Payout Tables, Blind Clocks, And High-Hand Leaderboard Boards.',
      'Free Zero-Cookie Website Schedule Embeds For Australian Poker Venues.',
    ],
  },
];

export function findCommanderIntlCityMarket(slug) {
  const key = String(slug || '').trim().toLowerCase();
  return COMMANDER_INTL_CITY_MARKETS.find((c) => c.slug === key) || null;
}
