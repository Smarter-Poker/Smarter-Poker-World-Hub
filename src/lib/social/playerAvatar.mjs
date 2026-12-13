/**
 * Deterministic illustrated avatar resolver for World Hub live social table views.
 * Replaces bare letter circles with real profile/member photos or crisp illustrated
 * poker avatars so every seated player on a club social page has a face/avatar.
 */
const ILLUSTRATED_AVATARS = [
  '/avatars/free/shark.webp',
  '/avatars/free/cowboy.webp',
  '/avatars/free/business.webp',
  '/avatars/free/detective.webp',
  '/avatars/free/rockstar.webp',
  '/avatars/free/knight.webp',
  '/avatars/free/lion.webp',
  '/avatars/free/fox.webp',
  '/avatars/free/wizard.webp',
  '/avatars/free/viking.webp',
  '/avatars/free/samurai.webp',
  '/avatars/free/musician.webp',
];

function hashSeed(seed) {
  const s = String(seed || 'player');
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function fallbackSocialPlayerAvatar(seed) {
  return ILLUSTRATED_AVATARS[hashSeed(seed) % ILLUSTRATED_AVATARS.length];
}

export function resolveSocialPlayerAvatar(avatarUrl, seed) {
  if (typeof avatarUrl === 'string') {
    const trimmed = avatarUrl.trim();
    if (trimmed && /^(https?:\/\/|\/)/i.test(trimmed)) {
      return trimmed;
    }
  }
  return fallbackSocialPlayerAvatar(seed);
}
