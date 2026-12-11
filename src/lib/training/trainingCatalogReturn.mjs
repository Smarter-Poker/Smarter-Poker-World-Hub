const CATEGORY_PATH = /^\/hub\/training(?:\/category\/(cash|mtt|spins|psychology|advanced))?$/;
const CATEGORIES = new Set(['ALL', 'CASH', 'MTT', 'SPINS', 'PSYCHOLOGY', 'ADVANCED']);
const VARIANTS = new Set(['ALL', 'NLH', 'PLO4', 'PLO5', 'PLO6', 'PLO8', 'nlh', 'plo4', 'plo5', 'plo6', 'plo8']);

function catalogSnapshot({ query, category, variant, viewMode }) {
  return {
    query: typeof query === 'string' ? query.slice(0, 160) : '',
    category: CATEGORIES.has(category) ? category : 'ALL',
    variant: VARIANTS.has(variant) ? variant : 'ALL',
    viewMode: viewMode === 'list' ? 'list' : 'grid',
  };
}

function storageKey(path, ownerId) {
  return `training-catalog-return:${ownerId || 'guest'}:${path}`;
}

export function rememberTrainingCatalog(path, ownerId, snapshot, storage) {
  if (!CATEGORY_PATH.test(path)) return null;
  try {
    (storage ?? globalThis.sessionStorage).setItem(storageKey(path, ownerId), JSON.stringify(catalogSnapshot(snapshot)));
    return `${path}?resumeCatalog=1`;
  } catch {
    return null;
  }
}

export function consumeTrainingCatalog(path, ownerId, storage) {
  if (!CATEGORY_PATH.test(path)) return null;
  try {
    const tabStorage = storage ?? globalThis.sessionStorage;
    const key = storageKey(path, ownerId);
    const raw = tabStorage.getItem(key);
    if (!raw) return null;
    tabStorage.removeItem(key);
    const snapshot = JSON.parse(raw);
    return snapshot && !Array.isArray(snapshot) && typeof snapshot === 'object' ? catalogSnapshot(snapshot) : null;
  } catch {
    return null;
  }
}

export function trainingSignInHref(returnPath) {
  const path = typeof returnPath === 'string'
    && returnPath.startsWith('/')
    && !returnPath.startsWith('//')
    ? returnPath
    : '/hub/training';
  return `/auth/login?redirect=${encodeURIComponent(path)}`;
}
