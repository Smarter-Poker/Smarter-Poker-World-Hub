// lessonVideos.json names the lessons each worked-example clip belongs to by
// topic (lessonRegistry.mjs). These helpers give every clip its `lessons`
// slot ids, in the order the clip lists its topics, so a reordered lesson
// keeps its clip. Kept free of the JSON import so each caller keeps its own
// bundling of the clip list.
import { requireLessonIdForTopic } from './lessonRegistry.mjs';

export function clipLessonIds(clip) {
  return Array.isArray(clip?.topics) ? clip.topics.map(requireLessonIdForTopic) : [];
}

export function withClipLessonIds(clips) {
  return clips.map((clip) => {
    const resolved = {};
    for (const [key, value] of Object.entries(clip)) {
      if (key === 'topics') resolved.lessons = clipLessonIds(clip);
      else resolved[key] = value;
    }
    return resolved;
  });
}
