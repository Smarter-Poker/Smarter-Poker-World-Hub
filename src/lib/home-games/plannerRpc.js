import {supabase} from '../supabase';
import {readFailure} from './keepLastRead.mjs';

// The hg_planner call, in its own small module so a page that only needs
// templates (manage.js) does not load the whole HomePlanner component.
export async function planner(group,game=null,action='read',payload={}) {
  const {data,error,status}=await supabase.rpc('hg_planner',{p_group:group,p_game:game||null,p_action:action,p_data:payload});
  if (error || !data || (action!=='read' && !data.success)) throw readFailure({error:error||{code:'REFUSED'},status},'Planning Access Unavailable');
  return data;
}
