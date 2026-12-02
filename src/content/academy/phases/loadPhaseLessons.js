/**
 * Per-Phase Dynamic Lesson Content Loader
 * ===========================================================================
 * Keeps the 460 KB full lesson corpus out of client bundles by loading ONLY
 * the requested phase module (or slicing a single course's 5 lessons in SSR).
 * ===========================================================================
 */

export async function loadPhaseLessons(phaseId) {
  switch (String(phaseId || '').toLowerCase()) {
    case 'phase-1': {
      const m = await import('./phase1.js');
      return m.PHASE_1_LESSONS || {};
    }
    case 'phase-2': {
      const m = await import('./phase2.js');
      return m.PHASE_2_LESSONS || {};
    }
    case 'phase-3': {
      const m = await import('./phase3.js');
      return m.PHASE_3_LESSONS || {};
    }
    case 'phase-4': {
      const m = await import('./phase4.js');
      return m.PHASE_4_LESSONS || {};
    }
    case 'phase-5': {
      const m = await import('./phase5.js');
      return m.PHASE_5_LESSONS || {};
    }
    default:
      return {};
  }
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
