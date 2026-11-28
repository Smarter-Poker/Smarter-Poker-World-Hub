/**
 * "1 Hand", "2 Hands", "1,250 Hands".
 *
 * Training pages printed `{n} Hands` with a fixed plural, so a single item
 * read "1 Hands" / "1 Cups". Every counted label goes through this instead.
 * Non-numeric input (null, undefined, '') counts as 0.
 */
export function countLabel(value, singular, plural = `${singular}s`) {
  const n = Number(value);
  const count = Number.isFinite(n) ? n : 0;
  const word = Math.abs(count) === 1 ? singular : plural;
  const shown = Number.isInteger(count) ? count.toLocaleString('en-US') : String(count);
  return `${shown} ${word}`;
}

export default countLabel;
