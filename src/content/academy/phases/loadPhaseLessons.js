/**
 * Per-Phase Dynamic Lesson Content Loader
 * ===========================================================================
 * Keeps the 460 KB full lesson corpus out of client bundles by loading ONLY
 * the requested phase module (or slicing a single course's 5 lessons in SSR).
 * ===========================================================================
 */

import { contentVolumeForTopic, lessonSlotsForPhase } from '../lessonRegistry.mjs';

// Each phaseN.js file is a content volume: it holds the lesson text written
// for those topics, keyed by slot id once resolved through the registry.
async function loadVolume(volume) {
  switch (volume) {
    case 1: {
      const m = await import('./phase1.js');
      return m.PHASE_1_LESSONS || {};
    }
    case 2: {
      const m = await import('./phase2.js');
      return m.PHASE_2_LESSONS || {};
    }
    case 3: {
      const m = await import('./phase3.js');
      return m.PHASE_3_LESSONS || {};
    }
    case 4: {
      const m = await import('./phase4.js');
      return m.PHASE_4_LESSONS || {};
    }
    case 5: {
      const m = await import('./phase5.js');
      return m.PHASE_5_LESSONS || {};
    }
    default:
      return {};
  }
}

// Returns the lessons taught in a phase (lessonRegistry.mjs), keyed by slot id.
// Only the volumes holding those topics are loaded: normally the one file.
export async function loadPhaseLessons(phaseId) {
  const slots = lessonSlotsForPhase(String(phaseId || '').toLowerCase());
  if (!slots.length) return {};
  const volumes = [...new Set(slots.map((slot) => contentVolumeForTopic(slot.topic)))];
  const loaded = await Promise.all(volumes.map(loadVolume));
  const merged = Object.assign({}, ...loaded);
  const phaseMap = {};
  for (const slot of slots) {
    if (merged[slot.id]) phaseMap[slot.id] = merged[slot.id];
  }
  return phaseMap;
}

export async function loadCourseLessonMap(phaseId, lessonIds = []) {
  const phaseMap = await loadPhaseLessons(phaseId);
  if (!Array.isArray(lessonIds) || lessonIds.length === 0) return phaseMap;
  const sliced = {};
  for (const id of lessonIds) {
    if (phaseMap[id]) sliced[id] = phaseMap[id];
  }
  return sliced;
}
