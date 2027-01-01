import React, { useEffect, useRef, useState } from 'react';
import { INVOICE_TONES, balanceUpdatedLabel, formatInvoiceAmount, invoiceWeekLabel } from '../../lib/invoiceDisplay.mjs';
import { deliveryCounts, deliveryDisplay, documentFigures, documentKey, filterDocuments, flagText, historyNetLabel, historyRows, resendRequest,
    runningClubLine, runningEstimate, shiftPeriodEnd, weekBookDocument, weekDocuments, winLossText } from '../../lib/invoiceWeek.mjs';
import { metalCard, metalKey, metalWell, primaryKey } from '../../lib/invoiceSkin.mjs';
import { receivablesRequest } from './invoiceReceivablesClient';
import DocumentActions from './DocumentActions';

const nums = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const SHOWN = 6;

// One read at a time; the last one asked for wins. `ready` keeps what is on
// screen while a fresh copy loads.
function useReader(request, deps) {
    const [state, setState] = useState({ data: null, loading: false, error: '' });
    const ticket = useRef(0);
    const load = async () => {
        const mine = ++ticket.current;
        setState(s => ({ ...s, loading: true, error: '' }));
        try {
            const { ok, status, data } = await receivablesRequest(request);
            if (!ok || data?.success !== true) throw new Error(status === 403 ? 'This Is Not Available To Your Account.' : 'This Could Not Be Loaded.');
            if (mine === ticket.current) setState({ data, loading: false, error: '' });
        } catch (failure) {
            if (mine === ticket.current) setState(s => ({ ...s, loading: false, error: failure instanceof TypeError ? 'Connection Problem. Please Retry.' : failure.message }));
        }
    };
    useEffect(() => { void load(); return () => { ticket.current++; }; }, deps);
    return [state, load];
}

function Panel({ title, aside = null, children, theme: C }) {
    return <section aria-label={title} style={{ ...metalCard(C), borderRadius: 12, padding: 12, marginTop: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, minWidth: 0 }}>{title}</h3>{aside}
        </div>
        {children}
    </section>;
}

function Waiting({ state, load, theme: C }) {
    if (state.error) return <p role="alert" style={{ margin: '8px 0 0', fontSize: 13 }}>{state.error} <button type="button" onClick={() => void load()} style={{ background: 'none', border: 0, padding: 0, color: C.blue, font: 'inherit', cursor: 'pointer' }}>Retry</button></p>;
    if (!state.data) return <p role="status" style={{ margin: '8px 0 0', fontSize: 13, color: C.textSec }}>Loading...</p>;
    return null;
}

// This week so far. For an owner it is also the look before Monday: each club's
// likely invoice, and anything unusual once the weekend is in.
export function RunningWeek({ scopeId, agentId = null, theme: C }) {
    const [state, load] = useReader({ action: 'running_week', scopeId, agentId }, [scopeId, agentId]);
    const [all, setAll] = useState(false);
    const d = state.data;
    const agents = Array.isArray(d?.agents?.list) ? d.agents.list : [];
    const flags = Array.isArray(d?.flags) ? d.flags : [];
    const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 };
    return <Panel title="This Week So Far" theme={C} aside={d && <span style={{ fontSize: 12, color: C.textSec, textAlign: 'right' }}>{balanceUpdatedLabel(d.as_of)}</span>}>
        <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.45, color: C.textSec }}>Not Final. These Numbers Change Until The Week Closes, And Open Tournaments Count As Losses Until They Pay.</p>
        <Waiting state={state} load={load} theme={C} />
        {d && agentId && (d.agent ? <dl style={{ margin: '8px 0 0', fontSize: 14 }}>
            {[['Rake So Far', formatInvoiceAmount(d.agent.rake)], ['Player Result', winLossText(d.agent.win_loss)], ['People Who Played', Number(d.agent.people).toLocaleString('en-US')]].map(([label, value]) =>
                <div key={label} style={{ ...row, padding: '5px 0', borderTop: `1px solid ${C.border}` }}><dt style={{ color: C.textSec }}>{label}</dt><dd style={{ margin: 0, fontWeight: 700, ...nums }}>{value}</dd></div>)}
        </dl> : <p style={{ margin: '8px 0 0', fontSize: 13 }}>No Play In Your Downline Yet This Week.</p>)}
        {d && !agentId && <>
            <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>{(d.clubs || []).map(club => {
                const estimate = runningEstimate(club, d.is_union === true);
                const tone = INVOICE_TONES[estimate.tone];
                return <li key={club.club_id} data-running-club={club.club_id} style={{ borderTop: `1px solid ${C.border}`, padding: '8px 0' }}>
                    <div style={row}><strong style={{ fontSize: 15, minWidth: 0, overflowWrap: 'anywhere' }}>{club.club_name}</strong>
                        {estimate.amount !== null && <span style={{ fontSize: 19, fontWeight: 800, color: tone, ...nums }}>{formatInvoiceAmount(estimate.amount)}</span>}</div>
                    <div style={{ ...row, fontSize: 12, marginTop: 2 }}><span style={{ color: C.textSec }}>{runningClubLine(club)}</span><span style={{ color: tone, fontWeight: 700, textAlign: 'right' }}>{estimate.label}</span></div>
                </li>;
            })}</ul>
            {d.flags_ready !== true ? flags.length === 0 && <p style={{ margin: '4px 0 0', fontSize: 12, color: C.textSec }}>Unusual Numbers Are Checked From Sunday, When The Week Is Nearly Complete.</p>
                : flags.length === 0 && <p style={{ margin: '4px 0 0', fontSize: 13, color: INVOICE_TONES.paid, fontWeight: 600 }}>Nothing Looks Unusual.</p>}
            {flags.length > 0 && <div data-week-flags={flags.length} style={{ ...metalWell(C), borderRadius: 10, padding: '8px 10px', marginTop: 8 }}>
                <strong style={{ fontSize: 13, color: INVOICE_TONES.danger }}>Worth A Look ({flags.length})</strong>
                <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.45 }}>{flags.slice(0, all ? undefined : 5).map((flag, i) => <li key={i}>{flagText(flag)}</li>)}</ul>
            </div>}
            {agents.length > 0 && <details style={{ marginTop: 8 }}>
                <summary style={{ cursor: 'pointer', color: C.blue, fontSize: 13 }}>Your Agents This Week ({agents.length})</summary>
                <ul style={{ listStyle: 'none', margin: '4px 0 0', padding: 0 }}>{agents.slice(0, all ? undefined : SHOWN).map(agent => <li key={agent.agent_user_id} style={{ borderTop: `1px solid ${C.border}`, padding: '6px 0', fontSize: 13 }}>
                    <div style={row}><strong style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{agent.name}</strong><span style={nums}>{formatInvoiceAmount(agent.rake)}</span></div>
                    <div style={{ fontSize: 12, color: C.textSec }}>{[winLossText(agent.win_loss), `${agent.people} Played`].filter(Boolean).join(' · ')}</div></li>)}</ul>
            </details>}
            {!all && (agents.length > SHOWN || flags.length > 5) && <button type="button" onClick={() => setAll(true)} style={{ background: 'none', border: 0, color: C.blue, padding: '6px 0 0', cursor: 'pointer', fontSize: 13 }}>Show All</button>}
        </>}
    </Panel>;
}

function SendAgain({ doc, periodEnd, theme: C, onSent }) {
    const [armed, setArmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    const missing = deliveryDisplay(doc).key === 'not_sent';
    const send = async () => {
        if (busy) return;
        setBusy(true); setNote('');
        try {
            const { ok, status, data } = await receivablesRequest(resendRequest(doc, periodEnd));
            if (!ok || data?.success !== true) throw new Error(status === 409 ? 'Already Sent In The Last Hour.' : status === 403 ? 'Only The Account That Issued This Can Send It.' : data?.error || 'It Could Not Be Sent. Please Retry.');
            setArmed(false); setNote('Sent'); await onSent();
        } catch (failure) { setNote(failure instanceof TypeError ? 'Connection Problem. Check The List Before Sending Again.' : failure.message); setArmed(false); } finally { setBusy(false); }
    };
    return <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 }}>
        {note && <span role={note === 'Sent' ? 'status' : 'alert'} style={{ fontSize: 12, color: note === 'Sent' ? INVOICE_TONES.paid : INVOICE_TONES.danger }}>{note}</span>}
        {armed && <button type="button" onClick={() => setArmed(false)} disabled={busy} style={{ background: 'none', border: 0, color: C.textSec, fontSize: 12, padding: 2, cursor: 'pointer' }}>Cancel</button>}
        <button type="button" data-send-again={documentKey(doc)} disabled={busy} onClick={() => (armed ? void send() : setArmed(true))}
            style={{ ...(armed ? primaryKey(C) : metalKey(C)), padding: '6px 11px', fontSize: 12, overflowWrap: 'normal', cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>{busy ? 'Sending...' : armed ? `Confirm Send To ${doc.name}` : missing ? 'Send' : 'Send Again'}</button>
    </span>;
}

// Every invoice and statement of one closed week, who got it and who opened it.
export function WeekDocuments({ scopeId, theme: C }) {
    const [periodEnd, setPeriodEnd] = useState(null);
    const [filter, setFilter] = useState('all');
    const [all, setAll] = useState(false);
    const [saving, setSaving] = useState('');
    const [state, load] = useReader({ action: 'week_book', scopeId, periodEnd }, [scopeId, periodEnd]);
    const book = state.data;
    const docs = weekDocuments(book);
    const counts = deliveryCounts(docs);
    const rows = filterDocuments(docs, filter);
    const end = book?.week?.period_end;
    const later = end && Date.parse(end) + 7 * 86400000 <= Date.now();
    const move = weeks => { setAll(false); setFilter('all'); setPeriodEnd(shiftPeriodEnd(end, weeks)); };
    const toggle = async item => {
        setSaving(item.club_id);
        try { const { ok } = await receivablesRequest({ action: 'set_reminders', scopeId, clubId: item.club_id, on: !item.on }); setSaving(ok ? '' : 'failed'); if (ok) await load(); } catch { setSaving('failed'); }
    };
    const chip = (key, label, n, tone) => <button type="button" key={key} aria-pressed={filter === key} data-delivery-filter={key} onClick={() => { setFilter(filter === key ? 'all' : key); setAll(false); }}
        style={{ ...(filter === key ? primaryKey(C) : metalWell(C)), borderRadius: 999, padding: '5px 11px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
        <span style={{ color: filter === key ? '#fff' : tone, ...nums }}>{n}</span> {label}</button>;
    return <>
        <Panel title="Sent And Opened" theme={C} aside={book && <span style={{ fontSize: 12, color: C.textSec }}>{counts.total} Documents</span>}>
            {end && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 6, fontSize: 13 }}>
                <button type="button" data-week-nav="earlier" disabled={state.loading} onClick={() => move(-1)} style={{ ...metalKey(C), padding: '6px 10px', fontSize: 12, whiteSpace: 'nowrap', cursor: 'pointer' }}>Earlier</button>
                <strong style={{ textAlign: 'center' }}>{invoiceWeekLabel(book.week.period_start, end)}</strong>
                <button type="button" data-week-nav="later" disabled={state.loading || !later} onClick={() => move(1)} style={{ ...metalKey(C), padding: '6px 10px', fontSize: 12, whiteSpace: 'nowrap', cursor: later ? 'pointer' : 'default', opacity: later ? 1 : 0.45 }}>Later</button>
            </div>}
            <Waiting state={state} load={load} theme={C} />
            {book && docs.length === 0 && <p style={{ margin: '8px 0 0', fontSize: 13 }}>Nothing Was Issued For This Week.</p>}
            {docs.length > 0 && <>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                    {chip('not_sent', 'Not Sent', counts.not_sent, INVOICE_TONES.danger)}{chip('sent', 'Not Opened', counts.sent, INVOICE_TONES.warning)}{chip('opened', 'Opened', counts.opened, INVOICE_TONES.paid)}
                    {counts.quiet > 0 && chip('quiet', 'No Activity', counts.quiet, INVOICE_TONES.muted)}
                </div>
                <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>{rows.slice(0, all ? undefined : SHOWN).map(doc => {
                    const delivery = deliveryDisplay(doc);
                    return <li key={documentKey(doc)} data-delivery={delivery.key} style={{ borderTop: `1px solid ${C.border}`, padding: '8px 0' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
                            <strong style={{ fontSize: 14, minWidth: 0, overflowWrap: 'anywhere' }}>{doc.name}</strong>
                            <span style={{ fontSize: 12, fontWeight: 700, color: INVOICE_TONES[delivery.tone], textAlign: 'right' }}>{delivery.label}</span>
                        </div>
                        <div style={{ fontSize: 12, color: C.textSec, marginTop: 2, overflowWrap: 'anywhere' }}>{[doc.kind === 'statement' ? book.is_union && doc.club_name : 'Invoice', documentFigures(doc)].filter(Boolean).join(' · ')}</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: doc.can_resend ? 4 : 0 }}>
                            <span style={{ fontSize: 12, color: C.textSec }}>{delivery.when}</span>
                            {doc.can_resend === true && <SendAgain doc={doc} periodEnd={end} theme={C} onSent={load} />}
                        </div>
                    </li>;
                })}</ul>
                {!all && rows.length > SHOWN && <button type="button" onClick={() => setAll(true)} style={{ background: 'none', border: 0, color: C.blue, padding: '6px 0', cursor: 'pointer', fontSize: 13 }}>Show All {rows.length}</button>}
                {book.is_union && <p style={{ margin: '6px 0 0', fontSize: 12, color: C.textSec }}>Each Club Sends Its Own Agents' Statements.</p>}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginTop: 8, paddingTop: 8, borderTop: `1px solid ${C.border}` }}>
                    <strong style={{ fontSize: 13 }}>The Whole Week</strong><DocumentActions theme={{ ...C, textSec: C.blue }} load={() => weekBookDocument(book)} />
                </div>
            </>}
        </Panel>
        {Array.isArray(book?.reminders) && book.reminders.length > 0 && <Panel title="Payment Reminders" theme={C}>
            <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.45, color: C.textSec }}>{book.is_union ? 'Each Club Is Reminded' : 'Your Agents Are Reminded'} The Day Before An Invoice Is Due, After 48 Hours If It Is Still Open, And When It Is Overdue.</p>
            {book.reminders.map(item => <div key={item.club_id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, borderTop: `1px solid ${C.border}`, padding: '8px 0', marginTop: 4, fontSize: 14 }}>
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{book.is_union ? item.club_name : 'Agent Invoices'}</span>
                <button type="button" role="switch" aria-checked={item.on} aria-label={`Reminders For ${item.club_name}`} data-reminder-switch={item.club_id} disabled={saving === item.club_id} onClick={() => void toggle(item)}
                    style={{ ...(item.on ? primaryKey(C) : metalWell(C)), borderRadius: 999, minWidth: 58, padding: '5px 12px', fontSize: 12, cursor: 'pointer' }}>{item.on ? 'On' : 'Off'}</button>
            </div>)}
            {saving === 'failed' && <p role="alert" style={{ margin: '4px 0 0', fontSize: 12, color: INVOICE_TONES.danger }}>That Could Not Be Saved. Please Retry.</p>}
        </Panel>}
    </>;
}

export function WeekHistory({ scopeId, agentId = null, theme: C }) {
    const [state, load] = useReader({ action: 'history', scopeId, agentId }, [scopeId, agentId]);
    const rows = historyRows(state.data);
    const kind = state.data?.kind;
    return <Panel title="Last 12 Weeks" theme={C}>
        <Waiting state={state} load={load} theme={C} />
        {state.data && rows.length === 0 && <p style={{ margin: '8px 0 0', fontSize: 13 }}>No Closed Weeks Yet.</p>}
        {rows.length > 0 && <ol style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>{rows.map(week => <li key={week.key} data-history-week={week.key} style={{ borderTop: `1px solid ${C.border}`, padding: '7px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, fontSize: 13 }}>
                <strong>{week.week}</strong><span style={{ fontWeight: 700, color: week.sign === 'in' ? INVOICE_TONES.paid : week.sign === 'out' ? INVOICE_TONES.danger : C.textSec, ...nums }}>{historyNetLabel(kind, week.sign)}{week.sign !== 'even' && ` ${week.net}`}</span>
            </div>
            <div aria-hidden="true" style={{ ...metalWell(C), height: 9, borderRadius: 6, marginTop: 5, overflow: 'hidden' }}><div style={{ width: `${week.share}%`, height: '100%', background: 'linear-gradient(180deg, #a9e6ff, #2f97ff 45%, #0c55c0)' }} /></div>
            <div style={{ fontSize: 12, color: C.textSec, marginTop: 3 }}>{[`Rake ${week.rake}`, week.result && `Players ${week.result}`, `Rakeback ${week.rakeback}`].filter(Boolean).join(' · ')}</div>
        </li>)}</ol>}
    </Panel>;
}

export default function InvoiceWeek({ scopeId, theme: C }) {
    return <div data-invoice-week="" style={{ padding: '2px 12px 16px', color: C.text, maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
        <WeekDocuments scopeId={scopeId} theme={C} />
        <RunningWeek scopeId={scopeId} theme={C} />
        <WeekHistory scopeId={scopeId} theme={C} />
    </div>;
}
