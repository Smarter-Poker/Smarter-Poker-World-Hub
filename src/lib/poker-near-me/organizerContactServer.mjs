import { collectOrganizerContacts } from './organizerContacts.mjs';

const failure = (status, error) => ({status, body:{success:false,error}});
export async function contactOperation(db, actor, method, input, collect = collectOrganizerContacts) {
  const {kind, id} = input || {};
  if (!actor) return failure(403,'Staff access required.');
  if (!['venue','lead','social'].includes(kind) || typeof id !== 'string' ||
    !(kind === 'venue' ? /^[1-9]\d{0,9}$/ : /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i).test(id) ||
    !(method === 'GET' || (method === 'POST' && input.action === 'refresh'))) return failure(400,'Invalid listing.');
  const call = async p_input => {
    const {data, error} = await db.rpc('organizer_contacts',{p_kind:kind,p_id:id,p_input});
    if (error || !data || (data.blocked !== null && !data.blocked)) throw error || Error();
    return data;
  };
  try {
    let data = await call({action:method === 'GET' ? 'read' : 'reserve'});
    if (method === 'POST' && !data.blocked) {
      const {website,type,requestId} = data;
      if (!website || !requestId) throw Error();
      const {contacts} = await collect({website,kind,type});
      data = await call({action:'save',requestId,website,contacts});
    }
    const {website,blocked,contacts,checkedAt} = data;
    if (blocked) return {status:200,body:{success:true,blocked,contacts:[],website:null,checkedAt:null}};
    if (!Array.isArray(contacts)) throw Error();
    return {status:200,body:{success:true,website,blocked,contacts,checkedAt}};
  } catch (e) {
    if (e?.code === 'PT429') return failure(429,'Wait ten minutes between checks.');
    return failure(503,'Website check unavailable. Review saved contacts.');
  }
}
