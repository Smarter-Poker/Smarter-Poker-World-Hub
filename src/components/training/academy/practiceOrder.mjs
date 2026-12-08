// Presentation order is stable across devices and resumes. Persisted reader
// receipts always refer to the original authored index, independent of display.
export function orderedPracticeOptions(lessonId, question) {
  const options = (question?.options || []).map((label, id) => ({ id, label }));
  let hash = 2166136261;
  for (const char of lessonId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  for (let i = options.length - 1; i > 0; i--) {
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x85ebca6b);
    hash ^= hash >>> 13;
    const j = (hash >>> 0) % (i + 1);
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
}
