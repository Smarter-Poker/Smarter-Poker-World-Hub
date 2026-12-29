// Only the server sees the signing material. The public code contains an
// expiry and a tag, never a group ID, account, roster number or address.
import { createHmac, timingSafeEqual } from 'node:crypto';

const LIFETIME_SECONDS = 120;

function sign(secret, row, expiry) {
  const key = createHmac('sha256', secret).update('smarter.poker/home-games/membership/v1').digest();
  return createHmac('sha256', key)
    .update(JSON.stringify([row.group_id, row.id, row.user_id, row.joined_at, expiry]))
    .digest('hex').slice(0,24).toUpperCase();
}

function approved(row) {
  return row?.status === 'approved' && !row.banned_at && !row.is_roster_only && row.group_id && row.id && row.user_id;
}

export function membershipProof(secret, row, now) {
  if (!secret || !approved(row)) return null;
  const expiry = Math.floor(now / 1000) + LIFETIME_SECONDS;
  return expiry.toString(16).toUpperCase().padStart(8,'0') + sign(secret,row,expiry);
}

export function proofTimeLeft(secret, row, value, now) {
  if (!secret || !approved(row) || typeof value !== 'string' || !/^[0-9A-F]{32}$/.test(value)) return 0;
  const expiry = parseInt(value.slice(0,8),16);
  const left = expiry * 1000 - now;
  if (!(left > 0 && left <= LIFETIME_SECONDS * 1000)) return 0;
  return timingSafeEqual(Buffer.from(sign(secret,row,expiry)),Buffer.from(value.slice(8))) ? left : 0;
}

// The selected account and membership must both match the current group.
// A removed, banned or re-created membership invalidates the old code.
async function eligible(authority, groupId, userId, membershipId, staff=false) {
  // Only after the caller's own RLS read. The two restricted columns are
  // filters, never returned. The server cannot broaden the caller's selection.
  let query=authority.from('commander_home_members').select('id')
    .eq('id',membershipId).eq('group_id',groupId).eq('user_id',userId)
    .eq('status','approved').is('banned_at',null).eq('is_roster_only',false);
  if (staff) query=query.eq('role','admin');
  const result=await query.maybeSingle();
  if (result.error) throw result.error;
  return !!membershipId && result.data?.id===membershipId;
}

export async function checkMembership(db, actor, groupId, membershipId, code, key, authority, now = Date.now) {
  const group = await db.from('commander_home_groups').select('id, owner_id, is_active')
    .eq('id',groupId).maybeSingle();
  if (group.error) throw group.error;
  if (!actor || group.data?.id !== groupId || group.data.is_active !== true) return null;
  if (code !== undefined && group.data.owner_id !== actor) {
    const viewer = await db.from('commander_home_members').select('id, status, role')
      .eq('group_id',groupId).eq('user_id',actor).maybeSingle();
    if (viewer.error) throw viewer.error;
    if (viewer.data?.status !== 'approved' || viewer.data.role !== 'admin' || !viewer.data.id ||
        !await eligible(authority,groupId,actor,viewer.data.id,true)) return null;
  }
  let query = db.from('commander_home_members').select('id, user_id, group_id, joined_at, status')
    .eq('group_id',groupId).eq('id',membershipId);
  if (code === undefined) query = query.eq('user_id',actor);
  const { data: row, error } = await query.maybeSingle();
  if (error) throw error;
  if (!approved(row) || row.group_id !== groupId || row.id !== membershipId) return null;
  if (code === undefined && row.user_id !== actor) return null;
  if (!await eligible(authority,groupId,row.user_id,membershipId)) return null;
  const time = now();
  if (code === undefined) {
    const proof = membershipProof(key,row,time);
    return proof ? { code:proof, validMs:proofTimeLeft(key,row,proof,time) } : null;
  }
  const remaining = proofTimeLeft(key,row,code,time);
  return remaining ? { membershipId, validMs:Math.min(remaining,30000) } : null;
}
