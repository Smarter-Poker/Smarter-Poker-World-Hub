// Public poker calendars their own organizers publish, each opened and read on
// the date below. Staff register one from the discovery screen; it then goes
// through the same source checks, preview and listing review as any other.
// Being public is not written permission, and the record says so.
const CHECKED = '2026-12-30';
const permission = notes => `Public Organizer Calendar Read ${CHECKED}. The Robots File Allows This Address. ${notes} No Written Permission On File.`;

export const STARTER_SOURCES = Object.freeze([
  {
    organizer: 'Village Of Morton Grove', url: 'https://mortongroveil.org/calendar-events/category/senior/list/?ical=1',
    city: 'Morton Grove', state: 'IL', timezone: 'America/Chicago',
    evidence: 'Senior Poker Club, Thursdays 1:30 PM And Fridays 11:30 AM. Eligibility Is Not Stated.',
    permission: permission('No Website Terms Seen; Only SMS Terms Are Linked. The Robots File Asks For 10 Seconds Between Requests.'),
  },
  {
    organizer: 'Brainerd Lakes Area Poker League', url: 'https://blapoker.com/events/list/?ical=1',
    city: 'Brainerd', state: 'MN', timezone: 'America/Chicago',
    evidence: 'Free Hold’em Nights At Brainerd Bars. Ironton And Pillager Nights Are Skipped.',
    permission: permission('No Terms Link Seen On The Home Page.'),
  },
  {
    organizer: 'All In Poker League', url: 'https://www.allinleaguepoker.com/events/list/?ical=1',
    city: 'Woodstock', state: 'GA', timezone: 'America/New_York',
    evidence: 'Free League Nights At Woodstock Bars. Kennesaw Nights Are Skipped. The Feed Shows Only The Next Night, So A Listing Returns To Review Each Week.',
    permission: permission('The Rules Page Has No Limit On Copying Or Automated Access.'),
  },
  {
    organizer: 'Kirby’s Beer Store', url: 'https://kirbysbeerstore.com/events.ics', venue: "Kirby's Beer Store",
    city: 'Wichita', state: 'KS', timezone: 'America/Chicago',
    evidence: 'Free Hold’em Every Other Wednesday 7:00 PM.',
    permission: permission('No Terms Link Seen On The Events Page.'),
  },
  {
    organizer: 'Clancy’s Irish Pub', url: 'https://clancysirishsportspub.com/events/list/?ical=1',
    city: 'Bradenton', state: 'FL', timezone: 'America/New_York',
    evidence: 'Hold’em Mondays 6:00 PM And Bar Poker Tuesdays 2:00 PM. Entry Cost Is Not Stated.',
    permission: permission('No Terms Link Seen On The Events Page. The Robots File Asks For 3 Seconds Between Requests.'),
  },
  {
    organizer: 'The Historic Lobo Theater', url: 'https://loboabq.com/events/category/poker-night/list/?ical=1', venue: 'The Historic Lobo Theater',
    city: 'Albuquerque', state: 'NM', timezone: 'America/Denver',
    evidence: 'Tuesday And Thursday Poker Nights 7:00 PM. Game And Entry Cost Are Not Stated.',
    permission: permission('No Terms Link Seen On The Event Page.'),
  },
].map(source => Object.freeze({ country: 'US', format: 'text', ...source })));

/** The venue of a calendar that belongs to one place and never writes it down. */
export const venueOf = url => STARTER_SOURCES.find(source => source.url === url)?.venue || null;

/**
 * Organizer addresses a person opened the proof page and read, by website. Used only
 * when the website's own pages give the reader none (a league that prints its address
 * on Facebook alone, or a role name the reader does not know). A directory's word is
 * not proof: Kirby's and Clancy's have only that, and All In Poker League prints none.
 */
export const STARTER_CONTACTS = Object.freeze({
  'mortongroveil.org': { email: 'seniorservices@mortongroveil.org', proof: 'https://mortongroveil.org/family-and-senior-services/', checked: '2027-01-01' },
  'blapoker.com': { email: 'brainerdlakesareapokerleague@yahoo.com', proof: 'https://www.facebook.com/BrainerdLakesAreaPokerLeague', checked: '2027-01-01' },
  'loboabq.com': { email: 'sales@loboabq.com', proof: 'https://loboabq.com/contact/', checked: '2027-01-01' },
});
