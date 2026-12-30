/**
 * Pending Growth Table, Player & Lead-Ref Context Persistence
 * ============================================================================
 * Pure browser-safe ESM helpers (zero node:* imports) to persist, validate,
 * and resolve `?table=<CODE>`, `?player=<name>`, and `?ref=lf_...` across
 * `sessionStorage` + `localStorage` from landing through `/auth/signup`,
 * `/auth/callback`, and `GrowthConversionBridge`.
 */

export const GROWTH_PENDING_TABLE_KEY = 'sp_growth_pending_table';
export const GROWTH_PENDING_PLAYER_KEY = 'sp_growth_pending_player';
export const GROWTH_PENDING_REF_KEY = 'sp_growth_pending_ref';
export const GROWTH_PENDING_PARTNER_KEY = 'sp_growth_pending_partner';

export const GROWTH_TABLE_CODE_RE = /^(?:HG|PC|CH|CP|OP|CV|VN|CC|CM|BL|CR)-[A-Z0-9]{4,16}$/i;
export const GROWTH_REF_CODE_RE = /^lf_[a-z0-9_-]{4,40}$/i;
export const GROWTH_PARTNER_CODE_RE = /^(?:DEALER|CREATOR)-[A-Z0-9]{4,16}$/i;

function firstScalar(val) {
  if (Array.isArray(val)) return val[0];
  return val;
}

export function normalizePendingGrowthTable(raw) {
  const candidate = String(firstScalar(raw) ?? '').trim().toUpperCase();
  return GROWTH_TABLE_CODE_RE.test(candidate) ? candidate : '';
}

export function normalizePendingGrowthPlayer(raw) {
  const candidate = String(firstScalar(raw) ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return candidate;
}

export function normalizePendingGrowthRef(raw) {
  const candidate = String(firstScalar(raw) ?? '').trim();
  return GROWTH_REF_CODE_RE.test(candidate) ? candidate : '';
}

export function normalizePendingGrowthPartner(raw) {
  const candidate = String(firstScalar(raw) ?? '').trim().toUpperCase();
  return GROWTH_PARTNER_CODE_RE.test(candidate) ? candidate : '';
}

export function buildGrowthTableReturnHref(tableCode, playerName = '') {
  const cleanCode = normalizePendingGrowthTable(tableCode);
  if (!cleanCode) return '/start/hub';
  const cleanPlayer = normalizePendingGrowthPlayer(playerName);
  const encodedCode = encodeURIComponent(cleanCode);
  if (cleanCode.startsWith('BL-') || cleanCode.startsWith('CC-')) {
    return cleanPlayer
      ? `/league/${encodedCode}?player=${encodeURIComponent(cleanPlayer)}`
      : `/league/${encodedCode}`;
  }
  return `/table-scan/${encodedCode}`;
}

function getSafeStores(win) {
  const target = win || (typeof window !== 'undefined' ? window : null);
  if (!target) return [];
  const stores = [];
  for (const name of ['sessionStorage', 'localStorage']) {
    try {
      if (target[name]) stores.push(target[name]);
    } catch {
      /* ignore restricted storage in private / sandboxed frames */
    }
  }
  return stores;
}

export function readPendingGrowthContext(win = undefined) {
  const stores = getSafeStores(win);
  let tableCode = '';
  let playerName = '';
  let sourceRefCode = '';

  for (const store of stores) {
    if (!tableCode) {
      try {
        tableCode = normalizePendingGrowthTable(store.getItem(GROWTH_PENDING_TABLE_KEY));
      } catch {
        /* ignore */
      }
    }
    if (!playerName) {
      try {
        playerName = normalizePendingGrowthPlayer(store.getItem(GROWTH_PENDING_PLAYER_KEY));
      } catch {
        /* ignore */
      }
    }
    if (!sourceRefCode) {
      try {
        sourceRefCode = normalizePendingGrowthRef(store.getItem(GROWTH_PENDING_REF_KEY));
      } catch {
        /* ignore */
      }
    }
  }

  return { tableCode, playerName, sourceRefCode };
}

export function persistPendingGrowthContext(
  { tableCode, table, playerName, player, sourceRefCode, ref } = {},
  win = undefined
) {
  const nextTable = normalizePendingGrowthTable(tableCode ?? table);
  const hasExplicitPlayerArg = playerName !== undefined || player !== undefined;
  const nextPlayer = normalizePendingGrowthPlayer(playerName ?? player);
  const nextRef = normalizePendingGrowthRef(sourceRefCode ?? ref);

  const stores = getSafeStores(win);
  const existing = readPendingGrowthContext(win);

  for (const store of stores) {
    try {
      if (nextTable) {
        store.setItem(GROWTH_PENDING_TABLE_KEY, nextTable);
        if (existing.tableCode && existing.tableCode !== nextTable && !nextPlayer) {
          store.removeItem(GROWTH_PENDING_PLAYER_KEY);
        }
      }
      if (nextPlayer) {
        store.setItem(GROWTH_PENDING_PLAYER_KEY, nextPlayer);
      } else if (hasExplicitPlayerArg && nextTable && existing.tableCode !== nextTable) {
        store.removeItem(GROWTH_PENDING_PLAYER_KEY);
      }
      if (nextRef) {
        store.setItem(GROWTH_PENDING_REF_KEY, nextRef);
      }
    } catch {
      /* ignore storage quota errors */
    }
  }

  return readPendingGrowthContext(win);
}

export function capturePendingGrowthFromQuery(queryOrSearch = null, win = undefined) {
  const target = win || (typeof window !== 'undefined' ? window : null);
  let rawTable;
  let rawPlayer;
  let rawRef;

  if (queryOrSearch && typeof queryOrSearch === 'object' && !(queryOrSearch instanceof URLSearchParams)) {
    rawTable = queryOrSearch.table ?? queryOrSearch.tableCode;
    rawPlayer = queryOrSearch.player ?? queryOrSearch.playerName;
    rawRef = queryOrSearch.ref ?? queryOrSearch.sourceRefCode;
  } else if (typeof queryOrSearch === 'string' && queryOrSearch.trim()) {
    try {
      const sp = new URLSearchParams(queryOrSearch.startsWith('?') ? queryOrSearch.slice(1) : queryOrSearch);
      rawTable = sp.get('table') || sp.get('tableCode') || undefined;
      rawPlayer = sp.get('player') || sp.get('playerName') || undefined;
      rawRef = sp.get('ref') || sp.get('sourceRefCode') || undefined;
    } catch {
      /* ignore malformed search */
    }
  } else if (queryOrSearch instanceof URLSearchParams) {
    rawTable = queryOrSearch.get('table') || queryOrSearch.get('tableCode') || undefined;
    rawPlayer = queryOrSearch.get('player') || queryOrSearch.get('playerName') || undefined;
    rawRef = queryOrSearch.get('ref') || queryOrSearch.get('sourceRefCode') || undefined;
  }

  if (target?.location?.search) {
    try {
      const sp = new URLSearchParams(target.location.search);
      if (rawTable === undefined) rawTable = sp.get('table') || sp.get('tableCode') || undefined;
      if (rawPlayer === undefined) rawPlayer = sp.get('player') || sp.get('playerName') || undefined;
      if (rawRef === undefined) rawRef = sp.get('ref') || sp.get('sourceRefCode') || undefined;
    } catch {
      /* ignore malformed window search */
    }
  }

  const normTable = normalizePendingGrowthTable(rawTable);
  const normPlayer = normalizePendingGrowthPlayer(rawPlayer);
  const normRef = normalizePendingGrowthRef(rawRef);

  if (normTable || normPlayer || normRef) {
    return persistPendingGrowthContext(
      {
        ...(normTable ? { tableCode: normTable } : {}),
        ...(normPlayer ? { playerName: normPlayer } : {}),
        ...(normRef ? { sourceRefCode: normRef } : {}),
      },
      target
    );
  }

  const stored = readPendingGrowthContext(target);
  return {
    tableCode: normTable || stored.tableCode,
    playerName: normPlayer || stored.playerName,
    sourceRefCode: normRef || stored.sourceRefCode,
  };
}

export function clearPendingGrowthContext(win = undefined) {
  const stores = getSafeStores(win);
  for (const store of stores) {
    try {
      store.removeItem(GROWTH_PENDING_TABLE_KEY);
      store.removeItem(GROWTH_PENDING_PLAYER_KEY);
      store.removeItem(GROWTH_PENDING_REF_KEY);
    } catch {
      /* ignore */
    }
  }
}
