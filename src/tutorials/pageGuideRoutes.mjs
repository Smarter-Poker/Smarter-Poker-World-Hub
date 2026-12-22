// Exact Hub landing routes only. Deep pages keep their own existing help.
const routes = new Map(
  Object.entries({
    '/hub/training': ['training', 'Training Games'],
    '/hub/personal-assistant': ['personal-assistant', 'Personal Assistant'],
    '/hub/poker-tools': ['poker-tools', 'Odds Calculator'],
    '/hub/poker-academy': ['poker-academy', 'Poker Academy'],
    '/hub/preflop-charts': ['preflop-charts', 'Preflop Charts'],
    '/hub/bankroll-manager': ['bankroll-manager', 'Bankroll Manager'],
    '/hub/toke-tracker': ['toke-tracker', 'Toke Tracker'],
    '/hub/poker-near-me/lobby': ['poker-near-me', 'Poker Near Me'],
    '/hub/social-media': ['social-media', 'Social Media'],
    '/hub/news': ['news', 'Poker News'],
    '/hub/video-library': ['video-library', 'Video Library'],
    '/hub/trivia': ['trivia', 'Poker Trivia'],
    '/hub/marketplace': ['marketplace', 'Marketplace'],
    '/hub/training/academy': ['poker-academy', 'Poker Academy'],
    '/hub/diamond-store': ['marketplace', 'Marketplace'],
  })
);
export function guideForPage(path) {
  const [id, title] = routes.get(path) || [];
  return id ? { id, title } : null;
}
// One entry per guide, for lists. Two routes may teach the same lesson.
export const PAGE_GUIDES = Object.freeze([
  ...new Map([...routes.values()].map(([id, title]) => [id, { id, title }])).values(),
  { id: 'club-commander', title: 'Club Commander' },
]);
export const WATCH_GUIDE = 'sp:watch-page-guide';
export function watchGuide(id) {
  window.dispatchEvent(new CustomEvent(WATCH_GUIDE, { detail: id }));
}
