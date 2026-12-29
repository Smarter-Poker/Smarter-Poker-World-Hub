import {useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {getAccessToken,getAuthUserId} from '../../lib/authUtils';
import {sendPaced,notSentText} from '../../lib/messenger/pacedSend.mjs';

export default function FriendInvitation({invite,groupId}){
  const [list,show]=useState(null);
  const [notice,tell]=useState('');
  const [busy,wait]=useState(false);
  const [used,finish]=useState(false);
  const [recipient,assign]=useState(null);
  const [retired,retire]=useState(false);
  const [confirmTarget,setConfirmTarget]=useState(null);
  const locked=useRef(false);
  const pending=useRef(null);
  // A reply from Messenger can arrive after revocation, a room switch or
  // a visibility change. Fence the actual paced send as well as the lookup.
  const epoch=useRef(0);
  const actor=useRef(null);
  useEffect(()=>{
    const version=++epoch.current;
    actor.current=getAuthUserId();
    pending.current=null;
    setConfirmTarget(null);show(null);tell('');finish(false);assign(null);retire(false);

    return ()=>{if (epoch.current===version) epoch.current++;actor.current=null;};
  },[invite]);
  async function run(id,confirmed=false,copyOnly=false){
    if(locked.current||used||document.hidden||!navigator.onLine)return;
    if(!actor.current || actor.current!==getAuthUserId()){
      show(null);setConfirmTarget(null);retire(true);tell('Account Changed. Reopen The Planner.');
      return;
    }
    const person=id&&list?.find(f=>f.id===id);
    if(id&&pending.current&&pending.current.friend!==id){tell('An Invitation To '+pending.current.name+' Is Unconfirmed. Send It Again To The Same Friend First.');return;}
    if(id&&(!person || (recipient && recipient.id!==id)))return;
    if(id&&!confirmed){setConfirmTarget({id,name:person.display_name||person.username||'This Friend'});return;}
    setConfirmTarget(null);
    locked.current=true;wait(true);tell('');
    const version=epoch.current;
    try{
      const token=getAccessToken();
      const active=()=>epoch.current===version && actor.current && actor.current===getAuthUserId() &&
        !document.hidden && navigator.onLine && token && token===getAccessToken();
      if(!active())throw new Error();
      const headers={Authorization:'Bearer '+token};
      if(!person){
        const response=await fetch('/api/friends?action=list',{headers,cache:'no-store'});
        const result=await response.json();
        if(!active()||!response.ok||!result.success||!Array.isArray(result.data?.friends))throw new Error();
        show(result.data.friends);
        return;
      }
      const sender=getAuthUserId();
      if(!sender||token!==getAccessToken())throw new Error();
      // Only the intended account can redeem. Verify the binding before a
      // link reaches either Messenger or the clipboard, including retries.
      const key=invite.split('#pass=')[1];
      if(!key || !groupId)throw Error();
      const binding=await supabase.rpc('hg_bind_home_invitation',{p_key:key,p_recipient:id});
      if(!active())return;
      if(binding.error || binding.data?.bound!==true || binding.data.recipient!==id || binding.data.group!==groupId){
        tell('Recipient Not Confirmed. Check Membership And Expiration Or Create A New Invitation.');
        return;
      }
      assign({id,name:person.display_name||person.username||'Selected Friend'});
      if(copyOnly){tell('Only The Selected Account Can Use This Invitation.');return;}
      const {data,error}=await supabase.rpc('fn_get_or_create_conversation',{p_user_id:sender,p_other_user_id:id});
      if(!active()||error||!data?.success||!data.conversation_id||document.hidden||token!==getAccessToken())throw new Error();
      // MSGR-PACED-SEND-1: the invitation is marked used only once the send is
      // confirmed. It used to be marked before the send, so one refusal left
      // the form locked with nothing sent. The requestId is kept, so sending
      // again to the same friend can never deliver the invitation twice.
      const message=pending.current?.friend===id?pending.current.message
        :{key:id,conversationId:data.conversation_id,message_type:'text',content:'Join My Home Game · Single-Use Invitation\n'+invite};
      const outcome=await sendPaced([message],{headers:()=>{
        if(!active())throw new Error('Invitation Closed');
        return {Authorization:'Bearer '+token};
      },maxRefusals:1});
      if(epoch.current!==version || actor.current!==getAuthUserId())return;
      if(outcome.sent.length===1){pending.current=null;finish(true);tell('Invitation Sent In Messenger');return;}
      const unsent=outcome.notSent[0];
      // 'failed' means no confirmed answer: it may have arrived, so only the
      // same friend can be tried again. Otherwise nothing was sent.
      pending.current=unsent.reason==='failed'?{friend:id,name:person.display_name||person.username,message:unsent}:null;
      tell(unsent.reason==='failed'?'Invitation Unconfirmed. Send It Again To The Same Friend To Confirm.':notSentText(unsent.reason,'Invitation'));
    }catch{if(epoch.current===version && actor.current===getAuthUserId())tell(pending.current?'Invitation Unconfirmed. Send It Again To The Same Friend To Confirm.':'Invitation Not Sent. Please Try Again.');}
    finally{locked.current=false;wait(false);}
  }
  if(retired)return <p role="status">Account Changed. Reopen The Planner.</p>;
  return <fieldset disabled={busy||used}>
    {!recipient && <button type="button" onClick={()=>run()}>Invite A Smarter.Poker Friend</button>}
    {recipient && !used && <>
      <label>Private Link For {recipient.name}<input aria-label="Private Invitation" readOnly value={invite} onFocus={e=>e.target.select()}/></label>
      <button type="button" onClick={()=>run(recipient.id)}>Review Messenger Invitation</button>
    </>}
    {list?.length===0&&<p>No Friends Found</p>}
    {!recipient&&!!list?.length&&<form onSubmit={e=>{e.preventDefault();run(e.currentTarget.elements.friend.value);}}>
      <label>Friend<select name="friend" required defaultValue="" onChange={()=>setConfirmTarget(null)}><option value="" disabled>Choose A Friend</option>
        {list.map(f=><option key={f.id} value={f.id}>{f.display_name||f.username} {f.username&&'@'+f.username}</option>)}
      </select></label>
      <button>Review Invitation</button>
    </form>}
    {confirmTarget&&<div role="dialog" aria-modal="true" aria-label="Confirm Friend Invitation" style={{padding:12,borderRadius:10,border:'1px solid #445E77',background:'#0A1829',marginTop:8}}>
      <p>{'Only '+confirmTarget.name+' Can Use This Invitation. The Recipient Cannot Be Changed.'}</p>
      <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}>
        <button type="button" onClick={()=>setConfirmTarget(null)}>Cancel</button>
        {!recipient && <button type="button" onClick={()=>run(confirmTarget.id,true,true)}>Prepare Private Link</button>}
        <button type="button" onClick={()=>run(confirmTarget.id,true)}>Send Invitation</button>
      </div>
    </div>}
    {notice&&<p role="status">{notice}</p>}
  </fieldset>;
}
