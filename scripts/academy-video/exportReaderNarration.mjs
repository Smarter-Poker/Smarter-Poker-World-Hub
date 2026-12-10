#!/usr/bin/env node
// Write the reader narration texts to .cache/reader-narration/segments.json
// for scripts/academy-video/narrateReaderPages.py.
//
//   node scripts/academy-video/exportReaderNarration.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readerNarrationSegments } from './readerNarrationSegments.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, '.cache', 'reader-narration', 'segments.json');
const segments = await readerNarrationSegments();
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(segments, null, 1) + '\n');
const chars = segments.reduce((sum, item) => sum + item.text.length, 0);
console.log(`${segments.length} narration texts (${chars} characters) written to ${path.relative(ROOT, OUT)}`);
