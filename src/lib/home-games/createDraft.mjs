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
    ...pick(form,['name','city','state','first_date','start_time','end_time',...tableKeys]),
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
export const draftKey=owner=>owner?'home-game-setup:v1:'+owner:null;
export function readSetup(owner,raw) {
  try {
    const draft=JSON.parse(raw);
    if (!owner || draft?.owner!==owner || ![1,2,3].includes(draft.step)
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
