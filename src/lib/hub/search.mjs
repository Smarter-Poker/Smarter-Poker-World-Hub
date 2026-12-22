// Adapt the directory to the existing drawer and Ctrl/Cmd+K presentations.
// Action results are commands, never guessed URLs such as /hub/club-commander.
import { HUB_DESTINATIONS, getHubDestination, matchHubDestination, searchHubDestinations } from './navigation.mjs';
import { HUB_TASKS } from './tasks.mjs';
import { isAccountSettingsHref } from '../../config/fallbackMenuSafety.mjs';

const byHref = new Map(HUB_DESTINATIONS.filter(d => d.href).map(d => [d.href, d]));
const isArena = href => /^\/hub\/club-arena(?:[/?]|$)/.test(href);
const matches = (text, query) => typeof text === 'string' && text.toLowerCase().includes(query);

export function openHubAction(action, { openClubCommander, openPageOverlay }) {
  switch (action) {
    case 'commander': return openClubCommander();
    case 'notifications': return openPageOverlay('notifications', { url: getHubDestination('notifications').href });
    case 'wallet': return window.dispatchEvent(new Event('hub-open-wallet'));
    case 'customize': return window.dispatchEvent(new Event('hub-open-customizer'));
    default: throw new Error('Unknown Hub Action');
  }
}

function menuLink({ id, label, href }) {
  return { id, type: 'navigation', label, href, hardNav: isArena(href) };
}

// A pin selected in search must still resolve after the query is cleared.
// Never convert a stored URL into a menu link unless it is in the directory.
export function hubFavorite(href) {
  const entry = byHref.get(href);
  return entry && !isAccountSettingsHref(href) ? menuLink(entry) : undefined;
}

export function mergeHubMenuResults(query, localResults, hiddenIds, runAction) {
  const hidden = new Set(hiddenIds);
  const results = [];
  const hrefs = new Set();
  const labels = new Set();
  function add(row) {
    const { href, label } = row.item;
    const key = label.toLowerCase();
    if (labels.has(key) || (href && hrefs.has(href))) return;
    labels.add(key);
    if (href) hrefs.add(href);
    results.push(row);
  }
  // A plain Settings request always means the account. Direct requests for
  // privacy or notifications can still target the relevant section.
  const accountOnly = matchHubDestination(query)?.id === 'settings';
  for (const entry of searchHubDestinations(query)) {
    const { id, label, href, action } = entry;
    if (hidden.has(id) || (accountOnly && id !== 'settings' && isAccountSettingsHref(href))) continue;
    // Keep the configured handler, icon and flags when the local row matches.
    // Notifications use the drawer's native modified-click and popup policy.
    const local = localResults.find(({ item }) => href
      ? item.href === href || (item.label === label && item.href?.startsWith(href + '?'))
      : item.label === label);
    if (local) add(local);
    else add({
      index: 'hub-' + id,
      item: href ? menuLink(entry) : { id, label, type: 'action', onClick: () => runAction(action) },
    });
  }
  for (const result of localResults) {
    if (!hidden.has(byHref.get(result.item.href)?.id)) add(result);
  }
  return results;
}

// Every directory row needs recognizable art. A destination with its own Hub
// card keeps it; the rest borrow the card of the world they live in.
const CATEGORY_CARDS = {
  'Play Poker': 'club-arena', 'Learn Poker': 'poker-academy', 'Games & Challenges': 'trivia',
  'Poker Tools': 'poker-tools', 'Find Live Poker': 'poker-near-me', 'Social & Friends': 'social-media',
  'News & Videos': 'news', 'Rewards & Store': 'marketplace', 'Manage A Club': 'club-commander',
  'My Account': 'personal-assistant',
};
const OWN_CARDS = new Set([
  'club-arena', 'poker-academy', 'training', 'preflop-charts', 'personal-assistant', 'poker-tools',
  'bankroll-manager', 'toke-tracker', 'poker-near-me', 'social-media', 'news', 'video-library',
  'trivia', 'marketplace', 'club-commander',
]);

function directoryRow(entry) {
  return {
    id: 'hub-' + entry.id, label: entry.label, subtitle: entry.description,
    route: entry.href, action: entry.action, hardNav: isArena(entry.href),
    card: OWN_CARDS.has(entry.id) ? entry.id : CATEGORY_CARDS[entry.category],
  };
}

export function browseHubDirectory(hiddenIds = []) {
  const hidden = new Set(hiddenIds);
  const groups = new Map();
  for (const entry of HUB_DESTINATIONS) {
    if (hidden.has(entry.id)) continue;
    if (!groups.has(entry.category)) groups.set(entry.category, []);
    groups.get(entry.category).push(directoryRow(entry));
  }
  return [...groups].map(([category, items]) => ({ category, items }));
}

const plain = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** Tasks whose title holds every word typed, in English or the chosen language. */
export function searchHubTasks(query, words = null) {
  const typed = plain(typeof query === 'string' ? query : '').split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2);
  if (!typed.length) return [];
  return HUB_TASKS.filter(task => {
    const title = plain(task.label + ' ' + (words?.tasks[task.id]?.[0] ?? ''));
    return typed.every(word => title.includes(word));
  });
}

export function searchHubOverlay(query, hiddenIds = [], cards = [], games = [], words = null) {
  const q = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!q || q.length > 256) return [];
  const hidden = new Set(hiddenIds);
  const results = new Map();
  function add(entry) {
    if (!entry || hidden.has(entry.id) || results.has(entry.id)) return;
    results.set(entry.id, directoryRow(entry));
  }
  searchHubDestinations(q).forEach(add);
  // Keep searches by the full registry descriptions, even when a card has
  // different copy from the directory. Never synthesize a route for a card.
  for (const card of cards) {
    if (card && [card.id, card.label, card.description].some(text => matches(text, q))) {
      add(getHubDestination(card.id));
    }
  }
  // A player reading another language can type the words they see.
  if (words && q.length > 2) {
    for (const entry of HUB_DESTINATIONS) if (plain(words.about[entry.id] ?? '').includes(plain(q))) add(entry);
  }
  if (matches('News & Strategy', q)) add(getHubDestination('news'));

  // The training library already ships with the overlay. Keep it out of
  // drawers on unrelated pages and keep the existing eight-drill limit.
  const drills = new Map();
  for (const game of games) {
    if (!game?.id || !game.name || drills.has(game.id)) continue;
    if (![game.id, game.name, game.category, game.description, game.exerciseTitle, game.legacyName]
      .some(text => matches(text, q))) continue;
    drills.set(game.id, {
      id: 'train-' + game.id, label: game.name, subtitle: 'Training • ' + (game.category || 'GTO'),
      route: '/hub/training?autoLaunch=' + encodeURIComponent(game.id), card: 'training',
    });
    if (drills.size === 8) break;
  }
  return [...results.values(), ...drills.values()];
}
