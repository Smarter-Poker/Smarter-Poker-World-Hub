const UNSAFE_EXTENSION_LINE =
  "const ext = /\\.(woff|woff2|eot|ttf|otf)$/.exec(googleFontFileUrl)[1];";
const SAFE_EXTENSION_LINE =
  'const ext = inferNextFontFileExtension(googleFontFileUrl, fontFileBuffer);';
const LOADER_START = 'const nextFontGoogleFontLoader = async';

/**
 * Google normally returns a URL ending in `.woff2`, but the CSS endpoint may
 * also return an extensionless `/l/font?...` URL. Next already downloaded the
 * bytes at this point, so use their file signature when the URL has no usable
 * suffix instead of assuming a terminal extension and dereferencing `null`.
 */
function inferNextFontFileExtension(googleFontFileUrl, fontFileBuffer) {
  const urlMatch = /\.(woff2?|eot|ttf|otf)(?:$|[?#])/i.exec(googleFontFileUrl);
  if (urlMatch) return urlMatch[1].toLowerCase();

  const bytes = Buffer.from(fontFileBuffer);
  const signature = bytes.subarray(0, 4).toString('ascii');

  if (signature === 'wOF2') return 'woff2';
  if (signature === 'wOFF') return 'woff';
  if (signature === 'OTTO') return 'otf';
  if (
    bytes.length >= 4 &&
    (bytes.readUInt32BE(0) === 0x00010000 || signature === 'true' || signature === 'typ1')
  ) {
    return 'ttf';
  }
  if (bytes.length >= 36 && bytes.readUInt16LE(34) === 0x504c) return 'eot';

  throw new Error('Unable to determine the downloaded Google font file extension.');
}

function patchNextGoogleFontLoaderSource(source) {
  const alreadyPatched =
    source.includes(SAFE_EXTENSION_LINE) &&
    source.includes('function inferNextFontFileExtension(');
  if (alreadyPatched) {
    return { source, changed: false, status: 'already-patched' };
  }

  const occurrences = source.split(UNSAFE_EXTENSION_LINE).length - 1;
  if (occurrences === 0) {
    return { source, changed: false, status: 'upstream-safe-or-unknown' };
  }
  if (occurrences !== 1) {
    throw new Error(
      `Expected one unsafe Next Google font extension lookup, found ${occurrences}.`
    );
  }
  if (!source.includes(LOADER_START)) {
    throw new Error('Next Google font loader entry point was not found.');
  }

  const helperSource = inferNextFontFileExtension.toString();
  const withHelper = source.replace(LOADER_START, `${helperSource}\n${LOADER_START}`);
  const patched = withHelper.replace(UNSAFE_EXTENSION_LINE, SAFE_EXTENSION_LINE);

  return { source: patched, changed: true, status: 'patched' };
}

/*
 * ONE GOOGLE FONTS ANSWER PER BUILD (2026-12-01).
 *
 * next/font/google downloads each font's CSS and files while compiling, then
 * names the font's `__variable_<hash>` class after a hash of the resulting
 * @font-face CSS, which embeds a hash of every downloaded file. It memoizes
 * those downloads only in process memory. Since #3339 (2026-11-28) every
 * webpack compiler (server, edge, client) runs in its own build worker
 * process, so the server and client compilations each ask Google again.
 *
 * Google does not always give the same answer: for Roboto Condensed it
 * sometimes lists dynamically subset `/l/font?kit=...` files, whose bytes
 * differ from the static `/s/robotocondensed/...woff2` files. When the two
 * compilations got different answers, the server rendered
 * `__variable_4b56ce` while the shipped CSS defined `__variable_3ee9ea`, so
 * `--font-roboto-condensed` was never set and every heading that used it
 * (the shared FAQ heading first) fell back to Times New Roman.
 *
 * The fix keeps Next's fetch, retry and CSS rewriting, and routes every
 * Google Fonts request through one build-scoped store on disk: the first
 * worker to need a URL downloads it, every later worker of the same build
 * reads those exact bytes. next.config.js names the store in
 * SMARTER_NEXT_FONT_FETCH_CACHE_DIR before any worker forks; the workers
 * inherit it. Without the variable (a tool that loads the loader outside a
 * build), Next's own network fetch runs unchanged.
 */
const FETCH_RESOURCE_CACHE_ENV = 'SMARTER_NEXT_FONT_FETCH_CACHE_DIR';
const FETCH_RESOURCE_START = 'function fetchResource(url, isDev, errorMessage) {';
const FETCH_RESOURCE_NETWORK_START = 'function fetchResourceFromNetwork(url, isDev, errorMessage) {';

// Injected into Next's fetch-resource.js by source. `fetchResourceFromNetwork`
// is Next's original function under its new name in that file.
function fetchResource(url, isDev, errorMessage) {
  const storeDir = process.env.SMARTER_NEXT_FONT_FETCH_CACHE_DIR;
  // eslint-disable-next-line no-undef
  if (!storeDir) return fetchResourceFromNetwork(url, isDev, errorMessage);
  const nodeFs = require('node:fs');
  const nodePath = require('node:path');
  const nodeCrypto = require('node:crypto');
  const stored = nodePath.join(storeDir, nodeCrypto.createHash('sha256').update(url).digest('hex'));
  try {
    return Promise.resolve(nodeFs.readFileSync(stored));
  } catch (error) {
    if (error.code !== 'ENOENT') return Promise.reject(error);
  }
  // eslint-disable-next-line no-undef
  return fetchResourceFromNetwork(url, isDev, errorMessage).then((buffer) => {
    nodeFs.mkdirSync(storeDir, { recursive: true });
    const partial = `${stored}.${process.pid}.partial`;
    nodeFs.writeFileSync(partial, buffer);
    nodeFs.renameSync(partial, stored);
    return buffer;
  });
}

function patchNextGoogleFontFetchResourceSource(source) {
  if (source.includes(FETCH_RESOURCE_NETWORK_START) && source.includes(FETCH_RESOURCE_CACHE_ENV)) {
    return { source, changed: false, status: 'already-patched' };
  }
  const occurrences = source.split(FETCH_RESOURCE_START).length - 1;
  if (occurrences !== 1) {
    // A Next upgrade that renames this function must not silently bring back
    // a per-worker download: fail the build so the patch is re-derived.
    throw new Error(
      `Expected one Next Google font fetchResource declaration, found ${occurrences}. ` +
        'Re-derive the build-scoped Google Fonts store in scripts/next-google-font-loader-patch.cjs.'
    );
  }
  const patched =
    source.replace(FETCH_RESOURCE_START, FETCH_RESOURCE_NETWORK_START) +
    `\n// Smarter.Poker: one Google Fonts answer per build (scripts/next-google-font-loader-patch.cjs).\n${fetchResource.toString()}\n`;
  return { source: patched, changed: true, status: 'patched' };
}

module.exports = {
  FETCH_RESOURCE_CACHE_ENV,
  inferNextFontFileExtension,
  patchNextGoogleFontFetchResourceSource,
  patchNextGoogleFontLoaderSource,
};
