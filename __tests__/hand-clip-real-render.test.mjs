// THE REAL RENDER (2026-12-10). Every other hand clip test drives the cron
// with a fake browser. This one launches the browser the route launches:
// launchChromium() from pages/api/cron/render-hand-clips.js, which is the
// packed Chromium (@sparticuz/chromium) driven by the production driver
// (puppeteer-core), with the route's own arguments. The real handler then
// runs the whole path against it: inject, goto, the plan, one seek and one
// Page.captureScreenshot per frame, the real ffmpeg encode, the real poster.
// Only the edges that leave the machine are stood in for: the service client
// (a fake that records the calls), the storage upload (it keeps the bytes)
// and the clip page itself, which is answered from a fixture that speaks the
// page contract (window.__SP_CLIP__ in, [data-clip-state], [data-clip-step]
// and window.__spClip out) because the Club Arena replayer is not in this
// repository and a test must not read production.
//
// It exists because the driver was replaced (puppeteer-core 24, CommonJS, to
// 25, ES module) to clear ten High advisories, and a driver swap is only
// proven by a browser that starts and a frame that comes back.
//
// OPT-IN: HAND_CLIP_REAL_RENDER=1 on linux x64. executablePath() inflates
// about 200 MB of Chromium into /tmp wherever it runs, which is why
// hand-clip-config.test.mjs never calls it; the default run of this file
// only checks that the driver loads the way the route loads it.
//
//     HAND_CLIP_REAL_RENDER=1 node --test __tests__/hand-clip-real-render.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createHandler, launchChromium } from '../pages/api/cron/render-hand-clips.js';
import { CLIP_HEIGHT, CLIP_PAGE_URL, CLIP_WIDTH } from '../src/lib/server/handClipRender.js';

const requireFromRepo = createRequire(new URL('../package.json', import.meta.url));
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const REAL = process.env.HAND_CLIP_REAL_RENDER === '1' && process.platform === 'linux' && process.arch === 'x64';
const SKIP_REASON = 'set HAND_CLIP_REAL_RENDER=1 on linux x64 to launch the packed Chromium (it inflates about 200 MB into /tmp)';

const HERO = '44444444-4444-4444-8444-444444444444';
const OTHER = '22222222-2222-4222-8222-222222222222';
const JOB = {
  id: 'a1b2c3d4-0000-4000-8000-0000000000c1',
  hand_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  author_id: HERO,
  kind: 'user',
  style: 'felt-720p',
  state: 'rendering',
  auto_publish: false,
};
const HAND = {
  id: JOB.hand_id,
  table_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  hand_number: 8,
  game_variant: 'holdem',
  players: [{ userId: HERO, seat: 1 }, { userId: OTHER, seat: 2 }],
  hole_cards: {},
};
/* Six frames, 17,000 ms of beats and a 1,500 ms hold: inside [15 s, 40 s]. */
const BEATS = [3000, 3000, 3000, 3000, 3000, 2000];
const HOLD_MS = 1500;
const PLANNED_MS = BEATS.reduce((a, b) => a + b, 0) + HOLD_MS;

/**
 * The clip page contract, and nothing of the replayer's look: a full frame
 * whose colour and text change with every sought frame, so a still that is
 * blank, repeated or taken before the commit is visible in the bytes. It
 * prints the injected payload's hero and table name, which only reach the
 * page through evaluateOnNewDocument.
 */
const FIXTURE_PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:${CLIP_WIDTH}px;height:${CLIP_HEIGHT}px;overflow:hidden;font-family:sans-serif}
#stage{width:${CLIP_WIDTH}px;height:${CLIP_HEIGHT}px;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff}
#step{font-size:320px;font-weight:700}#who{font-size:36px}#bar{height:60px;background:#fff;align-self:flex-start}
</style></head><body><div id="stage" data-clip-state="loading" data-clip-step="-1">
<div id="step"></div><div id="who"></div><div id="bar"></div></div><script>
(function(){
  var p = window.__SP_CLIP__ || null;
  var beats = ${JSON.stringify(BEATS)};
  var stage = document.getElementById('stage');
  var hues = [0, 55, 110, 165, 220, 275];
  function paint(i){
    stage.style.background = 'hsl(' + hues[i % hues.length] + ', 70%, 28%)';
    document.getElementById('step').textContent = String(i + 1);
    document.getElementById('who').textContent = p ? (p.tableName + ' / ' + p.heroId + ' / ' + p.style) : 'NO PAYLOAD';
    document.getElementById('bar').style.width = Math.round(${CLIP_WIDTH} * (i + 1) / beats.length) + 'px';
    stage.setAttribute('data-clip-step', String(i));
  }
  window.__spClip = { frames: beats.length, rate: 1, beats: beats, holdMs: ${HOLD_MS}, plannedMs: ${PLANNED_MS},
    seek: function(i){ if (!Number.isInteger(i) || i < 0 || i >= beats.length) return false; paint(i); return true; } };
  stage.setAttribute('data-clip-state', p && p.v === 1 && p.row && p.row.id ? 'ready' : 'error');
})();
</script></body></html>`;

function makeSupa() {
  const calls = { rpc: [], inserts: [] };
  return {
    calls,
    rpc: async (name, args) => {
      calls.rpc.push({ name, args });
      if (name === 'fn_hand_clip_claim') return { data: JOB, error: null };
      if (name === 'fn_hand_clip_finish') return { data: { ...JOB, state: args.p_state, error: args.p_error }, error: null };
      return { data: null, error: { message: `unexpected rpc ${name}` } };
    },
    from: (table) => ({
      insert: async (row) => { calls.inserts.push({ table, row }); return { data: null, error: null }; },
    }),
  };
}

function makeRes() {
  const res = { statusCode: null, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
}

/** The route's own browser, with the one clip page URL answered from the fixture and every other request refused. */
function launchWithFixturePage(seen) {
  return async () => {
    const browser = await launchChromium();
    seen.version = await browser.version();
    const newPage = browser.newPage.bind(browser);
    browser.newPage = async (...args) => {
      const page = await newPage(...args);
      await page.setRequestInterception(true);
      page.on('request', (request) => {
        seen.requests.push(request.url());
        if (request.url() === CLIP_PAGE_URL) {
          request.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: FIXTURE_PAGE }).catch(() => {});
        } else {
          request.abort().catch(() => {});
        }
      });
      return page;
    };
    return browser;
  };
}

test('the driver loads the way the route loads it: a dynamic import of an ES module with launch()', async () => {
  const driverPkg = JSON.parse(read('node_modules/puppeteer-core/package.json'));
  assert.equal(driverPkg.type, 'module', 'puppeteer-core 25 and later is an ES module');
  const mod = await import('puppeteer-core');
  const puppeteer = mod && mod.default ? mod.default : mod;
  assert.equal(typeof puppeteer.launch, 'function');
  assert.equal(typeof launchChromium, 'function', 'the route exports the launch it uses');
  const source = read('pages/api/cron/render-hand-clips.js');
  assert.match(source, /await import\('puppeteer-core'\)/);
  const code = source.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  assert.doesNotMatch(code, /require\('puppeteer-core'\)/, 'Next refuses a require() of an ESM external in the Pages Router');
  assert.doesNotMatch(code, /['"]puppeteer['"]/, 'the route never loads the full puppeteer package, which is a devDependency');
});

test('the real handler renders a clip in the packed Chromium: one distinct still per frame, a real MP4 and a real poster', { skip: REAL ? false : SKIP_REASON, timeout: 240000 }, async () => {
  const sharp = requireFromRepo('sharp');
  const ffprobe = requireFromRepo('@ffprobe-installer/ffprobe').path;
  const tmpRoot = mkdtempSync(join(tmpdir(), 'p9-real-render-'));
  const savedSecret = process.env.CRON_SECRET;
  const hadRequire = Object.prototype.hasOwnProperty.call(globalThis, 'require');
  const savedRequire = globalThis.require;
  // The route's ffmpeg adapter calls require(), which webpack supplies in the
  // build and a bare ES module under node does not; it is lent for this test only.
  globalThis.require = requireFromRepo;
  process.env.CRON_SECRET = 'real-render-cron-secret';
  const supa = makeSupa();
  const seen = { version: null, requests: [] };
  const uploads = [];
  const stills = [];
  const logs = [];
  try {
    const res = makeRes();
    await createHandler({
      supa,
      launch: launchWithFixturePage(seen),
      fetchHand: async () => ({ hand: HAND, facts: null, discard: null, table: { name: 'Main Street' } }),
      upload: async (path, body, contentType) => {
        // The stills are still in the work directory when the first upload happens.
        if (stills.length === 0) {
          const work = join(tmpRoot, JOB.id);
          for (const f of readdirSync(work).filter((n) => /^f_\d+\.jpg$/.test(n)).sort()) stills.push(readFileSync(join(work, f)));
        }
        uploads.push({ path, body: Buffer.from(body), contentType });
      },
      log: (msg) => logs.push(String(msg)),
      tmpRoot,
    })({ headers: { authorization: 'Bearer real-render-cron-secret' } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.job.reason, null, `the render failed: ${res.body.job.reason} ${logs.join(' | ')}`);
    assert.equal(res.body.job.state, 'ready');
    assert.deepEqual({ ok: res.body.ok, rendered: res.body.rendered, frames: res.body.job.frames, duration_ms: res.body.job.duration_ms },
      { ok: true, rendered: 1, frames: BEATS.length, duration_ms: PLANNED_MS });

    // The browser is the packed one, and the only page it was allowed to open is the clip page.
    const chromiumVersion = JSON.parse(read('node_modules/@sparticuz/chromium/package.json')).version.split('.')[0];
    assert.match(seen.version, new RegExp(`^HeadlessChrome/${chromiumVersion}\\.`), `launched ${seen.version}`);
    assert.equal(seen.requests[0], CLIP_PAGE_URL);

    // One still per frame, each the full frame, none blank, no two alike.
    assert.equal(stills.length, BEATS.length);
    const means = [];
    for (const bytes of stills) {
      assert.deepEqual([bytes[0], bytes[1]], [0xff, 0xd8], 'a JPEG');
      const image = sharp(bytes);
      const meta = await image.metadata();
      assert.deepEqual([meta.width, meta.height], [CLIP_WIDTH, CLIP_HEIGHT]);
      const stats = await image.stats();
      assert.ok(stats.channels.some((c) => c.stdev > 5), 'the still is not one flat colour');
      means.push(stats.channels.map((c) => Math.round(c.mean)).join(','));
    }
    assert.equal(new Set(means).size, BEATS.length, `every frame painted its own picture: ${means.join(' | ')}`);

    // The uploads: the MP4 the real ffmpeg encoded and the poster it cut from it.
    assert.deepEqual(uploads.map((u) => [u.path, u.contentType]), [
      [`videos/${HERO}/hand-clip-${JOB.hand_id}-felt-720p.mp4`, 'video/mp4'],
      [`videos/${HERO}/hand-clip-${JOB.hand_id}-felt-720p.jpg`, 'image/jpeg'],
    ]);
    const [video, poster] = uploads;
    assert.ok(video.body.length > 10000, `the MP4 is ${video.body.length} bytes`);
    assert.equal(video.body.subarray(4, 8).toString('latin1'), 'ftyp');
    const probe = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,nb_frames:format=duration', '-of', 'json', '-i', 'pipe:0'], { input: video.body, maxBuffer: 1 << 24 }).toString());
    assert.deepEqual([probe.streams[0].codec_name, probe.streams[0].width, probe.streams[0].height], ['h264', CLIP_WIDTH, CLIP_HEIGHT]);
    const posterMeta = await sharp(poster.body).metadata();
    assert.deepEqual([posterMeta.format, posterMeta.width, posterMeta.height], ['jpeg', CLIP_WIDTH, CLIP_HEIGHT]);
    assert.ok((await sharp(poster.body).stats()).channels.some((c) => c.stdev > 5), 'the poster is not one flat colour');

    // The job was finished ready with what was rendered, and the fire was logged.
    const finish = supa.calls.rpc.filter((c) => c.name === 'fn_hand_clip_finish');
    assert.equal(finish.length, 1);
    assert.deepEqual([finish[0].args.p_state, finish[0].args.p_frames, finish[0].args.p_width, finish[0].args.p_height, finish[0].args.p_duration_ms, finish[0].args.p_error],
      ['ready', BEATS.length, CLIP_WIDTH, CLIP_HEIGHT, PLANNED_MS, null]);
    assert.equal(supa.calls.inserts.filter((i) => i.table === 'cron_execution_log').length, 1);
    console.log(`[hand-clip-real-render] ${seen.version}, puppeteer-core ${JSON.parse(read('node_modules/puppeteer-core/package.json')).version}: ${stills.length} stills, MP4 ${video.body.length} bytes (${probe.format.duration} s), poster ${poster.body.length} bytes, render ${res.body.job.render_ms} ms`);
  } finally {
    if (hadRequire) globalThis.require = savedRequire; else delete globalThis.require;
    if (savedSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = savedSecret;
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});
