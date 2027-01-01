/**
 * Rooms that publish the same nights every week and never a date. A dated tournament is never
 * made up from a weekday (pnm_club_calendars.py), so these are shown as what the room says it
 * usually runs, with where and when we read it. Sixty days after the reading they are gone:
 * a schedule nobody has looked at since is not worth a drive.
 */
const KEEP_DAYS = 60;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const USUAL_NIGHTS = {
  2933: { room: 'Sun City Card Club', host: 'suncitycardclubs.com', read: '2027-01-01', nights: [
    ['Monday', '7:00 PM', '$1K GTD Freeroll'], ['Tuesday', '7:00 PM', 'Round Of Each Freeroll'], ['Wednesday', '7:00 PM', '$1K GTD Freeroll'],
    ['Thursday', '7:00 PM', '$1K GTD Freeroll'], ['Saturday', '5:00 PM', 'Super Saturday $1K GTD Freeroll'], ['Sunday', '5:00 PM', 'Gear Up Sundayz Freeroll']] },
  3477: { room: 'Spades Social', host: 'spadessocial.com', read: '2027-01-01', nights: [
    ['Monday', '6:00 PM', '$70 Deep Stack Hold\u2019em'], ['Wednesday', '6:00 PM', '$80 Double Life Freezeout'], ['Thursday', '6:00 PM', '$2,000 GTD Freeroll'],
    ['Friday', '5:00 PM', '$1,500 GTD Bounty Freeroll'], ['Saturday', '5:00 PM', '$3,000 GTD Freeroll'], ['Sunday', '6:00 PM', '$1,000 GTD Freeroll']] },
  3723: { room: 'Golden Eagle Casino', host: 'goldeneaglecasino.com', read: '2027-01-01', nights: [['Saturday', '3:00 PM', '$100 Poker Tournament']] },
  3736: { room: 'Motor Head Reds Poker Club', host: 'motorheadreds.com', read: '2027-01-01', nights: [['Monday', '6:00 PM', '$100 Freeze Out'], ['Wednesday', '6:00 PM', 'Sit And Go Night']] },
};

/** What a room usually runs, or null: none known, or read too long ago to trust. */
export function usualNights(venueId, now = Date.now()) {
  const known = USUAL_NIGHTS[String(venueId)];
  if (!known || now - Date.parse(`${known.read}T12:00:00Z`) > KEEP_DAYS * 86400000) return null;
  return { host: known.host, read: known.read, nights: known.nights.map(([day, start, name]) => ({ day, start, name })).sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day)) };
}
