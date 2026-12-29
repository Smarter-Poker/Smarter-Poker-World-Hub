import { createClient } from '../../../src/lib/supabaseServerClient';
import { bridgeRequest, LIMITS } from '../../../src/lib/home-games/rpcBridge';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { checkMembership } from '../../../src/lib/home-games/membershipProof.server.mjs';

const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };

export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  try {
    const access = await bridgeRequest(req,res,{method:'POST',limit:LIMITS.write});
    if (!access.ok) {
      if (access._alreadyResponded) return;
      return res.status(access.status).json(access.body);
    }
    const {action, groupId, membershipId, code} = req.body || {};
    if (!uuid(groupId) || !uuid(membershipId) || !['issue','verify'].includes(action) ||
        (action === 'issue' ? code !== undefined : typeof code !== 'string' || !/^[A-F0-9]{32}$/.test(code))) {
      return res.status(400).json({success:false});
    }
    // Caller visibility remains mandatory. Only the final eligibility filter
    // needs the restricted roster columns, unavailable to signed-in users.
    const secret = requireServiceRoleKey('home-games/membership-proof');
    const authority = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,secret);
    const result = await checkMembership(access.supabase, access.user.id, groupId, membershipId, code,
      secret, authority);
    if (!result) return res.status(403).json({success:false});
    return res.status(200).json({success:true,...result});
  } catch (error) {
    if (sendServiceKeyMissing(res,error)) return;
    return res.status(503).json({success:false});
  }
}
