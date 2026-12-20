/**
 * Curated Poker Avatar choices for Step 2 of /auth/signup (Dan, 2026-12-19).
 * Every URL maps to a verified local asset in public/avatars/free/*.webp, which
 * matches handle_new_user()'s SQL whitelist and loads instantaneously on mobile.
 */

export const SIGNUP_AVATAR_OPTIONS = [
  { id: 'shark', label: 'Shark', url: '/avatars/free/shark.webp' },
  { id: 'lion', label: 'Lion', url: '/avatars/free/lion.webp' },
  { id: 'ninja', label: 'Ninja', url: '/avatars/free/ninja.webp' },
  { id: 'owl', label: 'Owl', url: '/avatars/free/owl.webp' },
  { id: 'fox', label: 'Fox', url: '/avatars/free/fox.webp' },
  { id: 'knight', label: 'Knight', url: '/avatars/free/knight.webp' },
  { id: 'viking', label: 'Viking', url: '/avatars/free/viking.webp' },
  { id: 'samurai', label: 'Samurai', url: '/avatars/free/samurai.webp' },
  { id: 'pirate', label: 'Pirate', url: '/avatars/free/pirate.webp' },
  { id: 'cowboy', label: 'Cowboy', url: '/avatars/free/cowboy.webp' },
  { id: 'wizard', label: 'Wizard', url: '/avatars/free/wizard.webp' },
  { id: 'cyborg', label: 'Cyborg', url: '/avatars/free/cyborg.webp' },
];

const FREE_AVATAR_RE = /^\/avatars\/free\/[A-Za-z0-9._-]+\.(?:webp|png|jpg|jpeg)$/i;

/**
 * Strictly validate an avatar URL selected during signup:
 *  - Local verified free avatar path (`/avatars/free/<name>.webp`, no `..`)
 *  - Or an HTTPS URL (e.g. mirrored OAuth photo / Google / Facebook profile picture)
 * Rejects javascript:, data:, http:, protocol-relative //, whitespace, and path traversal.
 */
export function isValidSignupAvatarUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (/[\u0000-\u0020\u007f'"<>\\]/.test(trimmed)) return false;
  if (trimmed.includes('..')) return false;
  if (FREE_AVATAR_RE.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeSignupAvatarUrl(raw) {
  return isValidSignupAvatarUrl(raw) ? raw.trim() : null;
}

/** True when a username is an auto-generated placeholder like `Player95c2123d1`. */
export function isPlaceholderPlayerUsername(username) {
  return typeof username === 'string' && /^player[0-9a-f]{6,}$/i.test(username.trim());
}
