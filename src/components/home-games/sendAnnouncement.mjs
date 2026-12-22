import { pausedMessage } from '../../lib/home-games/featureSwitches.mjs';
import { describeRefusal, refusalNamesItsWait } from '../../lib/refusedRequest.mjs';
// Keep the same operation identity after a timeout or unreadable response.
export async function sendAnnouncement({ groupId, token, audience, push, message, gameId, tableId, tag, limit, revision, client }, attempt) {
  if (!token) throw new Error('Sign In Again To Send This Announcement.');
  const roster = ['standby','maybe','last','regulars','tag'].includes(audience);
  const smart=audience==='smart'||audience==='return';
  const targeted = smart || roster || ['confirmed','unanswered','waiting','seated','table'].includes(audience);
  if ((!targeted && !['members','followers','both'].includes(audience)) || !message.trim() || !groupId
    || (smart && (!revision || !Number.isInteger(limit) || limit<1 || limit>50))
    || (audience==='tag' && !tag?.trim()) || (targeted && (!client || !gameId || (audience==='table' && !tableId)))) {
    throw new Error('Choose An Audience And Enter An Announcement.');
  }
  const body = JSON.stringify({
    title: 'Announcement', body: message.trim(), push,
    include_members: audience !== 'followers', include_followers: audience !== 'members',
  });
  const parameters = {
    p_group_id:groupId, p_game:gameId, p_table:audience==='table' ? tableId : null, p_audience:audience,
    p_message:message.trim(), p_push:push,
  };
  const segment = {game:gameId,audience,message:message.trim(),push,tag:audience==='tag'?tag?.trim():null};
  const matches={audience,game:gameId,message:message.trim(),push,limit,revision};
  const input = smart ? JSON.stringify([groupId,matches]) : roster ? JSON.stringify([groupId,segment]) : targeted ? JSON.stringify(parameters) : groupId + body;
  if (attempt.input !== input) {
    attempt.key = crypto.randomUUID();
    attempt.input = input;
  }
  const unknown = new Error('Delivery Unconfirmed. Retry Without Editing To Check The Same Request.');
  if (targeted) {
    let response;
    try {
      response = smart ? await client.rpc('hg_smart_fill',{
        p_group:groupId,p_action:'send',p_input:{...matches,request:attempt.key},
      }) : roster ? await client.rpc('hg_roster',{
        p_group_id:groupId,p_action:'send',p_data:{...segment,request:attempt.key},
      }) : await client.rpc('hg_target_announcement', {...parameters,p_request:attempt.key});
    } catch { throw unknown; }
    if (response.error?.message==='Preview changed') {
      throw Object.assign(new Error('The Game Or Audience Changed. Preview Again Before Sending.'),{code:'STALE_PREVIEW'});
    }
    // Fill My Game paused by staff (hg_feature_switches): the database refused before sending anything.
    if (response.error?.message==='FEATURE_PAUSED') throw Object.assign(new Error(pausedMessage('fill_my_game')),{code:'FEATURE_PAUSED'});
    if (response.error?.code==='42501') throw new Error('Only Group Staff Can Send This Announcement.');
    if (response.error?.message==='Announcement limit reached') throw new Error('Announcement Limit Reached. Try Again Later.');
    if (response.error?.message==='Game or table unavailable') throw new Error('This Game Or Table Is No Longer Available.');
    const result = response.data;
    if (response.error || result?.success!==true || !Number.isSafeInteger(result.total) || result.total<0 ||
        result.members_notified!==result.total || result.followers_notified!==0) throw unknown;
    return result;
  }
  let res;
  try {
    res = await fetch(`/api/commander/home-games/groups/${encodeURIComponent(groupId)}/broadcast`, {
      method:'POST', headers: { 'Content-Type':'application/json', Authorization:`Bearer ${token}`,
        'X-Idempotency-Key':attempt.key }, body, signal:AbortSignal.timeout(25000),
    });
  } catch { throw unknown; }
  if (res.status >= 500) throw unknown;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // The wait, when the server names one, is worded in one place (describeRefusal).
    if (res.status === 429) throw new Error(refusalNamesItsWait(res, data) ? describeRefusal(res, data, { lead: 'Announcement Limit Reached.' }).message : 'Announcement Limit Reached. Try Again Later.');
    if (res.status === 403) throw new Error('Only The Group Owner Or An Approved Admin Can Send Announcements.');
    throw new Error(typeof data?.error === 'string' ? data.error : 'Unable To Send This Announcement.');
  }
  const result = data?.result;
  if (data?.success !== true || ![result?.members_notified,result?.followers_notified,result?.total]
    .every(n => Number.isSafeInteger(n) && n >= 0) || result.members_notified + result.followers_notified !== result.total) {
    throw unknown;
  }
  return result;
}

// Keep personal drafts entirely separate from broadcast delivery and its retry key.
export async function personalText(client, groupId, action, extra = {}) {
  const {data, error} = await client.rpc('hg_personal_text', {
    ...extra, p_group_id: groupId, p_action: action,
  });
  if (error || data == null) throw new Error('Check Text Settings Again.');
  return data;
}

export async function composeText(client, groupId, memberId, draft, android) {
  if (!groupId || !memberId || !draft.trim()) throw new Error('Choose A Player And Enter A Message.');
  // Resolve at handoff time. A cached roster is never authority to contact anyone.
  const result = await personalText(client, groupId, 'number', {p_member_id: memberId});
  if (result.id !== memberId || typeof result.phone !== 'string' || !/^\+[1-9]\d{7,14}$/.test(result.phone)) {
    throw new Error('Text Permission Unavailable.');
  }
  // Apple documents recipient-only SMS links. Offer copy and paste on every device.
  return 'sms:' + result.phone + (android ? '?body=' + encodeURIComponent(draft.trim()) : '');
}
