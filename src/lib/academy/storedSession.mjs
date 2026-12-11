// The Academy accepts the same explicit and legacy session keys as authUtils.
export function storedAcademySessionUserId() {
  if (typeof window === 'undefined') return null;
  try {
    const storage = window.localStorage;
    const readUser = key => {
      try {
        const userId = JSON.parse(storage.getItem(key))?.user?.id;
        return typeof userId === 'string' && userId.trim() ? userId.trim() : null;
      } catch {
        return null;
      }
    };
    const primary = readUser('smarter-poker-auth');
    if (primary) return primary;
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (key?.startsWith('sb-') && key.endsWith('-auth-token')) {
        const userId = readUser(key);
        if (userId) return userId;
      }
    }
  } catch {
    // Browser storage can be unavailable even when window exists.
  }
  return null;
}
