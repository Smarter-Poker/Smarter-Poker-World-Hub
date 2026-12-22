import { useEffect, useRef, useState } from 'react';
import { isClubAdmission, joinDay, priorityKeys } from '../../lib/notificationFeedGroups.mjs';

import { defaults as empty, filters, inboxFilters, uuid, validSettings } from '../../lib/notifications/center.mjs';
import { changeNotificationCenter, persistMarkAllNotificationsRead } from '../../lib/notificationReads.mjs';
import { getAuthUser, getAccessToken } from '../../lib/authUtils';

const control = {
    background:'#fff', color:'#173455', fontSize:14, borderRadius:8, border:'1px solid #aebdd1',
    padding:'6px 10px', minHeight:40, minWidth:0, maxWidth:'100%', fontWeight:600, cursor:'pointer', overflowWrap:'anywhere',
};
const row = {display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'};
const selected = {...control, background:'#124ea0', color:'#fff'};
function readPrefs(key,accountId) {
    try {
        const data = JSON.parse(localStorage.getItem(key));
        const layout = JSON.parse(localStorage.getItem('sp:notification-layout:'+accountId));
        if (!data && !layout) return empty;
        const legacy = {...empty,...data,compact:layout?.compact===true,grouped:layout?.grouped===true};
        return validSettings(legacy) ? legacy : empty;
    } catch { return empty; }
}

// Persist choices, never profile data or permission snapshots. A missing
// server revision permits a one-time import of this user's older local choices.
export function useJoinPreferences(accountId) {
    const key = 'sp:join-center:v1:' + accountId;
    const revisionKey = 'sp:center-revision:'+accountId;
    const [prefs,setPrefs] = useState(empty);
    const [notice,setNotice] = useState('');
    const [clock,setClock] = useState(Date.now);
    const [undo,setUndo] = useState(0);
    const [expires,setExpires] = useState(0);
    useEffect(()=>{
        if (!undo || !expires) return;
        const timer=setTimeout(()=>setUndo(0),Math.max(0,expires-Date.now()));
        return ()=>clearTimeout(timer);
    },[expires,undo]);
    const [busy,setBusy] = useState(false);
    const [ready,setReady] = useState(false);
    const offset = useRef(0);
    const revision = useRef(null);
    const pending = useRef(false);
    const generation = useRef(0);
    const accept = receipt => {
        if (receipt.settings!==null && !validSettings(receipt.settings)) throw new Error('Invalid Saved Settings');
        revision.current=receipt.revision;
        setReady(true);
        setUndo(receipt.undo);
        setExpires(receipt.undoRemainingMs>0 ? Date.now()+receipt.undoRemainingMs : 0);
        setPrefs(receipt.settings || readPrefs(key,accountId));
    };
    const reload = async () => {
        if (!accountId || pending.current || getAuthUser()?.id!==accountId) return;
        const id=++generation.current;
        try {
            const token=await getAccessToken();
            if (id!==generation.current || getAuthUser()?.id!==accountId) return;
            const receipt=await changeNotificationCenter(token);
            if (id!==generation.current || getAuthUser()?.id!==accountId) return;
            accept(receipt);
            setNotice('');
            const legacy=readPrefs(key,accountId);
            if (!receipt.settings && legacy!==empty) await mutate('save',legacy);
        } catch {
            if (id!==generation.current) return;
            revision.current=null;
            setReady(false);
            setNotice('Saved Filters Unavailable. Reconnect Or Retry.');
        }
    };
    useEffect(() => {
        const sync = e => {
            if (document.visibilityState==='hidden' || (e.type==='storage' && e.key!==revisionKey) ||
                (e.type==='sp:join-prefs' && e.detail!==key)) return;
            void reload();
        };
        void reload();
        window.addEventListener('storage',sync);
        window.addEventListener('online',sync);
        window.addEventListener('sp:join-prefs',sync);
        document.addEventListener('visibilitychange',sync);
        return () => {
            generation.current++;
            window.removeEventListener('storage',sync);
            window.removeEventListener('online',sync);
            window.removeEventListener('sp:join-prefs',sync);
            document.removeEventListener('visibilitychange',sync);
        };
    },[key]);
    // Single UI wake-up at the next calendar/snooze boundary. No push or
    // mutation is created by an expired reminder.
    useEffect(() => {
        const wake = () => setClock(Date.now() + offset.current);
        const next = Math.min(joinDay(clock).end, ...Object.values(prefs.snooze).filter(at=>at>clock));
        const timer = setTimeout(wake, Math.max(1,next-Date.now()-offset.current));
        document.addEventListener('visibilitychange',wake);
        return () => { clearTimeout(timer); document.removeEventListener('visibilitychange',wake); };
    },[clock,prefs.snooze]);
    const syncTime = server => {
        if (!Number.isFinite(server)) return;
        offset.current = server - Date.now();
        setClock(server);
    };
    const mutate = async (command,settings,message) => {
        if (pending.current || revision.current===null || getAuthUser()?.id!==accountId) {
            setNotice('Wait For Settings To Sync Before Trying Again.');
            return null;
        }
        const id=++generation.current;
        pending.current=true;
        setBusy(true);
        try {
            const token=await getAccessToken();
            if (id!==generation.current || getAuthUser()?.id!==accountId) return null;
            const receipt=command==='mark' ?
                await persistMarkAllNotificationsRead(token,fetch,revision.current) :
                await changeNotificationCenter(token,{command,settings,revision:revision.current});
            if (id!==generation.current || getAuthUser()?.id!==accountId) return null;
            accept(receipt);
            if (receipt.conflict) {
                setNotice('This Inbox Changed Or Undo Expired. Review The Latest Version.');
                return null;
            }
            try {
                localStorage.setItem(revisionKey,String(receipt.revision));
                if (receipt.settings) localStorage.removeItem(key);
            } catch { /* Restored from the account when this browser blocks storage. */ }
            window.dispatchEvent(new CustomEvent('sp:join-prefs',{detail:key}));
            setNotice(message || '');
            return receipt;
        } catch {
            if (id===generation.current) {
                setReady(false);
                revision.current=null;
                setNotice('Could Not Confirm Changes. Reload Settings Before Trying Again.');
            }
            return null;
        } finally {
            pending.current=false;
            if (id===generation.current) setBusy(false);
        }
    };
    const save = (patch,message='Saved Across Devices') => {
        const next = {...prefs,...patch};
        if (!validSettings(next)) {
            setNotice('Choose A Unique Folder Name. Save Up To 12 Folders And 30 Choices Per List.');
            return;
        }
        void mutate('save',next,message);
    };
    const toggle = (field,value) => save({[field]:prefs[field].includes(value)
        ? prefs[field].filter(k=>k!==value) : [...prefs[field],value]});
    const snooze = (id,hours) => {
        const next = {...prefs.snooze};
        if (hours) next[id] = Date.now() + offset.current + hours*3600000;
        else delete next[id];
        save({snooze:next},hours ? 'Follow-Up Snoozed' : 'Reminder Removed');
    };
    const forget = ids => {
        const latest = prefs;
        const pins = latest.pins.filter(id=>!ids.includes(id));
        const snooze = {...latest.snooze};
        for (const id of ids) delete snooze[id];
        if (pins.length !== latest.pins.length || Object.keys(snooze).length !== Object.keys(latest.snooze).length) {
            save({...latest,pins,snooze},'Pins And Reminders Cleared For Dismissed Joins');
        }
    };
    return { prefs, clock, now:()=>Date.now()+offset.current, syncTime, notice, save, reload, busy, ready, undo, mutate, toggle, snooze, forget };
}

export function JoinTools({ item, center }) {
    const {prefs,clock,toggle,snooze} = center;
    const pinned = prefs.pins.includes(item.id);
    const due = prefs.snooze[item.id];
    const priorities = priorityKeys(item);
    return (
        <details style={{marginTop:6,fontSize:14,color:'#173455'}} onClick={e=>e.stopPropagation()}>
            <summary style={{cursor:'pointer',padding:'8px 0',fontWeight:600}}>
                {pinned ? 'Pinned' : 'Follow-Up'}
                {priorities.some(p=>prefs.priority.includes(p.key)) && ' · Priority'}
                {due && (due<=clock ? ' · Due Now' : ' · Snoozed Until ' + new Date(due).toLocaleString())}
            </summary>
            <div style={row}>
                <button type="button" style={pinned?selected:control} aria-pressed={pinned}
                    onClick={()=>toggle('pins',item.id)}>{pinned?'Unpin':'Pin'}</button>
                <select aria-label="Snooze Follow-Up" value="" style={control} onChange={e=>snooze(item.id,Number(e.target.value))}>
                    <option value="" disabled>Snooze</option>
                    <option value="1">One Hour</option>
                    <option value="24">24 Hours</option>
                    <option value="168">One Week</option>
                </select>
                {due && <button type="button" style={control} onClick={()=>snooze(item.id,0)}>Clear Reminder</button>}
            </div>
            <p style={{margin:'8px 0'}}>Priority Across Devices</p>
            {priorities.map(({key,label})=><label key={key} style={{display:'block',padding:'8px 0',cursor:'pointer'}}>
                <input type="checkbox" checked={prefs.priority.includes(key)} onChange={()=>toggle('priority',key)} /> {label}
            </label>)}
        </details>
    );
}

export default function JoinHistoryControls({ filter, query, compact, grouped, update, toggle, count, more, pending,
    center, clubId, rows, members, selectMode, select, selection, apply, disabled }) {
    const [folder,setFolder] = useState('');
    const inbox=Object.hasOwn(inboxFilters,filter);
    const [text, setText] = useState(query);
    useEffect(()=>setText(query),[query]);
    const {prefs,save,notice,clock} = center;
    const saved = prefs.saved;
    const due = Object.values(prefs.snooze).filter(d=>d<=clock).length;
    const clubs = new Map();
    for (const n of rows) {
        if (!isClubAdmission(n)) continue;
        const id=n.joinNotice?.clubId || n.data?.club_id;
        if (uuid(id)) clubs.set(id,n.joinNotice?.clubName || n.data?.club_name || id);
    }
    if (clubId && !clubs.has(clubId)) clubs.set(clubId,'Selected Club');
    const layout = (label, name, pressed) => (
        <button type="button" aria-pressed={pressed} onClick={() => toggle(name)} style={pressed?selected:control}>{label}</button>
    );
    return (
        <div role="group" aria-label="Notification Filters" style={{ maxWidth:680,margin:'0 auto',padding:'10px 12px',background:'#fff',boxSizing:'border-box' }}>
            <div style={row}>
                <select aria-label="Show Notifications" style={{...control,flex:'1 1 148px'}}
                    value={filter} onChange={e => {
                        const next = e.target.value;
                        if (next === 'all') setText('');
                        update(next, next === 'all' ? '' : query, Object.hasOwn(inboxFilters,next) ? '' : clubId);
                    }}>
                    {Object.entries(filters).map(([key,label])=><option key={key} value={key}>{label}</option>)}
                </select>
                {layout('By Club', 'grouped', grouped)}
                {layout('Compact', 'compact', compact)}
            </div>
            {(saved || due>0) && <div style={{...row,marginTop:8}}>
                {saved && <button type="button" style={control} onClick={()=>update(saved.filter,saved.query,saved.clubId)}>
                    Saved · {filters[saved.filter]} {saved.query}
                </button>}
                {saved && <button type="button" style={control} onClick={()=>save({saved:null},'Saved Filter Removed')}>Forget</button>}
                {due>0 && <button type="button" style={selected} onClick={()=>update('due','','')}>Follow-Up Due</button>}
            </div>}
            <form role="search" aria-label={inbox?'Search Notifications':'Join History'} style={{ ...row, marginTop:8 }}
                        onSubmit={e => { e.preventDefault(); update(filter, text.trim(),clubId); }}>
                        <input type="search" maxLength={80} pattern="[^*]*" title="Search Without An Asterisk"
                            style={{ ...control, flex:'1 1 136px', fontSize:16, fontWeight:400, cursor:'text' }}
                            placeholder={inbox?'Search Title Or Message':'Player Or Club At Join'} aria-label={inbox?'Search Title Or Message':'Player Or Club At Join'} value={text}
                            onChange={e => setText(e.target.value)} autoComplete="off" spellCheck={false} onKeyDown={(e) => { if (e.key === 'Escape' && (text)) { e.preventDefault(); e.stopPropagation(); setText(''); } }} />
                        <button style={control} type="submit">Search</button>
                        {query && <button style={control} type="button" onClick={() => { setText(''); update(filter, '',clubId); }}>Clear</button>}
                    </form>
            <details style={{fontSize:14,color:'#173455',paddingTop:6}}>
                <summary style={{cursor:'pointer',padding:'8px 0',fontWeight:600}}>Folders And Display ({prefs.folders.length})</summary>
                {prefs.folders.map(({name,view})=><div key={name} style={{...row,marginBottom:6}}>
                    <button type="button" style={{...control,flex:1}} onClick={()=>update(view.filter,view.query,view.clubId)}>{name}</button>
                    <button type="button" style={control} aria-label={'Remove Folder '+name} onClick={()=>save({folders:prefs.folders.filter(f=>f.name!==name)})}>Remove</button>
                </div>)}
                <form style={row} onSubmit={e=>{
                    e.preventDefault();
                    if (!folder.trim() || text.trim()!==query) return;
                    save({folders:[...prefs.folders,{name:folder.trim(),view:{filter,query,clubId}}]});
                }}>
                    <input style={{...control,flex:'1 1 128px',fontSize:16,cursor:'text'}} required aria-label="Folder Name" maxLength={32}
                        placeholder="Folder Name" value={folder} onChange={e=>setFolder(e.target.value)} />
                    <button type="submit" style={control} disabled={center.busy || !center.ready || text.trim()!==query}>Save View</button>
                </form>
                <div style={{...row,marginTop:8}}>
                    <select aria-label="Keep Read Notifications In Inbox" style={control} value={prefs.historyDays} onChange={e=>save({historyDays:Number(e.target.value)})}>
                        <option value="0">Keep All History</option>
                        {[7,30,90].map(days=><option key={days} value={days}>Keep {days} Days</option>)}
                    </select>
                    <button type="button" disabled={center.busy || !center.ready} style={prefs.previews?selected:control}
                        aria-pressed={prefs.previews} onClick={()=>save({previews:!prefs.previews})}>Message Previews</button>
                </div>
                <p>Older Read Items Stay Available In Earlier History. Unread Items Stay In Your Inbox.</p>
                <p>Swipe Right To Mark Read. Swipe Left To Dismiss A Join Or See More Options. Use Arrow Keys To Move Between Notifications.</p>
            </details>
            {inbox && (query || filter!=='all') && <div role="status" style={{color:'#46566d',fontSize:13}}>
                {pending?'Loading Notifications...':count+' Matching Notifications'+(more?' · More Available':'')}
            </div>}
            {!inbox && (
                <>
                    <div style={{...row,marginTop:8}}>
                        {clubs.size>0 && <select aria-label="Filter By Club" style={{...control,flex:'1 1 110px'}}
                            value={clubId} onChange={e=>update(filter,query,e.target.value)}>
                            <option value="">All Clubs</option>
                            {Array.from(clubs,([id,name])=><option key={id} value={id}>{name}</option>)}
                        </select>}
                        <button type="button" style={control} disabled={text.trim()!==query}
                            onClick={()=>save({saved:{filter,query,clubId}})}>Save Filter</button>
                        {filter!=='dismissed' && <button type="button" aria-pressed={selectMode} style={selectMode?selected:control}
                            disabled={disabled} onClick={select}>{selectMode?'Cancel':'Select'}</button>}
                    </div>
                    <div role="status" style={{color:'#46566d',fontSize:13,paddingTop:8,overflowWrap:'anywhere'}}>
                        {pending ? 'Loading Join History...' : members+(members===1?' Player · ':' Players · ')+count+(count===1?' Matching Join':' Matching Joins')+(query?' For “'+query+'”':'')}
                        {!pending && more && ' · Load More To Check Older Joins'}
                    </div>
                    {['pinned','priority','due','snoozed'].includes(filter) && <button type="button" style={{...control,display:'block',marginTop:8}}
                            onClick={()=>{
                                if (!window.confirm('Clear All Saved Choices For This Filter Across Devices?')) return;
                                if (filter==='pinned') save({pins:[]});
                                else if (filter==='priority') save({priority:[]});
                                else save({snooze:Object.fromEntries(Object.entries(prefs.snooze).filter(([,at])=>filter==='due'?at>clock:at<=clock))});
                            }}>Clear {filters[filter]}</button>}
                    {selectMode && <div style={{...row,marginTop:8,color:'#173455'}}>
                        <span role="status">{selection} Of 30 Selected</span>
                        <button type="button" disabled={disabled || !selection} style={control} onClick={()=>apply('read')}>Mark Read</button>
                        <button type="button" disabled={disabled || !selection} style={control} onClick={()=>apply('dismiss')}>Dismiss</button>
                    </div>}
                </>
            )}
            {center.busy && <div role="status" style={{color:'#173455'}}>Saving...</div>}
            {!center.ready && !notice && <div role="status" style={{color:'#173455'}}>Loading Saved Settings...</div>}
            {!center.ready && notice && <button type="button" style={control} onClick={center.reload}>Reload Settings</button>}
            {notice && <div role="status" style={{color:'#173455',fontSize:13,paddingTop:6}}>{notice}</div>}
        </div>
    );
}
