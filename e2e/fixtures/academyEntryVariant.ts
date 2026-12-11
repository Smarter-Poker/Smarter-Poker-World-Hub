/**
 * Pin the Academy entry first-screen A/B variant for a browser spec.
 *
 * A visitor with no lesson progress is drawn into variant a (Lesson: names
 * the first lesson) or b (Promise: describes the course) and the draw is kept
 * in localStorage (src/lib/academy/entryExperiment.mjs). A spec that reads
 * the first screen has to choose its variant, or it passes on one draw and
 * fails on the other.
 *
 * An existing choice is kept, so a spec that navigates several times records
 * its exposure once, as a real visitor does.
 */
import type { BrowserContext, Page } from '@playwright/test';
import { ENTRY_EXPERIMENT_KEY } from '../../src/lib/academy/entryExperiment.mjs';

export async function pinAcademyEntryVariant(target: BrowserContext | Page, variant: 'a' | 'b') {
  await target.addInitScript(({ key, value }) => {
    try {
      if (!window.localStorage.getItem(key)) {
        window.localStorage.setItem(key, JSON.stringify({ variant: value, exposed: false, started: false }));
      }
    } catch { /* storage blocked: the page draws for itself */ }
  }, { key: ENTRY_EXPERIMENT_KEY, value: variant });
}
