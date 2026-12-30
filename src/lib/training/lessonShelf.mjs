import { normalizedShelf, validCoordinate, validShelf } from './lessonShelfData.mjs';
import { TRAINING_PREFERENCES_SAVE, pacedTimeout } from '../requestPace/pacedRouteBudget.mjs';
import { retryAfterMs } from '../retryAfter.mjs';

// Existing guest bookmarks stay local. Signed-in shelves use their own
// storage key. Export and send only public coordinates, never pending IDs.
const guestKey = 'sp.training.lessonShelf.1';
const keyFor = owner => owner ? guestKey + '.' + owner : guestKey;
const subscriptions = new Set();
const inFlight = new Map();
const retryAt = new Map();

export function parseShelf(raw) {
  try { return normalizedShelf(JSON.parse(raw)); }
  catch { return normalizedShelf(null); }
}

function device(owner) {
  const raw = window.localStorage.getItem(keyFor(owner));
  let data;
  try { data = JSON.parse(raw); } catch { data = null; }
  const pending = {};
  if (owner) {
    for (const [id, item] of Object.entries(data?.pending || {})) {
      if (validCoordinate(id, item?.index === null ? 0 : item?.index) && typeof item.token === 'string') {
        pending[id] = { index: item.index, token: item.token };
      }
    }
  }
  return { ...normalizedShelf(data), pending, revision: Number.isSafeInteger(data?.revision) ? data.revision : 0 };
}

export function readShelf(owner) {
  try { return parseShelf(window.localStorage.getItem(keyFor(owner))); }
  catch { return normalizedShelf(null); }
}

function notify(owner, status) {
  for (const watcher of subscriptions) {
    if ((watcher.owner || null) === (owner || null)) watcher.update(readShelf(owner), status);
  }
}

function storeEdit(owner, state) {
  if (owner) window.localStorage.setItem(keyFor(owner), JSON.stringify(state));
  else if (!Object.keys(state.saved).length) window.localStorage.removeItem(guestKey);
  else window.localStorage.setItem(guestKey, JSON.stringify(normalizedShelf(state)));
  notify(owner, owner ? 'pending' : 'device');
  const watcher = owner && [...subscriptions].find(item => item.owner === owner);
  if (watcher) void syncShelf(owner, watcher.fetch);
}

function edit(state, id, index, owner) {
  if (index === null) {
    delete state.saved[id];
    if (state.last === id) state.last = null;
  } else {
    state.saved[id] = index;
    state.last = id;
  }
  if (owner) {
    // Reinsertion maintains local action order for the Continue link.
    delete state.pending[id];
    state.pending[id] = { index, token: crypto.randomUUID() };
  }
}

export function saveExample(id, index, owner) {
  if (!validCoordinate(id, index === null ? 0 : index)) return false;
  try {
    const state = device(owner);
    edit(state, id, index, owner);
    storeEdit(owner, state);
    return true;
  } catch { return false; }
}

export function clearShelf(owner) {
  try {
    const state = device(owner);
    // Remove every known bookmark, retaining any unseen additions from another device.
    for (const id of Object.keys(state.saved)) edit(state, id, null, owner);
    storeEdit(owner, state);
    return true;
  } catch { return false; }
}

function mergePending(remote, pending) {
  const shelf = normalizedShelf(remote);
  for (const [id, { index }] of Object.entries(pending)) edit(shelf, id, index);
  return shelf;
}

// JSON objects can be reordered in storage. Require identical coordinates
// and Continue target before acknowledging any local edits.
function sameShelf(a, b) {
  return a.last === b.last && Object.keys(a.saved).length === Object.keys(b.saved).length
    && Object.entries(a.saved).every(([id, index]) => b.saved[id] === index);
}

async function remoteShelf(owner, fetch, body) {
  const response = await fetch('/api/training/preferences?scope=lessons', body ? {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), refusalRetry: 'unsent',
  } : { cache: 'no-store' });
  if (body && response.status === 409) return null;
  if (response.status === 429) {
    retryAt.set(owner, Date.now() + retryAfterMs(response, null, { maxMs: Number.MAX_SAFE_INTEGER }));
  }
  if (!response.ok) throw new Error('Bookmark sync unavailable');
  const result = await response.json();
  if (!result?.success || result.owner !== owner || !validShelf(result.shelf)
    || !Number.isSafeInteger(result.revision) || result.revision < 0
    || (body && (result.revision !== body.revision + 1 || !sameShelf(body.shelf, result.shelf)))) throw new Error('Invalid bookmark response');
  return result;
}

function persistRemote(owner, remote, sent) {
  const current = device(owner);
  if (remote.revision < current.revision) return current;
  // A click during the write (including a delete then re-add at the same
  // index) must survive its acknowledgement.
  for (const [id, { token }] of Object.entries(sent || {})) {
    if (current.pending[id]?.token === token) delete current.pending[id];
  }
  const merged = { ...mergePending(remote.shelf, current.pending), revision: remote.revision, pending: current.pending };
  // A PUT may have committed even if its response never arrived. A fresh
  // read proving every pending edit already present needs no second write.
  if (!sent && remote.revision > current.revision && sameShelf(remote.shelf, merged)) merged.pending = {};
  window.localStorage.setItem(keyFor(owner), JSON.stringify(merged));
  return merged;
}

const dirty = state => Object.keys(state.pending).length > 0;
const waitForWrite = () => new Promise(resolve => pacedTimeout(TRAINING_PREFERENCES_SAVE, resolve));

async function reconcile(owner, fetch) {
  if (window.navigator?.onLine === false) return 'offline';
  if (Date.now() < retryAt.get(owner)) return 'error';
  for (let attempt = 0; attempt < 2; attempt++) {
    const remote = await remoteShelf(owner, fetch);
    const state = persistRemote(owner, remote);
    if (!dirty(state)) return 'synced';
    await waitForWrite();
    const latest = device(owner);
    if (!dirty(latest)) return 'synced';
    if (window.navigator?.onLine === false) return 'offline';
    const body = { owner, revision: latest.revision, shelf: normalizedShelf(latest) };
    const result = await remoteShelf(owner, fetch, body);
    if (result) return dirty(persistRemote(owner, result, latest.pending)) ? 'pending' : 'synced';
    // Only a confirmed revision conflict warrants a fresh read and retry.
  }
  return 'error';
}

export function syncShelf(owner, fetch) {
  if (!owner || typeof window === 'undefined') return Promise.resolve('device');
  if (inFlight.has(owner)) return inFlight.get(owner);
  const task = reconcile(owner, fetch)
    .catch(() => window.navigator?.onLine === false ? 'offline' : 'error')
    .then(status => {
      inFlight.delete(owner);
      notify(owner, status);
      // A new edit arrived during the previous request. Flush it once at
      // the normal preference pace, without polling after failures.
      return status === 'pending' ? syncShelf(owner, fetch) : status;
    });
  inFlight.set(owner, task);
  return task;
}

export function watchShelf(owner, fetch, update, { observeOnly = false } = {}) {
  const target = window;
  const watcher = { owner, fetch, update: (shelf, status) => {
    watcher.status = status;
    update(shelf, status);
  } };
  subscriptions.add(watcher);
  // Learn already owns the network and browser events while its dialog is open.
  if (observeOnly) {
    const parent = [...subscriptions].find(item => item !== watcher && item.owner === owner);
    if (parent) {
      update(readShelf(owner), parent.status);
      return () => subscriptions.delete(watcher);
    }
  }
  let lastRead = 0;
  const refresh = () => {
    if (!owner) return;
    lastRead = Date.now();
    void syncShelf(owner, fetch);
  };
  const focus = () => {
    if (!window.document?.hidden && Date.now() - lastRead >= TRAINING_PREFERENCES_SAVE.minGapMs) refresh();
  };
  const storage = event => {
    if (event.key !== keyFor(owner) && event.key !== null) return;
    try {
      const current = device(owner);
      notify(owner, !owner ? 'device' : dirty(current) ? 'pending' : 'synced');
    } catch { notify(owner, 'error'); }
  };
  const offline = () => { if (owner) notify(owner, 'offline'); };
  watcher.update(readShelf(owner), owner ? 'pending' : 'device');
  refresh();
  target.addEventListener('storage', storage);
  target.addEventListener('online', refresh);
  target.addEventListener('offline', offline);
  target.addEventListener('focus', focus);
  return () => {
    subscriptions.delete(watcher);
    target.removeEventListener('storage', storage);
    target.removeEventListener('online', refresh);
    target.removeEventListener('offline', offline);
    target.removeEventListener('focus', focus);
  };
}

// No network references, script, tracking or graded content in the file.
export function offlineLesson(title, samples, lang) {
  const es = lang === 'es';
  const pt = lang === 'pt';
  const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const list = items => items.map(item => '<li>' + escape(item) + '</li>').join('');
  const cards = samples.map((item, i) => '<article><h2>' + (i + 1) + '. ' + escape(item.question)
    + '</h2><ul>' + list(item.facts) + '</ul><ol>' + list(item.choices) + '</ol><details><summary>'
    + (pt ? 'Ver resposta' : es ? 'Ver respuesta' : 'Show Answer') + '</summary><strong>' + escape(item.answer)
    + '</strong><p>' + escape(item.why) + '</p></details></article>').join('');
  return '<!doctype html><html lang="' + (pt ? 'pt' : es ? 'es' : 'en') + '"><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escape(title)
    + '</title><style>body{font:1.1rem/1.5 system-ui;color:white;background:#061729;max-width:38rem;margin:auto;padding:1rem;overflow-wrap:anywhere}article{border-top:1px solid #7191aa;padding-bottom:1rem}h1,h2{font-size:1.2rem}summary{color:#bde3ff;cursor:pointer;padding:.75rem 0}</style><h1>'
    + escape(title) + '</h1><p>' + (pt ? 'Prática offline. Sem pontuação.' : es ? 'Práctica sin conexión. Sin puntuación.' : 'Offline practice. No score or credit.')
    + '</p>' + cards + '</html>';
}
