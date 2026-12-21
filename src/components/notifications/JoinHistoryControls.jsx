import { useEffect, useRef, useState } from 'react';
import { isClubAdmission, joinDay, priorityKeys } from '../../lib/notificationFeedGroups.mjs';

const filters = {
    all:'All Notifications', joins:'New Members', today:'Joined Today', attention:'Needs Attention',
    welcome:'Pending Welcomes', ticket:'Outstanding Tickets', unused:'Unused Tickets',
    onboarding:'Incomplete Onboarding', returning:'Returning Members', favorite:'Favorite Joins',
    pinned:'Pinned', priority:'Priority Joins', due:'Follow-Up Due', snoozed:'Snoozed', dismissed:'Dismissed Joins',
};
const control = {
    background:'#fff', color:'#173455', fontSize:14, borderRadius:8, border:'1px solid #aebdd1',
    padding:'6px 10px', minHeight:40, minWidth:0, maxWidth:'100%', fontWeight:600, cursor:'pointer', overflowWrap:'anywhere',
};
const row = {display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'};
const selected = {...control, background:'#124ea0', color:'#fff'};
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const empty = {pins:[], priority:[], snooze:{}, saved:null};

function readPrefs(key) {
    try {
        const data = JSON.parse(localStorage.getItem(key));
        if (!data) return empty;
        const {saved} = data;
        return {
            pins: data.pins.filter(uuid).slice(0,30),
            priority: data.priority.filter(k=>typeof k === 'string').slice(0,30),
            snooze: Object.fromEntries(Object.entries(data.snooze).filter(([id,due])=>uuid(id) && Number.isFinite(due)).slice(0,30)),
            saved: saved && Object.hasOwn(filters, saved.filter) && typeof saved.query === 'string' &&
                saved.query.length <= 80 && (!saved.clubId || uuid(saved.clubId)) ? saved : null,
        };
    } catch { return empty; }
}

// Persist only receipt references and the operator's explicit choices. No
// membership, staff data or permission snapshots are restored from storage.
export function useJoinPreferences(accountId) {
    const key = 'sp:join-center:v1:' + accountId;
    const [prefs,setPrefs] = useState(empty);
    const [notice,setNotice] = useState('');
    const [clock,setClock] = useState(Date.now);
    const offset = useRef(0);
    useEffect(() => {
        const sync = e => { if (!e || e.key === key || e.detail === key || e.key === null) setPrefs(readPrefs(key)); };
        sync();
        window.addEventListener('storage',sync);
        window.addEventListener('sp:join-prefs',sync);
        return () => {
            window.removeEventListener('storage',sync);
            window.removeEventListener('sp:join-prefs',sync);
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
    const save = (patch,message='Saved In This Browser') => {
        const next = {...prefs,...patch};
        if (next.pins.length>30 || next.priority.length>30 || Object.keys(next.snooze).length>30) {
            setNotice('Limit Of 30 Reached. Remove An Earlier Choice First.');
            return;
        }
        try {
            localStorage.setItem(key,JSON.stringify(next));
            window.dispatchEvent(new CustomEvent('sp:join-prefs',{detail:key}));
            setNotice(message);
        } catch { setNotice('Unable To Save In This Browser. Check Storage Settings.'); }
    };
    const toggle = (field,value) => save({[field]:prefs[field].includes(value)
        ? prefs[field].filter(k=>k!==value) : [...prefs[field],value]});
    const snooze = (id,hours) => {
        const next = {...prefs.snooze};
        if (hours) next[id] = Date.now() + offset.current + hours*3600000;
        else delete next[id];
        save({snooze:next},hours ? 'Follow-Up Snoozed In This Browser' : 'Reminder Removed');
    };
    const forget = ids => {
        const latest = readPrefs(key);
        const pins = latest.pins.filter(id=>!ids.includes(id));
        const snooze = {...latest.snooze};
        for (const id of ids) delete snooze[id];
        if (pins.length !== latest.pins.length || Object.keys(snooze).length !== Object.keys(latest.snooze).length) {
            save({...latest,pins,snooze},'Pins And Reminders Cleared For Dismissed Joins');
        }
    };
    return { prefs, clock, now:()=>Date.now()+offset.current, syncTime, notice, save, toggle, snooze, forget };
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
            <p style={{margin:'8px 0'}}>Priority In This Browser</p>
            {priorities.map(({key,label})=><label key={key} style={{display:'block',padding:'8px 0',cursor:'pointer'}}>
                <input type="checkbox" checked={prefs.priority.includes(key)} onChange={()=>toggle('priority',key)} /> {label}
            </label>)}
        </details>
    );
}

export default function JoinHistoryControls({ filter, query, compact, grouped, update, toggle, count, more, pending,
    center, clubId, rows, members, selectMode, select, selection, apply, disabled }) {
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
                        update(next, next === 'all' ? '' : query, next==='all' ? '' : clubId);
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
            {filter !== 'all' && (
                <>
                    <form role="search" aria-label="Join History" style={{ ...row, marginTop:8 }}
                        onSubmit={e => { e.preventDefault(); update(filter, text.trim(),clubId); }}>
                        <input type="search" maxLength={80} pattern="[^*]*" title="Use The Player Or Club Name Without An Asterisk"
                            style={{ ...control, flex:'1 1 136px', fontSize:16, fontWeight:400, cursor:'text' }}
                            placeholder="Player Or Club At Join" aria-label="Player Or Club At Join" value={text}
                            onChange={e => setText(e.target.value)} />
                        <button style={control} type="submit">Search</button>
                        {query && <button style={control} type="button" onClick={() => { setText(''); update(filter, '',clubId); }}>Clear</button>}
                    </form>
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
                                if (!window.confirm('Clear All Saved Choices For This Filter In This Browser?')) return;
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
            {notice && <div role="status" style={{color:'#173455',fontSize:13,paddingTop:6}}>{notice}</div>}
        </div>
    );
}
