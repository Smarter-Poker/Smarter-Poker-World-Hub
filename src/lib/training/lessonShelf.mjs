import { TRAINING_LIBRARY } from '../../data/TRAINING_LIBRARY.js';

// This device shelf contains only public lesson coordinates. Never store
// answers, user identifiers, signed questions or credit-bearing progress.
const key = 'sp.training.lessonShelf.1';
const validId = new Set(TRAINING_LIBRARY.map(game => game.id));
export function parseShelf(raw) {
  const saved = {};
  let last = null;
  try {
    const value = JSON.parse(raw);
    for (const [id, index] of Object.entries(value.saved)) {
      if (validId.has(id) && Number.isInteger(index) && index >= 0 && index < 4) saved[id] = index;
    }
    if (Object.hasOwn(saved, value.last) && typeof value.last === 'string') last = value.last;
  } catch { /* No usable record on this device. */ }
  return { saved, last };
}
export function readShelf() {
  try { return parseShelf(window.localStorage.getItem(key)); }
  catch { return parseShelf(null); }
}
export function saveExample(id, index) {
  if (!validId.has(id)) return false;
  const { saved, last } = readShelf();
  if (index === null) delete saved[id];
  else if (Number.isInteger(index) && index >= 0 && index < 4) saved[id] = index;
  else return false;
  try {
    window.localStorage.setItem(key, JSON.stringify({ saved, last: index === null ? (last === id ? null : last) : id }));
    return true;
  } catch { return false; }
}
export function clearShelf() {
  try { window.localStorage.removeItem(key); return true; }
  catch { return false; }
}

// No network references, script, tracking or graded content in the file.
export function offlineLesson(title, samples, lang) {
  const es = lang === 'es';
  const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const list = items => items.map(item => '<li>' + escape(item) + '</li>').join('');
  const cards = samples.map((item, i) => '<article><h2>' + (i + 1) + '. ' + escape(item.question)
    + '</h2><ul>' + list(item.facts) + '</ul><ol>' + list(item.choices) + '</ol><details><summary>'
    + (es ? 'Ver respuesta' : 'Show Answer') + '</summary><strong>' + escape(item.answer)
    + '</strong><p>' + escape(item.why) + '</p></details></article>').join('');
  return '<!doctype html><html lang="' + (es ? 'es' : 'en') + '"><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escape(title)
    + '</title><style>body{font:1.1rem/1.5 system-ui;color:white;background:#061729;max-width:38rem;margin:auto;padding:1rem;overflow-wrap:anywhere}article{border-top:1px solid #7191aa;padding-bottom:1rem}h1,h2{font-size:1.2rem}summary{color:#bde3ff;cursor:pointer;padding:.75rem 0}</style><h1>'
    + escape(title) + '</h1><p>' + (es ? 'Práctica sin conexión. Sin puntuación.' : 'Offline practice. No score or credit.')
    + '</p>' + cards + '</html>';
}
