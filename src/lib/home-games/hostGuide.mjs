// The public Home Games host guide (/hub/home-games/host-guide), 2026-12-18.
// Plain answers to the questions hosts ask before their first game, kept in
// one place so the page, its FAQ structured data and the test read the same
// words. Nothing here is legal advice; the law section says so.
export const HOST_GUIDE_PATH = '/hub/home-games/host-guide';
export const HOST_GUIDE_TITLE = 'Home Game Host Guide';
export const HOST_GUIDE_DESCRIPTION = 'How to host a home poker game on Smarter.Poker: setting up your group, seats and alerts, house rules, the no-rake rule, Verified Host and game-night safety.';

export const HOST_GUIDE_SECTIONS = Object.freeze([
  { id: 'start', heading: 'Start Your Group', points: [
    'Create your group, choose your usual game and stakes, and accept the Home Game Host Terms.',
    'Keep it private and invite players with a link, or list it in Poker Near Me so nearby players can ask to join.',
    'Public listings need a verified phone number. Players then see a Verified Host badge. Your number is never shown.',
  ] },
  { id: 'seats', heading: 'Seats, Replies And The Waiting List', points: [
    'Schedule a game and players reply Coming, Maybe or Not Coming, then lock up a numbered seat.',
    'When the table is full, new players join the waiting list and are offered a seat in order when one opens.',
    'On game night you mark players here, move seats and open a second table from the game desk. It keeps working without a signal and sends your changes when you reconnect.',
  ] },
  { id: 'alerts', heading: 'Alerts', points: [
    'Players get push alerts for confirmations, seat offers, changes and cancellations.',
    'A player with no working device gets an email for urgent changes only, such as a cancellation.',
    'Each player gets at most six non-urgent alerts a day across all their groups, so they keep alerts on.',
  ] },
  { id: 'rules', heading: 'House Rules', points: [
    'Write your house rules once. They are pinned on your schedule and shown when a player reserves a seat.',
    'Cover buy-ins, rebuys, start time, late arrivals, guests and conduct. Clear rules prevent most disputes.',
  ] },
  { id: 'money', heading: 'The No-Rake Rule', points: [
    'You may not take a rake, house cut, seat fee, time charge or any other payment for hosting.',
    'Every chip in play belongs to the players. Smarter.Poker never holds, collects or settles money for home games.',
    'Listings that offer a rake or fee are refused automatically.',
  ] },
  { id: 'law', heading: 'Follow Local Law', points: [
    'Home game laws differ by state and city. You are responsible for knowing the law where you host.',
    'Every player must be at least 21, or the legal age for poker where you play, whichever is higher.',
    'This guide is general information, not legal advice.',
  ] },
  { id: 'safety', heading: 'Game-Night Safety', points: [
    'The exact address is shown only to players you approve, and you can see who has opened it.',
    'Players can share the game time and general area with someone they trust, and can report a problem during the night straight to our safety team.',
    'If someone looks underage, flag them from your member list. They cannot join other games until our team reviews it.',
    'In an emergency, call 911 first.',
  ] },
  { id: 'after', heading: 'After The Game', points: [
    'Publish a recap, rate your players and let them rate the night. Only hosts see the totals.',
    'If you step away, transfer the group to a co-host so your regular game keeps running.',
    'Export your roster at any time. Players can download their own Home Games data.',
  ] },
]);

export const HOST_GUIDE_FAQ = Object.freeze([
  ['Can I charge players to host?', 'No. Hosts may not take a rake, house cut, seat fee or any other payment for hosting.'],
  ['Do players see my address?', 'Only players you approve see the exact address, and you can see who has opened it.'],
  ['Why do I need to verify my phone?', 'A verified phone is required to list a game publicly. Players see a Verified Host badge; your number is never shown.'],
  ['What if I lose signal during the game?', 'The game desk keeps working from your phone and sends your changes when you reconnect.'],
]);
