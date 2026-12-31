import { createHash } from 'node:crypto';

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
const kinds = new Set(['venue', 'group', 'import', 'lead', 'social']);
const text = v => typeof v === 'string' ? v.trim() : '';
const digest = v => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
  ? createHash('sha256').update(v).digest('hex') : null;
const fail = (status, error) => ({ status, body: { success: false, error } });
const ok = data => ({ status: 200, body: { ...data, success: true } });
const invalid = () => fail(400, 'Check the invitation details.');
const unavailable = () => fail(503, 'Invitation status unavailable. Check again before starting another request.');

function failure(error) {
  switch (error?.code) {
    case '23505':
    case 'PT409':
    case '40001':
      return fail(409, 'An invitation, claim or listing changed. Check the current record before continuing.');
    case '42501': return fail(403, 'Independent owner verification required.');
    case '22023': return invalid();
    default: return unavailable();
  }
}

export async function staffOperation(db, actor, method, input) {
  if (!uuid(actor)) return fail(403, 'Admin required.');
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid();
  const { kind, id } = input;
  let args;
  if (method === 'GET') {
    const { q = '', page = '0' } = input;
    if (!kinds.has(kind) || typeof q !== 'string' || q.length > 100 ||
        typeof page !== 'string' || !/^\d{1,5}$/.test(page) || +page > 10000) return invalid();
    args = { action: 'list', kind, q: q.trim(), page: +page };
  } else if (method === 'POST' && input.action === 'revoke' && uuid(id)) {
    args = { action: 'revoke', id };
  } else if (method === 'POST' && input.action === 'issue') {
    const email = text(input.email).toLowerCase(), evidence = text(input.evidence);
    const hash = digest(input.code);
    if (!kinds.has(kind) || !hash || !uuid(input.requestId) || input.verified !== true ||
        (kind === 'venue' ? typeof id !== 'string' || !/^[1-9]\d{0,9}$/.test(id) : !uuid(id)) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
        evidence.length < 10 || evidence.length > 500) return invalid();
    args = { action: 'issue', id, kind, email, evidence, verified: true, requestId: input.requestId, hash };
  } else return invalid();

  const blocks = async rows => {
    const {data,error} = await db.rpc('organizer_contact_blocks',{p_rows:{rows}});
    if (error || !Array.isArray(data)) throw Error('Unable to check exclusions');
    return new Set(data);
  };
  if (args.action === 'issue' && (await blocks([{kind,id,email:args.email}])).has(id))
    return fail(409, 'Contact restricted.');
  const { data, error } = await db.rpc('organizer_invite_staff', { p_actor: actor, p_input: args });
  if (error) return failure(error);
  if (args.action === 'list') {
    if (!Array.isArray(data?.rows) || typeof data.hasMore !== 'boolean') return unavailable();
    const restricted = await blocks(data.rows.map(row => ({kind,id:row.id,email:row.email,recipient:row.invitation?.email})));
    return ok({...data,rows:data.rows.map(row => {
      if (restricted.has(row.id)) return {...row,blocked:'Contact Restricted',email:null,
        invitation:row.invitation ? {...row.invitation,email:null} : null};
      return ['venue','social'].includes(kind) ? {...row,email:null} : row;
    })});
  }
  if (!uuid(data?.id)) return unavailable();
  if (args.action === 'revoke') return data.id === id ? ok({ id }) : unavailable();
  if (!(Date.parse(data.expiresAt) > Date.now())) return unavailable();
  // Only this issuing browser knows the random proof. A retry with the same
  // request and digest returns the same link. A lost proof must be replaced.
  return ok({ id: data.id, expiresAt: data.expiresAt,
    link: 'https://smarter.poker/hub/poker-near-me/claim-venue?organizer=' + data.id + '#proof=' + input.code });
}

// Before sign-in the private proof may show its own listing. It grants nothing.
export async function organizerPreview(db, input) {
  const hash = digest(input?.proof);
  if (!uuid(input?.id) || !hash) return invalid();
  const { data, error } = await db.rpc('organizer_invite_preview', { p_id: input.id, p_hash: hash });
  if (error) return failure(error);
  if (!data) return fail(403, 'This invitation was already used, replaced or has expired.');
  if (data.id !== input.id || !kinds.has(data.kind) || !data.listing || !data.email) return unavailable();
  const { id, kind, listing, expiresAt, email } = data;
  return ok({ id, kind, listing, status: 'pending', expiresAt, email });
}

export async function organizerOperation(db, userId, input) {
  if (!uuid(userId)) return fail(401, 'Sign in to continue.');
  if (!uuid(input?.id) || !['preview', 'accept'].includes(input?.action)) return invalid();
  let details = null;
  if (input.action === 'accept') {
    const name = text(input.name), phone = text(input.phone);
    if (input.confirmed !== true || name.length < 2 || name.length > 120 || /[\x00-\x1f]/.test(name)
      || phone.length > 40 || !/^\+?[\d ().-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))) return invalid();
    details = { name, phone, confirmed: true };
  }
  const { data, error } = await db.rpc('organizer_invite_redeem',
    { p_id: input.id, p_user: userId, p_hash: digest(input.proof), p_details: details });
  if (error) return failure(error);
  if (!data) return fail(403, 'Open your original private invitation and sign in with the invited email. Expired links must be replaced.');
  if (data.id !== input.id || !kinds.has(data.kind) || !data.listing || !data.email ||
      !['pending', 'accepted'].includes(data.status) || (details && data.status !== 'accepted')) return unavailable();
  const { id, kind, listing, status, expiresAt, email } = data;
  return ok({ id, kind, listing, status, expiresAt, email, nextUrl: status === 'accepted'
    ? 'https://commander.smarter.poker/commander/register?organizer=' + id : null });
}
