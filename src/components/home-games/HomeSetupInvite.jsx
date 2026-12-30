import { useEffect,useState } from 'react';
import { enablePush } from '../../lib/push-client';
import { DeviceTest } from './HomeAlertPreferences';
import { homeGameUrl } from '../../lib/home-games/urls';
import { buildShortTableTentUrl, buildWebcalUrl, parseExistingInviteText } from '../../lib/home-games/phase6Polish.mjs';

export default function HomeSetupInvite({group}) {
  const [image,setImage]=useState('');
  const [notice,setNotice]=useState('');
  const [device,setDevice]=useState('');
  const [busy,setBusy]=useState(false);
  const [pasteRaw,setPasteRaw]=useState('');
  const [parsedInvite,setParsedInvite]=useState(null);
  const slug=group.social_page?.slug || group.slug || '';
  const shortUrl=buildShortTableTentUrl(slug);
  const webcalUrl=buildWebcalUrl(slug);
  const path=homeGameUrl({id:group.id,slug:group.social_page?.slug,club_code:group.club_code});
  const url='https://smarter.poker'+(group.club_code?'/home-game/'+encodeURIComponent(group.club_code):path);
  useEffect(()=>{
    let live=true;
    import('qrcode').then(qr=>qr.toDataURL(url,{width:192,margin:3,errorCorrectionLevel:'M'}))
      .then(data=>{if (live) setImage(data);}).catch(()=>{if(live)setImage('failed');});
    return ()=>{live=false;};
  },[url]);
  async function enroll() {
    if (busy) return;
    setBusy(true);
    try {
      const result=await enablePush();
      setDevice(result.ok?'Device Push Enabled.':result.error || 'Check Device Permission And Try Again.');
    } catch {setDevice('Device Enrollment Unconfirmed. Check Your Connection.');}
    finally {setBusy(false);}
  }
  async function copy() {
    try {await navigator.clipboard.writeText(url);setNotice('Share Link Copied.');}
    catch {setNotice('Select And Copy The Link Above.');}
  }
  return <section className="cmd-panel p-4 space-y-3">
    <h3 className="font-semibold">Invite Players</h3>
    <p>{group.is_private?'The Share Link Does Not Grant Private Access. Use Invitations For Selected Players.':'Share This Link To Let Players Find Your Game.'}</p>
    <label>Share Link<input className="cmd-input w-full" readOnly value={url} onFocus={e=>e.target.select()}/></label>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="cmd-btn cmd-btn-secondary" onClick={copy}>Copy Share Link</button>
      {shortUrl && <button type="button" className="cmd-btn cmd-btn-secondary" onClick={async()=>{try{await navigator.clipboard.writeText(shortUrl);setNotice('Short Table-Tent Link Copied.');}catch{setNotice('Select And Copy The Link Above.');}}}>Copy Short Link</button>}
      <a className="cmd-btn cmd-btn-primary" href={'/hub/commander/home-games/'+group.id+'/manage?tab=events&action=schedule'}>Schedule First Night</a>
      <a className="cmd-btn cmd-btn-secondary" href={'/hub/commander/home-games/'+group.id+'/manage?tab=settings#invite-players'}>Invite Smarter.Poker Friends</a>
      {webcalUrl && <a className="cmd-btn cmd-btn-secondary" href={webcalUrl}>Subscribe To Calendar</a>}
      <a className="cmd-btn cmd-btn-secondary" href={path}>Open Game Page</a>
    </div>
    <details>
      <summary>Check An Existing Invite</summary>
      <div className="mt-2 space-y-2">
        <textarea rows={2} aria-label="Existing Invite" autoComplete="off" spellCheck={false} className="cmd-input w-full" value={pasteRaw} onChange={(e)=>{setPasteRaw(e.target.value);setParsedInvite(null);}} placeholder="Paste Your Existing Meetup, Facebook Or Text Invite Here"/>
        <button type="button" className="cmd-btn cmd-btn-secondary" onClick={()=>setParsedInvite(parseExistingInviteText(pasteRaw))}>Parse Invite Details</button>
        {parsedInvite && <p role="status" aria-live="polite">{parsedInvite.problem || parsedInvite.safeNotes || 'No Game Details Detected.'} Your Group Has Not Changed.</p>}
      </div>
    </details>
    {notice && <p role="status">{notice}</p>}
    <details>
      <summary>Show QR Code</summary>
      {image==='failed'?<p>QR Code Unavailable. Use The Share Link Above.</p>:image &&
        <img className="mt-2 mx-auto" alt="QR Code For Your Game Share Link" src={image} width="192" height="192"/>}
    </details>
    <h3 className="font-semibold">Check Notifications</h3>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="cmd-btn cmd-btn-secondary" disabled={busy} onClick={enroll}>Enable Device Push</button>
      <DeviceTest label="Send Me A Test Notification"/>
    </div>
    {device && <p role="status">{device}</p>}
  </section>;
}
