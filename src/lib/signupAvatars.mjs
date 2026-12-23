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
 * A signup Poker Avatar is ALWAYS one of our own library portraits
 * (`/avatars/free/<name>.webp`, no `..`). Nothing else is accepted: no https
 * URL, no sign-in picture, no data: URI.
 *
 * Why (2026-12-22, Dan: a new player "did not get an avatar picked or randomly
 * assigned. That can never happen"): this validator used to accept any https
 * URL so Step 2 could offer the Google / Facebook sign-in picture as "My
 * Photo", and that raw third-party URL was saved as the table portrait. For a
 * Google account with no photo the picture IS a letter on a coloured disc, and
 * Facebook's URL is signed and expires, so the player sat at the table with a
 * bare initial (robin9719, player 1035929). The sign-in picture is not art we
 * hold, so it is never a Poker Avatar. The database enforces the same law for
 * every writer (trg_profiles_poker_avatar_first_party and the CHECK
 * profiles_human_poker_avatar_is_first_party on profiles).
 */
export function isValidSignupAvatarUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (trimmed.includes('..')) return false;
  return FREE_AVATAR_RE.test(trimmed);
}

export function sanitizeSignupAvatarUrl(raw) {
  return isValidSignupAvatarUrl(raw) ? raw.trim() : null;
}

/** True when a username is an auto-generated placeholder like `Player95c2123d1`. */
export function isPlaceholderPlayerUsername(username) {
  return typeof username === 'string' && /^player[0-9a-f]{6,}$/i.test(username.trim());
}
