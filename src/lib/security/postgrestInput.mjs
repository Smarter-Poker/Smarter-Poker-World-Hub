/**
 * Caller text that ends up inside a PostgREST filter string.
 *
 * `.or('name.ilike.%' + text + '%')` is parsed by PostgREST, not bound as a
 * parameter. A comma, a parenthesis or a dot in the text ends the condition
 * the route wrote and starts one the caller wrote, on any column of the table,
 * including columns the route never selects. That turns a public search box
 * into a yes/no oracle on private columns (2026-12-10 route audit).
 *
 * searchTerm keeps what a name search needs (letters, digits, spaces,
 * apostrophes, hyphens, ampersands) and drops everything PostgREST gives a
 * meaning to. isUuid is for ids placed in `col.eq.<id>` conditions.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function searchTerm(value, maxLength = 80) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[^\p{L}\p{N}\s'&-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}
