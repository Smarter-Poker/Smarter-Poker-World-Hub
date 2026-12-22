import { createHmac, randomUUID } from 'node:crypto';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { roomScope, roomAccess, cameraPrefix, activeCamera, roomGrant, eligibleVenueMember } from '../../../src/lib/roomLive.mjs';
import { featureOn, pausedMessage, FEATURE_PAUSED } from '../../../src/lib/home-games/featureSwitches.mjs';

const clean = v => (v || '').replace(/\\n|\\r|[\r\n]/g, '').trim();

// Distinct per broadcast. Neither the camera nor its viewers see profile IDs.
// The role proof binds renewal to the same signed-in account, source and room.
const digest = (secret, ...parts) => createHmac('sha256', secret)
  .update(JSON.stringify(['room-camera-v1', ...parts])).digest('base64url');
const viewerIdentity = (secret, name, id) => digest(secret, 'viewer', name, id);

const memberFields = 'user_id,membership_active,membership_status,membership_expires_at,membership_expires';
const restricted = (scope, name) => scope.kind === 'group' || name?.startsWith(cameraPrefix(scope) + 'members.');

// Bind an active Home Game to the host's signed permission. For cameras
// started before play, take the first active set at the next access check.
async function liveGames(db, scope) {
  const { data, error } = await db.from('commander_home_games').select('id')
    .eq('group_id', scope.id).eq('status', 'in_progress').order('id').range(0, 99);
  if (error) throw error;
  return data.map(row => row.id);
}

function permission(secret, session, publisher, id, games) {
  return { session, publisher, games, proof: digest(secret, 'access', session, publisher, id, ...(games ? [games] : [])) };
}

async function venueMember(db, venue, id) {
  const { data, error } = await db.from('commander_members').select(memberFields)
    .eq('venue_id', venue).eq('user_id', id).maybeSingle();
  if (error) throw error;
  return eligibleVenueMember(data);
}

async function allowedViewers(db, scope, secret, name, publisherId, groupOwnerId) {
  if (!restricted(scope, name)) return undefined;
  const viewers = new Set([viewerIdentity(secret, name, publisherId)]);
  // A co-host may publish now; the group owner always watches their own room.
  if (groupOwnerId) viewers.add(viewerIdentity(secret, name, groupOwnerId));
  const add = id => { if (id) viewers.add(viewerIdentity(secret, name, id)); };
  const size = 500;
  async function collect(query, include) {
    for (let offset = 0; ; offset += size) {
      const { data, error } = await query().range(offset, offset + size - 1);
      if (error) throw error;
      data.forEach(include);
      if (data.length < size) return;
    }
  }
  if (scope.kind === 'group') {
    await collect(() => db.from('commander_home_members').select('user_id,banned_at')
      .eq('group_id', scope.id).eq('status', 'approved').order('user_id'), row => { if (!row.banned_at) add(row.user_id); });
  } else {
    await collect(() => db.from('commander_members').select(memberFields)
      .eq('venue_id', scope.id).eq('membership_active', true).eq('membership_status', 'active')
      .order('id'), row => { if (eligibleVenueMember(row)) add(row.user_id); });
    await collect(() => db.from('commander_staff').select('user_id,linked_user_id')
      .eq('venue_id', scope.id).eq('is_active', true).in('role', ['owner', 'manager', 'admin'])
      .order('id'), row => { add(row.user_id); add(row.linked_user_id); });
  }
  return Array.from(viewers);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST Required' });
  const { action, consent } = req.body || {};
  const limits = action === 'access' || action === 'inspect' ? { ...LIMITS.read, scope: ':status' } : LIMITS.write;
  if (!applyRateLimit(req, res, limits)) return;
  if (!req.headers.authorization?.startsWith('Bearer ')) return res.status(401).json({ error: 'Sign In First.' });
  const scope = roomScope(req.body || {});
  if (!scope || !['inspect', 'access', 'announce', 'publish', 'watch', 'stop', 'withdraw', 'pair', 'remote'].includes(action))
    return res.status(400).json({ error: 'Invalid Camera Request.' });
  try {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('live/room-camera'));
    const { user } = await getServerUserWithFallback(req, db);
    if (!user?.id) return res.status(401).json({ error: 'Sign In First.' });
    const access = await roomAccess(db, scope, user.id);
    const publish = action === 'publish';
    if (!access || (action === 'withdraw' && (scope.kind !== 'group' || access.host || req.body.inView !== true))
        || (action === 'stop' && !access.host) || (publish && (!access.host || consent !== true)))
      return res.status(403).json({ error: 'You Do Not Have Access To This Camera Action.' });
    // Stream the Room switch (hg_feature_switches): a pause stops NEW cameras
    // and pairings. A camera already live keeps running until its host stops it.
    if ((publish || action === 'pair') && !(await featureOn(db, 'stream_the_room')))
      return res.status(503).json({ error: pausedMessage('stream_the_room'), code: FEATURE_PAUSED });
    const url = clean(process.env.NEXT_PUBLIC_LIVEKIT_URL);
    const key = clean(process.env.LIVEKIT_API_KEY);
    const secret = clean(process.env.LIVEKIT_API_SECRET);
    if (!key || !secret || !url.startsWith('wss://')) return res.status(503).json({ error: 'Camera Service Unavailable.' });
    if (action === 'pair' || action === 'remote') {
      if (!access.host) return res.status(403).json({ error: 'Host Access Required.' });
      // Link a signed-in host's second device without sharing camera grants,
      // credentials, private floor data or authority to start video capture.
      const remote = action === 'remote';
      const ticket = req.body.ticket;
      if (remote && (typeof ticket !== 'string' || !/^(tv|camera)\.[a-f0-9-]{36}\.[0-9]{13}\.[A-Za-z0-9_-]{43}$/.test(ticket)))
        return res.status(403).json({ error: 'Scan A New Pairing Code.' });
      const [target, id, expires, signature] = remote ? ticket.split('.') : [req.body.target === 'camera' ? 'camera' : 'tv', randomUUID(), String(Date.now() + 180000)];
      const proof = digest(secret, 'pair', scope.kind, scope.id, user.id, target, id, expires);
      if (remote && (signature !== proof || Number(expires) <= Date.now()))
        return res.status(403).json({ error: 'Use The Same Host Account And Scan A New Code.' });
      const { AccessToken } = await import('livekit-server-sdk');
      const token = new AccessToken(key, secret, { identity: remote ? 'remote' : target, ttl: 30 });
      token.addGrant({ roomJoin: true, room: 'companion.' + id, canPublish: false, canSubscribe: false, canPublishData: true });
      return res.json({ url, token: await token.toJwt(), target, ticket: remote ? undefined : [target, id, expires, proof].join('.') });
    }
    if (action === 'access' || action === 'announce') {
      const { session, proof, publisher, games } = req.body;
      if (typeof session !== 'string' || !session.startsWith(cameraPrefix(scope)) || typeof publisher !== 'boolean'
          || (publisher && !access.host) || proof !== permission(secret, session, publisher, user.id, games).proof)
        return res.status(403).json({ error: 'This Camera Session Is No Longer Authorized.' });
      let binding;
      if (publisher && scope.kind === 'group') {
        const playing = await liveGames(db, scope);
        if (games && !games.some(id => playing.includes(id))) {
          const { RoomServiceClient } = await import('livekit-server-sdk');
          const service = new RoomServiceClient(url.replace(/^wss:/, 'https:'), key, secret);
          await service.deleteRoom(session);
          return res.status(409).json({ error: 'Game Ended. Camera Stopped.' });
        }
        if (!games && playing.length) binding = permission(secret, session, true, user.id, playing);
      }
      if (action === 'announce') {
        if (!publisher || scope.kind !== 'group') return res.status(403).json({ error: 'Home Game Host Required.' });
        const { RoomServiceClient } = await import('livekit-server-sdk');
        const service = new RoomServiceClient(url.replace(/^wss:/, 'https:'), key, secret);
        const people = await service.listParticipants(session);
        if (!people.some(p => p.identity === 'camera' && p.tracks.some(t => t.type === 1 && !t.muted)))
          return res.status(409).json({ error: 'Camera Video Is Not Available Yet.' });
        const { data, error } = await db.rpc('hg_live_alert', {
          p_group_id: scope.id, p_session_id: session.slice(cameraPrefix(scope).length), p_publisher: user.id,
        });
        if (error || data?.success !== true) return res.status(503).json({ error: 'Live Alerts Unavailable.' });
        return res.json({ total: data.total, binding });
      }
      if (scope.kind === 'venue' && restricted(scope, session) && !access.host && !await venueMember(db, scope.id, user.id))
        return res.status(403).json({ error: 'Active Venue Membership Required.' });
      const allowed = publisher ? await allowedViewers(db, scope, secret, session, user.id, access.ownerId) : undefined;
      return res.json({ host: access.host, allowed, binding });
    }
    const { AccessToken, RoomServiceClient, TrackSource } = await import('livekit-server-sdk');
    const service = new RoomServiceClient(url.replace(/^wss:/, 'https:'), key, secret);
    const observedAt = Date.now();
    const active = await activeCamera(service, scope, { publishing: publish || action === 'stop' });
    if (scope.kind === 'venue' && restricted(scope, active)) {
      if (!access.host && !await venueMember(db, scope.id, user.id))
        return res.status(403).json({ error: 'Active Venue Membership Required.' });
      access.audience = 'Active Venue Members And Managers Only';
    }
    // Only the current approved member can withdraw their permission
    // for this broadcast. A stale status page cannot end its replacement.
    const withdrawal = active && scope.kind === 'group' && !access.host
      ? digest(secret, 'withdraw', active, user.id) : undefined;
    if (action === 'withdraw') {
      if (!withdrawal || withdrawal !== req.body.withdrawal)
        return res.status(409).json({ error: 'Camera Changed. Refresh Status Before Withdrawing Consent.' });
      await service.deleteRoom(active);
      return res.json({ live: false });
    }
    if (action === 'inspect') return res.json({ ...access, withdrawal, live: Boolean(active), session: access.host ? active : undefined });
    if (action === 'stop') {
      if (!active || active !== req.body.session) return res.status(409).json({ error: 'Camera Changed. Refresh Before Stopping.' });
      await service.deleteRoom(active);
      return res.json({ live: false });
    }
    if (publish && active) return res.status(409).json({ error: 'A Camera Is Already Live.' });
    if (!publish && !active) return res.status(409).json({ error: 'This Camera Is Off.' });
    // Never reuse a previous audience's grant for a later broadcast.
    if (publish && req.body.membersOnly !== undefined && typeof req.body.membersOnly !== 'boolean')
      return res.status(400).json({ error: 'Invalid Camera Audience.' });
    // Private is encoded by the issuer in the signed session, never taken
    // from a watch request or mutable client-side state.
    const privateVenue = scope.kind === 'venue' && req.body.membersOnly !== false;
    const name = publish ? cameraPrefix(scope) + (privateVenue ? 'members.' : '') + randomUUID() : active;
    const token = new AccessToken(key, secret, {
      identity: publish ? 'camera' : restricted(scope, name) ? viewerIdentity(secret, name, user.id) : randomUUID(),
      ttl: publish ? 25 : 60,
    });
    token.addGrant({ ...roomGrant(name, publish), ...(publish ? { canPublishSources: [TrackSource.CAMERA] } : {}) });
    const allowed = publish ? await allowedViewers(db, scope, secret, name, user.id, access.ownerId) : undefined;
    const games = publish && scope.kind === 'group' ? await liveGames(db, scope) : [];
    const binding = permission(secret, name, publish, user.id, games.length ? games : undefined);
    // The provider cannot see a publisher until it connects. Sign first so
    // the short grant expires before the cross-instance reservation, even
    // when the reservation response is delayed. Never return a losing grant.
    const jwt = await token.toJwt();
    if (publish) {
      if (Date.now() - observedAt > 10000)
        return res.status(503).json({ error: 'Camera Status Expired. Check The Room Again.' });
      const claim = await db.rpc('fn_try_cron_lock', {
        p_lock_name: 'room-camera:' + scope.kind + ':' + scope.id,
        p_ttl_seconds: 45, p_owner_id: name,
      });
      if (claim.error || typeof claim.data !== 'boolean' || Date.now() - observedAt > 10000)
        return res.status(503).json({ error: 'Could Not Confirm Camera Reservation. Check The Room Again.' });
      if (!claim.data) {
        res.setHeader('Retry-After', '45');
        return res.status(409).json({ error: 'A Camera Is Starting Or Recently Stopped. Allow Up To 45 Seconds Before Trying Again.' });
      }
    }
    return res.json({ token: jwt, url, binding, allowed, withdrawal });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    return res.status(503).json({ error: 'Could Not Verify Room Access Or Camera Status. Try Again.' });
  }
}
