import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarySchema } from '../src/lib/seo/summarySchema.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (/\.(js|jsx|mjs|ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test('Phase 70 Law 1: Every ImageObject carrying contentUrl across pages/ and src/ declares license, acquireLicensePage, creditText, copyrightNotice, and creator', () => {
  const files = [...walkFiles(path.join(ROOT, 'pages')), ...walkFiles(path.join(ROOT, 'src'))];
  const violations = [];

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    if (!src.includes("'@type': 'ImageObject'") && !src.includes('"@type": "ImageObject"')) continue;

    // Inspect each ImageObject literal block (~700 chars window)
    const re = /['"]@type['"]\s*:\s*['"]ImageObject['"][\s\S]{0,700}/g;
    let match;
    while ((match = re.exec(src)) !== null) {
      const snippet = match[0];
      if (!snippet.includes('contentUrl')) continue;
      const missing = ['license:', 'acquireLicensePage:', 'creditText:', 'copyrightNotice:', 'creator:'].filter(
        (key) => !snippet.includes(key)
      );
      if (missing.length > 0) {
        violations.push(`${path.relative(ROOT, file)} missing [${missing.join(', ')}]`);
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `ImageObject nodes with contentUrl must include full Google Image Metadata fields:\n${violations.join('\n')}`
  );
});

test('Phase 70 Law 2: /learn/[topic], /learn/hands/[hand], /research/[slug], /hub/magazine/poker-rooms, and SEOHead emit full Image Metadata fields', () => {
  for (const rel of [
    'pages/learn/[topic].js',
    'pages/learn/hands/[hand].js',
    'pages/research/[slug].js',
    'pages/hub/magazine/poker-rooms.js',
    'src/components/seo/SEOHead.js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /license:/, `${rel} must include license on ImageObject`);
    assert.match(src, /acquireLicensePage:/, `${rel} must include acquireLicensePage on ImageObject`);
    assert.match(src, /creditText:/, `${rel} must include creditText on ImageObject`);
    assert.match(src, /copyrightNotice:/, `${rel} must include copyrightNotice on ImageObject`);
  }
});

test('Phase 70 Law 3: Help summarySchema strips contentUrl alongside license and acquireLicensePage so Google does not flag partial Image Metadata', () => {
  const graph = summarySchema('help', {
    heading: 'About Help',
    lead: 'Support resources for Smarter.Poker.',
  })['@graph'];
  const image = graph.find((node) => node['@type'] === 'ImageObject');
  assert.ok(image, 'Help retains plain share ImageObject');
  assert.ok(image.url, 'Help share ImageObject keeps url');
  assert.equal(image.contentUrl, undefined, 'Help strips contentUrl so Google does not treat it as partial licensable Image Metadata');
  assert.equal(image.license, undefined, 'Help omits license');
  assert.equal(image.acquireLicensePage, undefined, 'Help omits acquireLicensePage');
});
