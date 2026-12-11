// Loads the per-choice notes (choiceWhy/*.mjs) for one reader lesson, after
// the page has painted: the notes are not part of the lesson content (the
// Spanish mirror and the reader-structure laws compare that content string
// for string) and not part of the course page's first script. Only the file
// for that lesson's volume is fetched. Resolves to { check, practice } or null.
import { contentVolumeForTopic, topicForLessonId } from '../lessonRegistry.mjs';

const COURSE2_ID = /^lesson-c2-[a-d]-[1-5]$/;

async function volumeNotes(volume) {
  switch (volume) {
    case 1: return (await import('./phase1.mjs')).PHASE_1_CHOICE_WHY;
    case 2: return (await import('./phase2.mjs')).PHASE_2_CHOICE_WHY;
    case 3: return (await import('./phase3.mjs')).PHASE_3_CHOICE_WHY;
    case 4: return (await import('./phase4.mjs')).PHASE_4_CHOICE_WHY;
    case 5: return (await import('./phase5.mjs')).PHASE_5_CHOICE_WHY;
    default: return null;
  }
}

export async function loadChoiceWhy(lessonId) {
  try {
    if (COURSE2_ID.test(String(lessonId || ''))) {
      const [{ COURSE2_LESSONS }, { COURSE_2_CHOICE_WHY }] = await Promise.all([
        import('../course2/course2Curriculum.mjs'), import('./course2.mjs'),
      ]);
      const topic = COURSE2_LESSONS.find((meta) => meta.id === lessonId)?.topic;
      return (topic && COURSE_2_CHOICE_WHY[topic]) || null;
    }
    const topic = topicForLessonId(lessonId);
    const notes = topic ? await volumeNotes(contentVolumeForTopic(topic)) : null;
    return (notes && Object.hasOwn(notes, topic) && notes[topic]) || null;
  } catch {
    return null;
  }
}

/** The note for the picked choice of a reader question page, or null (keep the lesson feedback). */
export function choiceNote(notes, pageKind, question, choice) {
  const list = notes?.[pageKind === 'check' ? 'check' : 'practice'];
  if (!Array.isArray(list) || !question || list.length !== question.options?.length) return null;
  if (!Number.isInteger(choice) || choice === question.answerIndex) return null;
  return typeof list[choice] === 'string' ? list[choice] : null;
}
