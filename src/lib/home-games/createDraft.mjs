// This is a local setup aid, never an authority to create a group. No precise
// location, uploaded media, descriptions, session tokens or guest lists persist.
const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>typeof o?.[k]==='string' && o[k].length<=160).map(k=>[k,o[k]]));
const numeric=(o,keys)=>Object.fromEntries(keys.filter(k=>o?.[k]==='' || (['number','string'].includes(typeof o?.[k]) && Number.isFinite(Number(o[k])))).map(k=>[k,o[k]]));
const days=values=>Array.isArray(values)?values.filter(v=>typeof v==='string' && /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i.test(v)).slice(0,7):[];
const tableKeys=['game_type','stakes','custom_stakes'];

export function setupFields(form) {
  const tables=Array.isArray(form?.tables)?form.tables.slice(0,25).map(t=>pick(t,tableKeys)):[];
  const count=Number(form?.tables_count);
  return {
    ...pick(form,['name','city','state','timezone','first_date','start_time','end_time',...tableKeys]),
    ...numeric(form,['min_buyin','max_buyin','max_players']),
    visibility:form?.visibility==='public'?'public':'private',
    requires_approval:form?.requires_approval!==false,
    recurring:form?.recurring===true,schedule_days:days(form?.schedule_days),
    tables_count:count>1 && count===tables.length ? count : 1,tables,
    schedules_tournaments:form?.schedules_tournaments===true,
    tournaments:Array.isArray(form?.tournaments)?form.tournaments.slice(0,50).map(t=>({
      ...pick(t,['name','structure','scheduled_date','scheduled_time']),
      ...numeric(t,['buy_in','starting_stack','entries_cap']),
      recurring:t?.recurring===true,recurring_days:days(t?.recurring_days),
    })):[],
  };
}
// The six-step host setup wizard (2026-12-17). RESULT_STEP is the screen
// after a creation attempt, confirmed or not.
export const WIZARD_STEPS=Object.freeze(['Name','Describe','Schedule','Privacy','Invite','Ready']);
export const RESULT_STEP=WIZARD_STEPS.length+1;

// The server draft (hg_setup_draft_save) additionally keeps the description
// and the caller's OWN uploaded logo and cover, so a host can finish on
// another device. The server strips addresses and foreign media again.
export function serverDraftFields(form,owner) {
  const fields=setupFields(form);
  if (typeof form?.description==='string') fields.description=form.description.slice(0,2000);
  for (const key of ['profile_photo_url','cover_photo_url']) {
    const url=form?.[key];
    if (owner && typeof url==='string' && /^https:\/\/[A-Za-z0-9.-]+\/storage\/v1\/object\/public\//.test(url)
      && url.includes('/social-pages/'+owner+'/')) fields[key]=url;
  }
  return fields;
}

/** Use the server draft when it is newer than the local one (or the only one). Never a pending local creation. */
export function chooseDraft(local,server,owner=null) {
  if (local?.pending) return {source:'local',draft:local};
  const serverAt=Date.parse(server?.saved_at);
  const usable=server && WIZARD_STEPS.some((_,i)=>i+1===server.step) && server.fields && Number.isFinite(serverAt);
  if (usable && (!local || serverAt>local.savedAt)) return {source:'server',draft:{step:server.step,fields:serverDraftFields(server.fields,owner),savedAt:serverAt,pending:false}};
  return local?{source:'local',draft:local}:null;
}

export const draftKey=owner=>owner?'home-game-setup:v1:'+owner:null;
export function readSetup(owner,raw) {
  try {
    const draft=JSON.parse(raw);
    if (!owner || draft?.owner!==owner || !WIZARD_STEPS.some((_,i)=>i+1===draft.step)
      || typeof draft.operation!=='string' || !/^[a-z0-9_-]{12,80}$/i.test(draft.operation)
      || typeof draft.pending!=='boolean' || !Number.isFinite(draft.savedAt)) return null;
    return {...draft,fields:setupFields(draft.fields)};
  } catch {return null;}
}
export function writeSetup(storage,owner,previous,entry) {
  const key=draftKey(owner);
  if (!key || storage.getItem(key)!==previous) throw new Error('Draft Changed. Reload Before Continuing.');
  if (!entry) {
    storage.removeItem(key);
    return null;
  }
  const {operation,step,fields,pending}=entry;
  const next=JSON.stringify({owner,operation,step,fields:setupFields(fields),pending,savedAt:Date.now()});
  storage.setItem(key,next);
  return next;
}

// Who the setup form belongs to. `form` names one person's form: it changes,
// and the form starts over, only when a signed-in account leaves.
export const FIRST_SESSION=Object.freeze({owner:null,form:0});
export function nextSetupSession(current,next) {
  const owner=next || null;
  if (owner===current.owner) return current;
  return {owner,form:current.owner?current.form+1:current.form};
}
