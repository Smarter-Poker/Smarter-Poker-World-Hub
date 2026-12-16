import { createClient } from '../../../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../../../src/lib/apiRateLimit';
import { withTiming, withTrainingQueryTimeout } from '../../../../../src/utils/trainingApiUtils';

const MSG_TIMEOUT = 'TRAINING_STUDY_GROUP_MESSAGES_TIMEOUT';

function sendGroupMessagesTimeout(res) {
  return res.status(503).json({
    success: false,
    code: MSG_TIMEOUT,
    error: 'Study group messages lookup timed out. Please retry shortly.',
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

    const { data: membership, error: memberError } = await db()
      .from('training_study_group_members')
      .select('role')
      .eq('group_id', groupId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (memberError) return res.status(503).json({ success: false, error: 'Study group membership could not be verified' });
    if (!membership) return res.status(403).json({ success: false, error: 'Join this study group to view its discussion' });

    if (req.method === 'GET') {
      const { data: rawMessages, error } = await withTrainingQueryTimeout(
        db()
          .from('training_study_group_messages')
          .select('id, user_id, body, created_at')
          .eq('group_id', groupId)
          .order('created_at', { ascending: false })
          .limit(200),
        6_500,
        'TRAINING_STUDY_GROUP_MESSAGES_TIMEOUT',
      );
      if (error) return res.status(503).json({ success: false, error: 'Messages could not be loaded' });
      const messages = Array.isArray(rawMessages) ? [...rawMessages].reverse() : [];
      const ids = [...new Set((messages || []).map((message) => message.user_id))];
      const { data: profiles, error: profilesError } = ids.length
        ? await db().from('profiles').select('id, username, display_name, avatar_url').in('id', ids).limit(100)
        : { data: [], error: null };
      if (profilesError) return res.status(503).json({ success: false, error: 'Message author profiles could not be loaded' });
      const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
      return res.status(200).json({
        success: true,
        messages: (messages || []).map((message) => ({ ...message, profile: profileMap.get(message.user_id) || null, mine: message.user_id === user.id })),
      });
    }

    if (req.method === 'POST') {
      const body = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 2000) : '';
      if (!body) return res.status(400).json({ success: false, error: 'Message cannot be empty' });
      const { data: message, error } = await db()
        .from('training_study_group_messages')
        .insert({ group_id: groupId, user_id: user.id, body })
        .select('id, user_id, body, created_at')
        .maybeSingle();
      if (error || !message) return res.status(503).json({ success: false, error: 'Message could not be sent' });
      return res.status(201).json({ success: true, message: { ...message, mine: true } });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  } catch (err) {
    if (err?.code === MSG_TIMEOUT) return sendGroupMessagesTimeout(res);
    console.error('[study-groups/messages]', err?.message);
    return res.status(500).json({ success: false, error: 'Study group messages request failed' });
  }
}
