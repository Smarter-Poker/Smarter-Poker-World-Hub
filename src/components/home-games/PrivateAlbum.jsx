import {locationProblem,memberText} from '../../lib/home-games/memberPrivacy.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getAccessToken } from '../../lib/authUtils';
import { supabase } from '../../lib/supabase';
import { MAY_HAVE_CHANGED, isNoAnswer } from '../../lib/home-games/keepLastRead.mjs';

async function request(group,action,fields={}) {
  const token=getAccessToken();
  if (!token) throw Object.assign(new Error('Sign In First'),{status:navigator.onLine?401:undefined});
  const reply=await fetch('/api/home-games/album',{
    method:'POST',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({group,action,...fields})
  });
  const data=await reply.json().catch(()=>null);
  if (!reply.ok || !data?.ok) throw Object.assign(new Error(data?.error || 'Album Unavailable'),{status:reply.ok?502:reply.status});
  return data;
}
async function readPhoto(file) {
  if (!file?.size || file.size>2*1024*1024) throw new Error('Choose A Photo Under 2 MB');
  let source = file;
  if (typeof file.arrayBuffer === 'function' && (!file.type || /jpe?g/i.test(file.type))) {
    try {
      const { stripJpegExifGps } = await import('../../lib/home-games/phase6Polish.mjs');
      const cleaned = stripJpegExifGps(new Uint8Array(await file.arrayBuffer()));
      source = new Blob([cleaned], { type: file.type || 'image/jpeg' });
    } catch { /* fall back to original file if ArrayBuffer unavailable */ }
  }
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(new Error('Could Not Read Photo'));
    reader.onload=()=>resolve(reader.result);
    reader.readAsDataURL(source);
  });
}

export default function PrivateAlbum({groupId,people=false}) {
  const [data,set]=useState(null);
  const [photo,show]=useState(null);
  const [filter,choose]=useState('');
  const [notice,tell]=useState('');
  const [pending,wait]=useState(false);
  const [live,connected]=useState(false);
  const [confirmRemoveId,setConfirmRemoveId]=useState('');
  const gen=useRef(0);
  const reading=useRef(0);
  const writing=useRef(false);
  // The list and the form in it stay on a dead connection, so a photo's album,
  // description and file are not lost. An open photo still closes.
  const verified=useRef(false);
  const [stale,mark]=useState(false);

  const reload=useCallback(async()=>{
    if (typeof document !== 'undefined' && document.hidden) return;
    const id=++gen.current;
    reading.current++;
    if (!navigator.onLine) {show(null);mark(verified.current);return;}
    try {
      const result=await request(groupId,'list');
      if (id===gen.current) {
        if (!Array.isArray(result.photos)) throw Object.assign(Error(),{status:502});
        result.photos=result.photos.map(p=>({...p,album:memberText(p.album),caption:memberText(p.caption)}));
        verified.current=true;
        set(result);mark(false);
        show(old=>old && Array.isArray(result?.photos) && result.photos.some(row=>row.id===old.id)?old:null);
        tell(old=>old==='Opening Photo...' || old.startsWith('Album Access')?'':old);
        choose(old=>result.photos.some(row=>row.album===old)?old:'');
      }
    } catch (failure) {
      if (id!==gen.current) return;
      show(null);
      if (verified.current && isNoAnswer(failure)) mark(true);
      else {verified.current=false;mark(false);set(null);tell('Album Access Unavailable. Check Membership And Connection.');}
    }
  },[groupId]);
  useEffect(()=>{
    let active=true;
    let everSubscribed=false;
    let sawDisconnect=false;
    verified.current=false;set(null);mark(false);
    reload();
    const channel=supabase.channel('hg-album-'+groupId)
      .on('broadcast',{event:'changed'},reload)
      .subscribe(status=>{
        if (!active) return;
        connected(status==='SUBSCRIBED');
        if (status==='SUBSCRIBED') {
          if (!everSubscribed && !sawDisconnect) {
            everSubscribed=true;
            return;
          }
          everSubscribed=true;
          sawDisconnect=false;
          reload();
        } else {
          if (status==='CHANNEL_ERROR' || status==='TIMED_OUT' || status==='CLOSED') {
            sawDisconnect=true;
          }
          reading.current++;show(null);
        }
      });
    const onVisibility=()=>{
      if (!document.hidden) {reload();return;}
      gen.current++;reading.current++;show(null);setConfirmRemoveId('');
    };
    window.addEventListener('offline',reload);
    window.addEventListener('online',reload);
    document.addEventListener('visibilitychange',onVisibility);
    return ()=>{
      active=false;gen.current++;reading.current++;
      window.removeEventListener('offline',reload);
      window.removeEventListener('online',reload);
      document.removeEventListener('visibilitychange',onVisibility);
      supabase.removeChannel(channel);
    };
  },[groupId,reload]);
  useEffect(()=>{
    if (!stale) return;
    const id=setInterval(()=>{if (navigator.onLine && !document.hidden && !writing.current) reload();},10000);
    return ()=>clearInterval(id);
  },[stale,reload]);
  async function view(id) {
    if (document.hidden || stale || !navigator.onLine) return;
    const seq=++reading.current;
    show(null);tell('Opening Photo...');
    try {
      const result=await request(groupId,'read',{id});
      if(seq===reading.current && !document.hidden && navigator.onLine && typeof result.jpeg==='string' && result.jpeg) {show({id,src:'data:image/jpeg;base64,'+result.jpeg});tell('');}
    } catch {if(seq===reading.current) {tell('Photo Unavailable.');await reload();}}
  }
  async function write(action,fields,form) {
    if (writing.current || !data || document.hidden) return;
    if (stale || !navigator.onLine) {tell('Refresh The Album Before Saving Changes.');return;}
    const issue=locationProblem(fields.album,fields.caption);
    if (issue) {tell(issue);return;}
    const token=getAccessToken();
    writing.current=true;wait(true);tell('');
    try {
      if (form) fields.image=await readPhoto(form.elements.image.files[0]);
      if (!token || token!==getAccessToken() || document.hidden || !navigator.onLine) throw Error();
      await request(groupId,action,fields);
      form?.reset();
      if (action==='upload') choose(fields.album.trim());
      tell(action==='remove'?'Photo Removed':'Saved');
    } catch (error) {
      tell(error.message==='Choose A Photo Under 2 MB'?error.message:'Change Unconfirmed. Check The Album, Photo Size And Membership Before Trying Again.');
    } finally {
      await reload();
      writing.current=false;wait(false);
    }
  }
  return <section aria-label={people?'Member Anniversaries':'Member Photo Albums'}>
    <header><h3>{people?'Member Anniversaries':'Members Only · Photo Albums'}</h3>
      <button type="button" disabled={pending} onClick={()=>{tell('');reload();}}>Refresh {people?'Anniversaries':'Albums'}</button>
    </header>
    {!live && <p role="status">Connecting To Live Updates. Reopen The Album If Photos Are Unavailable.</p>}
    {notice && <p role="status">{notice}</p>}
    {stale && <p role="status">{MAY_HAVE_CHANGED}</p>}
    {!data && !notice && <p role="status">Checking Access...</p>}
    {data && <fieldset disabled={pending}>
      {people ? <>
        <label><input type="checkbox" checked={data.share} onChange={e=>write('anniversary',{enabled:e.target.checked})}/>
          Show My Joining Month And Day To Approved Members</label>
        {!data.anniversaries.length && <p>No Shared Anniversaries Yet</p>}
        {data.anniversaries.map((a,i)=><p key={i}>{a.name} · {a.date}</p>)}
      </> : <>
        <details>
          <summary>Add A Private Photo</summary>
          <form onSubmit={e=>{
            e.preventDefault();
            const form=e.currentTarget;
            write('upload',{album:form.elements.album.value,caption:form.elements.caption.value,
              id:crypto.randomUUID(),consent:form.elements.consent.checked},form);
          }}>
            <p>Only Approved Members Can Open These Photos. People Can Save Copies. Avoid Addresses, Hole Cards And Sensitive Information.</p>
            <label>Album Name<input required name="album" maxLength={60} defaultValue={filter || 'Game Night'}/></label>
            <label>Photo Description<input required name="caption" maxLength={180}/></label>
            <label>Photo · JPEG, PNG Or WebP Up To 2 MB<input required name="image" type="file" accept="image/png,image/jpeg,image/webp"/></label>
            <label><input required name="consent" type="checkbox"/>I Have Permission From Everyone Shown To Share This Photo Here.</label>
            <button type="submit">Share With Members</button>
          </form>
        </details>
        {!!data.photos.length && <label>Browse Albums<select value={filter} onChange={e=>{reading.current++;show(null);choose(e.target.value);}}>
          <option value="">All Albums</option>
          {Array.from(new Set(data.photos.map(p=>p.album))).map(a=><option value={a} key={a}>{a}</option>)}
        </select></label>}
        <p>{data.photos.length} Of 120 Photos · Remove Old Photos To Make Room</p>
        {data.photos.filter(p=>!filter || p.album===filter).map(p=><article key={p.id}>
          <h3>{p.album}</h3><p>{p.caption}</p><p>{p.author} · {new Date(p.created).toLocaleDateString()}</p>
          {photo?.id===p.id && <img src={photo.src} alt={p.caption}/>}
          <nav>
            <button type="button" disabled={!live} onClick={()=>photo?.id===p.id?show(null):view(p.id)}>{photo?.id===p.id?'Close Photo':'View Photo'}</button>
            {p.remove && <button type="button" onClick={()=>setConfirmRemoveId(p.id)}>Remove Photo</button>}
          </nav>
          {confirmRemoveId===p.id && <div role="dialog" aria-modal="true" aria-label="Confirm Photo Removal" style={{padding:12,borderRadius:10,border:'1px solid #445E77',background:'#0A1829',marginTop:8}}>
            <p>Remove This Photo From The Album?</p>
            <div style={{display:'flex',gap:8,marginTop:8}}>
              <button type="button" onClick={()=>setConfirmRemoveId('')}>Cancel</button>
              <button type="button" onClick={()=>{setConfirmRemoveId('');write('remove',{id:p.id});}}>Confirm Removal</button>
            </div>
          </div>}
        </article>)}
      </>}
    </fieldset>}
  </section>;
}
