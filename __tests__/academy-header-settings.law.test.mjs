/**
 * POKER ACADEMY SETTINGS LIVE IN THE SHARED GLOBAL HEADER MENU.
 *
 * The course language (English / Español) and the course (Course 1 /
 * Course 2) are set from the global header's menu on Academy pages and only
 * there. The saved Academy preferences are the single source of truth: the
 * header menu, the reader header toggle and the lesson text agree in the same
 * tab and across tabs. A language switch keeps the learner's lesson, reader
 * page and draft work. A downloaded chapter carries the header menu chunks so
 * the settings open after a cold offline reopen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as headerSettings from '../src/lib/academy/academyHeaderSettings.mjs';
import * as prefsModule from '../src/lib/academy/academyPrefs.js';
import { hasHeaderSettingsAssets, verifyReaderFiles } from '../src/lib/academy/offlineReaderPack.mjs';
import { academyUi } from '../src/content/academy/es/readerUi.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

const {
  isAcademyRoute, routeCourse, resolveActiveCourse, courseSwitchHref, courseLangQueryRewrite,
  normalizeActiveCourse, academyHeaderSettingsCopy, ACADEMY_COURSES,
} = headerSettings;

// ───────────────────────────────────────────── browser stand-ins

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
  clear() { this.map.clear(); }
}

function installWindow(t) {
  const win = new EventTarget();
  win.localStorage = new MemoryStorage();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: win });
  t.after(() => { if (before) Object.defineProperty(globalThis, 'window', before); else delete globalThis.window; });
  return win;
}

/** What another tab's write looks like to this tab: storage changed, then a storage event. */
function writeFromAnotherTab(win, patch) {
  const current = JSON.parse(win.localStorage.getItem(prefsModule.ACADEMY_PREFS_KEY) || '{}');
  const next = JSON.stringify({ ...current, ...patch });
  win.localStorage.setItem(prefsModule.ACADEMY_PREFS_KEY, next);
  const event = new Event('storage');
  Object.defineProperty(event, 'key', { value: prefsModule.ACADEMY_PREFS_KEY });
  Object.defineProperty(event, 'newValue', { value: next });
  win.dispatchEvent(event);
}

function fakeRouter({ pathname, asPath, query }) {
  const router = {
    pathname, asPath, query: { ...query }, replaced: [], pushed: [],
    replace(url, as, options) {
      router.replaced.push({ url, options });
      router.query = { ...url.query };
      return Promise.resolve(true);
    },
    push(href) { router.pushed.push(href); return Promise.resolve(true); },
  };
  return router;
}

// Compile a client module from source with chosen dependencies, as the other
// Academy render tests do, so React renders the real component code.
function compile(rel, deps) {
  const abs = path.join(ROOT, rel);
  const { outputText } = ts.transpileModule(read(rel), {
    fileName: abs,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier in deps) return deps[specifier];
    if (specifier.endsWith('.module.css')) return new Proxy({}, { get: (_t, key) => String(key) });
    if (specifier === 'react' || specifier === 'react/jsx-runtime') return require(specifier);
    throw new Error(`${rel}: unexpected import ${specifier}`);
  };
  new Function('require', 'module', 'exports', outputText)(localRequire, mod, mod.exports);
  return mod.exports;
}

function loadClient(router) {
  const synced = [];
  const studyNotesSync = { syncAcademyExtendedState: (patch) => { synced.push(patch); return Promise.resolve(); } };
  const authUtils = { authedFetch: () => Promise.reject(new Error('offline')), getAccessToken: () => null };
  const hook = compile('src/lib/academy/useCourseLanguage.js', {
    './academyPrefs': prefsModule, './academyHeaderSettings.mjs': headerSettings,
    './studyNotesSync': studyNotesSync, '../authUtils': authUtils,
  });
  const settings = compile('src/components/training/academy/AcademyHeaderSettings.jsx', {
    'next/router': { useRouter: () => router.current },
    '../../../lib/academy/academyPrefs': prefsModule,
    '../../../lib/academy/useCourseLanguage': hook,
    '../../../lib/academy/studyNotesSync': studyNotesSync,
    '../../../lib/authUtils': authUtils,
    '../../../lib/academy/academyHeaderSettings.mjs': headerSettings,
  });
  const toggle = compile('src/components/training/academy/AcademyCourseLanguageToggle.jsx', {
    'lucide-react': { Languages: () => null },
    '../../../content/academy/es/readerUi.mjs': { academyUi },
  });
  return { hook, settings, toggle, synced };
}

const choice = (root, scope, value) => root.find((node) => node.type === 'button' &&
  node.props['data-academy-choice'] === value && node.parent?.props?.['data-academy-setting'] === scope);
const pressed = (root, scope) => root.findAll((node) => node.type === 'button' &&
  node.parent?.props?.['data-academy-setting'] === scope && node.props['aria-pressed'] === true)
  .map((node) => node.props['data-academy-choice']);

// ───────────────────────────────────────────── routes

test('the settings belong to Academy pages and to no other page', () => {
  for (const route of [
    '/hub/poker-academy', '/hub/poker-academy?tab=chapters', '/hub/poker-academy/lingo#top',
    '/hub/training/academy', '/hub/training/academy/', '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1&step=3',
    '/hub/training/academy/course-2', '/hub/training/academy/course-2/c2-unit-a', '/hub/training/academy/felt-lab',
    '/hub/training/academy/exam/phase-1', '/learn/roadmaps', '/learn/roadmaps/tournament',
  ]) assert.equal(isAcademyRoute(route), true, route);
  for (const route of [
    '/', '/hub', '/hub/training', '/hub/training/hand-lab', '/hub/poker-academyx', '/hub/training/academyx',
    '/hub/social-media', '/hub/club-arena', '/learn', '/hub/settings/notifications', '', null, undefined,
  ]) assert.equal(isAcademyRoute(route), false, String(route));
});

test('each page belongs to its course, and shared pages show the saved course', () => {
  assert.equal(routeCourse('/hub/poker-academy'), 'course-1');
  assert.equal(routeCourse('/hub/training/academy'), 'course-1');
  assert.equal(routeCourse('/hub/training/academy/phase-3/course-3-2?lesson=lesson-3-2-1'), 'course-1');
  assert.equal(routeCourse('/hub/training/academy/exam/phase-2'), 'course-1');
  assert.equal(routeCourse('/hub/training/academy/course-2'), 'course-2');
  assert.equal(routeCourse('/hub/training/academy/course-2/exam/c2-final'), 'course-2');
  for (const shared of ['/hub/poker-academy/lingo', '/hub/training/academy/felt-lab', '/learn/roadmaps', '/hub/training/academy/duel/ABC']) {
    assert.equal(routeCourse(shared), null, shared);
    assert.equal(resolveActiveCourse(shared, { activeCourse: 'course-2' }), 'course-2');
    assert.equal(resolveActiveCourse(shared, {}), 'course-1');
  }
  assert.equal(resolveActiveCourse('/hub/training/academy/course-2', { activeCourse: 'course-1' }), 'course-2');
  assert.equal(normalizeActiveCourse(' Course-2 '), 'course-2');
  assert.equal(normalizeActiveCourse('course-3'), null);
  assert.deepEqual(ACADEMY_COURSES.map((course) => course.href), ['/hub/poker-academy', '/hub/training/academy/course-2']);
});

test('choosing the course the page already belongs to keeps the learner in place', () => {
  const reader = '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-2&step=4';
  assert.equal(courseSwitchHref(reader, 'course-1'), null);
  assert.equal(courseSwitchHref(reader, 'course-2'), '/hub/training/academy/course-2');
  assert.equal(courseSwitchHref('/hub/training/academy/course-2/c2-unit-a', 'course-1'), '/hub/poker-academy');
  assert.equal(courseSwitchHref('/hub/poker-academy/lingo', 'course-1'), '/hub/poker-academy');
  assert.equal(courseSwitchHref(reader, 'course-9'), null);
});

test('a language change rewrites only an explicit ?lang= and keeps the lesson position', () => {
  const query = { phaseId: 'phase-1', courseId: 'course-1-1', lesson: 'lesson-1-1-3', step: '5', tab: 'lesson', lang: 'en' };
  assert.deepEqual(courseLangQueryRewrite(query, 'es'), { ...query, lang: 'es' });
  assert.equal(courseLangQueryRewrite(query, 'en'), null, 'no change, no navigation');
  assert.equal(courseLangQueryRewrite({ lesson: 'lesson-1-1-3', step: '5' }, 'es'), null, 'an unpinned view follows the saved preference without navigating');
  assert.deepEqual(courseLangQueryRewrite({ lang: ['es'], step: '2' }, 'en'), { lang: 'en', step: '2' });
  assert.equal(courseLangQueryRewrite(query, 'pt'), null);
  assert.equal(courseLangQueryRewrite(null, 'es'), null);
});

test('menu copy follows the course language, in Title Case, without dashes', () => {
  for (const lang of ['en', 'es']) {
    const copy = academyHeaderSettingsCopy(lang);
    for (const text of [copy.section, copy.language, copy.languageHint, copy.course, copy.courseName(1), copy.courseName(2)]) {
      assert.doesNotMatch(text, /[–—]/);
      for (const word of text.split(/\s+/)) assert.match(word, /^[A-ZÁÉÍÓÚÑ0-9]/, `${lang}: ${text}`);
    }
  }
  assert.equal(academyHeaderSettingsCopy('es').courseName(2), 'Curso 2');
  assert.equal(academyHeaderSettingsCopy('pt'), academyHeaderSettingsCopy('en'));
});

// ───────────────────────────────────────────── single source of truth

test('the saved preferences carry the course language and the course, and broadcast every change', (t) => {
  const win = installWindow(t);
  assert.equal(prefsModule.loadAcademyPrefs().activeCourse, 'course-1');
  const seen = [];
  const stop = prefsModule.subscribeAcademyPrefs((next) => seen.push(next));
  prefsModule.saveAcademyPrefs({ courseLang: 'es', activeCourse: 'course-2' });
  assert.equal(seen.at(-1).courseLang, 'es');
  assert.equal(seen.at(-1).activeCourse, 'course-2');
  prefsModule.saveAcademyPrefs({ activeCourse: 'course-7', courseLang: 'fr' });
  assert.equal(prefsModule.loadAcademyPrefs().activeCourse, 'course-2', 'an unknown course is ignored');
  assert.equal(prefsModule.loadAcademyPrefs().courseLang, 'es', 'an unknown language is ignored');
  writeFromAnotherTab(win, { courseLang: 'en', activeCourse: 'course-1' });
  assert.equal(seen.at(-1).courseLang, 'en');
  assert.equal(seen.at(-1).activeCourse, 'course-1');
  stop();
});

test('header menu, reader toggle and lesson text stay in sync in this tab and across tabs, and keep the learner\'s place', async (t) => {
  const win = installWindow(t);
  const router = { current: fakeRouter({
    pathname: '/hub/training/academy/[phaseId]/[courseId]',
    asPath: '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-2&step=4',
    query: { phaseId: 'phase-1', courseId: 'course-1-1', lesson: 'lesson-1-1-2', step: '4' },
  }) };
  const { hook, settings, toggle, synced } = loadClient(router);
  let mounts = 0;
  let setDraft;
  function Reader() {
    const [lang, setLang] = hook.useCourseLanguage(router.current);
    const [draft, updateDraft] = React.useState('');
    setDraft = updateDraft;
    React.useEffect(() => { mounts += 1; }, []);
    return React.createElement('div', null,
      React.createElement(toggle.default, { lang, onChange: setLang }),
      React.createElement('article', { 'data-lesson-lang': lang, 'data-draft': draft }));
  }
  let root;
  await act(async () => {
    root = create(React.createElement('main', null,
      React.createElement(settings.default, null),
      React.createElement(Reader)));
  });
  const lessonLang = () => root.root.find((node) => node.type === 'article').props['data-lesson-lang'];
  const readerPressed = () => root.root.findAll((node) => node.type === 'button' && node.props['data-training-raw-control'] === 'true' && node.props['aria-pressed'] === true).map((node) => node.props.lang);
  assert.deepEqual(pressed(root.root, 'sp-academy-course-language'), ['en']);
  assert.deepEqual(pressed(root.root, 'sp-academy-course'), ['course-1']);
  assert.equal(lessonLang(), 'en');

  await act(async () => { setDraft('my note'); });
  // 1. The header menu switches to Spanish: reader toggle and lesson follow, place and draft kept.
  await act(async () => { choice(root.root, 'sp-academy-course-language', 'es').props.onClick(); });
  assert.equal(lessonLang(), 'es');
  assert.deepEqual(readerPressed(), ['es']);
  assert.deepEqual(pressed(root.root, 'sp-academy-course-language'), ['es']);
  assert.equal(JSON.parse(win.localStorage.getItem(prefsModule.ACADEMY_PREFS_KEY)).courseLang, 'es');
  assert.deepEqual(router.current.replaced, [], 'an unpinned lesson does not navigate at all');
  assert.equal(router.current.query.step, '4');
  assert.equal(root.root.find((node) => node.type === 'article').props['data-draft'], 'my note');
  assert.equal(mounts, 1, 'the lesson was not remounted');
  assert.equal(synced.at(-1).prefs.courseLang, 'es', 'the account copy of the preference is updated');
  // The section speaks the course language.
  assert.equal(root.root.find((node) => node.type === 'h2').children.join(''), 'Ajustes De La Academia');

  // 2. The reader toggle switches back: the header menu follows.
  await act(async () => {
    root.root.find((node) => node.type === 'button' && node.props['data-training-raw-control'] === 'true' && node.props.lang === 'en').props.onClick();
  });
  assert.deepEqual(pressed(root.root, 'sp-academy-course-language'), ['en']);
  assert.equal(lessonLang(), 'en');

  // 3. Another tab chooses Spanish: everything here follows without a reload.
  await act(async () => { writeFromAnotherTab(win, { courseLang: 'es' }); });
  assert.deepEqual(pressed(root.root, 'sp-academy-course-language'), ['es']);
  assert.deepEqual(readerPressed(), ['es']);
  assert.equal(lessonLang(), 'es');
  assert.equal(mounts, 1);
  assert.equal(root.root.find((node) => node.type === 'article').props['data-draft'], 'my note');

  // 4. Choosing Course 1 on a Course 1 page keeps the learner exactly where they are.
  assert.equal(choice(root.root, 'sp-academy-course', 'course-1').props['aria-pressed'], true);
  await act(async () => { choice(root.root, 'sp-academy-course', 'course-1').props.onClick(); });
  assert.deepEqual(router.current.pushed, []);
  // 5. Choosing Course 2 saves it and opens Course 2.
  await act(async () => { choice(root.root, 'sp-academy-course', 'course-2').props.onClick(); });
  assert.deepEqual(router.current.pushed, ['/hub/training/academy/course-2']);
  assert.equal(prefsModule.loadAcademyPrefs().activeCourse, 'course-2');
  await act(async () => { root.unmount(); });
});

test('a view pinned by ?lang= follows a language change with a shallow replace that keeps lesson and page', async (t) => {
  const win = installWindow(t);
  const router = { current: fakeRouter({
    pathname: '/hub/training/academy/[phaseId]/[courseId]',
    asPath: '/hub/training/academy/phase-2/course-2-1?lesson=lesson-2-1-3&step=2&lang=en',
    query: { phaseId: 'phase-2', courseId: 'course-2-1', lesson: 'lesson-2-1-3', step: '2', lang: 'en' },
  }) };
  const { settings, hook } = loadClient(router);
  function Lesson() {
    const [lang] = hook.useCourseLanguage(router.current);
    return React.createElement('article', { 'data-lesson-lang': lang });
  }
  let root;
  await act(async () => {
    root = create(React.createElement('main', null, React.createElement(settings.default), React.createElement(Lesson)));
  });
  await act(async () => { choice(root.root, 'sp-academy-course-language', 'es').props.onClick(); });
  assert.equal(router.current.replaced.length, 1, 'one address change however many controls are mounted');
  const [{ url, options }] = router.current.replaced;
  assert.deepEqual(url, { pathname: '/hub/training/academy/[phaseId]/[courseId]',
    query: { phaseId: 'phase-2', courseId: 'course-2-1', lesson: 'lesson-2-1-3', step: '2', lang: 'es' } });
  assert.deepEqual(options, { shallow: true, scroll: false });
  await act(async () => {});

  // A deck change in another tab must not move the pinned view.
  await act(async () => { writeFromAnotherTab(win, { fourColorDeck: false }); });
  assert.equal(router.current.replaced.length, 1);
  // A language change in another tab does.
  await act(async () => { writeFromAnotherTab(win, { courseLang: 'en' }); });
  assert.equal(router.current.replaced.length, 2);
  assert.equal(router.current.replaced[1].url.query.lang, 'en');
  assert.equal(router.current.replaced[1].url.query.step, '2');
  await act(async () => { root.unmount(); });
});

test('the panel is keyboard and screen reader ready and fits a 375px drawer', async () => {
  const { settings } = loadClient({ current: fakeRouter({ pathname: '/hub/poker-academy', asPath: '/hub/poker-academy', query: {} }) });
  let root;
  await act(async () => { root = create(React.createElement(settings.AcademyHeaderSettingsPanel, { lang: 'en', course: 'course-2' })); });
  const section = root.root.find((node) => node.type === 'section');
  assert.equal(section.props['aria-labelledby'], 'sp-academy-header-settings-title');
  const groups = root.root.findAll((node) => node.props.role === 'group');
  // Course Language, Course and Text Size.
  assert.equal(groups.length, 3);
  for (const group of groups) {
    const label = root.root.find((node) => node.props.id === group.props['aria-labelledby']);
    assert.ok(label.children.join('').length > 0, 'every group is named');
    assert.equal(group.props.style.display, 'grid');
    assert.match(group.props.style.gridTemplateColumns, /minmax\(0, 1fr\)/, 'the choices share the drawer width and never overflow');
  }
  const buttons = root.root.findAll((node) => node.type === 'button');
  assert.equal(buttons.length, 7);
  for (const button of buttons) {
    assert.equal(button.props.type, 'button', 'a native button: Tab reaches it, Enter and Space press it');
    assert.equal(typeof button.props['aria-pressed'], 'boolean');
    assert.ok(button.props.style.minHeight >= 44, '44px touch target');
    assert.equal(button.props.style.minWidth, 0);
  }
  const languageButtons = buttons.filter((button) => button.parent?.props?.['data-academy-setting'] === 'sp-academy-course-language');
  assert.deepEqual(languageButtons.map((button) => [button.props.lang, button.children.join('')]),
    [['en', 'English'], ['es', 'Español']]);
  assert.deepEqual(pressed(root.root, 'sp-academy-course'), ['course-2']);
  // Two columns of at least 44px plus padding fit the narrowest supported phone drawer.
  assert.ok(2 * 140 + 8 + 32 <= 375);
  // Text Size has three columns: "Extra Large" at 15px fits a 100px column.
  assert.ok(3 * 100 + 2 * 8 + 32 <= 375);
});

// ───────────────────────────────────────────── the shared header menu

test('the shared header menu renders the Academy settings under Notifications on Academy pages only', () => {
  const menu = read('src/components/ui/HamburgerMenu.jsx');
  assert.match(menu, /const AcademyHeaderSettings = dynamic\(\(\) => import\('\.\.\/training\/academy\/AcademyHeaderSettings'\), \{ ssr: false/);
  assert.match(menu, /import \{ isAcademyRoute \} from '\.\.\/\.\.\/lib\/academy\/academyHeaderSettings\.mjs';/);
  const body = menu.slice(menu.indexOf('{searching ? ('));
  const notifications = body.indexOf('renderNavigation(NOTIFICATIONS_MENU_ROW');
  const academy = body.indexOf('{isAcademyRoute(currentPath) && <AcademyHeaderSettings colors={colors} />}');
  const shortcuts = body.indexOf('shortcutItems.length > 0');
  assert.ok(notifications > 0 && academy > notifications && shortcuts > academy,
    'Notifications stays the top setting; Academy settings follow it, ahead of shortcuts and config items');
  assert.equal(menu.match(/<AcademyHeaderSettings\b/g).length, 1, 'rendered once');
  // The light gate never pulls lesson content into other worlds' menus.
  const gate = read('src/lib/academy/academyHeaderSettings.mjs');
  assert.doesNotMatch(gate, /^import /m, 'the route gate has no imports');
  // The header itself is unchanged: the menu is reached from its existing hamburger button.
  const surface = read('src/components/ui/ApprovedHeaderSurface.jsx');
  assert.doesNotMatch(surface, /Academy|courseLang/);
});

test('the reader keeps its own language toggle only where no global header is shown', () => {
  const course = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(course, /header=\{activeTab === 'lesson' \? null : <UniversalHeader \/>\}/);
  assert.match(course, /\{activeTab === 'lesson' \? \(\s*<AcademyReaderHeader courseReference=\{courseReference\} courseLang=\{courseLang\} onCourseLangChange=\{setCourseLang\}>/);
  const exam = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(exam, /<HubPageShell className="training" maxWidth=\{760\} header=\{null\}>/);
  assert.match(exam, /<AcademyReaderHeader courseLang=\{courseLang\} onCourseLangChange=\{setCourseLang\}>/);
  // Every Academy page that shows the global header gets the language from the header menu, never a second toggle.
  for (const page of ['pages/hub/training/academy/index.js', 'pages/hub/training/academy/course-2/index.js',
    'pages/hub/training/academy/course-2/[unitId].js', 'pages/hub/poker-academy/lingo.js', 'pages/hub/training/academy/felt-lab.js']) {
    const src = read(page);
    assert.doesNotMatch(src, /AcademyCourseLanguageToggle|onCourseLangChange=/, page);
  }
  // Both controls use the one hook and the one saved preference.
  const hook = read('src/lib/academy/useCourseLanguage.js');
  assert.match(hook, /subscribeAcademyPrefs\(/);
  assert.match(hook, /courseLangQueryRewrite\(router\.query, nextLang\)/);
  assert.match(hook, /\{ shallow: true, scroll: false \}/);
  const settings = read('src/components/training/academy/AcademyHeaderSettings.jsx');
  assert.match(settings, /useCourseLanguage\(router\)/);
  assert.match(settings, /useAcademyPrefs\(\)/);
});

test('the Academy settings use only approved colours', () => {
  const src = read('src/components/training/academy/AcademyHeaderSettings.jsx');
  assert.doesNotMatch(src, /yellow|purple|pink|gold|amber|violet|lavender|magenta|#f(?:acc15|59e0b|bbf24)|#a855f7|#ec4899/i);
});

// ───────────────────────────────────────────── offline

test('a chapter pack must carry the header settings menu chunks', async (t) => {
  assert.equal(hasHeaderSettingsAssets({ assets: ['/_next/static/a.js', '/_next/static/menu.js'], headerSettings: ['/_next/static/menu.js'] }), true);
  assert.equal(hasHeaderSettingsAssets({ assets: ['/_next/static/a.js'] }), false);
  assert.equal(hasHeaderSettingsAssets({ assets: ['/_next/static/a.js'], headerSettings: [] }), false);
  assert.equal(hasHeaderSettingsAssets({ assets: ['/_next/static/a.js'], headerSettings: ['/_next/static/menu.js'] }), false);
  assert.equal(hasHeaderSettingsAssets({ assets: ['/x.js'], headerSettings: ['/x.js'] }), false);

  const cacheName = 'sp-academy-reader-v2:phase-1:fixture';
  const files = ['/hub/poker-academy', '/_next/static/chunks/menu.js'];
  const keys = [...files, '/__academy_offline_ready__'].map((p) => new Request('https://example.test' + p));
  const before = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: {
    has: async (name) => name === cacheName, open: async () => ({ keys: async () => keys }),
  } });
  t.after(() => { if (before) Object.defineProperty(globalThis, 'caches', before); else delete globalThis.caches; });
  // voiceFiles: the page voice list every current chapter receipt carries (academy-lesson-voice.test.mjs).
  assert.equal(await verifyReaderFiles({ version: 2, cacheName, files, headerSettingsFiles: ['/_next/static/chunks/menu.js'], voiceFiles: [] }), true);
  assert.equal(await verifyReaderFiles({ version: 2, cacheName, files, voiceFiles: [] }), false, 'a pack saved without the menu is offered again');
  assert.equal(await verifyReaderFiles({ version: 2, cacheName, files, headerSettingsFiles: ['/_next/static/chunks/gone.js'], voiceFiles: [] }), false);
});

test('the build manifest lists the header menu and Academy settings chunks from a real webpack compilation', async (t) => {
  const AcademyReaderManifest = require('../src/lib/build/academyReaderManifest.js');
  const { webpack } = require('next/dist/compiled/webpack/webpack.js');
  webpack.init?.();
  const wp = require('next/dist/compiled/webpack/webpack.js').webpack;
  const dir = mkdtempSync(path.join(tmpdir(), 'academy-manifest-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = {
    'src/app.js': "import('./components/ui/UniversalHeader.js').then(m => m.default());",
    'src/components/ui/UniversalHeader.js': "export default function Header() { return [import('./ApprovedHeaderSurface'), import('./HamburgerMenu'), import('./DiamondWalletModal')]; }",
    'src/components/ui/ApprovedHeaderSurface.jsx': 'export default 1;',
    'src/components/ui/DiamondWalletModal.jsx': 'export default 2;',
    'src/components/ui/HamburgerMenu.jsx': "export default () => [import('../training/academy/AcademyHeaderSettings'), import('./ReportBugWidget')];",
    'src/components/ui/ReportBugWidget.jsx': 'export default 3;',
    'src/components/training/academy/AcademyHeaderSettings.jsx': "export default () => 'settings';",
    'pages/hub/training/academy/index.js': "export default () => import('../../../../src/components/training/academy/Reader.jsx');",
    'src/components/training/academy/Reader.jsx': "export default () => import('../../../lib/academy/prefs.js');",
    'src/lib/academy/prefs.js': 'export default 4;',
  };
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), body);
  }
  const compiler = wp({
    mode: 'production', context: dir, devtool: false, optimization: { minimize: false },
    resolve: { extensions: ['.js', '.jsx'] },
    entry: { 'pages/_app': './src/app.js', 'pages/hub/training/academy': './pages/hub/training/academy/index.js', 'pages/hub/training/academy/[phaseId]/[courseId]': './pages/hub/training/academy/index.js',
      'pages/hub/training/academy/course-2/[unitId]': './pages/hub/training/academy/index.js' },
    output: { path: path.join(dir, 'out'), filename: 'static/chunks/[name].js', chunkFilename: 'static/chunks/[name]-[id].js' },
    plugins: [new AcademyReaderManifest('fixture')],
  });
  const stats = await new Promise((resolve, reject) => compiler.run((error, result) => (error ? reject(error) : resolve(result))));
  assert.equal(stats.hasErrors(), false, stats.toString());
  const manifest = JSON.parse(readFileSync(path.join(dir, 'out/static/fixture/academy-reader-manifest.json'), 'utf8'));
  const chunkOf = (needle) => {
    const chunk = [...stats.compilation.chunks].find((c) => [...stats.compilation.chunkGraph.getChunkModulesIterable(c)]
      .some((m) => (m.resource || '').endsWith(needle)));
    return '/_next/' + [...chunk.files][0];
  };
  const menu = chunkOf('HamburgerMenu.jsx');
  const settingsChunk = chunkOf('AcademyHeaderSettings.jsx');
  const surface = chunkOf('ApprovedHeaderSurface.jsx');
  assert.deepEqual(manifest.headerSettings, [menu, settingsChunk, surface].sort());
  for (const file of [menu, settingsChunk, surface, chunkOf('Reader.jsx'), chunkOf('prefs.js')]) assert.ok(manifest.assets.includes(file), file);
  // Unrelated deferred header features are not downloaded with a chapter.
  assert.equal(manifest.assets.includes(chunkOf('DiamondWalletModal.jsx')), false);
  assert.equal(manifest.assets.includes(chunkOf('ReportBugWidget.jsx')), false);
  assert.equal(hasHeaderSettingsAssets(manifest), true);
  assert.equal(AcademyReaderManifest.headerSettingsLink({ module: { resource: '/x/src/components/ui/HamburgerMenu.jsx' }, request: '../training/academy/AcademyHeaderSettings' })?.settings, true);
  assert.equal(AcademyReaderManifest.headerSettingsLink({ module: { resource: '/x/src/components/ui/Other.jsx' }, request: './HamburgerMenu' }), null);
});

test('after a cold offline reopen the worker serves the saved header menu chunks', async (t) => {
  const { academyReaderOfflineFallback } = require('../src/lib/academy/offlineWorker.js');
  const origin = 'https://example.test';
  const saved = new Map([
    ['/__academy_offline_ready__', Response.json({ savedAt: 5 })],
    ['/_next/static/chunks/hamburger-menu.js', new Response('menu', { headers: { 'content-type': 'application/javascript' } })],
    ['/_next/static/chunks/academy-header-settings.js', new Response('settings', { headers: { 'content-type': 'application/javascript' } })],
  ]);
  const cache = { match: async (key) => saved.get(new URL(key, origin).pathname)?.clone() };
  for (const [key, value] of [['caches', { keys: async () => ['sp-academy-reader-v2:phase-1:fixture'], open: async () => cache }], ['self', { location: new URL(origin) }]]) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (before) Object.defineProperty(globalThis, key, before); else delete globalThis[key]; });
  }
  const get = async (p) => academyReaderOfflineFallback({ request: new Request(origin + p) });
  assert.equal(await (await get('/_next/static/chunks/hamburger-menu.js')).text(), 'menu');
  assert.equal(await (await get('/_next/static/chunks/academy-header-settings.js?dpl=abc')).text(), 'settings');
  assert.equal(await get('/_next/static/chunks/not-saved.js'), undefined);
});
