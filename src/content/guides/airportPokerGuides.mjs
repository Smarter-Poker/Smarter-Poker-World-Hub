/**
 * Top 12 U.S. Airport Poker Travel Guides (/poker-rooms/near-airport/[code])
 * House style: Title Case, zero em/en dashes, <= 44c unique titles.
 */

export const AIRPORT_POKER_GUIDES = [
  {
    code: 'las',
    iata: 'LAS',
    airportName: 'Harry Reid International Airport',
    city: 'Las Vegas',
    stateCode: 'NV',
    stateSlug: 'nevada',
    commanderCitySlug: 'las-vegas',
    tournamentsHref: '/daily-tournaments/nevada',
    title: 'Poker Rooms Near LAS Airport',
    heading: 'Closest Poker Rooms To Las Vegas Airport (LAS)',
    description:
      'Find The Closest 24-Hour Las Vegas Strip And Locals Poker Rooms Within 10 To 15 Minutes Of Harry Reid International Airport (LAS), With Live Daily Tournaments.',
    nearestRooms: [
      { name: 'MGM Grand Poker Room', drive: '8 Min Drive', stakes: '$1/$2 NLH & $2/$5 NLH' },
      { name: 'ARIA Poker Room', drive: '10 Min Drive', stakes: '$1/$3 To High Stakes NLH & PLO' },
      { name: 'Bellagio Poker Room', drive: '11 Min Drive', stakes: '$1/$3, $2/$5 & Mixed Games' },
      { name: 'Wynn Poker Room', drive: '14 Min Drive', stakes: '$1/$3, $2/$5, $5/$10 & Daily MTTs' },
    ],
  },
  {
    code: 'lax',
    iata: 'LAX',
    airportName: 'Los Angeles International Airport',
    city: 'Los Angeles',
    stateCode: 'CA',
    stateSlug: 'california',
    commanderCitySlug: 'los-angeles',
    tournamentsHref: '/daily-tournaments/california',
    title: 'Poker Rooms Near LAX Airport',
    heading: 'Closest Poker Cardrooms To Los Angeles Airport (LAX)',
    description:
      'Discover The Nearest 24-Hour Los Angeles Cardrooms Minutes From LAX Airport, Including Hollywood Park, Hustler Casino, Larry Flynt Lucky Lady, And Commerce.',
    nearestRooms: [
      { name: 'Hollywood Park Casino', drive: '12 Min Drive', stakes: '$1/$2, $2/$5 NLH & Limit' },
      { name: 'Larry Flynt Lucky Lady Casino', drive: '14 Min Drive', stakes: '$1/$2, $2/$5 NLH & PLO' },
      { name: 'Hustler Casino', drive: '16 Min Drive', stakes: '$1/$3, $2/$5 & High Stakes' },
      { name: 'Commerce Casino', drive: '28 Min Drive', stakes: 'Full Spread NLH, Limit & Mixed' },
    ],
  },
  {
    code: 'dfw',
    iata: 'DFW',
    airportName: 'Dallas/Fort Worth International Airport',
    city: 'Dallas',
    stateCode: 'TX',
    stateSlug: 'texas',
    commanderCitySlug: 'dallas',
    tournamentsHref: '/daily-tournaments/texas',
    title: 'Poker Rooms Near DFW Airport',
    heading: 'Closest Texas Poker Clubs To DFW Airport',
    description:
      'Find The Closest Dallas-Fort Worth Social Poker Clubs And Hourly Seat-Fee Card Houses Minutes From DFW International Airport.',
    nearestRooms: [
      { name: 'Texas Card House Dallas', drive: '18 Min Drive', stakes: '$1/$2, $2/$5 NLH & PLO' },
      { name: 'Poker House Dallas', drive: '19 Min Drive', stakes: '$1/$2, $2/$5 NLH & Daily MTTs' },
      { name: 'Shuffle 214 Poker Club', drive: '21 Min Drive', stakes: '$1/$2, $2/$5 NLH & Tournaments' },
      { name: 'Champions Club Fort Worth Corridor', drive: '26 Min Drive', stakes: 'Cash Games & Nightly MTTs' },
    ],
  },
  {
    code: 'aus',
    iata: 'AUS',
    airportName: 'Austin-Bergstrom International Airport',
    city: 'Austin',
    stateCode: 'TX',
    stateSlug: 'texas',
    commanderCitySlug: 'austin',
    tournamentsHref: '/daily-tournaments/texas',
    title: 'Poker Rooms Near AUS Airport',
    heading: 'Closest Poker Clubs To Austin Airport (AUS)',
    description:
      'Play Live No-Rake Social Poker Minutes From Austin-Bergstrom International Airport (AUS) At Top Austin And Round Rock Card Houses.',
    nearestRooms: [
      { name: 'Texas Card House Austin', drive: '22 Min Drive', stakes: '$1/$2, $2/$5 NLH & PLO' },
      { name: 'The Lodge Card Club (Round Rock)', drive: '28 Min Drive', stakes: '$1/$2 To High Stakes & Major Series' },
      { name: 'Shuffle 512', drive: '16 Min Drive', stakes: '$1/$2 NLH & Nightly Tournaments' },
    ],
  },
  {
    code: 'iah',
    iata: 'IAH',
    airportName: 'George Bush Intercontinental Airport',
    city: 'Houston',
    stateCode: 'TX',
    stateSlug: 'texas',
    commanderCitySlug: 'houston',
    tournamentsHref: '/daily-tournaments/texas',
    title: 'Poker Rooms Near IAH Airport',
    heading: 'Closest Houston Poker Clubs To IAH Airport',
    description:
      'Locate The Nearest Houston Social Poker Clubs And Hourly Seat-Fee Card Houses Within 20 To 30 Minutes Of George Bush Intercontinental Airport (IAH).',
    nearestRooms: [
      { name: 'Texas Card House Houston', drive: '20 Min Drive', stakes: '$1/$3, $2/$5 NLH & PLO' },
      { name: 'Champions Club Texas', drive: '26 Min Drive', stakes: '$1/$3, $2/$5 & Deepstack Series' },
      { name: 'Legends Poker Room', drive: '30 Min Drive', stakes: '$1/$3 NLH, PLO & Daily MTTs' },
    ],
  },
  {
    code: 'mia',
    iata: 'MIA',
    airportName: 'Miami International Airport',
    city: 'Miami',
    stateCode: 'FL',
    stateSlug: 'florida',
    commanderCitySlug: 'miami',
    tournamentsHref: '/daily-tournaments/florida',
    title: 'Poker Rooms Near MIA Airport',
    heading: 'Closest Poker Rooms To Miami Airport (MIA)',
    description:
      'Find The Closest South Florida Poker Rooms Minutes From Miami International Airport (MIA), Including Magic City, Casino Miami, And Seminole Hard Rock Hollywood.',
    nearestRooms: [
      { name: 'Magic City Casino Poker Room', drive: '7 Min Drive', stakes: '$1/$2, $2/$5 NLH & High Hands' },
      { name: 'Casino Miami Jai-Alai', drive: '9 Min Drive', stakes: '$1/$2, $2/$5 NLH & Daily MTTs' },
      { name: 'Hialeah Park Poker Room', drive: '14 Min Drive', stakes: '$1/$2, $2/$5 NLH & PLO' },
      { name: 'Seminole Hard Rock Hollywood', drive: '26 Min Drive', stakes: 'Full Spread & Major WPT/SHRPO' },
    ],
  },
  {
    code: 'fll',
    iata: 'FLL',
    airportName: 'Fort Lauderdale-Hollywood International Airport',
    city: 'Fort Lauderdale',
    stateCode: 'FL',
    stateSlug: 'florida',
    commanderCitySlug: 'miami',
    tournamentsHref: '/daily-tournaments/florida',
    title: 'Poker Rooms Near FLL Airport',
    heading: 'Closest Poker Rooms To Fort Lauderdale Airport (FLL)',
    description:
      'Jump Straight Into Live South Florida Cash Games And Tournaments Within 10 To 15 Minutes Of Fort Lauderdale-Hollywood International Airport (FLL).',
    nearestRooms: [
      { name: 'Dania Beach Poker Room', drive: '8 Min Drive', stakes: '$1/$2, $2/$5 NLH & Promotions' },
      { name: 'Seminole Hard Rock Hollywood', drive: '12 Min Drive', stakes: '$1/$2 To High Stakes & Daily MTTs' },
      { name: 'Harrah Pompano Beach', drive: '22 Min Drive', stakes: '$1/$2, $2/$5 NLH & PLO' },
    ],
  },
  {
    code: 'tpa',
    iata: 'TPA',
    airportName: 'Tampa International Airport',
    city: 'Tampa',
    stateCode: 'FL',
    stateSlug: 'florida',
    commanderCitySlug: 'tampa',
    tournamentsHref: '/daily-tournaments/florida',
    title: 'Poker Rooms Near TPA Airport',
    heading: 'Closest Poker Rooms To Tampa Airport (TPA)',
    description:
      'Play Live Cash Games And Daily Guaranteed Tournaments Minutes From Tampa International Airport (TPA) At Seminole Hard Rock Tampa And Derby Lane.',
    nearestRooms: [
      { name: 'Seminole Hard Rock Tampa', drive: '16 Min Drive', stakes: '$1/$2, $2/$5, $5/$10 & Daily MTTs' },
      { name: 'Derby Lane Poker Room', drive: '17 Min Drive', stakes: '$1/$2, $2/$5 NLH & High Hands' },
      { name: 'Tampa Bay Downs Silks Poker', drive: '20 Min Drive', stakes: '$1/$2, $2/$5 NLH & Tournaments' },
    ],
  },
  {
    code: 'phx',
    iata: 'PHX',
    airportName: 'Phoenix Sky Harbor International Airport',
    city: 'Phoenix',
    stateCode: 'AZ',
    stateSlug: 'arizona',
    commanderCitySlug: 'phoenix',
    tournamentsHref: '/daily-tournaments/arizona',
    title: 'Poker Rooms Near PHX Airport',
    heading: 'Closest Poker Rooms To Phoenix Airport (PHX)',
    description:
      'Find The Nearest Arizona Casino Poker Rooms Minutes From Phoenix Sky Harbor Airport (PHX), Including Talking Stick Resort And Lone Butte.',
    nearestRooms: [
      { name: 'Talking Stick Resort Arena Poker', drive: '18 Min Drive', stakes: '$2/$3, $3/$5 NLH, PLO & Daily MTTs' },
      { name: 'Gila River Lone Butte', drive: '18 Min Drive', stakes: '$1/$2, $2/$3 NLH & Promotions' },
      { name: 'Desert Diamond West Valley', drive: '26 Min Drive', stakes: '$1/$3, $2/$5 NLH & Tournaments' },
    ],
  },
  {
    code: 'ord',
    iata: 'ORD',
    airportName: 'Chicago O Hare International Airport',
    city: 'Chicago',
    stateCode: 'IL',
    stateSlug: 'illinois',
    commanderCitySlug: 'chicago',
    tournamentsHref: '/daily-tournaments/illinois',
    title: 'Poker Rooms Near ORD Airport',
    heading: 'Closest Poker Rooms To Chicago O Hare Airport (ORD)',
    description:
      'Discover Chicagoland Casino Poker Rooms And Licensed Illinois Charity Poker Events Within Easy Reach Of Chicago O Hare International Airport (ORD).',
    nearestRooms: [
      { name: 'Rivers Casino Des Plaines', drive: '9 Min Drive', stakes: '$1/$3, $2/$5 NLH & PLO' },
      { name: 'Grand Victoria Casino Elgin', drive: '32 Min Drive', stakes: '$1/$3, $2/$5 NLH & WSOPC Stops' },
      { name: 'Chicagoland Charity Poker Events', drive: '20 Min Drive', stakes: 'Nightly Cash & Deepstack MTTs' },
    ],
  },
  {
    code: 'dtw',
    iata: 'DTW',
    airportName: 'Detroit Metropolitan Airport',
    city: 'Detroit',
    stateCode: 'MI',
    stateSlug: 'michigan',
    commanderCitySlug: 'detroit',
    tournamentsHref: '/daily-tournaments/michigan',
    title: 'Poker Rooms Near DTW Airport',
    heading: 'Closest Poker Rooms To Detroit Airport (DTW)',
    description:
      'Play Live Cash Games And Michigan Charity Poker Minutes From Detroit Metropolitan Airport (DTW) At MGM Grand Detroit, MotorCity, And Local Charity Rooms.',
    nearestRooms: [
      { name: 'MGM Grand Detroit Poker Room', drive: '21 Min Drive', stakes: '$1/$2, $2/$5 NLH & PLO' },
      { name: 'MotorCity Casino Poker Room', drive: '22 Min Drive', stakes: '$1/$2, $2/$5 NLH & High Hands' },
      { name: 'Metro Detroit Charity Poker Rooms', drive: '18 Min Drive', stakes: 'Low-Stakes Cash & Daily MTTs' },
    ],
  },
  {
    code: 'phl',
    iata: 'PHL',
    airportName: 'Philadelphia International Airport',
    city: 'Philadelphia',
    stateCode: 'PA',
    stateSlug: 'pennsylvania',
    commanderCitySlug: 'philadelphia',
    tournamentsHref: '/daily-tournaments/pennsylvania',
    title: 'Poker Rooms Near PHL Airport',
    heading: 'Closest Poker Rooms To Philadelphia Airport (PHL)',
    description:
      'Find The Closest Pennsylvania Casino Poker Rooms Minutes From Philadelphia International Airport (PHL), Including Live! Casino Philadelphia, Rivers, And Parx.',
    nearestRooms: [
      { name: 'Live! Casino Hotel Philadelphia', drive: '11 Min Drive', stakes: '$1/$3, $2/$5 NLH & Daily MTTs' },
      { name: 'Rivers Casino Philadelphia', drive: '18 Min Drive', stakes: '$1/$3, $2/$5 NLH & PLO' },
      { name: 'Parx Casino Poker Room', drive: '34 Min Drive', stakes: '$1/$3 To High Stakes & Big Stax' },
    ],
  },
];

export function findAirportPokerGuide(code) {
  const key = String(code || '').trim().toLowerCase();
  return AIRPORT_POKER_GUIDES.find((a) => a.code === key) || null;
}
