/**
 * THE WORLD MENU REFERENCES FOLLOW THE APPROVED DRAWER (2026-12-17).
 *
 * What broke: e2e/022-world-menu-visual.spec.ts compares every World drawer
 * with a reference image. Those images were recorded once, on 2026-09-05
 * (#1407, #1411). Every approved drawer change after that (the Notifications
 * top row, the shortcuts, restyled tiles and controls) drifted under the 0.15
 * tolerance unseen, until #4257 added the Sign Up For VIP row to every drawer
 * and the Training phone drawer crossed it (0.16). The check is not required,
 * so #4257 merged red and every pull request after it carried the failure.
 * (#4278 then took the server-decided VIP row out of the pixels.)
 *
 * The drift also hid a real defect: the Training drawer renders inside
 * .sp-training-page-stage, and the November 27 chrome polish (#3178) skinned
 * every button and current link in that stage. It excluded the global header
 * but not the drawer, so only the Training drawer turned cobalt and chrome
 * while every other World drawer kept its own scheme (training-pulse green).
 *
 * This law pins the repair:
 *   1. the tolerance is never loosened to absorb drift (0.15 is the ceiling)
 *      and the drawer test is never skipped;
 *   2. every Training page-skin rule that leaves the global header alone
 *      leaves the World Command drawer alone too, and the spec proves the
 *      current tile is painted by the drawer's own accent rule;
 *   3. the references are regenerated only on CI's own renderer, through the
 *      update_world_menu_references dispatch, never by hand or locally.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const spec = readFileSync(new URL('../e2e/022-world-menu-visual.spec.ts', import.meta.url), 'utf8');
const trainingCss = readFileSync(new URL('../src/styles/worlds/training.css', import.meta.url), 'utf8');
const smarterDesignCss = readFileSync(new URL('../styles/smarterdesign.css', import.meta.url), 'utf8');
const workflow = readFileSync(new URL('../.github/workflows/global-footer-e2e.yml', import.meta.url), 'utf8');

test('the pixel tolerance is never loosened to absorb a stale reference', () => {
  const ratios = [...spec.matchAll(/maxDiffPixelRatio:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
  assert.ok(ratios.length > 0, 'the spec compares pixels');
  for (const ratio of ratios) assert.ok(ratio <= 0.15, `maxDiffPixelRatio ${ratio} is above 0.15`);
  const thresholds = [...spec.matchAll(/threshold:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
  for (const threshold of thresholds) assert.ok(threshold <= 0.3, `threshold ${threshold} is above 0.3`);
  assert.doesNotMatch(spec, /test\.skip|test\.fixme|\.skip\(/);
});

test('the references are regenerated in CI through one documented dispatch', () => {
  assert.match(workflow, /update_world_menu_references:\n\s+description: .+\n\s+type: boolean\n\s+default: false/);
  assert.match(workflow, /--update-snapshots=all/);
  assert.match(workflow, /name: world-menu-references/);
  assert.doesNotMatch(workflow, /SNAPB64|TEMPORARY \(do not merge\)/);
  assert.match(workflow, /UPDATE_WORLD_MENU_REFERENCES: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.update_world_menu_references \}\}/);
});

test('the Training page skin never reaches into the World Command drawer', () => {
  const headerExclusions = [...trainingCss.matchAll(/\.universal-header \*(?=[,)])(.{0,16})/g)];
  assert.ok(headerExclusions.length >= 19, 'the Training skin still excludes the global header');
  for (const [, after] of headerExclusions) {
    assert.ok(after.startsWith(', .sp-drawer *'), 'a Training skin rule excludes the header but not the drawer');
  }
  const interior = smarterDesignCss.split('\n').filter((line) => line.startsWith('.sp-training-page-stage:has(.sp-training-head) ') && line.trimEnd().endsWith('{'));
  assert.ok(interior.length >= 7, 'the Training interior layer is present');
  for (const line of interior) assert.match(line, /:not\(\.sp-drawer \*\) \{$/, `drawer not excluded: ${line.slice(0, 120)}`);
  assert.match(spec, /the current command tile is painted by the host page, not the drawer/);
});
