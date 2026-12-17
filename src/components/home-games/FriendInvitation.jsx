import {useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {getAccessToken,getAuthUserId} from '../../lib/authUtils';

export default function FriendInvitation({invite}){
  const [list,show]=useState(null);
  const [notice,tell]=useState('');
  const [busy,wait]=useState(false);
  const [used,finish]=useState(false);
  const locked=useRef(false);
  async function run(id){
    if(locked.current||used||document.hidden||!navigator.onLine)return;
    const person=id&&list?.find(f=>f.id===id);
    if(id&&(!person||!window.confirm('Send This Single-Use Invitation To '+(person.display_name||person.username)+' In Messenger?')))return;
    locked.current=true;wait(true);tell('');
    try{
      const token=getAccessToken();
      if(!token)throw new Error();
      const headers={Authorization:'Bearer '+token};
      if(!person){
        const response=await fetch('/api/friends?action=list',{headers,cache:'no-store'});
        const result=await response.json();
        if(!response.ok||!result.success||!Array.isArray(result.data?.friends))throw new Error();
        show(result.data.friends);
        return;
      }
      const sender=getAuthUserId();
      if(!sender||token!==getAccessToken())throw new Error();
      const {data,error}=await supabase.rpc('fn_get_or_create_conversation',{p_user_id:sender,p_other_user_id:id});
      if(error||!data?.success||!data.conversation_id||document.hidden||token!==getAccessToken())throw new Error();
      finish(true);
      const response=await fetch('/api/messenger/send-message',{method:'POST',headers:{...headers,'Content-Type':'application/json'},
        body:JSON.stringify({conversationId:data.conversation_id,message_type:'text',content:'Join My Home Game · Single-Use Invitation\n'+invite})});
      if(!response.ok||!(await response.json()).success)throw new Error();
      tell('Invitation Sent In Messenger');
    }catch{tell('Invitation Unconfirmed. Check Messenger Before Trying Again.');}
    finally{locked.current=false;wait(false);}
  }
  return <fieldset disabled={busy||used}>
    <button type="button" onClick={()=>run()}>Invite A Smarter.Poker Friend</button>
    {list?.length===0&&<p>No Friends Found</p>}
    {!!list?.length&&<form onSubmit={e=>{e.preventDefault();run(e.currentTarget.elements.friend.value);}}>
      <label>Friend<select name="friend" required defaultValue=""><option value="" disabled>Choose A Friend</option>
        {list.map(f=><option key={f.id} value={f.id}>{f.display_name||f.username} {f.username&&'@'+f.username}</option>)}
      </select></label>
      <button>Review Invitation</button>
    </form>}
    {notice&&<p role="status">{notice}</p>}
  </fieldset>;
}
