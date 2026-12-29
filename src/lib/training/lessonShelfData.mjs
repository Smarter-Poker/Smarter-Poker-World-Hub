import { TRAINING_LIBRARY } from '../../data/TRAINING_LIBRARY.js';

const validId = new Set(TRAINING_LIBRARY.map(game => game.id));
export const validCoordinate = (id, index) =>
  validId.has(id) && Number.isInteger(index) && index >= 0 && index < 4;

export function normalizedShelf(input) {
  const saved = {};
  for (const [id, index] of Object.entries(input?.saved || {})) {
    if (validCoordinate(id, index)) saved[id] = index;
  }
  const last = typeof input?.last === 'string' && Object.hasOwn(saved, input.last) ? input.last : null;
  return { saved, last };
}

// A corrupted payload must never turn into a successful clear.
export function validShelf(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || !input.saved || typeof input.saved !== 'object' || Array.isArray(input.saved)) return false;
  const clean = normalizedShelf(input);
  return input.last === clean.last && Object.keys(clean.saved).length === Object.keys(input.saved).length
    && Object.keys(input).every(key => key === 'last' || key === 'saved');
}
