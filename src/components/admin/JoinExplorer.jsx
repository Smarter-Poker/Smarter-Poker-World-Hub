import { useEffect, useRef, useState } from 'react';
import { delayFromJoin, joinReportCsv, joinReportSearch } from '../../lib/notifications/joinReport.mjs';

const field = { padding: '8px 10px', fontSize: 16, minWidth: 0, width: '100%', minHeight: 44, boxSizing: 'border-box',
    color: '#e5f2ff', background: '#101d30', border: '1px solid #536a84', borderRadius: 7 };
const action = { ...field, width: 'auto', cursor: 'pointer', background: '#114fa5', color: '#fff' };
const row = { borderTop: '1px solid #445970', padding: '12px 0' };
const summary = { cursor: 'pointer', minHeight: 40, lineHeight: 1.6, fontWeight: 600 };
const date = days => new Date(Date.now() - days * 86400000).toISOString().slice(0,10);
const label = code => (code || 'Unknown').replaceAll('_',' ').replace(/\b[a-z]/g,s=>s.toUpperCase());

function download(report) {
    const url = URL.createObjectURL(new Blob([joinReportCsv(report)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.download = 'club-join-page.csv';
    link.href = url;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function Admission({ event }) {
    const elapsed = time => delayFromJoin(event.confirmed_at,time);
    return <details style={row}>
        <summary style={summary}>{event.player || 'Player'} · {event.club} · {event.returning ? 'Returning' : 'First Recorded Join'}</summary>
        <p>Player #{event.player_number || 'Unknown'} · {label(event.entry_point)} · {label(event.reason)}<br />
            <time dateTime={event.confirmed_at}>{new Date(event.confirmed_at).toLocaleString()}</time> · {event.closed_at ? 'Closed' : 'Confirmed'}<br />
            Admission ID · {event.admission_id}</p>
        {!event.deliveries?.length && <p>No Recipient Receipt · {label(event.reason)}</p>}
        {event.deliveries?.map(d=><div key={d.notification_id} style={{ borderLeft:'3px solid #629de8',paddingLeft:12, margin:'10px 0' }}>
            <strong>{d.recipient || 'Recipient'} · {label(d.recipient_role)} · {label(d.state)}</strong>
            <p>Push · {label(d.push_status)} {d.suppression && ' / ' + label(d.suppression)}</p>
            {Object.entries({Queued:d.queued_at,Sent:d.sent_at,Opened:d.opened_at,Welcomed:d.welcome_sent_at,Dismissed:d.dismissed_at})
                .filter(([,time])=>time).map(([name,time])=><div key={name}>{name} · {elapsed(time)} After Confirmation</div>)}
            {d.devices?.map(r=><p key={r.registration}>
                {label(r.platform)} · {r.transport} · {r.registration}<br />
                {label(r.route)} {r.is_backup ? 'Backup' : ''} · {label(r.outcome)}
                {r.suppressed_reason && ' / ' + label(r.suppressed_reason)}<br />
                Received · {elapsed(r.received_at)} / Displayed · {elapsed(r.displayed_at)} / Opened · {elapsed(r.opened_at)}
            </p>)}
        </div>)}
    </details>;
}

export default function JoinExplorer({getToken}) {
    const form = useRef(null);
    const pending = useRef(null);
    const [busy,setBusy]=useState(false);
    const [report,setReport]=useState(null);
    const [error,setError]=useState('');
    useEffect(()=>()=>pending.current?.abort(),[]);
    const clear = () => {
        pending.current?.abort();
        pending.current=null;
        setBusy(false);
        setReport(null);
        setError('');
    };
    const load = async (last) => {
        if (pending.current) return;
        const query=joinReportSearch(new FormData(form.current),last);
        const controller=new AbortController();
        pending.current=controller;
        setBusy(true);
        setError('');
        try {
            const token=await getToken(false);
            if (!token) throw new Error();
            const response=await fetch('/api/admin/auth-health-data?'+query,{
                credentials:'include', cache:'no-store', headers:{Authorization:'Bearer '+token}, signal:controller.signal,
            });
            if (!response.ok) throw new Error();
            const json=await response.json();
            if (!Array.isArray(json.rows) || !json.sessions) throw new Error();
            if (!controller.signal.aborted) setReport(json);
        } catch {
            if (!controller.signal.aborted) {
                setReport(null);
                setError('Report Unavailable. Check Access And Select Up To 93 Days.');
            }
        } finally {
            if (pending.current===controller) {pending.current=null; setBusy(false);}
        }
    };
    return <details style={{...row, overflowWrap:'anywhere'}} onToggle={e=>{if (!e.currentTarget.open) clear();}}>
        <summary style={summary}>Search Joins And Export Delivery History</summary>
        <form ref={form} onChange={clear} onSubmit={e=>{e.preventDefault();void load();}}>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%, 180px),1fr))',gap:12,marginBottom:12}}>
                <label>From (UTC)<input name="from" required type="date" style={field} defaultValue={date(6)}/></label>
                <label>Through (UTC)<input name="through" required type="date" style={field} defaultValue={date(0)}/></label>
                <label>Club Name Or Code<input name="club" maxLength={80} style={field}/></label>
                <label>Player Or Admission ID<input name="player" maxLength={80} style={field}/></label>
            </div>
            <button style={action} disabled={busy}>{busy ? 'Loading...' : 'Search Joins'}</button>
        </form>
        <p role="status">{error || (report && report.admissions+' Admissions · '+report.players+' Players · '+report.suppressed+' Rapid Rejoins Muted')}</p>
        {report && <>
            <p>Excluded Certification Records · {report.qa}</p>
            {report.missing.map(m=><p key={m.registration}>Device {m.registration} · {m.missing} Missing Receipts After Five Minutes</p>)}
            <h4>Arena Sessions After Joining</h4>
            <p>{report.sessions.first} With A Session · {report.sessions.second} With A Return Session</p>
            <p>{[1,7,30].map(day=>'Day '+day+' · '+(report.sessions['n'+day] ? report.sessions['d'+day]+' / '+report.sessions['n'+day] : 'No Mature Cohort')).join(' | ')}</p>
            <p>Counts Use Recorded Arena Sessions And Complete 24-Hour Windows After Each Admission.</p>
            {report.campaigns.length>0 && <h4>Invite Signups By Campaign</h4>}
            {report.campaigns.map(c=><p key={c.source+'/'+c.campaign}>
                <strong>{[c.source,c.campaign].filter(Boolean).join(' / ')}</strong><br />
                {c.signups} Signups · {c.joined} Joined · {c.played} Played · {c.tournament} Entered Tournament Play
            </p>)}
            {!report.rows.length && <p>No Matching Joins</p>}
            {report.rows.length>0 && <button type="button" style={action} disabled={busy} onClick={()=>download(report)}>Export This Page As CSV</button>}
            {report.rows.map(event=><Admission key={event.admission_id} event={event}/>)}
            {report.hasMore && <button type="button" style={action} disabled={busy} onClick={()=>load(report.rows.at(-1))}>Older Joins</button>}
        </>}
    </details>;
}
