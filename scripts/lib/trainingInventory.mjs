/**
 * The Phase 2 Training surface inventory, generated from the source tree on
 * demand. It used to be committed as
 * .agent/audits/2026-08-31-training-phase-2-inventory.json, but every
 * Training change rewrote that file, so any two open pull requests touching
 * Training conflicted on it (three times in one Academy PR on 2026-12-10).
 * It is fully derived: every marker and function classification, review and
 * rationale lives in scripts/training-surface-inventory.mjs. Readers call
 * this instead, and get exactly what the committed file used to hold.
 */
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
let cached = null;

export function trainingInventory() {
  if (!cached) {
    const json = execFileSync(process.execPath, [resolve(ROOT, 'scripts/training-surface-inventory.mjs')], {
      cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    });
    cached = JSON.parse(json);
  }
  return cached;
}
