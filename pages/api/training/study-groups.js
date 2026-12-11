import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

let client;
function db() {
  if (!client) client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  return client;
}

async function authenticate(req) {
  const { user, error } = await getServerUserWithFallback(req, db());
  return error ? null : user;
}

const clean = (value, max, fallback = '') => {
  const text = typeof value === 'string' ? value.trim().slice(0, max) : '';
  return text || fallback;
};

let _timingModulePromise = null;
async function applyGroupTiming(res) {
  const start = Date.now();
  const apply = () => {
    if (!res.headersSent && typeof res.setHeader === 'function') {
      res.setHeader('Server-Timing', `app;dur=${Date.now() - start}`);
    }
  };
  if (typeof res?.json === 'function') {
    const origJson = res.json.bind(res);
    res.json = (...args) => {
      apply();
      return origJson(...args);
    };
  }
  if (typeof res?.end === 'function') {
    const origEnd = res.end.bind(res);
    res.end = (...args) => {
      apply();
      return origEnd(...args);
    };
    if (!_timingModulePromise) {
      _timingModulePromise = import('../../../src/utils/trainingApiUtils').catch(() => null);
    }
    const mod = await _timingModulePromise;
    if (mod && typeof mod.withTiming === 'function') {
      mod.withTiming(res);
    }
  }
}

export default async function handler(req, res) {
  try {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Authorization');
  await applyGroupTiming(res);

  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;

  // The group directory is open to everyone (Dan, 2026-10-12: "THEY SHOULD
  // OPEN TO EVERYONE"). A request without a credential reads the listing
  // anonymously; a request that presents one is still verified, so a bad or
  // revoked token keeps its 401. Creating and joining stay signed-in only.
  const hasCredential = typeof req.headers?.authorization === 'string'
    && /^Bearer\s+\S/i.test(req.headers.authorization);
  const anonymousRead = req.method === 'GET' && !hasCredential;
  const user = anonymousRead ? null : await authenticate(req);
  if (!anonymousRead && !user) return res.status(401).json({ success: false, error: 'Authentication required' });

  if (req.method === 'GET') {
    const { data: groups, error } = await db()
      .from('training_study_groups')
      .select('id, owner_id, name, format, stakes, timezone, focus, schedule, level, max_members, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return res.status(500).json({ success: false, error: 'Study groups could not be loaded' });
    const ids = (groups || []).map((group) => group.id);
    const { data: members, error: memberError } = ids.length
      ? await db().from('training_study_group_members').select('group_id, user_id').in('group_id', ids).limit(2000)
      : { data: [], error: null };
    if (memberError) return res.status(500).json({ success: false, error: 'Study group membership could not be loaded' });
    const counts = {};
    const joined = new Set();
    (members || []).forEach((member) => {
      counts[member.group_id] = (counts[member.group_id] || 0) + 1;
      if (user && member.user_id === user.id) joined.add(member.group_id);
    });
    if (!user) {
      res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    }
    return res.status(200).json({
      success: true,
      groups: (groups || []).map((group) => {
        const listed = {
          ...group,
          members: counts[group.id] || 0,
          max: group.max_members,
          tz: group.timezone,
          tool: 'Smarter.Poker',
        };
        // A signed-out viewer sees the directory, never an account id: the
        // owner's raw user id is dropped and the viewer-specific membership
        // flags (joined, owned) are absent rather than false.
        // [2026-12-10, WH-E2] Nor does a signed-in viewer get the owner's
        // account id: `owned` already says whether it is theirs, and no page
        // reads owner_id.
        delete listed.owner_id;
        if (!user) return listed;
        return {
          ...listed,
          joined: joined.has(group.id),
          owned: group.owner_id === user.id,
        };
      }),
    });
  }

  if (req.method === 'POST') {
    const body = req.body || {};
    const name = clean(body.name, 80);
    if (name.length < 3) return res.status(400).json({ success: false, error: 'Group name must be at least 3 characters' });
    const rawMaxMembers = body.maxMembers === undefined || body.maxMembers === null || body.maxMembers === '' ? 8 : Number(body.maxMembers);
    if (!Number.isInteger(rawMaxMembers) || rawMaxMembers < 2 || rawMaxMembers > 20) {
      return res.status(400).json({ success: false, error: 'maxMembers must be an integer between 2 and 20' });
    }
    const { data, error } = await db().rpc('create_training_study_group', {
      p_owner_id: user.id,
      p_name: name,
      p_format: clean(body.format, 40, 'Cash'),
      p_stakes: clean(body.stakes, 60, 'All Stakes'),
      p_timezone: clean(body.timezone, 40, 'UTC'),
      p_focus: clean(body.focus, 160, 'Hand Review'),
      p_schedule: clean(body.schedule, 80, 'Flexible'),
      p_level: clean(body.level, 40, 'Any'),
      p_max_members: rawMaxMembers,
    });
    const group = Array.isArray(data) ? data[0] : data;
    if (error || !group) return res.status(500).json({ success: false, error: 'Study group could not be created' });
    return res.status(201).json({ success: true, group });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ success: false, error: 'Method not allowed' });
  } catch (err) {
    console.error('[study-groups] unhandled error:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Study groups request failed' });
  }
}
