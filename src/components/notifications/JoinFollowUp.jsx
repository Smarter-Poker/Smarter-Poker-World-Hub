// Notes never enter the shared feed, browser storage or notification payload.
// Open the editor with a fresh authorized read and bind saves to that revision.
import { useEffect, useRef, useState } from 'react';
import { getAccessToken, getAuthUser } from '../../lib/authUtils';

const label = { open:'Open', handling:'In Progress', closed:'Closed' };
const control = {
    display:'block', color:'#182536', background:'#fff', border:'1px solid #9eafc1',
    borderRadius:8, padding:8, fontSize:16, minHeight:42, width:'100%', boxSizing:'border-box',
};
const button = { ...control, width:'auto', cursor:'pointer', fontSize:14, fontWeight:600 };
const escalationPrefix = 'Escalated · ';
const endpoint = '/api/notifications/join-follow-up';

export default function JoinFollowUp({ summary, notificationId, viewerId, actions = [] }) {
    const [editor, setEditor] = useState(null);
    const [draft, setDraft] = useState(null);
    const [feedback, setFeedback] = useState('');
    const [busy, setBusy] = useState(false);
    const [blocked, setBlocked] = useState(false);
    const request = useRef(null);
    const details = useRef(null);
    const operation = useRef(null);

    function clear() {
        request.current?.abort();
        request.current = null;
        operation.current = null;
        setBusy(false);
        setEditor(null);
        setDraft(null);
        setFeedback('');
        setBlocked(false);
    }
    // The feed can contain hundreds of collapsed cards. Attach account and
    // visibility listeners only while a request or a private editor is live.
    const sensitive = Boolean(editor || busy);
    useEffect(() => {
        if (!sensitive) return;
        const hide = () => {
            if (document.hidden || getAuthUser()?.id !== viewerId) {
                if (details.current) details.current.open = false;
                clear();
            }
        };
        hide();
        document.addEventListener('visibilitychange', hide);
        window.addEventListener('storage', hide);
        return () => {
            request.current?.abort();
            document.removeEventListener('visibilitychange', hide);
            window.removeEventListener('storage', hide);
        };
    }, [viewerId, sensitive]);

    async function update(save) {
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setBusy(true);
        setFeedback('');
        const refresh = () => window.dispatchEvent(new CustomEvent('sp:join-details', { detail:{ id:notificationId } }));
        try {
            const token = await getAccessToken();
            if (!token || getAuthUser()?.id !== viewerId || controller.signal.aborted) throw new Error();
            const headers = { Authorization:'Bearer ' + token };
            if (save) {
                headers['Content-Type'] = 'application/json';
                operation.current ||= { notificationId, revision:editor.followUp.revision,
                    operationId:crypto.randomUUID(), status:draft.status, assigneeId:draft.assigneeId,
                    note:(draft.escalate ? escalationPrefix : '') + draft.note.trim() };
            }
            const response = await fetch(save ? endpoint : endpoint + '?notificationId=' + notificationId, {
                method:save ? 'POST':'GET', cache:'no-store', headers, signal:controller.signal,
                body:save ? JSON.stringify(operation.current) : undefined,
            });
            const result = await response.json();
            if (controller.signal.aborted) return;
            if ([401,403].includes(response.status) || getAuthUser()?.id !== viewerId) {
                clear();
                setFeedback('Access Changed. Refresh Notifications.');
                refresh();
                return;
            }
            if (response.status === 409) {
                setBlocked(true);
                setFeedback('Follow-Up Changed. Reload To Review Before Saving.');
                refresh();
                return;
            }
            if (!response.ok || result?.viewerId !== viewerId) throw new Error();
            if (save) {
                if (result.saved !== true) throw new Error();
                clear();
                setFeedback('Follow-Up Saved');
                refresh();
            } else {
                if (!result.followUp || !Array.isArray(result.staff) || !Array.isArray(result.events)) throw new Error();
                operation.current = null;
                setEditor(result);
                setBlocked(false);
                setDraft({ status:result.followUp.status, assigneeId:result.followUp.assigneeId, note:'' });
            }
        } catch {
            if (!controller.signal.aborted) {
                setBlocked(true);
                setFeedback(save ? 'Save Not Confirmed. Reload To Check History.' : 'Could Not Load Staff History.');
            }
        } finally {
            if (request.current === controller) {
                request.current = null;
                setBusy(false);
            }
        }
    }
    const changed = editor && draft && (draft.note.trim() || draft.status !== editor.followUp.status ||
        draft.assigneeId !== editor.followUp.assigneeId);
    const canEscalate = editor?.staff.some(person => person.id !== viewerId);
    const invalidEscalation = draft?.escalate && (!draft.note.trim() || draft.assigneeId === viewerId ||
        !draft.assigneeId || draft.note.trim().length + escalationPrefix.length > 500);
    const stale = editor && (blocked || summary.revision > editor.followUp.revision);
    const invalidStaff = editor && draft?.assigneeId && !editor.staff.some(person => person.id === draft.assigneeId);
    return (
        <details ref={details} style={{ marginTop:6, fontSize:14, overflowWrap:'anywhere' }}
            onToggle={event => event.currentTarget.open ? update(false) : clear()}>
            <summary style={{ cursor:'pointer', fontWeight:600, padding:'8px 0' }}>
                Staff Follow-Up · {summary.revision === 0 && !actions.length ? 'No Open Actions' : label[summary.status]}{summary.assigneeName && ' · ' + summary.assigneeName}
            </summary>
            <div role="status">{busy ? 'Working...' : feedback || (stale ? 'Updated By Another Staff Member' : '')}</div>
            {editor && draft && <>
                <fieldset disabled={busy || stale} style={{ border:0, padding:0, margin:0, minWidth:0, display:'grid', gap:8 }}>
                    <legend>Private To Club Staff</legend>
                    {editor.followUp.updatedAt && <div>Last Updated · {new Date(editor.followUp.updatedAt).toLocaleString()}</div>}
                    {editor.followUp.status === 'handling' && editor.followUp.assigneeId !== viewerId && (
                        <div role="status">Already Assigned To {editor.followUp.assigneeName || 'Another Staff Member'}</div>
                    )}
                    {canEscalate && <label>
                        <input type="checkbox" checked={!!draft.escalate} onChange={event=>{
                            const escalate=event.target.checked;
                            setDraft({...draft,escalate,status:escalate?'handling':editor.followUp.status,
                                assigneeId:escalate?null:editor.followUp.assigneeId});
                        }} /> Escalate To Another Staff Member
                    </label>}
                    {draft.escalate && <div>Choose A Staff Member And Add A Reason. This Updates The Shared Case Without Sending A Message.</div>}
                    <label>Assigned To
                        <select style={control} value={draft.assigneeId || ''} onChange={e => {
                            const assigneeId = e.target.value || null;
                            setDraft({ ...draft, assigneeId, status:assigneeId || draft.escalate ? 'handling':'open' });
                        }}>
                            <option value="">{draft.escalate ? 'Choose Staff' : 'Unassigned'}</option>
                            {invalidStaff && <option value={draft.assigneeId} disabled>Staff Access Changed</option>}
                            {editor.staff.filter(person => !draft.escalate || person.id !== viewerId).map(person => <option key={person.id} value={person.id}>
                                {person.name || 'Staff'} · {person.playerNumber || person.id.slice(0,8)}{viewerId === person.id ? ' (You)' : ''}
                            </option>)}
                        </select>
                    </label>
                    <label>Follow-Up Status
                        <select style={control} disabled={!!draft.escalate} value={draft.status} onChange={e => setDraft({ ...draft, status:e.target.value,
                            assigneeId:e.target.value === 'open' ? null : draft.assigneeId })}>
                            <option value="open">Open</option>
                            <option value="handling" disabled={!draft.assigneeId}>In Progress</option>
                            <option value="closed">Closed</option>
                        </select>
                    </label>
                    {draft.status === 'closed' && actions.length>0 && <div>
                        Closing This Case Does Not Issue Rewards Or Send A Welcome.
                    </div>}
                    <label>{draft.escalate ? 'Reason For Escalation' : 'Add A Private Note'}
                        <textarea rows={3} maxLength={draft.escalate ? 500-escalationPrefix.length : 500} autoComplete="off" style={control}
                            value={draft.note} onChange={e => setDraft({ ...draft, note:e.target.value })} />
                    </label>
                    {draft.escalate && draft.note.trim().length + escalationPrefix.length > 500 &&
                        <div role="alert">Shorten The Reason To {500-escalationPrefix.length} Characters</div>}
                    <button type="button" disabled={!changed || !!invalidStaff || !!invalidEscalation}
                        style={{ ...button, color:'#fff', background:'#145DC2', opacity:changed ? 1 : .7 }}
                        onClick={() => update(true)}>{draft.escalate ? 'Save Escalation' : 'Save Follow-Up'}</button>
                </fieldset>
                {editor.events.length > 0 && <div>
                    <strong>Recent Staff History</strong>
                    <ol style={{ paddingLeft:18, marginTop:6 }}>
                        {editor.events.map(item => <li key={item.revision} style={{ marginBottom:8 }}>
                            {item.operator || 'Staff'} · {new Date(item.recorded_at).toLocaleString()}
                            <div>{label[item.status]} · {item.assignee || 'Unassigned'}</div>
                            {item.note && <div style={{whiteSpace:'pre-wrap',userSelect:'text'}}>{item.note}</div>}
                        </li>)}
                    </ol>
                </div>}
            </>}
            {!busy && (!editor || stale) && <button type="button" style={button} onClick={() => update(false)}>
                {editor && changed ? 'Discard Edits And Reload' : 'Reload Staff History'}
            </button>}
        </details>
    );
}
