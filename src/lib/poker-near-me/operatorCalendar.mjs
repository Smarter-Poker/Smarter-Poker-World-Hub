// A calendar for multiple hosts is a link only. Its other towns must never
// become this room's tournament rows, markers, or notification candidates.
const calendars = new Map([
  [2274, ['shuffle214.com', 'https://www.shuffle214.com/calendar', 'Shuffle 214 Calendar']],
  [2803, ['windycity.poker', 'https://windycity.poker/calendar', 'All Windy City Hosts']],
  [2804, ['rcgpoker.com', 'https://rcgpoker.com/', 'All RCG Hosts']],
  [2806, ['sharktankpokerclub.com', 'https://sharktank.cardopz.com/', 'Shark Tank Live Schedule']],
  [2809, ['riverroompoker.net', 'https://riverroompoker.net/#tournaments', 'River Room Tournaments']],
  [2811, ['queensclubinc.org', 'https://www.queensclubinc.org/chapter/raleigh', 'Raleigh Chapter Events']],
  [2812, ['kontenderspoker.com', 'https://kontenderspoker.com/upcoming-events/?region_id=154', 'All Regional Hosts']],
  [2826, ['lionspoker.org', 'https://lionspoker.org/tournament-details/', 'Qualifier Times and Discounts']],
  [2930, ['rustlersclub.cardopz.com', 'https://rustlersclub.cardopz.com/', 'Rustlers Live Schedule']],
  [2945, ['thespeakeasycardroom.com', 'https://thespeakeasycardroom.com/schedule/', 'Speakeasy Calendar']],
  [3479, ['chicagocharitablegames.com', 'https://www.chicagocharitablegames.com/events/', 'All CCG Hosts']],
  [3480, ['rcgpoker.com', 'https://rcgpoker.com/', 'All RCG Hosts']],
]);

export function operatorCalendar(venue) {
  const entry = calendars.get(Number(venue?.id));
  if (!entry || venue.is_suppressed || venue.is_sandbox || venue.is_active === false) return null;
  const [host, href, label] = entry;
  try {
    const site = new URL(venue.website);
    if (!['http:', 'https:'].includes(site.protocol) || site.hostname.replace(/^www\./, '') !== host) return null;
    return { href, label };
  } catch {
    return null;
  }
}
