// Round three host and player tools (2026-12-18): flag a possibly underage
// player, hand a group to a co-host, export the roster, download one's own
// Home Games data. The database decides who may do each (hg_flag_underage,
// hg_transfer_group, hg_host_roster_export, hg_my_data_export); these helpers
// only call it and shape files. Pinned by __tests__/home-game-host-tools.test.mjs.

export const UNDERAGE_NOTE_LIMIT = 300;

export async function flagUnderage(db, { group, user, note }) {
  const text = String(note || '').trim().slice(0, UNDERAGE_NOTE_LIMIT);
  const { data, error } = await db.rpc('hg_flag_underage', { p_group: group, p_user: user, p_note: text || null });
  if (error) throw error;
  return data;
}

// Only an approved co-host can receive it, by hg_transfer_group's own rule:
// role 'admin' (how a co-host is stored) or can_host, never banned. The owner
// is never offered themself.
export function transferCandidates(members, ownerId) {
  return (members || []).filter((m) => m?.user_id && m.user_id !== ownerId && m.status === 'approved'
    && !m.banned_at && (m.role === 'admin' || m.can_host === true));
}

export async function transferGroup(db, { group, to }) {
  const { data, error } = await db.rpc('hg_transfer_group', { p_group: group, p_to_user: to });
  if (error) throw error;
  return data;
}

// RFC 4180 CSV. A cell that starts with = + - @ (or a tab or carriage return)
// is prefixed with a quote so a spreadsheet never runs it as a formula.
export function csvCell(value) {
  let text = value == null ? '' : Array.isArray(value) ? value.join('; ') : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function rowsToCsv(rows) {
  const list = Array.isArray(rows) ? rows.filter((r) => r && typeof r === 'object') : [];
  const columns = [...new Set(list.flatMap((r) => Object.keys(r)))];
  if (!columns.length) return '';
  return [columns.map(csvCell).join(','), ...list.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n';
}

export async function exportRoster(db, group) {
  const { data, error } = await db.rpc('hg_host_roster_export', { p_group: group });
  if (error) throw error;
  // A shape this cannot read is an error, never an empty file.
  if (!Array.isArray(data?.members)) throw new Error('Unreadable Roster');
  return rowsToCsv(data.members);
}

export async function myDataExport(db) {
  const { data, error } = await db.rpc('hg_my_data_export');
  if (error) throw error;
  // Saved searches are the player's data too (2026-12-22). They are read
  // through their own function, so the installed export is not replaced; a
  // list this cannot read is an error, never a file that silently leaves it out.
  const saved = await db.rpc('hg_my_saved_searches');
  if (saved.error || !Array.isArray(saved.data?.searches)) throw saved.error || new Error('Unreadable Saved Searches');
  const savedSearches = saved.data.searches.map((s) => ({ name: s.name, search: s.value, alerts: s.alerts === true,
    approximateLocationStored: s.hasLocation === true, lastAlertAt: s.alertedAt ?? null }));
  return JSON.stringify({ ...(data ?? {}), savedSearches }, null, 2);
}

export function fileName(base, ext, now = new Date()) {
  const safe = String(base || 'home-games').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'home-games';
  return `${safe}-${now.toISOString().slice(0, 10)}.${ext}`;
}

export function download(name, text, type, doc = globalThis.document) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url; a.download = name;
  doc.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
