// What the host console may keep when it re-reads itself.

// The Settings fields a host types into. They live in the page's group state
// so they survive a tab switch, and are saved when the field loses focus.
export const DRAFT_FIELDS = Object.freeze(['name', 'description', 'stakes', 'contact_phone', 'website_url']);

// The refreshed group, except for a field whose text differs from what was
// last read or saved: that is unsaved typing, and a refresh caused by somebody
// else taking a seat must not erase it.
export function keepDraft(shown, saved, fresh) {
  if (!shown || !saved || shown.id !== fresh?.id || saved.id !== fresh.id) return fresh;
  const next = { ...fresh };
  for (const field of DRAFT_FIELDS) {
    if ((shown[field] ?? '') !== (saved[field] ?? '')) next[field] = shown[field];
  }
  return next;
}

// 401, 403 and 404 are answers about access. No answer, or a server fault, is
// not: what is already on screen may stay.
export const refusesAccess = (responses) => responses.some((r) => [401, 403, 404].includes(r?.status));
