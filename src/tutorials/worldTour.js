// Shared by the Hub, the signup landings and the Club Arena client.
// The server owns first visits. This local marker only avoids extra requests.
const loading = new Map();

function loadHost() {
  const key = 'SmarterFirstTable';
  if (window[key]?.open) return Promise.resolve(window[key]);
  if (!loading.has(key)) {
    const request = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/first-table/host.js?v=5';
      script.async = true;
      const fail = () => {
        script.remove();
        reject(new Error('Tutorial Unavailable'));
      };
      const timer = window.setTimeout(fail, 10000);
      script.addEventListener('load', () => window.clearTimeout(timer), { once: true });
      script.addEventListener('error', () => window.clearTimeout(timer), { once: true });
      script.onerror = fail;
      script.onload = () => (window[key]?.open ? resolve(window[key]) : fail());
      document.head.appendChild(script);
    });
    loading.set(
      key,
      request.finally(() => loading.delete(key))
    );
  }
  return loading.get(key);
}

export async function startWorldTour({ world, accountId, currentUser, token, signal, manual = false }) {
  if (world !== 'poker') return false;
  const current = () => !signal.aborted && (manual || (accountId && currentUser() === accountId));
  if (!current()) return false;
  const key = 'sp:tour:v1:' + world + ':' + accountId;
  const vipKey = 'vip-tour:' + accountId;
  let afterVip = false;
  try { afterVip = !manual && sessionStorage.getItem(vipKey) === '1'; } catch { /* optional */ }
  if (!manual && !afterVip) {
    try {
      if (localStorage.getItem(key) === '1') return false;
    } catch {
      /* Storage is optional. */
    }
  }
  const host = await loadHost();
  if (!current()) return false;
  const claim = async () => {
    const bearer = token();
    if (!bearer || !current()) return false;
    const response = await fetch('/api/hub/claim-tutorial', {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
      body: JSON.stringify({ world }),
    });
    if (response.status !== 200) return false;
    const result = await response.json();
    if (!current() || typeof result?.admitted !== 'boolean') return false;
    try {
      localStorage.setItem(key, '1');
    } catch {
      /* Database receipts still deduplicate. */
    }
    return result.admitted || afterVip;
  };
  const opened = await host.open({ world, signal, claim: manual ? undefined : claim });
  if (opened && afterVip) {
    try { sessionStorage.removeItem(vipKey); } catch { /* optional */ }
  }
  return opened;
}

// Page guides run only on request. Load the catalog with the player, then
// stream just the selected guide's media. Never consume a first-visit receipt.
export async function openPageGuide(id, signal) {
  if (signal.aborted) return false;
  // Hub and Arena share the same static installation lessons. Only fetch them
  // on request. A player may be watching on a different device from the phone.
  let catalog;
  if (id === 'hub-iphone' || id === 'hub-android') {
    const response = await window.fetch('/first-table/install.json?v=1', { signal, redirect: 'error' });
    if (!response.ok) throw new Error('Tutorial Unavailable');
    catalog = await response.json();
    if (!Array.isArray(catalog?.[id]?.steps) || !catalog[id].steps.length) {
      throw new Error('Tutorial Unavailable');
    }
  } else {
    catalog = (await import('./pageGuides.json')).default;
  }
  if (signal.aborted || typeof id !== 'string' || !Object.hasOwn(catalog, id)) return false;
  const host = await loadHost();
  if (signal.aborted) return false;
  return host.open({ lesson: catalog[id], signal });
}
