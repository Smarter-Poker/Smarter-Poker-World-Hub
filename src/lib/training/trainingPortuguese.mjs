import { portugueseBase } from './trainingPortugueseBase.mjs';
import { trainingExtraExample } from './trainingExtraExample.mjs';

export function trainingPortuguese(gameId, index = 0) {
  if (!Number.isInteger(index) || index < 0 || index > 3) return null;
  const base = portugueseBase(gameId);
  if (!base || !index) return base;
  const next = trainingExtraExample(gameId, 'pt', index - 1);
  return next ? { ...base, ...next } : null;
}

export { trainingPortugueseTitle } from './trainingPortugueseTitles.mjs';
