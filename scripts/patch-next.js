const fs = require('fs');
const path = require('path');
const {
  patchNextGoogleFontFetchResourceSource,
  patchNextGoogleFontLoaderSource,
} = require('./next-google-font-loader-patch.cjs');
const {
  patchBaseServerSource,
  patchCompiledProdServerSource,
} = require('./next-pages-404-precedence-patch.cjs');

console.log('🔧 Running Smarter.Poker Next.js Build-Time Patching Engine...');

// ── 1. Patch MinifyWebpackPlugin WebpackError Constructor Bug ────────────────
const minifyPluginPath = path.resolve(__dirname, '../node_modules/next/dist/build/webpack/plugins/minify-webpack-plugin/src/index.js');
if (fs.existsSync(minifyPluginPath)) {
  let content = fs.readFileSync(minifyPluginPath, 'utf8');
  if (content.includes('new _webpack.WebpackError(') && !content.includes('const WebpackErrorClass = _webpack.WebpackError || _webpack.webpack.WebpackError;')) {
    console.log('   🩹 Patching: MinifyWebpackPlugin WebpackError constructor...');
    const target = `function buildError(error, file) {
    if (error.line) {
        return new _webpack.WebpackError(\`\${file} from Minifier\\n\${error.message} [\${file}:\${error.line},\${error.col}]\${error.stack ? \`\\n\${error.stack.split('\\n').slice(1).join('\\n')}\` : ''}\`);
    }
    if (error.stack) {
        return new _webpack.WebpackError(\`\${file} from Minifier\\n\${error.message}\\n\${error.stack}\`);
    }
    return new _webpack.WebpackError(\`\${file} from Minifier\\n\${error.message}\`);
}`;
    const replacement = `function buildError(error, file) {
    const WebpackErrorClass = _webpack.WebpackError || _webpack.webpack.WebpackError;
    if (error.line) {
        return new WebpackErrorClass(\`\${file} from Minifier\\n\${error.message} [\${file}:\${error.line},\${error.col}]\${error.stack ? \`\\n\${error.stack.split('\\n').slice(1).join('\\n')}\` : ''}\`);
    }
    if (error.stack) {
        return new WebpackErrorClass(\`\${file} from Minifier\\n\${error.message}\\n\${error.stack}\`);
    }
    return new WebpackErrorClass(\`\${file} from Minifier\\n\${error.message}\`);
}`;
    content = content.replace(target, replacement);
    fs.writeFileSync(minifyPluginPath, content, 'utf8');
    console.log('   ✅ MinifyWebpackPlugin patched successfully!');
  } else {
    console.log('   ✅ MinifyWebpackPlugin is already patched or healthy.');
  }
} else {
  console.log('   ⚠️ MinifyWebpackPlugin path not found, skipping patch 1.');
}

// ── 1b. Bound MinifyWebpackPlugin pLimit(Infinity) concurrency (2026-12-16) ──
// Next 16's MinifyPlugin queues EVERY JS asset with `pLimit(Infinity)` before
// any SWC task completes, materializing all 1,000+ unminified client/server
// bundles via `inputSource.sourceAndMap()` into V8 + N-API Rust threadpool
// queues simultaneously even though libuv runs only UV_THREADPOOL_SIZE (4)
// native workers at once. On Vercel's 4-core / 8 GB Standard Build Machine
// with a restored warm cache, that native spike SIGKILLed the client worker
// three times on 2026-12-15. Bounding pLimit to the libuv worker count
// (default 4, clamped 2..8) saturates all native threads with zero wasted
// queued-bundle RAM. Pinned by __tests__/the-build-compiles-in-a-worker.law.test.mjs.
for (const [rel, target, replacement] of [
  [
    '../node_modules/next/dist/build/webpack/plugins/minify-webpack-plugin/src/index.js',
    'const limit = (0, _plimit.default)(Infinity);',
    'const limit = (0, _plimit.default)(Math.max(2, Math.min(8, Number(process.env.UV_THREADPOOL_SIZE) || 4)));',
  ],
  [
    '../node_modules/next/dist/esm/build/webpack/plugins/minify-webpack-plugin/src/index.js',
    'const limit = pLimit(Infinity);',
    'const limit = pLimit(Math.max(2, Math.min(8, Number(process.env.UV_THREADPOOL_SIZE) || 4)));',
  ],
]) {
  const p = path.resolve(__dirname, rel);
  const flavor = rel.includes('/esm/') ? 'esm' : 'cjs';
  if (!fs.existsSync(p)) {
    console.log(`   ⚠️ MinifyPlugin (${flavor}) path not found, skipping patch 1b.`);
    continue;
  }
  let content = fs.readFileSync(p, 'utf8');
  if (content.includes(replacement)) {
    console.log(`   ✅ MinifyPlugin concurrency (${flavor}) is already bounded.`);
  } else if (content.includes(target)) {
    content = content.replace(target, replacement);
    fs.writeFileSync(p, content, 'utf8');
    console.log(`   ✅ MinifyPlugin concurrency (${flavor}) bounded to libuv pool size.`);
  } else {
    throw new Error(`MinifyPlugin (${flavor}) pLimit(Infinity) anchor not found at ${p}; re-derive patch 1b.`);
  }
}

// ── 2. Patch build/index.js custom webpack resolver failures ────────────────
const buildIndexPath = path.resolve(__dirname, '../node_modules/next/dist/build/index.js');
if (fs.existsSync(buildIndexPath)) {
  let content = fs.readFileSync(buildIndexPath, 'utf8');
  if (content.includes('require(_path.default.join(distDir, _constants1.SERVER_DIRECTORY, _constants1.MIDDLEWARE_MANIFEST))')) {
    console.log('   🩹 Patching: Build-time manifest require statements...');
    const target = `                // eslint-disable-next-line @typescript-eslint/no-shadow
                let isNextImageImported;
                const middlewareManifest = require(_path.default.join(distDir, _constants1.SERVER_DIRECTORY, _constants1.MIDDLEWARE_MANIFEST));
                const actionManifest = appDir ? require(_path.default.join(distDir, _constants1.SERVER_DIRECTORY, _constants1.SERVER_REFERENCE_MANIFEST + '.json')) : null;
                const entriesWithAction = actionManifest ? new Set() : null;`;
    const replacement = `                // eslint-disable-next-line @typescript-eslint/no-shadow
                let isNextImageImported;
                const middlewareManifest = JSON.parse(_fs.readFileSync(_path.default.join(distDir, _constants1.SERVER_DIRECTORY, _constants1.MIDDLEWARE_MANIFEST), 'utf8'));
                const actionManifest = appDir ? JSON.parse(_fs.readFileSync(_path.default.join(distDir, _constants1.SERVER_DIRECTORY, _constants1.SERVER_REFERENCE_MANIFEST + '.json'), 'utf8')) : null;
                const entriesWithAction = actionManifest ? new Set() : null;`;
    content = content.replace(target, replacement);
    fs.writeFileSync(buildIndexPath, content, 'utf8');
    console.log('   ✅ Build-time manifest requires patched successfully!');
  } else {
    console.log('   ✅ Build-time manifest requires already patched.');
  }
} else {
  console.log('   ⚠️ Build-time index.js path not found, skipping patch 2.');
}

// ── 3. Patch export/index.js server-reference-manifest require failures ──────
const exportIndexPath = path.resolve(__dirname, '../node_modules/next/dist/export/index.js');
if (fs.existsSync(exportIndexPath)) {
  let content = fs.readFileSync(exportIndexPath, 'utf8');
  if (content.includes('serverActionsManifest = require((0, _path.join)(distDir, _constants1.SERVER_DIRECTORY, _constants1.SERVER_REFERENCE_MANIFEST + \'.json\'));') && !content.includes('try { serverActionsManifest = require(')) {
    console.log('   🩹 Patching: export/index.js serverActionsManifest require...');
    const target = `    let serverActionsManifest;
    if (enabledDirectories.app) {
        serverActionsManifest = require((0, _path.join)(distDir, _constants1.SERVER_DIRECTORY, _constants1.SERVER_REFERENCE_MANIFEST + '.json'));`;
    const replacement = `    let serverActionsManifest;
    if (enabledDirectories.app) {
        try {
            serverActionsManifest = require((0, _path.join)(distDir, _constants1.SERVER_DIRECTORY, _constants1.SERVER_REFERENCE_MANIFEST + '.json'));
        } catch (e) {
            serverActionsManifest = { node: {}, edge: {} };
        }`;
    content = content.replace(target, replacement);
    fs.writeFileSync(exportIndexPath, content, 'utf8');
    console.log('   ✅ export/index.js serverActionsManifest require patched successfully!');
  } else {
    console.log('   ✅ export/index.js serverActionsManifest require is already patched or healthy.');
  }
  
  if (content.includes("nextFontManifest: require((0, _path.join)(distDir, 'server', `${_constants1.NEXT_FONT_MANIFEST}.json`))") && !content.includes('nextFontManifest: (() => { try { return require')) {
    console.log('   🩹 Patching: export/index.js nextFontManifest require...');
    const targetFont = "nextFontManifest: require((0, _path.join)(distDir, 'server', `${_constants1.NEXT_FONT_MANIFEST}.json`))";
    const replacementFont = "nextFontManifest: (() => { try { return require((0, _path.join)(distDir, 'server', `${_constants1.NEXT_FONT_MANIFEST}.json`)); } catch(e) { return {}; } })()";
    content = content.replace(targetFont, replacementFont);
    fs.writeFileSync(exportIndexPath, content, 'utf8');
    console.log('   ✅ export/index.js nextFontManifest require patched successfully!');
  } else {
    console.log('   ✅ export/index.js nextFontManifest require is already patched or healthy.');
  }
} else {
  console.log('   ⚠️ export/index.js path not found, skipping patch 3.');
}

// ── 4. Patch build/index.js to prevent serverBundle unlink errors ──────────
const buildIndexPathMain = path.resolve(__dirname, '../node_modules/next/dist/build/index.js');
if (fs.existsSync(buildIndexPathMain)) {
  let content = fs.readFileSync(buildIndexPathMain, 'utf8');
  if (content.includes('await _fs.promises.unlink(serverBundle);') && !content.includes('try { await _fs.promises.unlink(serverBundle); }')) {
    console.log('   🩹 Patching: build/index.js serverBundle unlink...');
    const target = 'await _fs.promises.unlink(serverBundle);';
    const replacement = 'try { await _fs.promises.unlink(serverBundle); } catch (e) {}';
    content = content.replace(target, replacement);
    fs.writeFileSync(buildIndexPathMain, content, 'utf8');
    console.log('   ✅ build/index.js serverBundle unlink patched successfully!');
  } else {
    console.log('   ✅ build/index.js serverBundle unlink is already patched or healthy.');
  }
} else {
  console.log('   ⚠️ build/index.js path not found, skipping patch 4.');
}

console.log('🏁 Build-Time Patching Completed.\n');

// ── 5. Patch build/index.js to tolerate ENOENT on static-page renames ────────
// When .next/ is freshly cleaned, some intermediate HTML files (e.g. 404.html)
// don't exist at the expected source path during the move-to-server step. This
// causes the build to abort with ENOENT even though all pages compiled fine.
// Wrap the two rename calls in ENOENT-tolerant try-catch blocks.
const buildIndex2Path = path.resolve(__dirname, '../node_modules/next/dist/build/index.js');
if (fs.existsSync(buildIndex2Path)) {
  let content = fs.readFileSync(buildIndex2Path, 'utf8');
  const renameTarget   = 'await _fs.promises.rename(orig, dest);';
  const renameReplace  = 'try { await _fs.promises.rename(orig, dest); } catch(e) { if (e.code !== \'ENOENT\') throw e; }';
  const rename2Target  = 'await _fs.promises.rename(updatedOrig, updatedDest);';
  const rename2Replace = 'try { await _fs.promises.rename(updatedOrig, updatedDest); } catch(e) { if (e.code !== \'ENOENT\') throw e; }';
  // Also patch the _not-found.html -> 404.html copyFile which fails with ENOENT
  // in Pages-Router-only projects (App Router never generates _not-found.html).
  // existsSync check passes in a race but the file vanishes before copyFile runs.
  const copyTarget  = 'await _fs.promises.copyFile(orig, _path.default.join(distDir, \'server\', updatedRelativeDest));';
  const copyReplace = 'try { await _fs.promises.copyFile(orig, _path.default.join(distDir, \'server\', updatedRelativeDest)); } catch(e) { if (e.code !== \'ENOENT\') throw e; }';
  let changed = false;
  if (content.includes(renameTarget) && !content.includes(renameReplace)) {
    content = content.replace(new RegExp(renameTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), renameReplace);
    changed = true;
  }
  if (content.includes(rename2Target) && !content.includes(rename2Replace)) {
    content = content.replace(new RegExp(rename2Target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), rename2Replace);
    changed = true;
  }
  if (content.includes(copyTarget) && !content.includes(copyReplace)) {
    content = content.replace(new RegExp(copyTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), copyReplace);
    changed = true;
  }
  if (changed) {
    fs.writeFileSync(buildIndex2Path, content, 'utf8');
    console.log('   ✅ build/index.js static-page rename/copyFile ENOENT tolerance patched.');
  } else {
    console.log('   ✅ build/index.js static-page rename is already patched or healthy.');
  }
} else {
  console.log('   ⚠️ build/index.js path not found, skipping patch 5.');
}

// ── 6. Patch pages/_document.js nextFontManifest.pages undefined crash ────────
// 2026-07-20: during `next build --webpack` export, workers intermittently
// receive a next-font manifest whose `.pages` is undefined. _document's
// getNextFontLinkTags only guards `!nextFontManifest`, so
// `nextFontManifest.pages['/_app']` throws
// "TypeError: Cannot read properties of undefined (reading '/_app')" and the
// export fails on a RANDOM page each run (observed: /admin/wallet-align,
// /hub/social-media). Guard `.pages` too — worst case is missing font preload
// links for that render, which is cosmetic.
const documentPath = path.resolve(__dirname, '../node_modules/next/dist/pages/_document.js');
if (fs.existsSync(documentPath)) {
  let content = fs.readFileSync(documentPath, 'utf8');
  const fontTarget = `function getNextFontLinkTags(nextFontManifest, dangerousAsPath, assetPrefix = '', assetQueryString = '') {
    if (!nextFontManifest) {`;
  const fontReplace = `function getNextFontLinkTags(nextFontManifest, dangerousAsPath, assetPrefix = '', assetQueryString = '') {
    if (!nextFontManifest || !nextFontManifest.pages) {`;
  if (content.includes(fontTarget) && !content.includes('!nextFontManifest.pages')) {
    console.log('   🩹 Patching: pages/_document.js nextFontManifest.pages guard...');
    content = content.replace(fontTarget, fontReplace);
    fs.writeFileSync(documentPath, content, 'utf8');
    console.log('   ✅ pages/_document.js nextFontManifest.pages guard patched successfully!');
  } else {
    console.log('   ✅ pages/_document.js nextFontManifest.pages guard is already patched or healthy.');
  }
} else {
  console.log('   ⚠️ pages/_document.js path not found, skipping patch 6.');
}

// ── 7. Patch app-render/manifests-singleton.js partial-manifest crash ─────────
// 2026-07-21: during `next build --webpack` export of the App Router
// /_not-found page, the proxied client-reference-manifest lookup crashes with
//   "TypeError: Cannot read properties of undefined (reading '<module id>')"
// (observed ids: 'next/dist/client/components/builtin/layout', later the
// project's app/layout after one was added). Root cause: the mapping proxy
// guards `currentManifest == null` but NOT `currentManifest[prop]` — when a
// route registers a manifest missing the requested section (clientModules /
// ssrModuleMapping / ...), the `[id]` read throws and the whole export fails
// nondeterministically. Guard the section too: a missing section simply means
// "no entry here", which the surrounding code already handles by falling
// through to the other manifests / returning undefined.
for (const rel of [
  '../node_modules/next/dist/server/app-render/manifests-singleton.js',
  '../node_modules/next/dist/esm/server/app-render/manifests-singleton.js',
]) {
  const manifestsPath = path.resolve(__dirname, rel);
  if (fs.existsSync(manifestsPath)) {
    let content = fs.readFileSync(manifestsPath, 'utf8');
    let changed = false;
    const guardTarget1 = 'if (currentManifest == null ? void 0 : currentManifest[prop][id]) {';
    const guardReplace1 = 'if ((currentManifest == null ? void 0 : currentManifest[prop]) && currentManifest[prop][id]) {';
    if (content.includes(guardTarget1)) {
      content = content.split(guardTarget1).join(guardReplace1);
      changed = true;
    }
    const guardTarget2 = 'const entry = manifest[prop][id];';
    const guardReplace2 = 'const entry = (manifest[prop] || {})[id];';
    if (content.includes(guardTarget2)) {
      content = content.split(guardTarget2).join(guardReplace2);
      changed = true;
    }
    if (changed) {
      fs.writeFileSync(manifestsPath, content, 'utf8');
      console.log(`   ✅ manifests-singleton partial-manifest guard patched (${rel.includes('/esm/') ? 'esm' : 'cjs'}).`);
    } else {
      console.log(`   ✅ manifests-singleton already patched or healthy (${rel.includes('/esm/') ? 'esm' : 'cjs'}).`);
    }
  } else {
    console.log('   ⚠️ manifests-singleton path not found, skipping patch 7.');
  }
}

// ── 7a. Harden next/font/google against extensionless Google font URLs ───────
// Google Fonts can return an extensionless `/l/font?...` URL even though the
// response is a valid WOFF2 file. Next 16.3.3 unconditionally indexes the
// result of a terminal-extension regex, so that valid response crashes the
// production build after the font has already downloaded. Preserve Next's
// fetch/cache/CSS replacement path and determine the emitted extension from
// the downloaded file signature only when the URL itself cannot provide it.
for (const rel of [
  '../node_modules/next/dist/compiled/@next/font/dist/google/loader.js',
  '../node_modules/next/dist/esm/compiled/@next/font/dist/google/loader.js',
]) {
  const googleFontLoaderPath = path.resolve(__dirname, rel);
  const flavor = rel.includes('/esm/') ? 'esm' : 'cjs';
  if (!fs.existsSync(googleFontLoaderPath)) {
    console.log(`   Note: next/font/google ${flavor} loader is not present; skipping patch 7a.`);
    continue;
  }

  const content = fs.readFileSync(googleFontLoaderPath, 'utf8');
  const result = patchNextGoogleFontLoaderSource(content);
  if (result.changed) {
    fs.writeFileSync(googleFontLoaderPath, result.source, 'utf8');
    console.log(`   Patched next/font/google extension inference (${flavor}).`);
  } else {
    console.log(`   next/font/google ${flavor} loader status: ${result.status}.`);
  }
}

// ── 7b. One Google Fonts answer per build (2026-12-01) ─────────────────────
// Since #3339 each webpack compiler runs in its own build worker, and
// next/font/google memoizes its downloads only in process memory, so the
// server and client compilations each fetched Google Fonts. Google sometimes
// answers Roboto Condensed with different files, which gave the server HTML
// and the shipped CSS different `__variable_` classes and dropped
// --font-roboto-condensed (Preflop Charts FAQ heading in Times New Roman).
// Route every fetch through the build-scoped store next.config.js names, so
// all workers of one build use the same bytes. A missing declaration fails
// the build rather than silently restoring per-worker downloads.
{
  const fetchResourcePath = path.resolve(
    __dirname,
    '../node_modules/next/dist/compiled/@next/font/dist/google/fetch-resource.js'
  );
  if (!fs.existsSync(fetchResourcePath)) {
    throw new Error(`next/font/google fetch-resource.js is missing at ${fetchResourcePath}; re-derive patch 7b.`);
  }
  const result = patchNextGoogleFontFetchResourceSource(fs.readFileSync(fetchResourcePath, 'utf8'));
  if (result.changed) {
    fs.writeFileSync(fetchResourcePath, result.source, 'utf8');
    console.log('   Patched next/font/google to share one Google Fonts answer per build.');
  } else {
    console.log(`   next/font/google fetch store status: ${result.status}.`);
  }
}

// ── 8. Patch manifests-singleton entry-files branch (undefined section) ───────
// 2026-07-21: completes patch 7. The proxy's moduleLoading/entryCSSFiles/
// entryJSFiles branch returns `currentManifest[prop]` unguarded — when the
// route's registered manifest lacks that section, callers index the undefined
// return ("Cannot read properties of undefined (reading '<abs path>/app/layout')")
// and the /_not-found export dies intermittently. Return an empty object
// instead: callers then find no CSS/JS entries for the path and skip them,
// which is the correct degraded behavior.
for (const rel of [
  '../node_modules/next/dist/server/app-render/manifests-singleton.js',
  '../node_modules/next/dist/esm/server/app-render/manifests-singleton.js',
]) {
  const manifestsPath8 = path.resolve(__dirname, rel);
  if (fs.existsSync(manifestsPath8)) {
    let content = fs.readFileSync(manifestsPath8, 'utf8');
    const target8 = 'return currentManifest[prop];';
    const replace8 = 'return currentManifest[prop] || {};';
    if (content.includes(target8)) {
      content = content.split(target8).join(replace8);
      fs.writeFileSync(manifestsPath8, content, 'utf8');
      console.log(`   ✅ manifests-singleton entry-files guard patched (${rel.includes('/esm/') ? 'esm' : 'cjs'}).`);
    } else {
      console.log(`   ✅ manifests-singleton entry-files already patched or healthy (${rel.includes('/esm/') ? 'esm' : 'cjs'}).`);
    }
  } else {
    console.log('   ⚠️ manifests-singleton path not found, skipping patch 8.');
  }
}

// ── 9. Prefer Pages Router /404 over App Router /_not-found (2026-12-12) ────
// World Hub is a Pages Router app whose enforced hash-only CSP blocks App
// Router's per-request inline `self.__next_f.push(...)` RSC scripts. In hybrid
// Next 16 builds, `renderErrorToResponseImpl` checks App Router `/_not-found`
// before `pages/404`, causing every Pages Router `{ notFound: true }` route
// (such as `/hub/diamond-arena`) to trip enforced `script-src-elem` CSP blocks.
// Check `pages/404` first (with try/catch fallback to `/_not-found`).
for (const [rel, patcher] of [
  ['../node_modules/next/dist/server/base-server.js', patchBaseServerSource],
  ['../node_modules/next/dist/esm/server/base-server.js', patchBaseServerSource],
  ['../node_modules/next/dist/compiled/next-server/server.runtime.prod.js', patchCompiledProdServerSource],
]) {
  const serverPath = path.resolve(__dirname, rel);
  if (fs.existsSync(serverPath)) {
    const result = patcher(fs.readFileSync(serverPath, 'utf8'));
    if (result.changed) {
      fs.writeFileSync(serverPath, result.source, 'utf8');
      console.log(`   ✅ pages/404 precedence patched (${path.basename(rel)}).`);
    } else if (result.status === 'already-patched') {
      console.log(`   ✅ pages/404 precedence already patched (${path.basename(rel)}).`);
    } else {
      console.log(`   ⚠️ pages/404 precedence pattern not matched (${path.basename(rel)}: ${result.status}).`);
    }
  } else {
    console.log(`   ⚠️ ${path.basename(rel)} not found, skipping patch 9.`);
  }
}

// MEASUREMENT: start the file trace after the static workers have exited.
{
  const fsx = require('fs'); const px = require('path').join(__dirname, '../node_modules/next/dist/build/index.js');
  let b = fsx.readFileSync(px, 'utf8');
  const rep = (a, c) => { if (b.split(a).length !== 2) throw new Error('anchor ' + a.slice(0, 60)); b = b.replace(a, () => c); };
  if (!b.includes('startBuildTraces')) {
    rep('let buildTracesPromise = undefined;', 'let buildTracesPromise = undefined; let startBuildTraces;');
    rep("!buildTracesPromise) {\n                buildTracesPromise = nextBuildSpan", "!buildTracesPromise) {\n                startBuildTraces = ()=>nextBuildSpan");
    rep('const analysisEnd = process.hrtime(analysisBegin);', 'if (startBuildTraces) { buildTracesStart = process.hrtime(); buildTracesPromise = startBuildTraces(); }\n            const analysisEnd = process.hrtime(analysisBegin);');
    fsx.writeFileSync(px, b); console.log('file trace starts after static workers');
  }
}
