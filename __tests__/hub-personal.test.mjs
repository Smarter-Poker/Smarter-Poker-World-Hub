import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HUB_DESTINATIONS, getHubDestination, matchHubDestination } from '../src/lib/hub/navigation.mjs';
import {
  CHECKLIST, MAX_FAVORITES, MAX_RECENT, checklistProgress, destinationForRoute, hideChecklist,
  readPersonal, recordDestination, setFavorites, toggleFavorite,
} from '../src/lib/hub/personal.mjs';
import { saveHubPreferences } from '../src/lib/hub/preferencesSync.mjs';
import { PAGE_GUIDES, guideForPage } from '../src/tutorials/pageGuideRoutes.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
function storage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), data };
}

test('favorites toggle, stop at the limit and never leak between accounts on one device', () => {
  const box = storage();
  toggleFavorite('dan', 'trivia', box);
  toggleFavorite('dan', 'news', box);
  assert.deepEqual(readPersonal('dan', box).favorites, ['trivia', 'news']);
  assert.deepEqual(readPersonal('someone-else', box).favorites, []);
  assert.deepEqual(readPersonal(null, box).favorites, []);
  toggleFavorite('dan', 'trivia', box);
  assert.deepEqual(readPersonal('dan', box).favorites, ['news']);
  setFavorites('dan', HUB_DESTINATIONS.map(item => item.id), box);
  assert.equal(readPersonal('dan', box).favorites.length, MAX_FAVORITES);
});

test('damaged, retired or hostile saved data is dropped, never shown', () => {
  const box = storage();
  for (const bad of ['{', 'null', '[]', '7']) {
    box.data.set('sp:hub-personal:v1:guest', bad);
    assert.deepEqual(readPersonal(null, box), { favorites: [], recent: [], seen: [], checklistHidden: false, newsSeen: null });
  }
  box.data.set('sp:hub-personal:v1:guest', JSON.stringify({ favorites: ['retired-page', 'news', 'news', { href: '//evil' }, '__proto__'], recent: 'x' }));
  assert.deepEqual(readPersonal(null, box).favorites, ['news']);
  assert.deepEqual(readPersonal(null, box).recent, []);
  const refuses = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(toggleFavorite(null, 'news', refuses).favorites, ['news'], 'works for this visit without storage');
});

test('recent places are real visits, newest first, without the Hub itself', () => {
  const box = storage();
  for (const url of ['/hub/news', '/hub/trivia', '/hub', '/hub/news?x=1', '/hub/messenger', '/hub/training', '/hub/bankroll-manager', '/nowhere', '//evil.test/hub/news', 'https://x']) {
    const id = destinationForRoute(url);
    if (id) recordDestination(null, id, box);
  }
  const { recent } = readPersonal(null, box);
  assert.equal(recent.length, MAX_RECENT);
  assert.deepEqual(recent, ['bankroll-manager', 'training', 'messenger', 'news']);
  assert.equal(destinationForRoute('/hub/settings?section=privacy'), 'privacy');
  assert.equal(destinationForRoute('/hub/settings'), 'settings');
  assert.equal(destinationForRoute('/nowhere'), null);
});

test('the checklist completes from visits, can be hidden for good, and every step can be opened', () => {
  const box = storage();
  for (const step of CHECKLIST) for (const id of [step.open, ...step.done]) assert.ok(getHubDestination(id), id);
  assert.equal(checklistProgress(readPersonal(null, box)).count, 1, 'reaching the Hub is the first step');
  recordDestination(null, 'tournaments', box);
  assert.equal(checklistProgress(readPersonal(null, box)).steps[1].complete, true);
  assert.equal(checklistProgress(readPersonal(null, box)).show, true);
  hideChecklist(null, box);
  recordDestination(null, 'news', box);
  assert.equal(checklistProgress(readPersonal(null, box)).show, false);
  assert.equal(checklistProgress({ seen: CHECKLIST.map(step => step.open), checklistHidden: false }).show, false, 'gone once finished');
});

function database(initial, { failRead = false } = {}) {
  const db = {
    saved: initial, writes: 0,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => {
      await new Promise(done => setTimeout(done, 5));
      return failRead ? { data: null, error: new Error('offline') } : { data: { hub_preferences: structuredClone(db.saved) }, error: null };
    } }) }) }),
    rpc: async (name, { p_preferences }) => { assert.equal(name, 'update_hub_preferences'); db.saved = p_preferences; db.writes++; return { error: null }; },
  };
  return db;
}

test('saving one Hub preference never erases another, even back to back', async () => {
  const db = database({ hiddenCardIds: ['news'], future: 1 });
  await Promise.all([
    saveHubPreferences(db, 'u', { favorites: ['trivia'] }),
    saveHubPreferences(db, 'u', { hiddenCardIds: ['training'] }),
  ]);
  assert.deepEqual(db.saved, { hiddenCardIds: ['training'], future: 1, favorites: ['trivia'] });
  const offline = database({ favorites: ['trivia'] }, { failRead: true });
  assert.equal((await saveHubPreferences(offline, 'u', { hiddenCardIds: [] })).ok, false);
  assert.equal(offline.writes, 0, 'an unknown current value is never overwritten');
});

test('nothing else calls the replace-everything save directly', () => {
  assert.doesNotMatch(read('src/state/userPreferences.ts'), /rpc\('update_hub_preferences'/);
  assert.match(read('src/state/userPreferences.ts'), /saveHubPreferences\(supabase, userId, \{ hiddenCardIds: ids \}\)/);
});

test('the tutorial library lists every guide in the catalog exactly once', () => {
  const catalog = Object.keys(JSON.parse(read('src/tutorials/pageGuides.json'))).sort();
  assert.deepEqual(PAGE_GUIDES.map(guide => guide.id).sort(), catalog);
  assert.match(read('pages/hub/help.js'), /<TutorialLibrary \/>/);
});

test('Geeves offers the place it was asked about, with its guide, and nothing for poker questions', () => {
  for (const [question, id] of [['Where Do I Join A Club?', 'join-club'], ['Where Is Poker Academy?', 'poker-academy'], ['Where Are My Chips?', 'player-wallet']]) {
    assert.equal(matchHubDestination(question)?.id, id, question);
  }
  for (const question of ['What is GTO strategy?', 'What beats a flush?', 'How much bankroll do I need?']) assert.equal(matchHubDestination(question), undefined);
  assert.equal(guideForPage('/hub/poker-academy').id, 'poker-academy');
  const widget = read('src/components/ui/GeevesMenuWidget.jsx');
  assert.equal(widget.match(/offer: destinationActions\(text\)/g).length, 2, 'typed and quick questions both offer it');
  assert.match(read('src/components/ui/HamburgerMenu.jsx'), /<GeevesMenuWidget onNavigate=\{onClose\} \/>/);
});
