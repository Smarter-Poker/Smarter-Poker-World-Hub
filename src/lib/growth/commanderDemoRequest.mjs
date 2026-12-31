/**
 * Club Commander demo requests: the rules the form, the API and the admin
 * screen share. No database and no network here.
 *
 * A request is one entry in `growth_captured_leads.tool_config.demoRequests`
 * on the asker's `poker_clubs` row, so the same contact stays one person.
 */
export const DEMO_PAGE_PATH = '/club-commander/demo';
export const DEMO_FORM_ID = 'ask-for-a-demo';
export const DEMO_FORM_HREF = `${DEMO_PAGE_PATH}#${DEMO_FORM_ID}`;
export const DEMO_SOURCE_STORAGE_KEY = 'sp_commander_demo_from';
export const DEMO_UNKNOWN_SOURCE = 'unknown';

/** The same contact asking again inside this window is the same request. */
export const DEMO_REPEAT_WINDOW_MS = 24 * 60 * 60 * 1000;
const KEPT_REQUESTS = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

export const DEMO_LIMITS = Object.freeze({ roomName: 140, name: 120, message: 600, tables: 500 });

/** Written only by the server. A browser's toolConfig may never set them. */
export const DEMO_TOOL_KEYS = Object.freeze([
  'demoRequestedAt', 'demoRequests', 'demoNotice', 'demoAlertedAt', 'demoPreferredWindow',
]);

export function withoutDemoKeys(config) {
  const out = { ...(config && typeof config === 'object' && !Array.isArray(config) ? config : {}) };
  for (const key of DEMO_TOOL_KEYS) delete out[key];
  return out;
}

function text(value, max) {
  const clean = String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  return clean ? clean.slice(0, max) : null;
}

/** Which page the person came from: a path on this site, never a query or an outside address. */
export function cleanDemoSource(value) {
  let path = String(value ?? '').trim();
  if (/^https?:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      if (!/^(?:www\.)?smarter\.poker$/i.test(url.hostname)) return DEMO_UNKNOWN_SOURCE;
      path = url.pathname;
    } catch { return DEMO_UNKNOWN_SOURCE; }
  }
  path = path.split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
  return /^\/[a-z0-9][a-z0-9/_-]{0,118}$/.test(path) && !path.includes('//') ? path : DEMO_UNKNOWN_SOURCE;
}

/**
 * The details needed to call someone back. `requireNames` is on for the form;
 * the room cards that ask only for a contact already know the room.
 */
export function readDemoRequest(body = {}, { requireNames = true, requireContact = true } = {}) {
  const roomName = text(body.roomName ?? body.organizationName ?? body.venueName, DEMO_LIMITS.roomName);
  const name = text(body.name ?? body.displayName, DEMO_LIMITS.name);
  if (requireNames && !roomName) return { error: 'Enter The Name Of Your Room Or Club.', field: 'roomName' };
  if (requireNames && !name) return { error: 'Enter Your Name.', field: 'name' };
  if (requireContact && !text(body.email, 254) && !text(body.phone, 40)) {
    return { error: 'Enter An Email Or A Phone Number So We Can Reach You.', field: 'email' };
  }
  const rawTables = body.tables ?? body.tableCount;
  let tables = null;
  if (rawTables !== undefined && rawTables !== null && String(rawTables).trim() !== '') {
    tables = Number(rawTables);
    if (!Number.isInteger(tables) || tables < 1 || tables > DEMO_LIMITS.tables) {
      return { error: `Enter A Number Of Tables From 1 To ${DEMO_LIMITS.tables}, Or Leave It Blank.`, field: 'tables' };
    }
  }
  return {
    value: {
      roomName,
      name,
      tables,
      message: text(body.message, DEMO_LIMITS.message),
      preferredWindow: text(body.preferredWindow, 120),
      city: text(body.city, 80),
      state: text(body.state, 32)?.toUpperCase() || null,
      source: cleanDemoSource(body.source ?? body.landingPath),
    },
  };
}

function config(row) {
  const tc = row?.tool_config;
  return tc && typeof tc === 'object' && !Array.isArray(tc) ? tc : {};
}

export function hasCommanderDemoRequest(row) {
  return Boolean(config(row).demoRequestedAt);
}

/** Every request on a row, oldest first. A row from before the list existed counts once. */
export function demoRequestsOf(row) {
  const tc = config(row);
  if (Array.isArray(tc.demoRequests) && tc.demoRequests.length > 0) {
    return tc.demoRequests.filter((r) => r && r.id && Number.isFinite(Date.parse(r.at)));
  }
  if (!Number.isFinite(Date.parse(tc.demoRequestedAt))) return [];
  return [{
    id: `first-${row.id}`,
    at: tc.demoRequestedAt,
    source: cleanDemoSource(row.landing_path),
    preferredWindow: tc.demoPreferredWindow || null,
  }];
}

/**
 * The next tool_config after this request. Asking again within a day updates
 * that request. `kind` is how they asked: 'demo', 'callback' or 'setup_call'.
 */
export function addDemoRequest(row, details, { id, now, kind = 'demo' }) {
  const before = demoRequestsOf(row);
  const last = before[before.length - 1] || null;
  const repeated = Boolean(last) && now.getTime() - Date.parse(last.at) < DEMO_REPEAT_WINDOW_MS;
  const filled = Object.fromEntries(Object.entries(details).filter(([, v]) => v !== null && v !== undefined));
  const kindsBefore = repeated ? last.kinds || ['demo'] : [];
  const request = repeated
    ? { ...last, ...filled, source: last.source || details.source, askedAgainAt: now.toISOString() }
    : { ...details, id, at: now.toISOString() };
  request.kinds = [...new Set([...kindsBefore, kind])];
  const kept = (repeated ? before.slice(0, -1) : before).concat(request).slice(-KEPT_REQUESTS);
  const tc = config(row);
  // A notice that already went out is not sent twice. One that failed is tried
  // again, and so is one that is out of date: they now want a call, or another time.
  const noticeStands = repeated
    && tc.demoNotice?.status !== 'failed'
    && kindsBefore.includes(kind)
    && (request.preferredWindow || null) === (last.preferredWindow || null);
  request.noticeId = noticeStands ? last.noticeId || last.id : id;
  return {
    request,
    repeated,
    toolConfig: {
      ...tc,
      demoRequestedAt: request.at,
      demoRequests: kept,
      demoPreferredWindow: request.preferredWindow || null,
      demoAlertedAt: noticeStands ? tc.demoAlertedAt ?? null : null,
      demoNotice: noticeStands && tc.demoNotice ? tc.demoNotice : { status: 'pending', requestId: request.id, at: now.toISOString() },
      ...(repeated ? {} : { hourlyDigestIncludedAt: null }),
    },
  };
}

/** What the owner notice came to, in the shape the admin screen shows. */
export function demoNoticeFrom(result, { requestId, now }) {
  const channels = [
    result?.bellOk ? 'bell' : null, result?.emailSent ? 'email' : null, result?.smsSent ? 'text' : null,
  ].filter(Boolean);
  const status = channels.length > 0 ? 'sent' : result?.skippedSyntheticOrInternal ? 'not_needed' : 'failed';
  return { status, channels, requestId, at: now.toISOString() };
}

/** Setup call times still ahead of us, by the clock in Central time. */
const CALL_TIMES = [['2:00 PM', 14], ['4:30 PM', 16]];
export function setupCallSlots(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23' }).format(now));
  return [
    ...CALL_TIMES.filter(([, starts]) => hour < starts).map(([label]) => `Today ${label} CT`),
    'Tomorrow 10:00 AM CT', 'Tomorrow 1:30 PM CT', 'Tomorrow 5:00 PM CT',
  ];
}

/** What the page may say after a callback or a setup call was saved. */
export function callbackSavedText({ phone, bridgeInitiated }) {
  return bridgeInitiated
    ? `Your Request Is Saved. We Are Ringing Our Setup Specialist Now, Who Will Be Connected To ${phone}.`
    : `Your Request Is Saved. We Will Call You At ${phone}. We Call Between 9 AM And 9 PM Central.`;
}
export function setupCallSavedText({ preferredSlot, receiptSent }) {
  return `Your Request Is Saved For ${preferredSlot}. We Will Contact You To Confirm The Time.${receiptSent ? ' We Emailed You A Copy.' : ''}`;
}
export const DEMO_KIND_LABELS = Object.freeze({ demo: 'Asked For A Demo', callback: 'Wants A Call Back', setup_call: 'Wants A Setup Call' });

const NOTICE_WORDS = { bell: 'Bell', email: 'Email', text: 'Text' };
export function demoNoticeLabel(notice) {
  if (notice?.status === 'sent') return `Sent By ${(notice.channels || []).map((c) => NOTICE_WORDS[c]).filter(Boolean).join(', ')}`;
  if (notice?.status === 'not_needed') return 'Not Sent: Our Own Or A Test Contact';
  if (notice?.status === 'failed') return 'Notice Failed: Read It Here';
  return 'Notice Not Confirmed';
}

/** Counts by source and by week. `rows` must be every row with a request; a merged pair counts once. */
export function summarizeDemoRequests(rows, now = new Date(), { weeks = 8, sources = 20, recent = 25 } = {}) {
  const end = now.getTime();
  const seen = new Set();
  const all = [];
  for (const row of rows) {
    if (config(row).isSyntheticProbe === true) continue;
    for (const request of demoRequestsOf(row)) {
      if (seen.has(request.id)) continue;
      seen.add(request.id);
      all.push({ row, request, time: Date.parse(request.at) });
    }
  }
  all.sort((a, b) => b.time - a.time);
  const within = (list, days) => list.filter((r) => r.time > end - days * DAY_MS).length;

  const groups = new Map();
  for (const item of all) {
    const key = item.request.source || DEMO_UNKNOWN_SOURCE;
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  const ranked = [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const line = (source, list) => ({ source, total: list.length, last7: within(list, 7), last30: within(list, 30) });
  const bySource = ranked.slice(0, sources).map(([source, list]) => line(source, list));
  const rest = ranked.slice(sources).flatMap(([, list]) => list);
  if (rest.length > 0) bySource.push(line('other pages', rest));

  const byWeek = Array.from({ length: weeks }, (_, i) => {
    const stop = end - (weeks - 1 - i) * 7 * DAY_MS;
    const start = stop - 7 * DAY_MS;
    return {
      from: new Date(start).toISOString(),
      to: new Date(stop).toISOString(),
      total: all.filter((r) => r.time > start && r.time <= stop).length,
    };
  });

  return {
    status: 'measured',
    total: all.length,
    last7: within(all, 7),
    last30: within(all, 30),
    bySource,
    byWeek,
    recent: all.slice(0, recent).map(({ row, request }) => ({
      id: request.id,
      leadId: row.id,
      at: request.at,
      askedAgainAt: request.askedAgainAt || null,
      source: request.source || DEMO_UNKNOWN_SOURCE,
      roomName: request.roomName || row.organization_name || null,
      name: request.name || row.display_name || null,
      email: request.email || row.email || null,
      phone: request.phone || row.phone_e164 || null,
      tables: request.tables ?? row.table_count ?? null,
      city: request.city || row.city || null,
      state: request.state || row.state || null,
      message: request.message || null,
      preferredWindow: request.preferredWindow || null,
      kinds: request.kinds || ['demo'],
      triage: row.triage_status || 'new',
      notice: config(row).demoNotice?.requestId === request.id ? config(row).demoNotice : null,
    })),
  };
}
