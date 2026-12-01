/**
 * A PHONE NUMBER WE ARE WILLING TO PUBLISH (2026-11-30).
 *
 * Two listed rooms, The Rose Social Club (2942, TX) and Butte Rats Poker
 * (3081, MT), carried "8907300127". 890 is not an area code anybody can
 * dial: every three-digit code with 9 in the middle (N9X) is reserved by the
 * North American Numbering Plan for expansion, so the number cannot exist and
 * the "Call" button on both pages rang nothing. Eight other rows carry an
 * extension, which breaks tel: links on some phones.
 *
 * A public venue surface shows a phone only when it is a structurally valid
 * ten-digit NANP number:
 *   - area code NXX (N = 2-9), not N11 (service codes such as 211 or 911),
 *     not N9X (reserved for expansion), not 37X or 96X (reserved);
 *   - exchange NXX, not N11;
 *   - not 555-0100 to 555-0199 (the range reserved for fiction).
 * An optional leading country code 1 is accepted. Anything else is withheld:
 * a missing phone reads "not available", a wrong one sends a player to a
 * stranger or nowhere.
 *
 * Pure: no imports, safe for the client bundle and for node scripts.
 */

const EXTENSION_RE = /\s*(?:,|;|#|\bext\.?\b|\bextension\b|\bx\b|\bx(?=\d)).*$/i;

/** The ten NANP digits of a value, or null when it is not a valid number. */
export function nanpDigits(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const base = raw.replace(EXTENSION_RE, '');
  // Letters left after removing an extension (vanity words, "call us") are
  // not a number we can vouch for.
  if (/[a-z]/i.test(base)) return null;
  let digits = base.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  const area = digits.slice(0, 3);
  const exchange = digits.slice(3, 6);
  const line = digits.slice(6);
  if (!/^[2-9]\d\d$/.test(area) || area.slice(1) === '11') return null;
  if (area[1] === '9') return null;
  if (area.startsWith('37') || area.startsWith('96')) return null;
  if (!/^[2-9]\d\d$/.test(exchange) || exchange.slice(1) === '11') return null;
  if (exchange === '555' && /^01\d\d$/.test(line)) return null;
  return digits;
}

export function isPublishablePhone(value) {
  return nanpDigits(value) !== null;
}

/**
 * The value to publish for a stored phone: the stored text when it is a
 * clean valid number, "(AAA) EEE-LLLL" when it was valid but carried an
 * extension or other trimmings, null otherwise.
 */
export function publicPhone(value) {
  const digits = nanpDigits(value);
  if (!digits) return null;
  const raw = String(value).trim();
  if (/^[+\d\s().-]+$/.test(raw)) return raw;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}
