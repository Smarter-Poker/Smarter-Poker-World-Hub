import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { getFreshAccessToken } from '../../lib/authUtils';

const Standings = dynamic(() => import('./CommunityBoards').then(m=>m.Leaderboard), { ssr:false });
const valid = value => typeof value === 'string' && /^[0-9A-F]{32}$/.test(value);
const field = 'cmd-input w-full min-w-0 min-h-[44px]';
const action = 'cmd-btn cmd-btn-primary min-h-[44px] w-full';
const failure = 'Membership Not Confirmed. Check The Roster And Ask For A Fresh Code.';

// No token in a link, analytics, local storage, message draft or clipboard.
// Switching the selected player discards all proof and any unfinished scan.
function Proof({groupId, membershipId, verify, player}) {
  const [result,setResult] = useState(null);
  const [code,setCode] = useState('');
  const [canScan,enableScan] = useState(false);
  const revision = useRef(0);
  const busy = result?.busy;
  useEffect(()=>{
    const reset=()=>{ revision.current++; setResult(null); setCode(''); };
    enableScan(typeof window.BarcodeDetector === 'function' && typeof window.createImageBitmap === 'function');
    window.addEventListener('offline',reset);
    document.addEventListener('visibilitychange',reset);
    return ()=>{
      revision.current++;
      window.removeEventListener('offline',reset);
      document.removeEventListener('visibilitychange',reset);
    };
  },[]);
  useEffect(()=>{
    if (!busy) return;
    const timer=setTimeout(()=>{
      revision.current++;
      setCode('');
      setResult({message:'Request Timed Out. Try Again.'});
    },15000);
    return ()=>clearTimeout(timer);
  },[busy]);
  useEffect(()=>{
    if (!result?.until) return;
    const timer = setTimeout(()=>{
      setResult({message:verify ? 'Check Membership Again.' : 'Code Expired.'});
    },Math.max(0,result.until-Date.now()));
    return ()=>clearTimeout(timer);
  },[result]);
  async function request(){
    if (busy || (verify && !valid(code))) return;
    if (navigator.onLine===false) { setResult({message:'Reconnect To Check Membership.'});return; }
    const id=++revision.current;
    const started=Date.now();
    setResult({busy:true});
    try {
      const token=await getFreshAccessToken();
      if (!token || id !== revision.current) throw Error();
      const response=await fetch('/api/home-games/membership-proof',{
        method:'POST', cache:'no-store',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify({groupId,membershipId,action:verify?'verify':'issue',...(verify?{code}:{})}),
      });
      const data=await response.json();
      if (!response.ok || data?.success !== true || !Number.isInteger(data.validMs) ||
          data.validMs<=0 || data.validMs>(verify?30000:120000) ||
          (verify ? data.membershipId !== membershipId : !valid(data.code))) throw Error();
      const until=started+data.validMs;
      if (id!==revision.current) return;
      let image;
      if (!verify) {
        try {
          const qr=await import('qrcode');
          image=await (qr.default||qr).toDataURL(data.code,{margin:4,width:224});
        } catch { /* The short-lived text code works without the image. */ }
      }
      if (until<=Date.now()) throw Error();
      if (id===revision.current) {
        setCode('');
        setResult(verify ? {until,message:'Roster Match · '+player} : {until,image,proof:data.code});
      }
    } catch {
      if (id===revision.current) setResult({message:verify?failure:'Could Not Create A Code. Refresh Membership And Retry.'});
    }
  }
  async function scan(file){
    if (!file || busy) return;
    const id=++revision.current;
    setCode('');
    setResult({busy:true});
    let bitmap;
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size>8000000) throw Error();
      bitmap=await window.createImageBitmap(file);
      if (bitmap.width*bitmap.height>20000000) throw Error();
      const reader=new window.BarcodeDetector({formats:['qr_code']});
      const values=await reader.detect(bitmap);
      if (values.length!==1 || !valid(values[0].rawValue)) throw Error();
      if (id===revision.current) { setCode(values[0].rawValue);setResult(null); }
    } catch {
      if (id===revision.current) setResult({message:'Could Not Read One Code. Enter The Code By Hand.'});
    } finally { bitmap?.close(); }
  }
  return <div className="min-w-0 space-y-2 mt-2">
    {verify && <>
      <label className="block">Member Code
        <input className={field} disabled={busy} value={code} autoComplete="off" maxLength={47} spellCheck={false}
          onChange={e=>{setResult(null);setCode(e.target.value.toUpperCase().replace(/[\s-]/g,''));}}/>
      </label>
      {canScan && <label className="block">Scan QR On This Device
        <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="block w-full min-h-[44px]"
          disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void scan(file);}}/>
      </label>}
    </>}
    <button type="button" className={action} disabled={busy || (verify && !valid(code))} onClick={request}>
      {busy?'Checking…':verify?'Verify Membership':'Show Membership Code'}
    </button>
    <div role="status" className="break-words">
      {result?.message}
      {result?.proof && <>
        {result.image && <img className="mx-auto max-w-full" alt="Temporary Membership QR Code" src={result.image} width={188} height={188}/>}
        <code className="block text-center text-white">{result.proof.match(/.{4}/g).join(' ')}</code>
        <p>Show Only To Your Host. Expires In Two Minutes. Membership Does Not Guarantee A Seat.</p>
      </>}
    </div>
    {result?.proof && <button type="button" className="cmd-btn min-h-[44px]" onClick={()=>setResult(null)}>Hide Code</button>}
  </div>;
}

export default function MembershipCheck({groupId, membershipId, members}) {
  const [selected,select]=useState('');
  const [standings,showStandings]=useState(false);
  if (!members) return <>
    <Proof groupId={groupId} membershipId={membershipId}/>
    <details onToggle={e=>showStandings(e.currentTarget.open)}>
      <summary className="min-h-[44px] cursor-pointer py-3">Season Standings</summary>
      {standings && <Standings groupId={groupId}/>}
    </details>
  </>;
  const roster=members.filter(m=>m?.status==='approved' && m.user_id && m.id && !m.is_roster_only);
  if (!roster.length) return null;
  const current=roster.find(m=>m.id===selected);
  const label=m=>(m.profiles?.display_name||'Member')+' · '+m.id.slice(-8).toUpperCase();
  return <details className="cmd-panel p-3 min-w-0" onToggle={e=>{if (!e.currentTarget.open) select('');}}>
    <summary className="min-h-[44px] cursor-pointer py-2 font-bold text-white">Check A Membership Card</summary>
    <p>Compare The Player With Their Profile. Removing A Member Invalidates Their Code. A Match Does Not Check Anyone In.</p>
    <label className="block">Approved Member
      <select className={field} onChange={e=>select(e.target.value)} value={current?.id||''}>
        <option value="">Select A Member</option>
        {roster.map(m=><option key={m.id} value={m.id}>{label(m)}</option>)}
      </select>
    </label>
    {current && <Proof key={current.id+current.user_id} verify groupId={groupId} membershipId={current.id} player={label(current)}/>}
  </details>;
}
