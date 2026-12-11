#!/usr/bin/env node
/**
 * Prints the saved-progress remap for a Poker Academy lesson reorder.
 *
 * After moving topics between slots in src/content/academy/lessonRegistry.mjs,
 * run this against the registry as it was before the move:
 *
 *   node scripts/academy-lesson-remap.mjs --from <git ref>        (e.g. origin/main)
 *   node scripts/academy-lesson-remap.mjs --old-file <path to old lessonRegistry.mjs>
 *
 * It prints every topic whose slot changed (old id -> new id) and the exact
 * SQL that moves academy_lesson_progress and academy_review_queue rows with
 * their topics. Paste the SQL into a migration between BEGIN and COMMIT, with
 * the usual TIER/AFFECTS/WHY/HOW header (see
 * supabase/migrations/20261208213100_academy_bonus_reward_catalog_and_lesson_order.sql).
 * Persisted ids stay slot ids; no schema change is involved.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { LESSON_SLOTS, buildLessonSlotRemap, lessonSlotRemapSql } from '../src/content/academy/lessonRegistry.mjs';

const REGISTRY_PATH = 'src/content/academy/lessonRegistry.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function arg(name) {
  const index = process.argv.indexOf(name);
  return index > 0 ? process.argv[index + 1] : null;
}

async function loadOldSlots() {
  let file = arg('--old-file');
  if (!file) {
    const ref = arg('--from');
    if (!ref) throw new Error('Pass --from <git ref> or --old-file <path>.');
    const source = execFileSync('git', ['show', `${ref}:${REGISTRY_PATH}`], { cwd: ROOT, encoding: 'utf8' });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'academy-registry-'));
    file = path.join(dir, 'lessonRegistry.mjs');
    fs.writeFileSync(file, source);
  }
  const old = await import(pathToFileURL(path.resolve(file)).href);
  return old.LESSON_SLOTS;
}

const remap = buildLessonSlotRemap(await loadOldSlots(), LESSON_SLOTS);
if (remap.length) {
  console.log('-- Topics that changed slot:');
  for (const { topic, oldId, newId } of remap) console.log(`--   ${oldId} -> ${newId}  (${topic})`);
  console.log('');
}
process.stdout.write(lessonSlotRemapSql(remap));
