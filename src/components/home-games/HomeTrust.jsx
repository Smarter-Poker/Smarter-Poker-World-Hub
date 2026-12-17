import {useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';
import HomeAlertPreferences from './HomeAlertPreferences';

export default function HomeTrust({groupId,owner,onChange}){
  const [row,set]=useState(null);
  const [open,expand]=useState(false);
  const [notice,tell]=useState('');
  const [busy,wait]=useState(false);
  const seq=useRef(0);
  const lock=useRef(false);
  async function apply(action,payload={},confirm){
    if(lock.current||document.hidden||!navigator.onLine||(confirm&&!window.confirm(confirm)))return;
    const current=++seq.current;
    lock.current=true;wait(true);tell('');
    try{
      const {error,data}=await supabase.rpc('hg_trust',{p_group:groupId,p_action:action,p_data:payload});
      if(error||!data)throw new Error(error?.message);
      if(action==='leave'&&data.left){window.location.replace('/hub/my-poker-nights');return;}
      if(current!==seq.current||document.hidden)return;
      set(data);
      if(action!=='read'){tell('Saved');onChange();}
    }catch(e){
      if(current===seq.current){set(null);tell(e.message?.includes('HOLD_ACTIVE')?'The Review Period Has Not Ended.':'Access Or Change Unconfirmed. Review Membership And Active Host Duties Before Retrying.');}
    }finally{lock.current=false;wait(false);}
  }
  useEffect(()=>()=>{seq.current++;},[]);
  const stats=row?.indicators;
  return <details onToggle={e=>{if(e.target!==e.currentTarget)return;const show=e.currentTarget.open;expand(show);
    if(!show){seq.current++;set(null);}else if(owner)apply('read');}}>
    <summary>Trust And Privacy</summary>
    {open&&<>
      <p>Choose Alert Categories Or Turn Off Invitations. Set Your Name And Seat Sharing In The Lineup.</p>
      <HomeAlertPreferences groupId={groupId}/>
      <a href={'/room-live?group='+encodeURIComponent(groupId)}>Room Camera And Filming Consent</a>
      <p>Use Referrals And Support To Report A Host Or Listing.</p>
      {notice&&<p role="status">{notice}</p>}
      {!owner?<button disabled={busy} type="button" onClick={()=>apply('leave',{},'Leave This Group And Release Your Seats? Your Membership And Shared Profile Will Be Removed.')}>Leave Group</button>:
      <fieldset disabled={busy}>
        <button type="button" onClick={()=>apply('read')}>Refresh Access</button>
        {row&&<>
          <p>Applies To New Approvals And Restorations. Restrictions Also Enable Host Approval. Disabling Them Leaves Approval On.</p>
          <form key={String(row.mutual)+row.referral} onSubmit={e=>{e.preventDefault();const f=e.currentTarget.elements;
            apply('policy',{referral:f.referral.checked,mutual:f.mutual.checked},'Update Admission Requirements For This Group?');}}>
            <label><input type="checkbox" name="referral" defaultChecked={row.referral}/>Require A Current Member Referral</label>
            <label><input type="checkbox" name="mutual" defaultChecked={row.mutual}/>Require A Mutual Friend With The Owner</label>
            <button>Save Admission Rules</button>
          </form>
          <details><summary>Access Review · {row.people.length}</summary>
            <p>Suspending Or Blocking Ends Access And Releases Seats. After A Suspension, Review And Restore Manually. Reinstatement Does Not Restore Reservations.</p>
            {row.people.map(m=><article key={m.id}>
              <strong>{m.person} · {m.status}</strong>
              {m.eligible===false&&<p>Admission Requirements Unmet</p>}
              {m.review&&<p>Review After {new Date(m.review).toLocaleString()}</p>}
              {m.status==='banned'?<button type="button" disabled={!m.eligible||Date.parse(m.review)>Date.now()} onClick={()=>apply('restore',{member:m.id},'Restore Access For '+m.person+'?')}>Restore Membership</button>:
              <form onSubmit={e=>{e.preventDefault();apply('suspend',{member:m.id,days:e.currentTarget.elements.days.value},'Suspend '+m.person+' And Release Their Seats?');}}>
                <label>Review After<select name="days"><option value="1">One Day</option><option value="7">One Week</option><option value="30">30 Days</option></select></label>
                <button>Suspend</button>
                <button type="button" onClick={()=>apply('block',{member:m.id},'Block '+m.person+' And Release Their Seats?')}>Block</button>
              </form>}
            </article>)}
          </details>
          <details><summary>Recent Access Changes</summary>
            {row.history.length===0&&<p>No Changes Recorded Yet</p>}
            {row.history.map((h,i)=><p key={i}>{h.person||'Former Member'} · {h.state} · {new Date(h.changed_at).toLocaleString()}</p>)}
          </details>
          {stats&&<details><summary>Jarvis · Recruiting And Retention</summary>
            <p>Last 90 Days · {stats.minutes==null?'No Recorded Full Games':stats.minutes+' Minutes On Average From Scheduling To Full'}</p>
            <p>{stats.responses} Replies After {stats.invitations} Targeted Invitations {stats.invitations>0&&'· '+Math.round(stats.responses*100/stats.invitations)+'%'}</p>
            <p>{stats.never} Current Players Have No Recorded Visit.</p>
            {stats.never>=5&&<p>Consider A Welcome Night For First-Time Players.</p>}
          </details>}
        </>}
      </fieldset>}
    </>}
  </details>;
}
