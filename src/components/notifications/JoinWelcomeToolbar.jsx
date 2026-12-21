import { useEffect, useRef, useState } from 'react';
import { authedFetch, getAuthUser } from '../../lib/authUtils';
import {
    WELCOME_LIMIT, WELCOME_TEMPLATES, sendWelcomePreview, validPreview, welcomePreview, welcomeRecipients,
} from '../../lib/notifications/joinWelcomeBatch.mjs';

const choice = (primary = false) => ({
    minHeight: 40, padding: '8px 14px', maxWidth: '100%', borderRadius: 20, cursor: 'pointer',
    fontSize: 14, fontWeight: 600, border: 0, background: primary ? '#145DC2' : '#E4E6EB',
    color: primary ? '#fff' : '#131d2c',
});
const line = {display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8};
const field = {width:'100%', boxSizing:'border-box', padding:10, borderRadius:8, border:'1px solid #8898ac',
    background:'#fff', color:'#131d2c', fontSize:16};

const templateKey = (actor, kind, scope) => 'sp:join-template:' + actor + ':' + kind + (scope ? ':' + scope : '');
function templateScopes(people) {
    const scopes = [{id:'', name:'All Clubs'}];
    const first = people[0];
    if (first && people.every(p=>p.clubId===first.clubId)) {
        scopes.push({id:first.clubId, name:first.club});
        if (first.campaign && people.every(p=>p.campaign===first.campaign)) {
            scopes.push({id:first.clubId+':'+first.campaign, name:first.club+' / '+first.campaign});
        }
    }
    return scopes;
}
function readTemplate(actor, kind, scope) {
    try {
        return window.localStorage.getItem(templateKey(actor, kind, scope)) || WELCOME_TEMPLATES[kind];
    } catch {
        return WELCOME_TEMPLATES[kind];
    }
}

export default function JoinWelcomeToolbar({ notifications, onSent, textColor, subset = false }) {
    const locked = useRef(false);
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    const [draft, setDraft] = useState(null);
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState('');
    const [results, setResults] = useState([]);
    const actor = notifications.find(n => n.joinNotice?.canWelcome)?.user_id;
    const eligible = welcomeRecipients(notifications, actor);
    const selected = draft?.people.filter(p => !draft.omit.includes(p.id)) || [];
    const preview = welcomePreview(selected, draft?.template);
    const changed = selected.some(person=>!eligible.some(member=>member.id===person.id &&
        member.recipientId===person.recipientId && member.clubId===person.clubId &&
        member.campaign===person.campaign && member.player===person.player &&
        member.staffRevision===person.staffRevision && member.playerNumber===person.playerNumber &&
        member.club===person.club && member.actorId===person.actorId));

    const open = () => {
        const people = eligible.slice(0, WELCOME_LIMIT);
        const scopes = templateScopes(people);
        let scope = '';
        try {
            scope = [...scopes].reverse().find(s =>
                window.localStorage.getItem(templateKey(actor,'Welcome',s.id)))?.id || '';
        } catch { /* The default template works without device storage. */ }
        setDraft({actor, kind:'Welcome', template:readTemplate(actor,'Welcome',scope),
            people, scopes, scope, omit:[]});
        setFeedback('');
        setResults([]);
    };
    const save = reset => {
        try {
            const key = templateKey(draft.actor, draft.kind, draft.scope);
            if (reset) {
                window.localStorage.removeItem(key);
                setDraft({...draft, template:WELCOME_TEMPLATES[draft.kind]});
            } else {
                window.localStorage.setItem(key, draft.template);
            }
            setFeedback(reset ? 'Template Reset' : 'Template Saved In This Browser');
        } catch {
            setFeedback('Cannot Save On This Device. You Can Still Use This Draft.');
        }
    };
    const confirm = async () => {
        if (locked.current || changed || !validPreview(preview)) return;
        locked.current = true;
        setBusy(true);
        setFeedback('');
        try {
            const report = await sendWelcomePreview(preview, {
                request:authedFetch, currentActor:() => mounted.current ? getAuthUser()?.id : null,
            });
            if (!mounted.current) return;
            setDraft(null);
            setResults(report);
            onSent?.(report.map(item => item.id));
        } catch {
            setFeedback('Could Not Verify Welcomes. Refresh And Review Before Trying Again.');
        } finally {
            locked.current = false;
            if (mounted.current) setBusy(false);
        }
    };

    if (!draft && !eligible.length && !results.length) return null;
    return (
        <section aria-label="Club Welcomes" style={{color:textColor, maxWidth:680, margin:'0 auto',
            boxSizing:'border-box', padding:'10px 12px', fontSize:14, overflowWrap:'anywhere'}}>
            {!draft && eligible.length > 0 && <div style={line}>
                <button type="button" style={choice(true)} onClick={open}>{subset ? 'Welcome Selected' : 'Welcome All'} ({eligible.length})</button>
                <span>Review Before Sending</span>
            </div>}
            {draft && <div style={{display:'grid', gap:10, gridTemplateColumns:'minmax(0, 1fr)'}}>
                <strong>Review Club Welcomes</strong>
                {changed && !busy && <span role="status">Selection Changed. Cancel And Review Again Before Sending.</span>}
                <span>One Private Message Per Selected Player From Your Account.
                    {' '}Closed Cases And Other Staff Assignments Are Excluded.
                    {eligible.length > WELCOME_LIMIT && ' Review The First 30 Matching Players In This Batch.'}</span>
                {draft.scopes.length>1 && <label>Template For
                    <select style={field} disabled={busy} value={draft.scope} onChange={event=>{
                        const scope=event.target.value;
                        setDraft({...draft,scope,template:readTemplate(draft.actor,draft.kind,scope)});
                        setFeedback('');
                    }}>
                        {draft.scopes.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                </label>}
                <label>Template
                    <select style={field} disabled={busy} value={draft.kind} onChange={event => {
                        const kind = event.target.value;
                        setDraft({...draft, kind, template:readTemplate(draft.actor, kind, draft.scope)});
                        setFeedback('');
                    }}>
                        {Object.keys(WELCOME_TEMPLATES).map(name => <option key={name}>{name}</option>)}
                    </select>
                </label>
                <label>Message
                    <textarea rows={4} style={{...field, resize:'vertical'}} disabled={busy} maxLength={2000}
                        value={draft.template} onChange={event => {
                            setDraft({...draft, template:event.target.value});
                            setFeedback('');
                        }} />
                    <small>Use {'{player}'} For The Player Name And {'{club}'} For The Club.</small>
                </label>
                <div style={line}>
                    <button type="button" style={choice()} disabled={busy || !draft.template.trim()} onClick={() => save(false)}>Save Template</button>
                    <button type="button" style={choice()} disabled={busy} onClick={() => save(true)}>Reset Template</button>
                </div>
                <div style={{maxHeight:'40vh', overflowY:'auto'}}>
                    {draft.people.map(person => {
                        const item = preview.find(p => p.id === person.id);
                        const checked = !draft.omit.includes(person.id);
                        return <label key={person.id} style={{display:'block', borderTop:'1px solid #8898ac66', padding:'10px 0'}}>
                            <input type="checkbox" checked={checked} disabled={busy} onChange={() => setDraft({...draft,
                                omit: checked ? [...draft.omit, person.id] : draft.omit.filter(id => id !== person.id),
                            })} />
                            <strong> {person.player}{person.playerNumber && ' #' + person.playerNumber}</strong> · {person.club}
                            {item && <div style={{whiteSpace:'pre-wrap', marginTop:4}}>{item.text}</div>}
                            {item?.text.length > 2000 && <strong>Shorten This Message To 2,000 Characters.</strong>}
                        </label>;
                    })}
                </div>
                <div style={line}>
                    <button type="button" disabled={busy || changed || !validPreview(preview)} style={choice(true)} onClick={confirm}>
                        {busy ? 'Sending...' : 'Confirm And Send (' + preview.length + ')'}
                    </button>
                    <button type="button" disabled={busy} style={choice()} onClick={() => {setDraft(null); setFeedback('');}}>Cancel</button>
                </div>
            </div>}
            {feedback && <div role="status">{feedback}</div>}
            {results.length > 0 && <div role="status">
                <strong>{results.filter(item => item.status === 'Sent').length} Of {results.length} Sent</strong>
                {results.filter(item => item.status !== 'Sent').map(item => <div key={item.id}>
                    {item.player}{item.playerNumber && ' #' + item.playerNumber} · {item.status}
                </div>)}
                {results.some(item => item.status === 'Unconfirmed') && <p>Check Messenger Before Trying Again.</p>}
                <button type="button" style={choice()} onClick={() => setResults([])}>Dismiss Results</button>
            </div>}
        </section>
    );
}
