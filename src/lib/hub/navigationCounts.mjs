// Which features players look for and where they get stuck, as plain totals.
// A count carries a fixed feature name and nothing else: no account, no typed
// words. The server refuses any name that is not on these lists.
import { getHubDestination } from './navigation.mjs';
import { hubTask } from './tasks.mjs';

export const COUNT_SOURCES = Object.freeze(['search', 'directory', 'favorites', 'recent', 'checklist', 'task', 'news', 'explain', 'card', 'help', 'games']);
export const TROUBLE = Object.freeze([
  { id: 'cannot-find', label: 'I Cannot Find A Feature', next: 'Type What You Want To Do In The Search Box, Or Pick A Category Below It.' },
  { id: 'confusing-page', label: 'I Do Not Understand This Page', next: 'Tap The Question Mark On Your Hub, Then Tap Anything To Learn What It Does.' },
  { id: 'what-next', label: 'I Do Not Know What To Do Next', next: 'Try The Steps Under How Do I. Each One Takes You To The Right Place.' },
  { id: 'button-broken', label: 'A Button Is Not Working', next: 'Close And Reopen Smarter.Poker First. If It Still Does Not Work, Tell Support Which Button.' },
  { id: 'bad-instructions', label: 'The Instructions Are Confusing', next: 'Thank You. We Count Every Report And Rewrite The Ones Players Struggle With.' },
]);

// The first-login tour, by the name of each step in public/first-table/host.js.
export const TOUR_STEPS = Object.freeze({
  welcome: 'Welcome', arrived: 'You Are In Your Club', direct: 'Tap Game Lobby', 'arena-guide': 'Tap Poker Arena', kings: 'Tap Your Club',
  'first-lobby': 'Tap Game Lobby', 'choose-cash': 'Tap Cash Games', classic: 'Classic Games', lightning: 'Lightning Games',
  'pick-cash': 'Choose A Cash Game', 'join-cash': 'Tap Join Game', 'open-seat': 'Tap An Open Seat', 'buy-demo': 'Buy Chips', 'cash-result': 'You Are Seated',
  'to-mtt': 'Tap Tournaments', 'choose-mtt': 'Choose A Tournament', 'register-demo': 'Tap Register', 'verify-demo': 'Tap Confirm',
  'registered-demo': 'You Are Registered', formats: 'Spins, Sit & Go And Satellites', 'diamond-nav': 'Diamond Spins', 'free-wheel': 'Welcome Spin',
  'your-club': 'Create A Club', watch: 'Watch It Again', access: 'Join Club',
});
const TOUR_ENDS = ['done', 'skip', 'left'];

export function validCount(kind, target, source) {
  if (kind === 'tour') return Object.hasOwn(TOUR_STEPS, target) && TOUR_ENDS.includes(source);
  if (!COUNT_SOURCES.includes(source)) return false;
  switch (kind) {
    case 'open': case 'guide': case 'explain': return Boolean(getHubDestination(target));
    case 'task': return Boolean(hubTask(target));
    case 'none': return target === 'search';
    case 'trouble': return TROUBLE.some(item => item.id === target);
    default: return false;
  }
}

export function countNavigation(kind, target, source, browser = globalThis.window) {
  try {
    const nav = browser?.navigator;
    // A player who asked not to be measured is not counted, even anonymously.
    if (!nav || nav.globalPrivacyControl === true || nav.doNotTrack === '1' || !validCount(kind, target, source)) return false;
    const body = JSON.stringify({ kind, target, source });
    if (nav.sendBeacon?.('/api/hub/navigation', new Blob([body], { type: 'application/json' }))) return true;
    browser.fetch?.('/api/hub/navigation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    return true;
  } catch { return false; }
}
