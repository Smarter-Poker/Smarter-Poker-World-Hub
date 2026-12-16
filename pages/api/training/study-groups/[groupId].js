import { createClient } from '../../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils';

const GROUP_TIMEOUT = 'TRAINING_STUDY_GROUP_DETAIL_TIMEOUT';

function sendGroupDetailTimeout(res) {
  return res.status(503).json({
    success: false,
    code: GROUP_TIMEOUT,
    error: 'Study group lookup timed out. Please retry shortly.',
  });
}

let client;
function db() {
  if (!client) client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  return client;
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Vary', 'Authorization');
    withTiming(res);

    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
    const { user, error: authError, status: authStatus } = await getServerUserWithFallback(req, db());
    if (authStatus === 503) {
      return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable' });
    }
    if (authError || !user) return res.status(401).json({ success: false, error: 'Authentication required' });
    const groupId = String(req.query.groupId || '');
    if (!UUID_RE.test(groupId)) return res.status(400).json({ success: false, error: 'Invalid study group id' });

    const { data: group, error: groupError } = await withTrainingQueryTimeout(
      db()
        .from('training_study_groups')
        .select('id, owner_id, name, format, stakes, timezone, focus, schedule, level, max_members, created_at')
        .eq('id', groupId)
        .maybeSingle(),
      6_500,
      'TRAINING_STUDY_GROUP_DETAIL_TIMEOUT',
    );
    if (groupError) return res.status(503).json({ success: false, error: 'Study group could not be loaded' });
    if (!group) return res.status(404).json({ success: false, error: 'Study group not found' });

    if (req.method === 'GET') {
      const { data: members, error } = await db()
        .from('training_study_group_members')
        .select('user_id, role, joined_at')
        .eq('group_id', groupId)
        .order('joined_at', { ascending: true })
        .limit(20);
      if (error) return res.status(503).json({ success: false, error: 'Members could not be loaded' });
      const ids = (members || []).map((member) => member.user_id);
      const { data: profiles, error: profilesError } = ids.length
        ? await db().from('profiles').select('id, username, display_name, avatar_url').in('id', ids).limit(20)
        : { data: [], error: null };
      if (profilesError) return res.status(503).json({ success: false, error: 'Member profiles could not be loaded' });
      const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
      return res.status(200).json({
        success: true,
        // The owner's account id stays server-side (2026-12-10, WH-E2):
        // `owned` answers the only question the page asks of it.
        group: (({ owner_id: _ownerId, ...publicGroup }) => ({ ...publicGroup, joined: ids.includes(user.id), owned: group.owner_id === user.id }))(group),
        members: (members || []).map(({ user_id: memberUserId, ...publicMember }) => {
          const rawProfile = profileMap.get(memberUserId);
          const publicProfile = rawProfile
            ? (({ id: _profileId, ...rest }) => rest)(rawProfile)
            : null;
          return {
            ...publicMember,
            mine: memberUserId === user.id,
            profile: publicProfile,
          };
        }),
      });
    }

    if (req.method === 'POST') {
      const { data: result, error } = await db().rpc('join_training_study_group', {
        p_group_id: groupId,
        p_user_id: user.id,
      });
      if (error) return res.status(503).json({ success: false, error: 'Study group could not be joined' });
      if (result === 'full') return res.status(409).json({ success: false, error: 'This study group is full' });
      if (result === 'not_found') return res.status(404).json({ success: false, error: 'Study group not found' });
      if (result !== 'joined') return res.status(500).json({ success: false, error: 'Study group could not be joined' });
      return res.status(200).json({ success: true, groupId });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  } catch (err) {
    if (err?.code === GROUP_TIMEOUT) return sendGroupDetailTimeout(res);
    console.error('[study-groups/detail]', err?.message);
    return res.status(500).json({ success: false, error: 'Study group request failed' });
  }
}
