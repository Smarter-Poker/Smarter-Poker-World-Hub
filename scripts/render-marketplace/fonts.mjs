#!/usr/bin/env node
// Local Google Fonts for render machines that cannot reach fonts.gstatic.com.
//
// next/font downloads the site fonts while compiling. Where gstatic is blocked
// it silently falls back to system fonts, and every screenshot then shows the
// wrong typeface (wider text, different wraps), which makes BEFORE/AFTER
// sheets lie. Next can instead read the CSS from a mock module
// (NEXT_FONT_GOOGLE_MOCKED_RESPONSES) whose font URLs are local files.
//
//   node scripts/render-marketplace/fonts.mjs build <cacheDir>
//     Run where fonts.gstatic.com is reachable. Downloads the CSS for every URL
//     in fonts-urls.json plus the woff2 files into <cacheDir>, and writes
//     <cacheDir>/mock.cjs. Copy <cacheDir> to the render machine.
//   node scripts/render-marketplace/fonts.mjs relink <cacheDir>
//     Rewrite mock.cjs for <cacheDir>'s location on this machine.
//
// run.sh uses <cacheDir>/mock.cjs when RENDER_FONT_CACHE=<cacheDir> is set,
// and fails any group whose dev log says a font fell back.
//
// fonts-urls.json lists the CSS URLs next/font requests for pages/_app.js. If
// the site's fonts change, run.sh fails with "from Google Fonts"; record the
// new list with:  NEXT_FONT_GOOGLE_MOCKED_RESPONSES=$PWD/scripts/render-marketplace/fonts-recorder.cjs
// FONT_RECORD_FILE=/tmp/font-urls.txt next dev, open one page, then copy the
// sorted unique lines into fonts-urls.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/104.0.0.0 Safari/537.36';
const [mode, dirArg] = process.argv.slice(2);
if (!['build', 'relink'].includes(mode) || !dirArg) {
  console.error('usage: fonts.mjs build|relink <cacheDir>');
  process.exit(2);
}
const dir = path.resolve(dirArg);
const filesDir = path.join(dir, 'files');
const localName = (url) => url.replace(/^https:\/\/fonts\.gstatic\.com\//, '').replace(/\//g, '_');

if (mode === 'build') {
  const urls = JSON.parse(fs.readFileSync(path.join(HERE, 'fonts-urls.json'), 'utf8'));
  fs.mkdirSync(filesDir, { recursive: true });
  const css = {};
  for (const url of urls) {
    const res = await fetch(url, { headers: { 'user-agent': UA } });
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    css[url] = await res.text();
    for (const [, file] of css[url].matchAll(/url\((https:\/\/fonts\.gstatic\.com[^)]+)\)/g)) {
      const target = path.join(filesDir, localName(file));
      if (fs.existsSync(target)) continue;
      const font = await fetch(file);
      if (!font.ok) throw new Error(`${font.status} for ${file}`);
      fs.writeFileSync(target, Buffer.from(await font.arrayBuffer()));
    }
  }
  fs.writeFileSync(path.join(dir, 'css.json'), JSON.stringify(css));
}

const css = JSON.parse(fs.readFileSync(path.join(dir, 'css.json'), 'utf8'));
const mock = {};
for (const [url, body] of Object.entries(css)) {
  mock[url] = body.replace(/https:\/\/fonts\.gstatic\.com\/([^)]+)/g, (_, p) => path.join(filesDir, p.replace(/\//g, '_')));
}
fs.writeFileSync(path.join(dir, 'mock.cjs'), `module.exports = ${JSON.stringify(mock)};\n`);
console.log(`${Object.keys(mock).length} font stylesheets, ${fs.readdirSync(filesDir).length} files -> ${path.join(dir, 'mock.cjs')}`);
