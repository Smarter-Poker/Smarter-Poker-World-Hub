export const TRAINING_FINDER_TABS = Object.freeze(['home', 'learn', 'games', 'tools', 'plan', 'progress']);

// Old bookmarks, arena returns and Personal Assistant links predate the tab menu.
const FRAGMENT_TABS = new Map([
  ['training-library', 'games'],
  ['training-lobby-controls', 'games'],
  ['training-lobby-search', 'games'],
  ['lib-h', 'games'],
  ['training-results', 'games'],
  ['pro-labs-h', 'tools'],
  ['autopilot-curriculum-h', 'plan'],
  ['leak-h', 'progress'],
  ['stats-h', 'progress'],
  ['prog-h', 'progress'],
]);

export function resolveTrainingFinderTab(query = {}, fragment = '') {
  const anchorTab = FRAGMENT_TABS.get(fragment.replace(/^#/, ''));
  if (anchorTab) return anchorTab;
  if (TRAINING_FINDER_TABS.includes(query.tab)) return query.tab;
  if (query.resumeCatalog === '1' || query.focus || query.category || query.autoLaunch || query.game) return 'games';
  return 'home';
}
