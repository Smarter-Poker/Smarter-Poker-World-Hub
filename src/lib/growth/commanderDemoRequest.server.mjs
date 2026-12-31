/**
 * Saving a Club Commander demo request, telling the owner, and counting them.
 *
 * The order is the point: the request is saved first, with its notice marked
 * pending, then the owner is told, then the outcome is written beside it. A
 * notice that fails therefore never loses the request, and the admin screen
 * shows it as failed.
 */
import crypto from 'node:crypto';
import { classifyB2BDomainAndScore, generateTableCode } from './pokerLeadEngine.mjs';
import { issueProgressiveCaptureToken } from './pokerLeadTokens.server.mjs';
import { addDemoRequest, demoNoticeFrom, summarizeDemoRequests } from './commanderDemoRequest.mjs';

const TABLE = 'growth_captured_leads';
const VERTICAL = 'poker_clubs';
const LEAD_COLUMNS =
  'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, table_count, triage_status, landing_path, updated_at, tool_config';
const WRITE_ATTEMPTS = 4;
const PAGE = 1000;
const MAX_ROWS = 10000;

async function readLead(adm, { leadId, contactKey }) {
  let query = adm.from(TABLE).select(LEAD_COLUMNS);
  query = leadId ? query.eq('id', leadId) : query.eq('vertical', VERTICAL).eq('contact_key', contactKey);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error('Demo Request Lead Could Not Be Read');
  return data || null;
}

/** Writes only if nobody else changed the row since it was read. */
async function writeLead(adm, lead, patch) {
  const { data, error } = await adm
    .from(TABLE)
    .update(patch)
    .eq('id', lead.id)
    .eq('updated_at', lead.updated_at)
    .select('id')
    .maybeSingle();
  if (error) throw new Error('Demo Request Could Not Be Saved');
  return Boolean(data);
}

function newLead({ contact, details, toolConfig, synthetic, now }) {
  const score = classifyB2BDomainAndScore({
    email: contact.email,
    vertical: VERTICAL,
    roleType: 'club_manager',
    organizationName: details.roomName,
    tableCount: details.tables,
  });
  const iso = now.toISOString();
  return {
    capture_token_hash: issueProgressiveCaptureToken(contact.contactKey, VERTICAL).tokenHash,
    table_code: generateTableCode(VERTICAL),
    vertical: VERTICAL,
    role_type: 'club_manager',
    contact_key: contact.contactKey,
    email: contact.email,
    phone_e164: contact.phoneE164,
    display_name: details.name,
    organization_name: details.roomName,
    city: details.city,
    state: details.state,
    table_count: details.tables,
    whale_score: score.whaleScore,
    landing_path: details.source,
    utm_source: 'commander_demo_request',
    tool_config: {
      ...toolConfig,
      whaleScore: score.whaleScore,
      b2bDomainTier: score.b2bDomainTier,
      emailDomain: score.emailDomain,
      triageStatus: 'new',
      ...(synthetic ? { isSyntheticProbe: true, hourlyDigestIncludedAt: iso } : {}),
    },
    created_at: iso,
    updated_at: iso,
  };
}

function existingLeadPatch(lead, details, toolConfig, { synthetic, now }) {
  const iso = now.toISOString();
  // This contact is unverified, so what a host already set on the row stays.
  // The typed details live on the request itself.
  const blanks = {};
  if (!lead.organization_name && details.roomName) blanks.organization_name = details.roomName;
  if (!lead.display_name && details.name) blanks.display_name = details.name;
  if (!lead.city && details.city) blanks.city = details.city;
  if (!lead.state && details.state) blanks.state = details.state;
  if (!lead.table_count && details.tables) blanks.table_count = details.tables;
  // A new ask puts an already handled lead back in the owner's queue.
  const reopen = ['contacted', 'snooze_7d', 'snoozed'].includes(lead.triage_status)
    || ['contacted', 'snooze_7d', 'snoozed'].includes(toolConfig.triageStatus);
  return {
    ...blanks,
    ...(reopen ? { triage_status: 'new' } : {}),
    tool_config: {
      ...toolConfig,
      ...(reopen ? { triageStatus: 'new', triageSnoozedUntil: null } : {}),
      ...(synthetic ? { isSyntheticProbe: true, hourlyDigestIncludedAt: iso } : {}),
    },
    updated_at: iso,
  };
}

/**
 * Saves the request on the asker's own row and tells the owner.
 * Throws when it could not be saved; never throws for a failed notice.
 * `contact` comes from validateAndNormalizeContact; `leadId` wins when the
 * caller has already proven which row is theirs.
 */
export async function recordCommanderDemoRequest(adm, {
  leadId = null, contact = null, details, synthetic = false, sendNotice, now = new Date(),
}) {
  const id = crypto.randomUUID();
  const asked = { ...details, email: contact?.email || null, phone: contact?.phoneE164 || null };
  let saved = null;

  for (let attempt = 0; attempt < WRITE_ATTEMPTS && !saved; attempt += 1) {
    const lead = await readLead(adm, { leadId, contactKey: contact?.contactKey });
    if (leadId && !lead) throw new Error('Demo Request Lead Was Not Found');
    const next = addDemoRequest(lead || {}, asked, { id, now });
    if (lead) {
      const patch = existingLeadPatch(lead, details, next.toolConfig, { synthetic, now });
      if (await writeLead(adm, lead, patch)) saved = { ...next, lead: { ...lead, ...patch } };
    } else {
      const row = newLead({ contact, details, toolConfig: next.toolConfig, synthetic, now });
      const { data, error } = await adm.from(TABLE).insert(row).select('id, table_code').maybeSingle();
      if (!error && data) saved = { ...next, lead: { ...row, id: data.id, table_code: data.table_code } };
      // 23505: the same contact was saved a moment ago. Read that row and add to it.
      else if (error?.code !== '23505') throw new Error('Demo Request Could Not Be Saved');
    }
  }
  if (!saved) throw new Error('Demo Request Could Not Be Saved');

  const { lead, request, repeated, toolConfig } = saved;
  const alreadyTold = Boolean(toolConfig.demoAlertedAt) || toolConfig.demoNotice?.status === 'sent';
  if (!synthetic && !alreadyTold && typeof sendNotice === 'function') {
    const result = await Promise.resolve()
      .then(() => sendNotice(adm, {
        ...lead,
        organization_name: request.roomName || lead.organization_name,
        display_name: request.name || lead.display_name,
        email: request.email || lead.email,
        phone_e164: request.phone || lead.phone_e164,
        table_count: request.tables || lead.table_count,
        city: request.city || lead.city,
        state: request.state || lead.state,
      }, { reason: 'commander_demo', demoRequest: request }))
      .catch(() => null);
    // Another copy of the same request is already telling the owner.
    const elsewhere = result?.ok && !result.alerted && /^already_alerted/.test(String(result.reason || ''));
    if (!elsewhere) await saveNotice(adm, lead.id, demoNoticeFrom(result, { requestId: request.id, now: new Date() }));
  }
  return { leadId: lead.id, tableCode: lead.table_code, request, repeated };
}

/** If this write fails the notice stays "pending", which the screen shows as not confirmed. */
async function saveNotice(adm, leadId, notice) {
  try {
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      const lead = await readLead(adm, { leadId });
      if (!lead) return;
      const patch = {
        tool_config: {
          ...lead.tool_config,
          demoNotice: notice,
          // Free the one-notice lock, so asking again tries again.
          ...(notice.status === 'failed' ? { demoAlertedAt: null } : {}),
        },
        updated_at: new Date().toISOString(),
      };
      if (await writeLead(adm, lead, patch)) return;
    }
  } catch { /* the request itself is already saved */ }
}

/** Every request, or `unavailable`. Never a partial count and never a zero that means "not read". */
export async function loadCommanderDemoReport(adm, now = new Date()) {
  try {
    const rows = [];
    let expected = null;
    for (let from = 0; expected === null || rows.length < expected; from += PAGE) {
      const { data, error, count } = await adm
        .from(TABLE)
        .select(LEAD_COLUMNS, { count: 'exact' })
        .not('tool_config->>demoRequestedAt', 'is', null)
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1);
      if (error || !Array.isArray(data) || !Number.isSafeInteger(count) || count > MAX_ROWS) return { status: 'unavailable' };
      expected = count;
      rows.push(...data);
      if (data.length === 0 && rows.length < expected) return { status: 'unavailable' };
    }
    return summarizeDemoRequests(rows, now);
  } catch {
    return { status: 'unavailable' };
  }
}
