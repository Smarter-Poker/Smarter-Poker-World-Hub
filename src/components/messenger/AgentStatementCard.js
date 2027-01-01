import React, { useCallback, useEffect, useRef, useState } from 'react';
import { authedFetch, getAccessToken } from '../../lib/authUtils';
import { INVOICE_TONES, clubDataHref } from '../../lib/invoiceDisplay.mjs';
import { statementDocument } from '../../lib/accountingDocument.mjs';
import DocumentActions from './DocumentActions';
import WeekComparison from './WeekComparison';
import { RunningWeek, WeekHistory } from './InvoiceWeek';
import { invoiceSkin, metalCard, metalKey, metalWell, primaryKey } from '../../lib/invoiceSkin.mjs';
import { statementComparison, statementMemberRows, canShowLaterWeek, isAgentStatementMeta, shiftStatementWeek, statementClosedLabel, statementDocumentLine, statementHeadline,
    statementRateLabel, statementRows, statementStatusDisplay, statementTone, statementTotals, statementUnavailableText,
    statementWeekLabel } from '../../lib/statementDisplay.mjs';

export async function fetchAgentStatement({ clubId, agentId, weekStart, ...part }) {
    const response = await authedFetch('/api/messenger/agent-statement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
        body: JSON.stringify({ clubId, agentId, weekStart, ...part }),
    });
    let data = null;
    try { data = await response.json(); } catch { data = null; }
    if (!response.ok || data?.success !== true) throw new Error(data?.error || 'Statement Unavailable. Please Retry.');
    return data;
}

// Everyone under one sub agent. A big downline is hundreds of rows, so they are
// read when the branch is opened, not with every statement.
function BranchMembers({ row, loadMembers, personRow, theme: C }) {
    const [members, setMembers] = useState(row.members.length ? row.members : null);
    const [error, setError] = useState('');
    const load = async () => {
        if (members || !loadMembers) return;
        setError('');
        try { setMembers(statementMemberRows(await loadMembers(row.userId))); }
        catch (failure) { setError(failure?.message || 'These Players Could Not Be Loaded.'); }
    };
    return <details data-statement-members={row.memberCount} style={{ borderBottom: `1px solid ${C.border}` }} onToggle={event => { if (event.currentTarget.open) void load(); }}>
        <summary style={{ cursor: 'pointer', color: C.blue, fontSize: 12, padding: '8px 0' }}>{`Everyone Under ${row.name} (${row.memberCount})`}</summary>
        {members ? members.map(member => personRow(member, 10 + member.level * 10))
            : error ? <p role="alert" style={{ fontSize: 12 }}>{error} <button type="button" onClick={() => void load()}>Retry</button></p>
            : <p role="status" style={{ fontSize: 12, color: C.textSec }}>Loading Players...</p>}
    </details>;
}

// The weekly statement itself, from a reader result. Pure view, so it can be
// rendered in tests without the network.
export function AgentStatementView({ statement, theme, onEarlier = null, onLater = null, busy = false, loadMembers = null, loadFull = null, loadLines = null }) {
    const [more, setMore] = useState({ of: null, lines: [], busy: false, error: '' });
    const [season, setSeason] = useState(false);
    if (!statement) return null;
    const C = invoiceSkin(theme);
    const quiet = { color: C.textSec };
    const num = { fontVariantNumeric: 'tabular-nums', textAlign: 'right', whiteSpace: 'nowrap' };
    const grid = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', columnGap: 12, alignItems: 'baseline' };
    const available = statement.available === true;
    const tone = INVOICE_TONES[statementTone(statement)] || INVOICE_TONES.muted;
    const status = statementStatusDisplay(statement);
    const statusColor = INVOICE_TONES[status.tone] || INVOICE_TONES.muted;
    const documentLine = statementDocumentLine(statement);
    const closed = statementClosedLabel(statement);
    const rate = statementRateLabel(statement);
    const personRow = (row, indent = 0) => <div role="row" key={row.key} data-statement-row style={{ ...grid, padding: '7px 0', paddingLeft: indent, borderBottom: `1px solid ${C.border}` }}>
        <span role="cell" style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 600 }}>{row.name}</span>
            {row.detail && <span style={{ display: 'block', fontSize: 11, ...quiet }}>{row.detail}</span>}
            {row.numbers && <span style={{ display: 'block', fontSize: 11, ...quiet }}>{row.numbers}</span>}
        </span>
        <span role="cell" style={num}>{row.rake}</span><span role="cell" style={num}>{row.rakeback}</span>
    </div>;
    // Lines past the first page belong to this statement and week only.
    const extra = more.of === statement ? more.lines : [];
    const rows = statementRows({ lines: [...(statement.lines || []), ...extra] });
    const left = Math.max(0, (Number(statement.line_count) || 0) - rows.length);
    const showMore = async () => {
        setMore({ of: statement, lines: extra, busy: true, error: '' });
        try { const next = await loadLines(rows.length); setMore({ of: statement, lines: [...extra, ...next], busy: false, error: '' }); }
        catch (failure) { setMore({ of: statement, lines: extra, busy: false, error: failure?.message || 'The Rest Could Not Be Loaded.' }); }
    };
    const nav = { ...metalKey(C), padding: '8px 10px',
        fontSize: 13, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, flex: '1 1 0', minWidth: 0 };
    return <article aria-label="Weekly Statement" data-agent-statement={available ? 'available' : statement.status || 'unavailable'}
        style={{ ...metalCard(C), borderRadius: 16, padding: 16,
            width: 'min(420px, 82vw)', maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
        <div style={{ fontSize: 11, color: C.blue, fontWeight: 700, letterSpacing: 1 }}>WEEKLY STATEMENT</div>
        <dl style={{ margin: '8px 0 0', display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', columnGap: 12, rowGap: 2, fontSize: 13 }}>
            <dt style={quiet}>Agent</dt><dd style={{ margin: 0, fontWeight: 600 }}>{statement.agent?.name || 'Agent'}</dd>
            <dt style={quiet}>Club</dt><dd style={{ margin: 0, fontWeight: 600 }}>{statement.club?.name || 'Club'}</dd>
            <dt style={quiet}>Week</dt><dd style={{ margin: 0 }}>{statementWeekLabel(statement)}</dd>
        </dl>
        {closed && <div style={{ fontSize: 11, marginTop: 2, ...quiet }}>{closed}</div>}

        {!available ? <p style={{ margin: '14px 0 0', fontSize: 14 }}>{statementUnavailableText(statement)}</p> : <>
            <div role="table" aria-label="Players" style={{ marginTop: 14, fontSize: 13 }}>
                <div role="row" style={{ ...grid, paddingBottom: 6, borderBottom: `1px solid ${C.border}`, fontSize: 11, fontWeight: 700, letterSpacing: 0.4, ...quiet }}>
                    <span role="columnheader">Player</span><span role="columnheader" style={num}>Rake</span><span role="columnheader" style={num}>Rakeback</span>
                </div>
                {rows.map(row => <React.Fragment key={row.key}>
                    {personRow(row)}
                    {row.memberCount > 1 && <BranchMembers key={`${statement.week?.period_start}:${row.key}`} row={row} loadMembers={loadMembers} personRow={personRow} theme={C} />}
                </React.Fragment>)}
                {left > 0 && loadLines && <button type="button" data-statement-more={left} disabled={more.busy} onClick={() => void showMore()} style={{ background: 'none', border: 0, color: C.blue, padding: '8px 0', cursor: 'pointer', fontSize: 13 }}>{more.busy ? 'Loading...' : `Show More Players (${left})`}</button>}
                {more.error && more.of === statement && <p role="alert" style={{ margin: 0, fontSize: 12 }}>{more.error}</p>}
                {rows.length === 0 && <div style={{ padding: '8px 0', ...quiet }}>No Players Played This Week.</div>}
            </div>
            <dl style={{ margin: '10px 0 0', fontSize: 13 }}>
                {statementTotals(statement).map(t => <div key={t.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '3px 0', fontWeight: t.strong ? 700 : 400 }}>
                    <dt style={t.strong ? undefined : quiet}>{t.label}</dt><dd style={{ margin: 0, ...num }}>{t.value}</dd>
                </div>)}
            </dl>
            {rate && <div style={{ fontSize: 11, marginTop: 2, ...quiet }}>{rate}</div>}
            <WeekComparison lines={statementComparison(statement)} theme={C} />
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 10 }}>
                {clubDataHref(statement.club?.id, statement.week?.period_start, statement.week?.period_end) && <a data-invoice-action="club-data" style={{ color: C.blue, fontSize: 13 }}
                    href={clubDataHref(statement.club?.id, statement.week?.period_start, statement.week?.period_end)}>See The Players And Games</a>}
                {loadFull && <DocumentActions theme={C} load={async () => statementDocument(await loadFull())} />}
            </div>
            <div data-statement-bottom-line={statement.bottom_line?.direction} style={{ marginTop: 14, padding: 12, borderRadius: 12, ...metalWell(C), borderColor: `${tone}88` }}>
                <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.25, fontVariantNumeric: 'tabular-nums' }}>{statementHeadline(statement)}</div>
                {documentLine && <div style={{ fontSize: 12, marginTop: 4, ...quiet }}>{documentLine}</div>}
                <span data-statement-status={status.key} style={{ display: 'inline-block', marginTop: 8, padding: '2px 9px', borderRadius: 999, fontSize: 12, fontWeight: 700,
                    color: statusColor, background: `${statusColor}1f`, border: `1px solid ${statusColor}66` }}>{status.label}</span>
            </div>
        </>}
        {loadFull && (season ? <><RunningWeek scopeId={statement.club?.id} agentId={statement.agent?.user_id} theme={C} /><WeekHistory scopeId={statement.club?.id} agentId={statement.agent?.user_id} theme={C} /></>
            : <button type="button" data-statement-season="" onClick={() => setSeason(true)} style={{ background: 'none', border: 0, color: C.blue, padding: '10px 0 0', cursor: 'pointer', fontSize: 13 }}>This Week So Far And The Last 12 Weeks</button>)}
        {(onEarlier || onLater) && <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            {onEarlier && <button type="button" data-statement-nav="earlier" style={nav} disabled={busy} onClick={onEarlier}>Earlier Week</button>}
            {onLater && <button type="button" data-statement-nav="later" style={nav} disabled={busy} onClick={onLater}>Later Week</button>}
        </div>}
    </article>;
}

// Messenger card for a delivered statement. Reads the live statement through
// the authorized reader; the message text is shown only while it loads or if
// the reader is unavailable.
export default function AgentStatementCard({ meta, content = '', theme }) {
    const C = invoiceSkin(theme);
    const valid = isAgentStatementMeta(meta);
    const [weekStart, setWeekStart] = useState(valid ? meta.period_start : null);
    const [state, setState] = useState({ status: 'loading', statement: null, error: '' });
    const request = useRef(0);
    const load = useCallback(async week => {
        const id = ++request.current;
        setState(s => ({ ...s, status: 'loading', error: '' }));
        try {
            const statement = await fetchAgentStatement({ clubId: meta.club_id, agentId: meta.agent_user_id, weekStart: week });
            if (id === request.current) setState({ status: 'ready', statement, error: '' });
        } catch (failure) {
            if (id === request.current) setState(s => ({ ...s, status: 'error', error: failure?.message || 'Statement Unavailable. Please Retry.' }));
        }
    }, [meta?.club_id, meta?.agent_user_id]);
    useEffect(() => { if (valid && weekStart) load(weekStart); }, [valid, weekStart, load]);
    if (!valid) return null;
    const { statement, status, error } = state;
    const busy = status === 'loading';
    if (!statement) {
        return <article aria-label="Weekly Statement" style={{ ...metalCard(C), borderRadius: 16, padding: 16,
            width: 'min(420px, 82vw)', maxWidth: '100%', boxSizing: 'border-box' }}>
            <div style={{ fontSize: 11, color: C.blue, fontWeight: 700, letterSpacing: 1 }}>WEEKLY STATEMENT</div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.5, marginTop: 6 }}>{content}</div>
            <div style={{ fontSize: 12, marginTop: 8, color: error ? INVOICE_TONES.danger : C.textSec }}>{error || 'Loading Statement...'}</div>
            {error && <button type="button" onClick={() => load(weekStart)} style={{ ...primaryKey(C), marginTop: 8, padding: '8px 12px', fontSize: 13, cursor: 'pointer' }}>Retry</button>}
        </article>;
    }
    const part = extra => fetchAgentStatement({ clubId: meta.club_id, agentId: meta.agent_user_id, weekStart: statement.week?.period_start || weekStart, ...extra });
    const move = weeks => () => { const next = shiftStatementWeek(statement.week?.period_start, weeks); if (next) setWeekStart(next); };
    return <div>
        <AgentStatementView statement={statement} theme={C} busy={busy} loadMembers={async id => (await part({ membersOf: id })).members} loadFull={() => part({ full: true })} loadLines={async from => (await part({ linesFrom: from })).lines} onEarlier={move(-1)} onLater={canShowLaterWeek(statement) ? move(1) : null} />
        {error && <p role="alert" style={{ margin: '6px 0 0', fontSize: 12, color: INVOICE_TONES.danger }}>{error}</p>}
    </div>;
}
