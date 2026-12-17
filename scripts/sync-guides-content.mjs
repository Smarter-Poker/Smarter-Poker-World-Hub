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

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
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

export function digestFiles(dir) {
  const hash = crypto.createHash('sha256');
  for (const file of walk(dir)) {
    hash.update(file);
    hash.update('\0');
    hash.update(fs.readFileSync(path.join(dir, file)));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function toolGuides(dir) {
  const out = {};
  const tools = path.join(dir, 'tools');
  if (!fs.existsSync(tools)) return out;
  for (const name of fs.readdirSync(tools).sort()) {
    if (!name.endsWith('.md') || name === 'README.md') continue;
    const first = fs.readFileSync(path.join(tools, name), 'utf8').split('\n')[0].replace(/^#\s+/, '').trim();
    out[name.slice(0, -3)] = first;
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
  const digest = digestFiles(DEST);
  if (digest !== source.digest) {
    console.error('src/content/field-guides does not match SOURCE.json. Edit guides in Smarter-Poker/Smarter-Poker and sync them.');
    process.exit(1);
  }
  const tools = JSON.parse(fs.readFileSync(path.join(DEST, 'tool-guides.json'), 'utf8'));
  if (JSON.stringify(tools) !== JSON.stringify(toolGuides(DEST))) {
    console.error('tool-guides.json is stale. Run the sync.');
    process.exit(1);
  }
  console.log(`guides ok: ${walk(DEST).length} files from ${source.repo}@${source.commit.slice(0, 7)}`);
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
const OWNED = (rel) => rel.endsWith('.md') || rel === 'SOURCE.json' || rel === 'tool-guides.json';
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
for (const file of walk(from)) {
  const target = path.join(DEST, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(from, file), target);
}
fs.writeFileSync(path.join(DEST, 'tool-guides.json'), `${JSON.stringify(toolGuides(DEST), null, 2)}\n`);
fs.writeFileSync(
  path.join(DEST, 'SOURCE.json'),
  `${JSON.stringify({ repo: 'Smarter-Poker/Smarter-Poker', path: 'guides', commit, files: walk(DEST).length, digest: digestFiles(DEST), synced_at: new Date().toISOString().slice(0, 10) }, null, 2)}\n`,
);
console.log(`synced ${walk(DEST).length} guide files from ${commit.slice(0, 7)}`);
