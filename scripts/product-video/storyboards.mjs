/**
 * The three product demo videos, scene by scene.
 *
 * `say` is the narration. It is drawn on the frame, written to the captions
 * file and printed in the page's transcript, so the three cannot disagree.
 * `steps` name the filmed pictures (capture.mjs) the scene shows, in order;
 * `pan` travels down a picture taller than the window, and `focus` frames part
 * of a picture (x, y, width, height on the filmed page) so its figures are readable.
 *
 * Every claim follows src/content/product/facts. A figure in `say` is what the
 * calculator printed when it was filmed; render.mjs refuses to draw the film
 * when the filmed page says something else (`proof`).
 */
import { titleCase } from '../../src/lib/learn/titleCase.js';

const scene = (headline, support, say, steps, extra = {}) => ({ headline, support, say: titleCase(say), steps, ...extra });

export const STORYBOARDS = Object.freeze({
  'plo5-plo6-odds-calculator': {
    sample: false,
    poster: 'flop-result',
    proof: ['Exact Equity · 741 Runouts', '82.7%', 'Exact Equity · 300 Runouts', '78.8%', '10,000 Runouts'],
    scenes: [
      scene('PLO5 And PLO6 Odds', 'Free Poker Odds Calculator', 'This is one of the only PLO5 PLO6 calculators on the planet.', ['open'], { seconds: 5 }),
      scene('Pick Your Game', "Hold'em, Omaha, Stud And Razz", "Pick Hold'em, four, five or six card Omaha, Stud or Razz. Here we choose PLO5.", ['open', 'menu', 'empty'], { seconds: 7 }),
      scene('Tap The Cards', 'No Card Can Be Used Twice', 'Tap an empty slot and choose the cards for each hand from the deck.', ['empty', 'picker', 'picking'], { seconds: 7 }),
      scene('Equity Before The Flop', 'Estimated From 10,000 Random Deals', 'Before the flop, the equity is an estimate from ten thousand random deals.', ['preflop'], { seconds: 6 }),
      scene('Exact After The Flop', 'Every Remaining Board Is Counted', 'Add the flop and the answer is exact. All 741 remaining boards are counted, and this hand is now 82.7 percent.', ['board-empty', 'flop', 'flop-result'], { seconds: 10 }),
      scene('PLO6, Up To Four Hands', 'Six Cards In Every Hand', 'Switch to PLO6 and compare up to four hands of six cards at once.', ['plo6-top', 'plo6-all'], { seconds: 8 }),
      scene('Free, No Account Needed', 'smarter.poker/tools/\npoker-odds-calculator', 'It is free, with no account needed. Study your hands before and after you play.', ['flop-result'], { seconds: 6, link: true }),
    ],
  },
  'poker-dealer-toke-tracker': {
    sample: true,
    poster: 'analytics',
    proof: ['$1,280.00'],
    scenes: [
      scene('Dealer Toke Tracker', 'For Poker Dealers', 'This is the Toke Tracker for poker dealers, shown here with sample data.', ['shift-top'], { focus: { 'shift-top': [9, 110, 442, 330] }, seconds: 6 }),
      scene('Your Shift On One Screen', 'Tokes, Downs, Hours, Expenses', 'Open an event for the room you are working and see your tokes, downs and hours on one screen.', ['shift'], { seconds: 8, pan: true }),
      scene('Start A Down', 'Game, Stakes And Table', 'Add a down with the game, the stakes and the table number.', ['add-down', 'add-down-filled'], { seconds: 6 }),
      scene('End It, Log The Tokes', 'Your Total Updates Right Away', 'When you rotate, end the down and enter your tokes. The total updates right away.', ['running', 'end-down', 'ended'], { focus: { running: [9, 545, 442, 400], ended: [9, 545, 442, 400] }, seconds: 8 }),
      scene('See Your Averages', 'Per Down, Per Hour, Per Event', 'Analytics shows your total tokes, hours worked, average per down and best event.', ['analytics', 'analytics-chart'], { seconds: 8 }),
      scene('Compare Rooms', 'What You Earned At Each One', 'Venue Intel ranks what you earned at each room you deal in.', ['venues'], { seconds: 6 }),
      scene('Annual Tax Summary', 'Print It Or Save A PDF', 'At tax time, open the annual summary and print it or save it as a PDF.', ['tax'], { seconds: 7 }),
      scene('Free With An Account', 'smarter.poker/hub/toke-tracker', 'Down logging, earnings and the annual summary are free with an account.', ['analytics'], { seconds: 6, link: true }),
    ],
  },
  'home-poker-games': {
    sample: true,
    poster: 'locked',
    proof: [],
    scenes: [
      scene('Home Poker Games', 'Find A Game Or Host Your Own', 'Find a home game, or host your own. This demo uses sample data.', ['listing'], { seconds: 6 }),
      scene('Details Up Front', 'Stakes, Schedule And Buy-In', 'A listing shows the stakes, the schedule and the buy-in before you ask to join.', ['schedule'], { focus: { schedule: [14, 480, 432, 262] }, seconds: 7 }),
      scene('RSVP And Pick A Seat', 'From My Poker Nights', 'Once you are in the group, open the game and pick your seat.', ['nights', 'table'], { seconds: 6 }),
      scene('Lock Up Your Seat', 'Reserved In Your Name', 'Tap an open seat and lock it up. It is now reserved for you.', ['table', 'lock', 'locked'], { seconds: 7 }),
      scene('Game Night Mode', "The Host's View Of The Night", 'The host sees who is confirmed, how many seats are open and who has checked in.', ['desk'], { seconds: 7 }),
      scene('Check Players In', 'Move A Seat Or Release It', 'When a player arrives, the host checks them in, and the table shows they are here.', ['controls', 'host-table', 'desk-after'], { seconds: 9 }),
      scene('Free For Hosts And Players', 'smarter.poker/hub/home-games', 'Listing, hosting and joining are free. Smarter.Poker takes no rake and handles no money.', ['locked'], { seconds: 8, link: true }),
    ],
  },
});

const LEAD = 0.1;
export const NARRATION_OFFSET = 0.2;

export function timeline(slug) {
  let at = 0;
  const cues = STORYBOARDS[slug].scenes.map((item) => {
    const cue = { start: at + LEAD, end: at + item.seconds - LEAD, text: item.say };
    at += item.seconds;
    return cue;
  });
  return { seconds: at, cues };
}

const stamp = (seconds) => new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23);
/** Cues sit at the top of the picture: the narration is already drawn along the bottom. */
export const vtt = (slug) => `WEBVTT\n\n${timeline(slug).cues.map((cue, i) => `${i + 1}\n${stamp(cue.start)} --> ${stamp(cue.end)} line:4%\n${cue.text}`).join('\n\n')}\n`;
