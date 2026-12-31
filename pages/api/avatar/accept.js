import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { checkServerFeatureAccess } from '../../../src/lib/gates/serverFeatureGate';
import { AVATAR_CREATION_OFF, CUSTOM_AVATAR_CREATION_OPEN } from '../../../src/content/product/passes.mjs';

export default async function handler(req, res) {
  // Off before anything is read, charged or sent to the image model.
  if (!CUSTOM_AVATAR_CREATION_OPEN) return res.status(503).json(AVATAR_CREATION_OFF);
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (status, error) => res.status(status).json({ success: false, error });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return fail(405, 'Use POST to save your avatar.');
  }
  if (!/^Bearer \S+$/i.test(req.headers.authorization || '')) return fail(401, 'Sign in to save your avatar.');
  try {
    const origin = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const client = createClient(origin, requireServiceRoleKey('avatar/accept'));
    const { user, error: authError, status } = await getServerUserWithFallback(req, client);
    if (status === 503) return fail(503, 'Could not verify your session. Try saving again.');
    if (authError || !user?.id) return fail(401, 'Sign in to save your avatar.');
    const { imageUrl, prompt } = req.body || {};
    const prefix = origin + '/storage/v1/object/public/custom-avatars/generated/' + user.id + '_';
    const preview = typeof imageUrl === 'string' && imageUrl.startsWith(prefix) && imageUrl.slice(prefix.length).match(/^([a-f0-9]{32})\.png$/);
    if (!preview || typeof prompt !== 'string' || !prompt.trim() || prompt.length > 500) {
      return fail(400, 'Choose your own generated preview and a description of up to 500 characters.');
    }
    const access = await checkServerFeatureAccess(client, user.id, 'custom_avatar');
    if (!access.hasAccess) return access.reason === 'not-entitled'
      ? fail(403, 'Your avatar access has expired. Check your access before saving.')
      : fail(503, 'Unable to verify avatar access. Try saving again.');
    const { data, error } = await client.rpc('accept_generated_poker_avatar', {
      p_user_id: user.id, p_preview_id: preview[1], p_prompt: prompt.trim(), p_is_vip: access.isVip === true,
    });
    if (error) {
      console.warn('[avatar/accept] Save not confirmed', error.code);
      return fail(503, 'Could not confirm the save. Retry this preview safely.');
    }
    if (data?.status === 'full') return fail(409, 'Your gallery is full. Review your saved avatars.');
    if (data?.status === 'changed') return fail(409, 'Your gallery changed. Check your selection before continuing.');
    if (data?.status !== 'saved' || !data.id || data.image_url !== imageUrl) return fail(503, 'Could not verify your active avatar. Retry this preview safely.');
    return res.status(200).json({ success: true, avatar: data });
  } catch (error) {
    if (sendServiceKeyMissing(res, error)) return;
    return fail(503, 'Could not confirm the save. Retry this preview safely.');
  }
}
