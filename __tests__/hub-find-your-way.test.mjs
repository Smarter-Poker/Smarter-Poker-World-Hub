// LAW: every feature a player can open is explained, searchable and countable
// the day it is added, in every language the Hub offers.
//
// Players reported that features were hard to find. The causes were lists that
// drifted apart: the menu, search, Geeves and help each knew different places.
// These tests fail when a new destination, step or phrase is added to one list
// and forgotten in another.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HUB_DESTINATIONS, getHubDestination } from '../src/lib/hub/navigation.mjs';
import { HUB_TASKS } from '../src/lib/hub/tasks.mjs';
import { WORDS, phrase } from '../src/lib/hub/words.mjs';
import { LANGUAGES, cleanDisplay, loadTranslation, readDisplay, saveDisplay } from '../src/lib/hub/display.mjs';
import { COUNT_SOURCES, TROUBLE, countNavigation, validCount } from '../src/lib/hub/navigationCounts.mjs';
import { CHECKLIST, closeNews, readPersonal, recordDestination } from '../src/lib/hub/personal.mjs';
import { LATEST_NEWS, WHATS_NEW, unseenNews } from '../src/lib/hub/whatsNew.mjs';
import { searchHubOverlay, searchHubTasks } from '../src/lib/hub/search.mjs';
import { readHubView, saveHubView } from '../src/world/hubViewPreference.mjs';
import { navigationReport } from '../src/lib/admin/hubNavigation.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const storage = () => { const kept = new Map(); return { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) }; };
const titled = text => text.split(/\s+/).every(word => !/^[a-z]/.test(word));

test('every language explains every feature, step, category and button', async () => {
  for (const { id } of LANGUAGES.filter(item => item.id !== 'en')) {
    const words = await loadTranslation(id);
    const missing = [
      ...HUB_DESTINATIONS.filter(item => !words.about[item.id]).map(item => item.id),
      ...HUB_DESTINATIONS.filter(item => !words.categories[item.category]).map(item => item.category),
      ...HUB_TASKS.filter(item => words.tasks[item.id]?.length !== item.steps.length + 1).map(item => item.id),
      ...TROUBLE.filter(item => words.trouble[item.id]?.length !== 2).map(item => item.id),
      ...CHECKLIST.filter(item => !words.checklist[item.open]).map(item => item.open),
      ...Object.keys(WORDS).filter(name => !words.words[name]),
    ];
    assert.deepEqual(missing, [], id + ' is missing text');
    const known = new Set(HUB_DESTINATIONS.map(item => item.id));
    assert.deepEqual(Object.keys(words.about).filter(name => !known.has(name)), [], id + ' explains a retired feature');
  }
});

test('the shape the screens read is the shape a translation file returns', async () => {
  // The interface asks for words by name; a phrase that is not found falls back to English.
  const words = await loadTranslation('es');
  assert.equal(phrase(words, 'close'), 'Cerrar');
  assert.equal(phrase(words, 'progress', 2, 8), '2 de 8 listos');
  assert.equal(phrase(null, 'progress', 2, 8), '2 Of 8 Done');
  assert.equal(await loadTranslation('en'), null);
});

test('every step opens a real place, stays in plain capitals and links to a published guide', () => {
  const guides = new Set(JSON.parse(read('src/content/field-guides/routes.json')).map(item => item.route));
  assert.equal(new Set(HUB_TASKS.map(item => item.id)).size, HUB_TASKS.length);
  for (const { id, label, open, guide, steps } of HUB_TASKS) {
    assert.ok(getHubDestination(open), id);
    assert.ok(guide === null || guides.has(guide), id + ' links to ' + guide);
    assert.equal(steps.length, 3, id);
    for (const text of [label, ...steps]) assert.ok(titled(text), text);
  }
  for (const text of [...Object.values(WORDS), ...TROUBLE.flatMap(item => [item.label, item.next]), ...WHATS_NEW.flatMap(entry => entry.items.map(item => item.text))]) {
    assert.ok(titled(text), text);
    assert.doesNotMatch(text, /[\u2014\u2013]/, text);
  }
});

test('players find steps and features by the words they would use', async () => {
  assert.equal(searchHubTasks('join club')[0].id, 'join-a-club');
  assert.equal(searchHubTasks('invite')[0].id, 'invite-a-friend');
  assert.deepEqual(searchHubTasks('zzqx'), []);
  assert.deepEqual(searchHubTasks(''), []);
  const words = await loadTranslation('es');
  assert.ok(searchHubTasks('fichas', words).some(item => item.id === 'get-club-chips'));
  // Accents are optional, as they are on a phone keyboard.
  assert.ok(searchHubOverlay('decisiones de poker', [], [], [], words).some(item => item.id === 'hub-personal-assistant'));
  assert.ok(searchHubOverlay('practice table')[0].id === 'hub-practice-table');
  assert.ok(searchHubOverlay('spanish')[0].id === 'hub-display');
  assert.ok(searchHubOverlay('rake').some(item => item.id === 'hub-glossary'));
});

test('a closed announcement stays closed and the next one appears by itself', () => {
  const box = storage();
  assert.ok(unseenNews(readPersonal(null, box).newsSeen).length > 0);
  closeNews(null, LATEST_NEWS, box);
  assert.deepEqual(unseenNews(readPersonal(null, box).newsSeen), []);
  assert.equal(readPersonal('someone-else', box).newsSeen, null, 'another account on the phone still sees it');
  for (const item of WHATS_NEW.flatMap(entry => entry.items)) assert.ok(item.task || item.explain || getHubDestination(item.open), item.text);
});

test('display choices survive damage and an unknown value never reaches the page', () => {
  const box = storage();
  assert.deepEqual(readDisplay(box), { language: 'en', text: 'normal', contrast: false, still: false });
  saveDisplay({ language: 'pt', text: 'largest' }, box);
  assert.deepEqual(saveDisplay({ contrast: true }, box), { language: 'pt', text: 'largest', contrast: true, still: false });
  box.setItem('sp:hub-display:v1', '{oops');
  assert.equal(readDisplay(box).language, 'en');
  assert.deepEqual(cleanDisplay({ language: '../x', text: 'huge', contrast: 'yes', still: 1 }), { language: 'en', text: 'normal', contrast: false, still: false });
  saveHubView('simple', box);
  assert.equal(readHubView(box), 'simple');
  saveHubView('sideways', box);
  assert.equal(readHubView(box), 'carousel');
});

test('a count can only ever hold a listed name, and never what a player typed', async () => {
  const sent = [];
  const browser = (extra = {}) => ({ navigator: { sendBeacon: (url, body) => { sent.push([url, body]); return true; }, ...extra } });
  assert.equal(countNavigation('open', 'trivia', 'search', browser()), true);
  assert.deepEqual(JSON.parse(await sent[0][1].text()), { kind: 'open', target: 'trivia', source: 'search' });
  assert.equal(countNavigation('none', 'where is my money', 'search', browser()), false);
  assert.equal(countNavigation('open', 'trivia', 'search', browser({ globalPrivacyControl: true })), false);
  assert.equal(countNavigation('open', 'trivia', 'search', browser({ doNotTrack: '1' })), false);
  assert.equal(sent.length, 1);
  for (const [kind, target, source] of [['open', 'constructor', 'card'], ['open', 'trivia', 'elsewhere'], ['delete', 'trivia', 'card'], ['none', 'trivia', 'search'], [null, null, null], ['open', { a: 1 }, 'card']]) {
    assert.equal(validCount(kind, target, source), false, String(target));
  }
  // The table accepts the same shape the code sends.
  const shape = /^[a-z0-9-]{1,48}$/;
  for (const name of [...HUB_DESTINATIONS, ...HUB_TASKS, ...TROUBLE].map(item => item.id).concat(COUNT_SOURCES)) assert.match(name, shape);
});

test('the counting route refuses unlisted names, and only the live site writes', async t => {
  const calls = [];
  const { default: ts } = await import('typescript');
  const { outputText } = ts.transpileModule(read('pages/api/hub/navigation.js'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  let live = true;
  let failure = null;
  const stubs = {
    '../../../src/lib/apiRateLimit.js': { applyRateLimit: () => true },
    '../../../src/lib/apiSupabase.js': { getServiceSupabase: () => ({ rpc: async (...args) => { calls.push(args); return { error: failure }; } }) },
    '../../../src/lib/isProductionRuntime.mjs': { isProductionRuntime: () => live },
    '../../../src/lib/hub/navigationCounts.mjs': { validCount },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'process', outputText)(id => stubs[id], module, module.exports, { env: {} });
  const ask = async (method, body) => {
    const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, end() { return this; } };
    await module.exports.default({ method, body }, res);
    return res.code;
  };
  assert.equal(await ask('GET'), 405);
  assert.equal(await ask('POST', { kind: 'none', target: 'my private words', source: 'search' }), 400);
  assert.equal(await ask('POST', null), 400);
  live = false;
  assert.equal(await ask('POST', { kind: 'open', target: 'news', source: 'card' }), 204);
  assert.equal(calls.length, 0, 'a preview never writes to the live totals');
  live = true;
  assert.equal(await ask('POST', { kind: 'open', target: 'news', source: 'card', player: 'someone' }), 204);
  assert.deepEqual(calls, [['record_hub_navigation', { p_kind: 'open', p_target: 'news', p_source: 'card' }]]);
  failure = { message: 'down' };
  assert.equal(await ask('POST', { kind: 'open', target: 'news', source: 'card' }), 503);
});

test('the report adds up totals and names what nobody opened', () => {
  const report = navigationReport([
    { kind: 'open', target: 'trivia', source: 'search', total: '3' }, { kind: 'open', target: 'trivia', source: 'card', total: 2 },
    { kind: 'open', target: 'retired-page', source: 'card', total: 1 }, { kind: 'none', target: 'search', source: 'search', total: 4 },
    { kind: 'trouble', target: 'cannot-find', source: 'help', total: 1 }, { kind: 'unknown', target: 'x', source: 'x', total: 9 },
  ]);
  assert.deepEqual(report.opened, [{ name: 'Trivia', count: 5 }, { name: 'retired-page', count: 1 }]);
  assert.equal(report.searches, 3);
  assert.equal(report.missed, 4);
  assert.deepEqual(report.trouble, [{ name: 'I Cannot Find A Feature', count: 1 }]);
  assert.ok(report.neverOpened.includes('Poker Arena') && !report.neverOpened.includes('Trivia'));
});

test('a setting is never offered as a place to pick back up, and steps keep their numbers', () => {
  const box = storage();
  recordDestination(null, 'display', box);
  recordDestination(null, 'trivia', box);
  assert.deepEqual(readPersonal(null, box).recent, ['trivia']);
  assert.match(read('src/world/components/HubDirectory.module.css'), /\.directory \.task ol \{ list-style: decimal; \}/);
});
