/** Pure client contract for Stable Admin Phase 7 economy reporting. */
export const ECONOMY_ADMIN = '/api/horses/economy-admin';

export const ECONOMY_SECTIONS = Object.freeze([
  'supply', 'velocity', 'register', 'treasury', 'conservation', 'drift', 'burnin',
  'rakelaw', 'rakeback', 'leaderboard', 'bbj', 'promotions', 'abuse', 'close',
  'digest', 'pnl', 'invoices', 'jobs', 'exports',
]);

export const ECONOMY_CONTROLS = Object.freeze({
  supply: 'READ', velocity: 'READ', register: 'READ', treasury: 'READ',
  conservation: 'READ', drift: 'READ', burnin: 'READ', rakelaw: 'READ',
  rakeback: 'READ', leaderboard: 'READ', bbj: 'READ', promotions: 'READ',
  abuse: 'READ', close: 'READ', digest: 'READ', pnl: 'EMBED', invoices: 'READ',
  jobs: 'READ', exports: 'READ', mint: 'LINK', fundClub: 'LINK',
});

function query(params = {}) {
  const out = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === '' || value === null || value === undefined) continue;
    out.set(key, String(value));
  }
  return out;
}

export function economyAdminUrl(section, params = {}) {
  return `${ECONOMY_ADMIN}?${query({ section, ...params }).toString()}`;
}

export function dataOf(body) { return body?.data ?? body ?? null; }
export function rowsOf(body, key = 'rows') {
  const data = dataOf(body);
  const value = key ? data?.[key] : data;
  return Array.isArray(value) ? value : Array.isArray(value?.rows) ? value.rows : [];
}

export function decimalText(value, digits = 2) {
  if (value === null || value === undefined || value === '') return 'Unknown';
  const raw = String(value).trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) return 'Unknown';
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [whole, fraction = ''] = unsigned.split('.');
  return `${negative ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${(fraction + '0'.repeat(digits)).slice(0, digits)}`;
}

// Register and meter values arrive as numeric strings or JSON numbers.
// Never coerce a missing reading to zero or subtract floating-point chip amounts.
function chipCents(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const match = /^(-?)(\d+)(?:\.(\d{1,2})0*)?$/.exec(String(value));
  if (!match) return null;
  return BigInt(match[1] + match[2] + (match[3] || '').padEnd(2, '0'));
}

export function conservationModel(input) {
  const fields = ['register_net_at_meter', 'meter_total', 'difference', 'unexplained_since_baseline'];
  const cents = fields.map(field => chipCents(input?.[field]));
  if (cents.includes(null)) {
    return { state: 'conservation.unknown', balanced: null, residue: null };
  }
  const delta = cents[2] - cents[3];
  const magnitude = delta < 0n ? -delta : delta;
  const residue = (delta < 0n ? '-' : '') + (magnitude / 100n) + '.' + String(magnitude % 100n).padStart(2, '0');
  const balanced = delta === 0n && cents[1] - cents[0] === cents[2];
  return { state: balanced ? 'conservation.balanced' : 'conservation.residue', balanced, residue };
}

export function snapshotModel(snapshot, staleAfterMinutes = 30, now = Date.now()) {
  if (!snapshot?.taken_at && !snapshot?.meter_taken_at && !snapshot?.snapshot_at && !snapshot?.created_at) return { state: 'supply.unknown', ageMinutes: null };
  const stamp = new Date(snapshot.taken_at || snapshot.meter_taken_at || snapshot.snapshot_at || snapshot.created_at).getTime();
  if (!Number.isFinite(stamp)) return { state: 'supply.unknown', ageMinutes: null };
  const ageMinutes = Math.max(0, Math.floor((now - stamp) / 60000));
  return { state: ageMinutes > staleAfterMinutes ? 'supply.stale' : 'supply.ready', ageMinutes };
}

export function abuseState(rows, lastRun) {
  if (!Array.isArray(rows)) return 'abuse.unknown';
  if (!lastRun) return 'abuse.detector_never_fired';
  return rows.length ? 'abuse.findings' : 'abuse.nothing_detected';
}

export function jobState(row) {
  if (!row) return 'job.no_evidence';
  if (row.status === 'error' || row.status === 'failed') return 'job.failed';
  const result = row.result;
  if (result && typeof result === 'object' && !Array.isArray(result) && Object.keys(result).length === 0) return 'job.invocation_only';
  return 'job.evidence_recorded';
}

export function closeCalendar(manifests, fromDay, toDay) {
  const rows = Array.isArray(manifests) ? manifests : [];
  const byDay = new Map(rows.map((row) => [String(row.day || row.manifest_day || '').slice(0, 10), row]));
  const out = [];
  const cursor = new Date(`${fromDay}T00:00:00Z`);
  const end = new Date(`${toDay}T00:00:00Z`);
  if (!Number.isFinite(cursor.getTime()) || !Number.isFinite(end.getTime())) return out;
  while (cursor <= end && out.length < 1000) {
    const day = cursor.toISOString().slice(0, 10);
    out.push({ day, state: byDay.has(day) ? 'close.manifest_only' : 'close.day_missing', manifest: byDay.get(day) || null });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}
