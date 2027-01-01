import { useEffect, useRef, useState } from 'react';
import { campaignCaption, campaignDiscord, campaignEmail, sizes, verifyCampaign } from '../../lib/home-games/promotion.mjs';
import styles from './PromotionKit.module.css';

const copies = {
  copy: { label: 'Caption', text: campaignCaption },
  email: { label: 'Email Announcement', text: campaignEmail },
  discord: { label: 'Discord Post', text: campaignDiscord },
};

function Preview({art}) {
  const [src,setSrc] = useState('');
  useEffect(() => {
    const link = URL.createObjectURL(art.blob);
    setSrc(link);
    return () => URL.revokeObjectURL(link);
  },[art]);
  return src ? <img src={src} className={styles.preview} alt={art.type+' · '+art.profile.name}/> : null;
}

function saveFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url),30000);
  }
}

export default function PromotionKit({url, groupId}) {
  const [type,setType] = useState('Story');
  const [theme,setTheme] = useState('Cobalt');
  const [art,setArt] = useState(null);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const pending = useRef(null);

  useEffect(() => () => pending.current?.abort(),[]);
  function clear() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setArt(null);
    setNotice('');
  }

  async function run(action) {
    if (pending.current) return;
    const current = new AbortController();
    pending.current = current;
    setNotice('');
    setBusy(true);
    if (action === 'preview') setArt(null);
    let stage = 'verify';
    const timeout = window.setTimeout(() => {
      if (pending.current !== current) return;
      current.abort();
      pending.current = null;
      setBusy(false);
      setArt(null);
      setNotice('Request Timed Out. Try Again.');
    },15000);
    try {
      const profile = await verifyCampaign(groupId,url,current.signal);
      if (current.signal.aborted) throw Error('Cancelled');
      if (!profile || (action !== 'preview' && JSON.stringify(art?.profile) !== JSON.stringify(profile))) {
        setArt(null);
        setNotice(profile ? 'The Listing Changed. Create A New Preview.' : 'Public Listing Unavailable. Check Visibility And Public Text.');
        return;
      }
      stage = action;
      if (action === 'preview') {
        const {promotionArt} = await import('../../lib/home-games/promotionArt.mjs');
        const blob = await promotionArt(profile,type,theme);
        if (current.signal.aborted) throw Error('Cancelled');
        setArt({blob,type,profile});
        return;
      }
      const filename = 'home-game-'+type.toLowerCase()+'.png';
      if (action === 'save') {
        saveFile(art.blob,filename);
        setNotice('Download Requested. Check Your Downloads.');
      } else if (copies[action]) {
        await navigator.clipboard.writeText(copies[action].text(profile));
        if (!current.signal.aborted) setNotice(copies[action].label+' Copied');
      } else if (action === 'share') {
        window.clearTimeout(timeout);
        const files = [new File([art.blob],filename,{type:'image/png'})];
        if (!navigator.canShare?.({files})) throw Error('Sharing Unavailable');
        await navigator.share({files,title:profile.name});
      }
    } catch (error) {
      if (pending.current !== current) return;
      if (stage === 'verify') setArt(null);
      if (stage === 'share') setNotice(error?.name === 'AbortError' ? 'Sharing Cancelled' : 'Use Download PNG To Share This Image.');
      else if (copies[stage]) setNotice('Select The '+copies[stage].label+' Below To Copy It.');
      else if (stage === 'save') setNotice('Download Unavailable. Try Another Browser.');
      else setNotice('Could Not Prepare This Listing. Check Your Connection And Try Again.');
    } finally {
      window.clearTimeout(timeout);
      if (pending.current === current) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return <details className={styles.kit} onToggle={event=>{if (!event.currentTarget.open) clear();}}>
    <summary>Group Artwork And Sharing</summary>
    <p>Use Your Public Profile And Next Confirmed Game. Review Before Sharing.</p>
    <fieldset disabled={busy}>
      <legend>Choose A Format</legend>
      <div className={styles.formats}>{Object.entries(sizes).map(([label,[w,h]])=>
        <button key={label} type="button" aria-pressed={type===label}
          onClick={()=>{clear();setType(label);}}>{label}<small>{w} × {h}</small></button>)}</div>
      <label>Color
        <select value={theme} onChange={event=>{clear();setTheme(event.target.value);}}>
          <option>Cobalt</option><option>Ice</option>
        </select>
      </label>
      {type==='Badge' && <p>Transparent Club Artwork For Shirts And Stickers. This Badge Grants No Membership Or Entry.</p>}
      <button className={styles.primary} type="button" onClick={()=>void run('preview')}>{art ? 'Refresh Artwork' : 'Create Preview'}</button>
    </fieldset>
    {art && <>
      <Preview art={art}/>
      <div className={styles.formats}>
        <button type="button" disabled={busy} onClick={()=>void run('save')}>Download PNG</button>
        <button type="button" disabled={busy} onClick={()=>void run('share')}>Share Image</button>
      </div>
      {art.type!=='Badge' && <>
        <p className={styles.caption}>{campaignCaption(art.profile)}</p>
        <button type="button" disabled={busy} onClick={()=>void run('copy')}>Copy Caption</button>
        {['email','discord'].map(key=><details key={key}>
          <summary>{copies[key].label}</summary>
          <p className={styles.caption}>{copies[key].text(art.profile)}</p>
          <button type="button" disabled={busy} onClick={()=>void run(key)}>Copy {copies[key].label}</button>
        </details>)}
      </>}
    </>}
    <p role="status">{busy ? 'Checking Public Listing…' : notice}</p>
    {type==='Badge' && <>
      <a href="/hub/merch-store" target="_blank" rel="noopener noreferrer">Browse Smarter.Poker Merchandise</a>
      <p>Artwork Stays On Your Device Until You Share It. Custom Printing Is Separate.</p>
      <a href="/club-commander/home-game-partners" target="_blank" rel="noopener noreferrer">Create A Website Partner Badge</a>
    </>}
  </details>;
}
