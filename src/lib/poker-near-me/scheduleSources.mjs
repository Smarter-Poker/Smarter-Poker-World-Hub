// These links are for confirming a schedule, never for asserting a game is
// running. Organizer and regional calendars may contain other host addresses.
const sources = new Map([
  [2810, ['op-social-club-outlaw-poker','https://pokersoup.com/league/show/980','View League Profile']],
  [2811, ['queens-club-inc','https://www.queensclubinc.org/all-in-tournament','View All In Tournament']],
  [2812, ['kontenders-poker-league','https://kontenderspoker.com/upcoming-events/?region_id=154','View Regional Calendar']],
  [2825, ['high-stax-poker','https://www.highstaxpoker.net/events/nc','View North Carolina Events']],
  [2827, ['monroe-boat-club-mbc-a-charity-poker','https://monroeboatclub.org/MBC-A-Charity-Poker','Check Charity Dates']],
  [2829, ['evlos-charity-poker','https://www.evloscharitypoker.com/','View Event Announcement']],
  [2803, ['windy-city-poker-championship','https://windycity.poker/calendar','View Organizer Calendar']],
  [3479, ['ccg-poker-bridgeview','https://www.chicagocharitablegames.com/events/','View Organizer Calendar']],
  [3480, ['chicagoland-charity-poker-schaumburg','https://rcgpoker.com/','Check Host Dates']],
  [2930, ['rustlers-poker-club-san-antonio','https://rustlersclub.cardopz.com/','Check Room Schedule']],
  [2945, ['the-speakeasy-card-room-gordon','https://thespeakeasycardroom.com/schedule/','View Room Schedule']],
  [2939, ['the-office-card-house-san-antonio','https://pokerattheoffice.com/san-antonio-poker-room-cash-games/','View Room Games']],
  [2928, ['prymetyme-poker-house-canton','https://pokerlog.app/poker-rooms/texas/prymetyme-poker-house-poker-room','Check Room Listing']],
  [2908, ['broadway-social-club-richmond']],
  [2932, ['sportsbook-bishop-arts-dallas']],
  [2934, ['pa-texas-double-deuce-social-club']],
  [2948, ['the-white-rabbit-san-antonio']],
]);

export function scheduleSource(venue) {
  const source = sources.get(Number(venue?.id));
  if (!source || source[0] !== venue.slug || venue.commander_enabled || venue.is_suppressed || venue.is_sandbox) return null;
  return {
    url: source[1] || 'https://www.pokeratlas.com/poker-tournaments/texas/upcoming/',
    label: source[2] || 'View Texas Calendar',
  };
}
