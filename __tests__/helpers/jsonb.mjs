// The key order PostgreSQL gives a stored jsonb object: shorter keys first, then
// by bytes. A test double that hands back the object it was given hides every
// bug that depends on the order (the saved search banner, 2026-12-22).
export function asJsonb(value) {
  if (Array.isArray(value)) return value.map(asJsonb);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map((key) => [key, asJsonb(value[key])]));
}
