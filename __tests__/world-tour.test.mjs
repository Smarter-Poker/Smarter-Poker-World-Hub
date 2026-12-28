import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SourceTextModule, createContext } from 'node:vm';

function read(file) {
  return readFileSync(new URL('../' + file, import.meta.url), 'utf8');
}
async function fixture() {
  const cache = new Map();
  const calls = [];
  const controller = new AbortController();
  let id = 'first';
  const setup = {
    world: 'poker',
    accountId: id,
    currentUser: () => id,
    token: () => 'fixture',
    signal: controller.signal,
  };
  const host = {
    open: async ({ world, claim }) => {
      if (claim && !(await claim())) return false;
      calls.push(world);
      return true;
    },
  };
  const replies = [];
  const window = { setTimeout: () => 1, clearTimeout() {}, SmarterFirstTable: host };
  const context = createContext({
    window,
    localStorage: { getItem: (k) => cache.get(k), setItem: (k, v) => cache.set(k, v) },
    fetch: async (url, init) => {
      assert.equal(url, '/api/hub/claim-tutorial');
      assert.equal(init.method, 'POST');
      assert.equal(init.headers.Authorization, 'Bearer fixture');
      assert.deepEqual(Object.keys(JSON.parse(init.body)), ['world']);
      assert.equal(init.signal, controller.signal);
      const reply = replies.shift();
      return { status: reply.status || 200, json: () => reply };
    },
    document: {
      createElement: () => ({ remove() {}, addEventListener() {} }),
      head: { appendChild: (tag) => tag.onerror() },
    },
  });
  const mod = new SourceTextModule(read('src/tutorials/worldTour.js'), { context });
  await mod.link(() => {
    throw new Error('Unexpected Import');
  });
  await mod.evaluate();
  return {
    guide: (id) => mod.namespace.openPageGuide(id, controller.signal),
    run: (options) => mod.namespace.startWorldTour({ ...setup, ...options }),
    cache,
    calls,
    window,
    replies,
    controller,
    switchUser: () => {
      id = 'second';
    },
  };
}

test('only the poker world tour runs; training and media overview tours are disabled', async () => {
  const { run, cache, calls, replies } = await fixture();
  replies.push({ admitted: true });
  assert.equal(await run(), true);
  assert.equal(await run(), false);
  assert.equal(cache.get('sp:tour:v1:poker:first'), '1');
  assert.equal(await run({ world: 'training' }), false);
  assert.equal(await run({ world: 'media' }), false);
  assert.equal(await run({ world: 'training', manual: true }), false);
  assert.equal(await run({ world: 'media', manual: true }), false);
  assert.equal(await run({ world: 'poker', manual: true }), true);
  assert.deepEqual(calls, ['poker', 'poker']);
  assert.equal(await run({ world: 'unknown', manual: true }), false);
});

test('a failed load, missing session, stale identity or inconclusive claim never consumes local entry', async () => {
  const { run, cache, calls, replies, window, switchUser, controller } = await fixture();
  replies.push({ status: 401 }, { status: 503 }, { admitted: 'yes' }, { admitted: true });
  assert.equal(await run({ token: () => null }), false);
  for (let i = 0; i < 3; i++) assert.equal(await run(), false);
  const host = window.SmarterFirstTable;
  delete window.SmarterFirstTable;
  await assert.rejects(run({ world: 'poker' }), /Unavailable/);
  window.SmarterFirstTable = host;
  const waiting = run();
  switchUser();
  assert.equal(await waiting, false);
  controller.abort();
  assert.equal(await run({ manual: true }), false);
  assert.equal(replies.length, 1);
  assert.equal(cache.size, 0);
  assert.deepEqual(calls, []);
});

test('each Hub destination has an individually playable guide with complete full-phone media', async () => {
  const { guideForPage } = await import('../src/tutorials/pageGuideRoutes.mjs');
  const guides = JSON.parse(read('src/tutorials/pageGuides.json'));
  const keys = [
    'bankroll-manager',
    'club-commander',
    'marketplace',
    'news',
    'personal-assistant',
    'poker-academy',
    'poker-near-me',
    'poker-tools',
    'preflop-charts',
    'social-media',
    'toke-tracker',
    'training',
    'trivia',
    'video-library',
  ];
  assert.deepEqual(Object.keys(guides).sort(), keys);
  assert.equal(guideForPage('/hub/diamond-store').id, 'marketplace');
  assert.equal(guideForPage('/hub/training/academy').id, 'poker-academy');
  assert.equal(guideForPage('/hub/training/academy/lesson'), null);
  const used = new Set();
  for (const [id, guide] of Object.entries(guides)) {
    if (id !== 'club-commander') assert.deepEqual(guideForPage(guide.path), { id, title: guide.title });
    assert.ok(guide.steps.length >= 5);
    for (const {
      key,
      img,
      ms,
      rect: [x, y, w, h],
      label,
      words,
    } of guide.steps) {
      assert.ok(key.startsWith(id + '-') && !used.has(key));
      used.add(key);
      assert.ok(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= 390 && y + h <= 844, key);
      assert.ok(label && words && ms > 1000);
      const image = readFileSync(new URL('../public/lessons/' + img + '.webp', import.meta.url));
      assert.equal(image.toString('ascii', 8, 12), 'WEBP');
      assert.ok(readFileSync(new URL('../public/lessons/' + key + '.mp3', import.meta.url)).length > 2048);
    }
  }
});

test('one tap cue per target in the poker tour and detailed lessons', () => {
  const lesson = read('public/first-table/host.js');
  assert.match(lesson, /animation:touch [^;}]+ 1 both}/);
  assert.match(read('src/styles/tutorial.css'), /animation: spTutorialPulse [^;]+ 1 both;/);
  assert.doesNotMatch(lesson, /animation:(?:touch|ping)[^;}]*infinite/);
});

test('install guides teach the correct browser, confirmation and installed product without a claim', async () => {
  const catalog = JSON.parse(read('public/first-table/install.json'));
  assert.deepEqual(Object.keys(catalog).sort(), ['arena-android', 'arena-iphone', 'hub-android', 'hub-iphone']);
  for (const [id, { title, steps }] of Object.entries(catalog)) {
    const ios = id.endsWith('iphone');
    const app = id.startsWith('hub') ? 'Smarter.Poker' : 'Poker Arena';
    assert.equal(title, (ios ? 'iPhone' : 'Android') + ' Web App');
    assert.deepEqual(steps.map(step => step.label), [
      'More Room For The Table',
      ...(ios
        ? ['Open In Safari', 'Tap Share', 'Tap Add To Home Screen', 'Turn On Open As Web App', 'Tap Add']
        : ['Open In Chrome', 'Tap The Three Dots', 'Tap Install And Create Shortcut', 'Choose Install', 'Tap Install']),
      'Tap ' + app,
    ]);
    for (const { key, img, ms, rect: [x, y, w, h], words } of steps) {
      assert.match(key, /^install-[a-z-]+-1$/);
      assert.match(img, /^install-[a-z-]+$/);
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 390 && y + h <= 844);
      assert.ok(ms > 1000 && words);
      assert.equal(readFileSync(new URL('../public/lessons/' + img + '.webp', import.meta.url)).toString('ascii', 8, 12), 'WEBP');
      assert.ok(readFileSync(new URL('../public/lessons/' + key + '.mp3', import.meta.url)).length > 2048);
    }
  }
  const { guide, window, controller, calls } = await fixture();
  const opened = [];
  window.SmarterFirstTable = { open: async ({ lesson }) => opened.push(lesson.title) };
  window.fetch = async (url, opts) => {
    assert.equal(url, '/first-table/install.json?v=1');
    assert.equal(opts.signal, controller.signal);
    return { ok: true, json: async () => catalog };
  };
  await guide('hub-iphone');
  await guide('hub-android');
  assert.deepEqual(opened, ['iPhone Web App', 'Android Web App']);
  assert.deepEqual(calls, []);
  window.fetch = async () => ({ ok: false });
  await assert.rejects(guide('hub-iphone'), /Unavailable/);
  window.fetch = async () => ({ ok: true, json: async () => ({}) });
  await assert.rejects(guide('hub-android'), /Unavailable/);
  window.fetch = async () => {
    controller.abort();
    return { ok: true, json: async () => catalog };
  };
  assert.equal(await guide('hub-android'), false);
  assert.equal(opened.length, 2);
});

test('a club link does not identify a player as a member of the example club', () => {
  const host = read('public/first-table/host.js');
  assert.match(host, /You’re Already In Your Club\. We’ll Use Kings Club As An Example/);
  assert.doesNotMatch(host, /Already Inside Kings Club/i);
});

test('Geeves opens on the Hub without replaying the sign-in spade, then teaches the current lobby order', () => {
  const host = read('public/first-table/host.js');
  assert.match(host, /cover\.src = file\('hub\.webp'\)/);
  assert.match(host, /case 'welcome':[\s\S]*?picture\('hub'\);\s*break;/);
  assert.doesNotMatch(host, /arrival\.(mp4|webp)|Cash Games On The Left|Tournaments On The Right/);
  assert.match(host, /tournaments = \[25, 351, 169, 46\]/);
  assert.match(host, /cash = \[196, 351, 169, 46\]/);
  assert.match(host, /photo\(key === 'board' \? 'mtt-top' : key\)/);
  assert.match(host, /lobbyTabs\(track, key, 346\)/);
});

test('voice state follows playback, stalls expire since the last progress and a tap replays the blocked line', async () => {
  const host = read('public/first-table/host.js');
  const readFunction = (name, next) => {
    const start = host.indexOf('function ' + name + '(');
    const end = host.indexOf('function ' + next + '(', start);
    assert.ok(start >= 0 && end > start);
    return host.slice(start, end);
  };
  let now = 0;
  let blocked = true;
  const player = {
    currentTime: 0,
    duration: 9.633,
    paused: true,
    pause() { this.paused = true; },
    async play() {
      if (blocked) throw new Error('Autoplay Denied');
      this.paused = false;
    },
  };
  const events = [];
  const sound = { setAttribute() {}, toggleAttribute() {} };
  const context = createContext({
    player, sound, document: { hidden: false }, dialog: { open: true },
    performance: { now: () => now }, caption: { style: {} }, voiceLines: { welcome: ['Welcome'] },
    requestAnimationFrame() {}, advance() { events.push('advanced'); },
    go(index, line) { events.push([index, line]); },
  });
  const module = new SourceTextModule(`
    let seq=1, index=0, line='welcome', voiceAttempt=0, position=0, progressAt=0,
      clock=0, last=0, duration=9633, tasks=[], raf, notice='', noticeY=0,
      quiet=false, released=false, lesson, dragging=false, muted=false, playing=false, denied=false;
    ${readFunction('tick', 'announce')}
    ${readFunction('voiceUnavailable', 'chime')}
    ${host.slice(host.indexOf('sound.onclick ='), host.indexOf('document.addEventListener(', host.indexOf('sound.onclick =')))}
    export { narrate, tick, captions };
  `, { context });
  await module.link(() => { throw new Error('Unexpected Import'); });
  await module.evaluate();
  const { narrate, tick, captions } = module.namespace;
  narrate();
  captions();
  assert.notEqual(sound.textContent, 'Sound On');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sound.textContent, 'Hear Geeves');
  now = 5100;
  tick(now);
  sound.onclick();
  assert.deepEqual(events, [[0, 'welcome']]);
  blocked = false;
  narrate();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sound.textContent, 'Sound On');
  for (let i = 0; i < 3; i++) {
    player.currentTime += 0.1;
    tick(now += 3000);
  }
  assert.equal(player.paused, false);
  tick(now += 4501);
  assert.equal(player.paused, true);
  assert.equal(sound.textContent, 'Hear Geeves');
});
