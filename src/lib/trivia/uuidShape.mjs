/**
 * One UUID shape check for Trivia identifiers.
 *
 * Trivia question ids are not all version-4 UUIDs: 167 live questions carry
 * ids such as 00830eac-0670-c443-e16d-0a2054b7981b, whose version nibble is
 * "c" and whose variant nibble is "e". A strict RFC-4122 pattern
 * ([1-5]xxx-[89ab]xxx) rejects them, which refused paid skips on those
 * questions and dropped their durable timeout pointer on reload. The database
 * column is plain uuid and accepts any 8-4-4-4-12 hex value, so the client and
 * the API must accept exactly that shape and nothing stricter.
 * pages/api/trivia/session-answer.js has always used this shape.
 */
export const UUID_SHAPE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidShape(value) {
    return typeof value === 'string' && UUID_SHAPE_RE.test(value);
}
