// ----------------------------------------------------------------------------
// THE BUILD COMPILES IN A WORKER (law, 2026-11-28)
//
// Every hub-vanguard production build from f2412480 (#3299) to f0d956a9 was
// SIGKILLed by Vercel's 4-core / 8 GB Standard Build Machine (exit 137, "Out
// of Memory event detected"). The cause was not #3299's 1,100 lines. It was
// where webpack ran: Next only compiles in a child process that exits when it
// is done if next.config.js has NO custom webpack() - ours has one - so all
// three compilers ran in the main `next build` process and everything they
// allocated was still held when page-data collection forked three workers.
//
// Measured with scripts/ci/measure-build-memory.py (whole process tree, the
// way the container counts it), warm cache from the previous deployment as on
// Vercel: see .agent/audits/2026-11-28-build-oom-root-cause.md for the table.
//
// These assertions read the real files. They do not run a build.
// ----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function experimentalBlock(cfg) {
  const start = cfg.indexOf('experimental: {');
  assert.ok(start > 0, 'next.config.js must have an experimental block');
  let depth = 0;
  for (let i = cfg.indexOf('{', start); i < cfg.length; i += 1) {
    if (cfg[i] === '{') depth += 1;
    if (cfg[i] === '}') { depth -= 1; if (depth === 0) return cfg.slice(start, i + 1); }
  }
  throw new Error('unterminated experimental block');
}

test('a custom webpack() does not silently move compilation into the main process', () => {
  const cfg = read('next.config.js');
  const block = experimentalBlock(cfg);
  // Next 16: useBuildWorker = webpackBuildWorker || (undefined && !config.webpack).
  // With a webpack() present, only an explicit true keeps the worker.
  assert.match(cfg, /\n  webpack: \(config/, 'premise: next.config.js has a custom webpack()');
  assert.match(block, /\n\s*webpackBuildWorker: true,/,
    'experimental.webpackBuildWorker must be true while next.config.js has a webpack(): without it every ' +
    'compiler runs in the main next build process and production builds are OOM-killed (exit 137)');
  assert.doesNotMatch(cfg, /webpackBuildWorker:\s*(false|process\.env)/, 'no switch that turns the worker off');
});

test('server minification stays off, MinifyPlugin concurrency is bounded, disk cache drops memory generations, and prerender source maps stay off (2026-12-15 3x OOM)', () => {
  // Re-measured 2026-12-16 after 3 Vercel Standard (4-core / 8 GB) builds
  // SIGKILLed the webpack client worker (dpl_5BXmYgzDnQGTpX7bMoem4Yq4WWi1,
  // dpl_Dc3Vx9Y1gCW53KuUwEun6qtmnNRU, dpl_DBaWv1kK3FiLMuAHnh6HsBvwXg1G):
  // baseline cold CI reached 6,015 MB PSS / 6,134 MB RSS (run 49843322174),
  // and experimental.webpackMemoryOptimizations: true regressed cold CI to
  // 6,357 MB PSS / 6,476 MB RSS (run 49850271417, +342 MB worse).
  // Root causes fixed:
  //   1. experimental.serverMinification: false avoids running Rust SWC
  //      minification on 1,543 server-only Node.js bundles (never shipped to browsers).
  //   2. scripts/patch-next.js Patch 1b bounds MinifyPlugin's pLimit(Infinity)
  //      to libuv's threadpool width (4, clamped 2..8) so all 1,000+ client chunks
  //      are never materialized into native SWC buffers simultaneously.
  //   3. config.cache.maxMemoryGenerations = 0 stops deserialized warm cache
  //      packs from being retained doubly in RAM; enablePrerenderSourceMaps: false
  //      prevents prerender source-map bloat across 1,177 static routes.
  const cfg = read('next.config.js');
  const exp = experimentalBlock(cfg);
  assert.match(
    exp,
    /\n\s*serverMinification: false,/,
    'experimental.serverMinification must stay false so the server webpack worker does not SWC-minify 1,543 server bundles'
  );
  assert.doesNotMatch(
    exp,
    /\n\s*webpackMemoryOptimizations:\s*true/,
    'experimental.webpackMemoryOptimizations: true must stay off (empirically measured +138 MB on Nov 28 and +342 MB on Dec 16)'
  );
  assert.match(
    cfg,
    /\n\s*enablePrerenderSourceMaps: false,/,
    'enablePrerenderSourceMaps must stay false to avoid prerender source-map RAM bloat'
  );
  assert.match(
    cfg,
    /config\.cache\.maxMemoryGenerations\s*=\s*0;/,
    'production filesystem webpack cache must set maxMemoryGenerations = 0 so deserialized cache packs are not held doubly in RAM'
  );
  const patchScript = read('scripts/patch-next.js');
  assert.match(
    patchScript,
    /const limit = \(0, _plimit\.default\)\(Infinity\);/,
    'scripts/patch-next.js must target Next MinifyPlugin CJS pLimit(Infinity)'
  );
  assert.match(
    patchScript,
    /const limit = \(0, _plimit\.default\)\(Math\.max\(2, Math\.min\(8, Number\(process\.env\.UV_THREADPOOL_SIZE\) \|\| 4\)\)\);/,
    'scripts/patch-next.js must bound MinifyPlugin concurrency to libuv threadpool width (2..8)'
  );
  const pkg = JSON.parse(read('package.json'));
  const m = pkg.scripts['build:vercel'].match(/--max-old-space-size=(\d+)/);
  assert.ok(m, 'build:vercel must set an explicit --max-old-space-size cap');
  const heapMb = Number(m[1]);
  assert.ok(
    heapMb === 4096,
    `build:vercel --max-old-space-size=${heapMb} must remain 4096 MB (3584 MB caused V8 SIGABRT in server worker at 3,024 MB)`
  );
});

test('build:vercel keeps two allocator arenas, so a stale restored cache fits under the ceiling (2026-12-25)', () => {
  // Compilers allocate from many threads. glibc gives each its own arena and
  // keeps what is freed there, outside the V8 heap cap. Built from the cache of
  // an older commit, as Vercel builds main, PR #4778 was refused at 6,078 and
  // 6,024 MB. Same target and warm source, runs 51846299964 and 51846475306:
  // compile 5,885 -> 5,689 MB, static generation 5,428 -> 4,922 MB, same time.
  // Lower the memory; do not raise the 6,000 MB ceiling.
  const build = JSON.parse(read('package.json')).scripts['build:vercel'];
  assert.match(build, /&& MALLOC_ARENA_MAX=2 NODE_OPTIONS='--max-old-space-size=4096' (?:timeout -k 30 20m )?next build --webpack/);
});

test('nothing in the build is made incompatible with the build worker', () => {
  // Next refuses parallelServerCompiles / parallelServerBuildTraces without
  // build workers, and --experimental-debug-memory-usage does not run with
  // them; none of those may come back as a way round this law.
  const pkg = JSON.parse(read('package.json'));
  for (const name of ['build', 'build:vercel']) {
    assert.doesNotMatch(pkg.scripts[name], /--experimental-debug-memory-usage/, name);
  }
});

test('the memory measurement exists, never gates, and runs the production command', () => {
  const wf = '.github/workflows/build-memory-measure.yml';
  assert.ok(existsSync(join(ROOT, wf)), `${wf} must exist`);
  const yml = read(wf);
  assert.match(yml, /workflow_dispatch:/);
  assert.match(yml, /branches: \['bookmark\/build-measure-\*\*'\]/, 'only on parked measurement branches');
  assert.doesNotMatch(yml, /pull_request|schedule:/, 'a measurement, never a required check or a schedule');
  assert.match(yml, /measure-build-memory\.py[^\n]*-- npm run build:vercel/, 'it measures the exact Vercel build command');
  const sampler = read('scripts/ci/measure-build-memory.py');
  assert.match(sampler, /\/usr\/bin\/time/);
  assert.match(sampler, /smaps_rollup/, 'it sums PSS over the whole process tree, as the container counts');
  assert.match(sampler, /JavaScript heap out of memory/,
    'a V8 heap abort must be named; PR #4926 died that way while tree PSS stayed under the ceiling');
});

test('Vercel Build Parity enforces strict process-tree PSS and RSS ceilings below Vercel 8 GB limit (incidents 86bcafc1 & 2026-12-15 3x OOM)', () => {
  const gate = read('.github/workflows/build-safety-gate.yml');
  const m = gate.match(
    /python3 scripts\/ci\/measure-build-memory\.py[^\n]*--max-pss-mb\s+(\d+)\s+--max-rss-mb\s+(\d+)[^\n]*--\s+npm run build:vercel/
  );
  assert.ok(
    m,
    'vercel-build-parity in build-safety-gate.yml must run npm run build:vercel under measure-build-memory.py --max-pss-mb <N> --max-rss-mb <M>'
  );
  const pssCeilingMb = Number(m[1]);
  const rssCeilingMb = Number(m[2]);
  assert.ok(
    pssCeilingMb >= 4500 && pssCeilingMb <= 5200,
    `vercel-build-parity --max-pss-mb=${pssCeilingMb} must stay at or below 5,200 MB: a build that traces files beside its static workers peaks above that`
  );
  assert.ok(
    rssCeilingMb >= pssCeilingMb && rssCeilingMb <= 5400,
    `vercel-build-parity --max-rss-mb=${rssCeilingMb} must stay at or below 5,400 MB`
  );

  // Exercise the real Python check_memory_ceilings helper directly: OOM peak refused,
  // healthy worker peak allowed.
  const out = execFileSync(
    'python3',
    [
      '-c',
      [
        'import importlib.util, json, sys',
        'spec = importlib.util.spec_from_file_location("mbm", sys.argv[1])',
        'mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)',
        'ok = mod.check_memory_ceilings({"peak_tree_pss_mb": 4945, "peak_tree_rss_mb": 5061, "peak_phase": "compile"}, max_pss_mb=6000, max_rss_mb=6200)',
        'bad = mod.check_memory_ceilings({"peak_tree_pss_mb": 6300, "peak_tree_rss_mb": 6500, "peak_phase": "compile"}, max_pss_mb=6000, max_rss_mb=6200)',
        'print(json.dumps({"ok": ok, "bad": bad}))',
      ].join('; '),
      join(ROOT, 'scripts/ci/measure-build-memory.py'),
    ],
    { encoding: 'utf8' }
  );
  const parsed = JSON.parse(out.trim());
  assert.deepEqual(parsed.ok, [], 'healthy 4,945 MB build must pass 6,000 MB PSS / 6,200 MB RSS ceiling');
  assert.equal(parsed.bad.length, 2, '6,300 MB PSS / 6,500 MB RSS build must trigger both ceilings');
  assert.match(parsed.bad[0], /6300 MB.*exceeds ceiling 6000 MB/);
  assert.match(parsed.bad[1], /6500 MB.*exceeds ceiling 6200 MB/);
});

test('production server compilation caps concurrent module work and preserves lower limits', () => {
  const source = read('next.config.js');
  const start = source.indexOf('webpack: (config,');
  const end = source.indexOf('if (!dev && !isServer)', start);
  assert.ok(start > 0 && end > start);
  const configure = Function('return ({' + source.slice(start, end) + 'return config; }}).webpack')();
  for (const [dev, isServer, nextRuntime, cap] of [
    [false, true, 'nodejs', 8], [false, true, 'edge', 16],
    [false, false, undefined, null], [true, true, 'nodejs', null],
  ]) {
    for (const parallelism of [undefined, 4, 100]) {
      const actual = configure({ parallelism, optimization: {} }, { dev, isServer, nextRuntime });
      assert.equal(actual.parallelism, cap === null ? parallelism : Math.min(parallelism ?? 100, cap));
    }
  }
});

test('only the production Node compiler avoids scope hoisting and retaining a cache pack', () => {
  const source = read('next.config.js');
  const start = source.indexOf('webpack: (config,');
  const end = source.indexOf('if (!dev && !isServer)', start);
  assert.ok(start > 0 && end > start);
  // Exercise the compiler policy before the browser and CSS plugins load.
  const configure = Function('return ({' + source.slice(start, end) + 'return config; }}).webpack')();
  for (const [dev, isServer, nextRuntime, expected] of [
    [false, true, 'nodejs', false],
    [false, true, 'edge', true],
    [false, false, undefined, true],
    [true, true, 'nodejs', true],
  ]) {
    const optimization = { concatenateModules: true, usedExports: true };
    const cache = { type: 'filesystem', name: 'original' };
    const actual = configure({ optimization, cache }, { dev, isServer, nextRuntime });
    assert.equal(actual.cache, expected ? cache : false);
    assert.deepEqual(actual.optimization, { concatenateModules: expected, usedExports: true });
  }
});

test('production Node avoids recursively indexing nested JSON records and keeps other compiler defaults', () => {
  const source = read('next.config.js');
  const start = source.indexOf('    // Webpack recursively indexes');
  const end = source.indexOf('    // CSS and font url()s', start);
  assert.ok(start > 0 && end > start);
  const configure = Function('config', 'dev', 'isServer', 'nextRuntime', source.slice(start, end));
  for (const [dev, server, runtime, depth] of [
    [false, true, 'nodejs', 1], [false, true, 'edge', undefined],
    [false, false, undefined, undefined], [true, true, 'nodejs', undefined],
  ]) {
    const config = { module: { parser: { json: { parse: JSON.parse } } } };
    configure(config, dev, server, runtime);
    assert.equal(config.module.parser.json.exportsDepth, depth);
    assert.equal(config.module.parser.json.parse, JSON.parse);
  }
});

test('venue trigger shares the server directory module instead of compiling a second copy', () => {
  const trigger = read('pages/api/venue-scraper/trigger.js');
  assert.match(trigger, /import allVenuesData from ['"]\.\.\/\.\.\/\.\.\/data\/poker-venue-directory-snapshot\.json['"]/);
  assert.doesNotMatch(trigger, /public\/data\/poker-venue-directory-snapshot\.json/);
});

test('the production browser compiler loads no restored cache pack (2027-01-01)', () => {
  // dpl_E1fqGmfg7jfj6Waf4mhhTxYX5zv2: a colour change was SIGKILLed in the
  // client worker, the fourth such episode. The pack Vercel restores was written
  // by another deployment, so a pull request cannot measure it. The compiler
  // therefore reads none.
  const source = read('next.config.js');
  const start = source.indexOf('    if (!dev && !isServer) {');
  const end = source.indexOf('      const AcademyReaderManifest', start);
  assert.ok(start > 0 && end > start);
  const configure = Function('config', 'dev', 'isServer', source.slice(start, end) + '}');
  for (const [dev, isServer, dropped] of [
    [false, false, true], [false, true, false], [true, false, false],
  ]) {
    const cache = { type: 'filesystem' };
    const config = { cache };
    configure(config, dev, isServer);
    assert.equal(config.cache, dropped ? false : cache);
  }
});

test('the compile phase has its own memory ceiling, and an unmeasured phase is refused (2027-01-01)', () => {
  const gate = read('.github/workflows/build-safety-gate.yml');
  const ceiling = Number(gate.match(/measure-build-memory\.py[^\n]*--max-compile-pss-mb\s+(\d+)[^\n]*-- npm run build:vercel/)?.[1]);
  // 5,212 MB is the lowest compile peak measured with the cache pack in use.
  assert.ok(ceiling > 4525 && ceiling < 5212, `--max-compile-pss-mb=${ceiling} must refuse the builds that kept the pack`);
  const check = (report) => JSON.parse(execFileSync('python3', ['-c', [
    'import importlib.util, json, sys',
    'spec = importlib.util.spec_from_file_location("mbm", sys.argv[1])',
    'mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)',
    'print(json.dumps(mod.check_memory_ceilings(json.loads(sys.argv[2]), max_compile_pss_mb=int(sys.argv[3]))))',
  ].join('; '), join(ROOT, 'scripts/ci/measure-build-memory.py'), JSON.stringify(report), String(ceiling)], { encoding: 'utf8' }));
  assert.deepEqual(check({ by_phase: { compile: { peak_tree_pss_mb: 4525 } } }), []);
  assert.match(check({ by_phase: { compile: { peak_tree_pss_mb: 5281 } } })[0], /compile peak tree PSS 5281 MB exceeds/);
  assert.match(check({ by_phase: {} })[0], /was not measured/);
});

test('the file trace starts only after the static workers have exited (2027-01-01)', () => {
  // Next traced every server file in the main process while three static workers
  // were alive, and that was the whole build's peak. Runs the real patch on the
  // installed Next, then reads the order of the steps that hold the memory.
  const require = createRequire(import.meta.url);
  const { patchNextBuildTracesOrderSource } = require('../scripts/next-build-traces-patch.cjs');
  const installed = read('node_modules/next/dist/build/index.js');
  const { source } = patchNextBuildTracesOrderSource(installed);
  new vm.Script(`(function(exports, require, module){${source}\n})`);
  const at = (text) => {
    assert.equal(source.split(text).length, 2, `one "${text}"`);
    return source.indexOf(text);
  };
  const exported = at('const exportResult = await exportApp(');
  const stopped = at('// ensure the worker is not left hanging');
  const traced = at('buildTracesPromise = startBuildTraces();');
  const waited = at('await buildTracesPromise;');
  assert.ok(exported < stopped && stopped < traced && traced < waited);
  assert.match(source.slice(stopped, traced), /await \(staticWorker == null \? void 0 : staticWorker\.shutdown\(\)\)/);
  assert.equal(source.match(/buildTracesPromise = nextBuildSpan/g).length, 1, 'only the unused parallel route starts a trace at once');

  assert.equal(patchNextBuildTracesOrderSource(source).status, 'already-patched');
  assert.throws(() => patchNextBuildTracesOrderSource('another Next'), /re-derive patch 10/);
  assert.match(read('scripts/patch-next.js'), /patchNextBuildTracesOrderSource\(fs\.readFileSync\(buildIndex, 'utf8'\)\)/);
});
