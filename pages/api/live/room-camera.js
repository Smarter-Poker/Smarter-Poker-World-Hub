import { createHmac, randomUUID } from 'node:crypto';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { roomScope, roomAccess, cameraPrefix, activeCamera, roomGrant } from '../../../src/lib/roomLive.mjs';

const clean = v => (v || '').replace(/\\n|\\r|[\r\n]/g, '').trim();

// Distinct per broadcast. Neither the camera nor its viewers see profile IDs.
// The role proof binds renewal to the same signed-in account, source and room.
const digest = (secret, ...parts) => createHmac('sha256', secret)
  .update(JSON.stringify(['room-camera-v1', ...parts])).digest('base64url');
const viewerIdentity = (secret, name, id) => digest(secret, 'viewer', name, id);

async function allowedViewers(db, scope, secret, name, ownerId) {
  if (scope.kind !== 'group') return undefined;
  const viewers = new Set([viewerIdentity(secret, name, ownerId)]);
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await db.from('commander_home_members').select('user_id')
      .eq('group_id', scope.id).eq('status', 'approved').order('user_id').range(offset, offset + size - 1);
    if (error) throw error;
    for (const row of data) viewers.add(viewerIdentity(secret, name, row.user_id));
    if (data.length < size) return Array.from(viewers);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });
  const { action, consent } = req.body || {};
  const limits = action === 'access' || action === 'inspect' ? { ...LIMITS.read, scope: ':status' } : LIMITS.write;
  if (!applyRateLimit(req, res, limits)) return;
  if (!req.headers.authorization?.startsWith('Bearer ')) return res.status(401).json({ error: 'Sign in first.' });
  const scope = roomScope(req.body || {});
  if (!scope || !['inspect', 'access', 'publish', 'watch', 'stop'].includes(action))
    return res.status(400).json({ error: 'Invalid camera request.' });
  try {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('live/room-camera'));
    const { user } = await getServerUserWithFallback(req, db);
    if (!user?.id) return res.status(401).json({ error: 'Sign in first.' });
    const access = await roomAccess(db, scope, user.id);
    const publish = action === 'publish';
    if (!access || (action === 'stop' && !access.host) || (publish && (!access.host || consent !== true)))
      return res.status(403).json({ error: 'You do not have access to this camera action.' });
    const url = clean(process.env.NEXT_PUBLIC_LIVEKIT_URL);
    const key = clean(process.env.LIVEKIT_API_KEY);
    const secret = clean(process.env.LIVEKIT_API_SECRET);
    if (!key || !secret || !url.startsWith('wss://')) return res.status(503).json({ error: 'Camera service unavailable.' });
    if (action === 'access') {
      const { session, proof, publisher } = req.body;
      if (typeof session !== 'string' || !session.startsWith(cameraPrefix(scope)) || typeof publisher !== 'boolean'
          || (publisher && !access.host) || proof !== digest(secret, 'access', session, publisher, user.id))
        return res.status(403).json({ error: 'This camera session is no longer authorized.' });
      const allowed = publisher ? await allowedViewers(db, scope, secret, session, user.id) : undefined;
      return res.json({ host: access.host, allowed });
    }
    const { AccessToken, RoomServiceClient, TrackSource } = await import('livekit-server-sdk');
    const service = new RoomServiceClient(url.replace(/^wss:/, 'https:'), key, secret);
    const observedAt = Date.now();
    const active = await activeCamera(service, scope, { publishing: publish });
    if (action === 'inspect') return res.json({ ...access, live: Boolean(active), session: access.host ? active : undefined });
    if (action === 'stop') {
      if (!active || active !== req.body.session) return res.status(409).json({ error: 'Camera changed. Refresh before stopping.' });
      await service.deleteRoom(active);
      return res.json({ live: false });
    }
    if (publish && active) return res.status(409).json({ error: 'A camera is already live.' });
    if (!publish && !active) return res.status(409).json({ error: 'This camera is off.' });
    // Never reuse a previous audience's grant for a later broadcast.
    const name = publish ? cameraPrefix(scope) + randomUUID() : active;
    const token = new AccessToken(key, secret, {
      identity: publish ? 'camera' : scope.kind === 'group' ? viewerIdentity(secret, name, user.id) : randomUUID(),
      ttl: publish ? 25 : 60,
    });
    token.addGrant({ ...roomGrant(name, publish), ...(publish ? { canPublishSources: [TrackSource.CAMERA] } : {}) });
    const allowed = publish ? await allowedViewers(db, scope, secret, name, user.id) : undefined;
    const binding = { session: name, publisher: publish, proof: digest(secret, 'access', name, publish, user.id) };
    // The provider cannot see a publisher until it connects. Sign first so
    // the short grant expires before the cross-instance reservation, even
    // when the reservation response is delayed. Never return a losing grant.
    const jwt = await token.toJwt();
    if (publish) {
      if (Date.now() - observedAt > 10000)
        return res.status(503).json({ error: 'Camera status expired. Check the room again.' });
      const claim = await db.rpc('fn_try_cron_lock', {
        p_lock_name: 'room-camera:' + scope.kind + ':' + scope.id,
        p_ttl_seconds: 45, p_owner_id: name,
      });
      if (claim.error || typeof claim.data !== 'boolean' || Date.now() - observedAt > 10000)
        return res.status(503).json({ error: 'Could not confirm camera reservation. Check the room again.' });
      if (!claim.data) {
        res.setHeader('Retry-After', '45');
        return res.status(409).json({ error: 'A camera is starting or recently stopped. Allow up to 45 seconds before trying again.' });
      }
    }
    return res.json({ token: jwt, url, binding, allowed });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    return res.status(503).json({ error: 'Could not verify room access or camera status. Try again.' });
  }
}
