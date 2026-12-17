#!/usr/bin/env node
/**
 * Copy the Smarter.Poker field guides into src/content/field-guides.
 *
 *   node scripts/sync-guides-content.mjs --from /path/to/Smarter-Poker/guides --commit <sha>
 *   node scripts/sync-guides-content.mjs --check
 *
 * The guides are written in the Smarter-Poker/Smarter-Poker repository, where
 * their own checks (scripts/check_guides.py) gate every change. This copy is
 * what smarter.poker/guides serves. SOURCE.json records the commit it came
 * from and a digest of every file, so --check (run by the law test) fails if
 * a file here is edited by hand instead of being synced: edit the guide in
 * its own repository, then sync.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEST = path.join(ROOT, 'src', 'content', 'field-guides');

function walk(dir, rel = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(path.join(dir, entry.name), childRel));
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(childRel);
  }
  return out.sort();
}

export function digestBundle(bundle) {
  const hash = crypto.createHash('sha256');
  for (const file of Object.keys(bundle).sort()) {
    hash.update(file);
    hash.update('\0');
    hash.update(bundle[file]);
    hash.update('\0');
  }
  return hash.digest('hex');
}

// The guides ship as ONE file, bundle.json ({ "<path>.md": "<markdown>" }),
// not 862 Markdown files. Vercel uploads every tracked file and this project
// sits near its file ceiling: the first version of this sync added 862 files
// and the Vercel Build Parity check failed at 14,843 against a 14,000 budget
// (2026-12-17). One bundle costs one file however many guides there are.
const BUNDLE = 'bundle.json';

// routes.json is the route list for request-time code. /sitemap-guides.xml is
// server-rendered on each request, and a serverless function only contains
// files the bundler can see imported: on 2026-12-17 the sitemap read
// bundle.json by path at request time and returned 500 in production
// (ENOENT /var/task/src/content/field-guides/bundle.json) while every
// statically generated guide page worked. Request-time code imports this
// file; only build-time code reads the bundle.
const ROUTES = 'routes.json';

// screen-guides.json maps a World Hub screen path to the feature article that
// explains it, read from each article's first link to that screen. The Help
// page uses it to offer "help for the screen you were just on".
const SCREENS = 'screen-guides.json';
function screenGuides(bundleMap) {
  const out = {};
  for (const file of Object.keys(bundleMap).sort()) {
    const m = /^features\/([^/]+)\/([^/]+)\.md$/.exec(file);
    if (!m || m[2] === 'README') continue;
    const text = bundleMap[file];
    const link = /\]\(https:\/\/smarter\.poker(\/hub\/[^)#?\s]*)[^)]*\)/.exec(text);
    if (!link) continue;
    const screen = link[1].replace(/\/$/, '');
    if (screen.startsWith('/hub/club-arena') || out[screen]) continue;
    out[screen] = { href: `/guides/features/${m[1]}/${m[2]}`, title: text.split('\n')[0].replace(/^#\s+/, '').trim() };
  }
  return out;
}
function guideRoutes(bundleMap) {
  return Object.keys(bundleMap).filter((f) => f.endsWith('.md')).sort().map((file) => {
    const parts = file.slice(0, -3).split('/');
    if (parts[parts.length - 1] === 'README') parts.pop();
    return { route: parts.length ? `/guides/${parts.join('/')}` : '/guides', index: /(^|\/)README\.md$/.test(file) || file === 'topics.md' || file.startsWith('topics/') };
  });
}
const readBundle = () => JSON.parse(fs.readFileSync(path.join(DEST, BUNDLE), 'utf8'));

function toolGuides(bundle) {
  const out = {};
  for (const file of Object.keys(bundle).sort()) {
    const m = /^tools\/([^/]+)\.md$/.exec(file);
    if (!m || m[1] === 'README') continue;
    out[m[1]] = bundle[file].split('\n')[0].replace(/^#\s+/, '').trim();
  }
  return out;
}

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : args[i + 1];
};

if (args.includes('--check')) {
  const source = JSON.parse(fs.readFileSync(path.join(DEST, 'SOURCE.json'), 'utf8'));
  const bundle = readBundle();
  const digest = digestBundle(bundle);
  if (digest !== source.digest) {
    console.error('src/content/field-guides does not match SOURCE.json. Edit guides in Smarter-Poker/Smarter-Poker and sync them.');
    process.exit(1);
  }
  const tools = JSON.parse(fs.readFileSync(path.join(DEST, 'tool-guides.json'), 'utf8'));
  if (JSON.stringify(tools) !== JSON.stringify(toolGuides(bundle))) {
    console.error('tool-guides.json is stale. Run the sync.');
    process.exit(1);
  }
  const routes = JSON.parse(fs.readFileSync(path.join(DEST, ROUTES), 'utf8'));
  if (JSON.stringify(routes) !== JSON.stringify(guideRoutes(bundle))) {
    console.error('routes.json is stale. Run the sync.');
    process.exit(1);
  }
  const screens = JSON.parse(fs.readFileSync(path.join(DEST, SCREENS), 'utf8'));
  if (JSON.stringify(screens) !== JSON.stringify(screenGuides(bundle))) {
    console.error('screen-guides.json is stale. Run the sync.');
    process.exit(1);
  }
  const extra = fs.readdirSync(DEST).filter((name) => ![BUNDLE, ROUTES, SCREENS, 'SOURCE.json', 'tool-guides.json'].includes(name));
  if (extra.length) {
    console.error(`src/content/field-guides must hold only ${BUNDLE}, ${ROUTES}, ${SCREENS}, SOURCE.json and tool-guides.json; found ${extra.join(', ')}`);
    process.exit(1);
  }
  console.log(`guides ok: ${Object.keys(bundle).length} files from ${source.repo}@${source.commit.slice(0, 7)}`);
  process.exit(0);
}

const from = flag('--from');
const commit = flag('--commit');
if (!from || !commit) {
  console.error('usage: sync-guides-content.mjs --from <guides dir> --commit <sha> | --check');
  process.exit(2);
}

// Never delete a directory wholesale. On 2026-12-17 the first version of this
// script synced into src/content/guides, which already held seven site
// modules (state, corridor and series guides), and its rmSync deleted them.
// Now it refuses to run if the destination holds anything it did not write,
// and it removes only the files it owns.
const OWNED = (rel) => rel.endsWith('.md') || ['bundle.json', 'routes.json', 'screen-guides.json', 'SOURCE.json', 'tool-guides.json'].includes(rel);
function allFiles(dir, rel = '') {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...allFiles(path.join(dir, entry.name), childRel));
    else out.push(childRel);
  }
  return out;
}
const foreign = allFiles(DEST).filter((rel) => !OWNED(rel));
if (foreign.length) {
  console.error(`refusing to sync: ${DEST} holds files this script does not own:\n  ${foreign.slice(0, 10).join('\n  ')}`);
  process.exit(1);
}
for (const rel of allFiles(DEST)) fs.unlinkSync(path.join(DEST, rel));
const bundle = {};
for (const file of walk(from)) bundle[file] = fs.readFileSync(path.join(from, file), 'utf8');
fs.mkdirSync(DEST, { recursive: true });
// Remove directories the owned files above left empty; rmdirSync without
// recursion refuses a non-empty directory, so nothing else can be lost.
const pruneEmpty = (dir) => {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) {
      pruneEmpty(full);
      if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
    }
  }
};
pruneEmpty(DEST);
fs.writeFileSync(path.join(DEST, BUNDLE), `${JSON.stringify(bundle)}\n`);
fs.writeFileSync(path.join(DEST, 'tool-guides.json'), `${JSON.stringify(toolGuides(bundle), null, 2)}\n`);
fs.writeFileSync(path.join(DEST, ROUTES), `${JSON.stringify(guideRoutes(bundle))}\n`);
fs.writeFileSync(path.join(DEST, SCREENS), `${JSON.stringify(screenGuides(bundle))}\n`);
fs.writeFileSync(
  path.join(DEST, 'SOURCE.json'),
  `${JSON.stringify({ repo: 'Smarter-Poker/Smarter-Poker', path: 'guides', commit, files: Object.keys(bundle).length, digest: digestBundle(bundle), synced_at: new Date().toISOString().slice(0, 10) }, null, 2)}\n`,
);
console.log(`synced ${Object.keys(bundle).length} guide files into ${BUNDLE} from ${commit.slice(0, 7)}`);
