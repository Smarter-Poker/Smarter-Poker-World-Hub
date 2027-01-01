import React, { useEffect, useRef, useState } from 'react';
import { BALANCE_BOARD_POLL_MS, INVOICE_TONES, balanceDirectionDisplay, balanceLastPaymentLine, balanceNetAmount, balanceOpenLabel,
    balanceOverdueLabel, balanceUpdatedLabel, balanceWeekLines, invoiceWeekLabel, formatInvoiceAmount, formatInvoiceChips } from '../../lib/invoiceDisplay.mjs';
import { metalCard, metalWell } from '../../lib/invoiceSkin.mjs';
import { receivablesRequest } from './invoiceReceivablesClient';

const finite = value => value !== null && value !== undefined && Number.isFinite(Number(value));

function Total({ label, value, tone, theme: C }) {
    return <div style={{ flex: '1 1 0', minWidth: 0, padding: '10px 10px', ...metalWell(C), borderRadius: 11 }}>
        <div style={{ fontSize: 11, color: C.textSec, lineHeight: 1.3 }}>{label}</div>
        <div style={{ fontSize: 17, fontWeight: 800, color: tone, marginTop: 3, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{formatInvoiceAmount(value)}</div>
    </div>;
}

function ClubRow({ club, theme: C, onSelect }) {
    const direction = balanceDirectionDisplay(club);
    const tone = INVOICE_TONES[direction.tone] || C.text;
    const overdue = balanceOverdueLabel(club);
    const last = balanceLastPaymentLine(club);
    const paid14 = finite(club.paid_last_14_days) && Number(club.paid_last_14_days) > 0 ? `Paid ${formatInvoiceAmount(club.paid_last_14_days)} In The Last 14 Days` : null;
    const selectable = !!club.club_id && Number(club.open_count) > 0 && !!onSelect;
    const body = <>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
            <strong style={{ fontSize: 15, minWidth: 0, overflowWrap: 'anywhere' }}>{club.club_name || 'Club'}</strong>
            <span data-balance-net={direction.key} style={{ fontSize: 22, fontWeight: 800, color: tone, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatInvoiceAmount(balanceNetAmount(club))}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 2, fontSize: 12 }}>
            <span style={{ color: C.textSec }}>{balanceOpenLabel(club.open_count)}</span>
            <span style={{ color: tone, fontWeight: 700, whiteSpace: 'nowrap' }}>{direction.label}</span>
        </div>
        {Number(club.owes_union) > 0 && Number(club.union_owes) > 0 && <div style={{ fontSize: 12, color: C.textSec, marginTop: 2 }}>
            Owes {formatInvoiceAmount(club.owes_union)} · Owed {formatInvoiceAmount(club.union_owes)}
        </div>}
        {overdue && <div style={{ fontSize: 12, fontWeight: 600, color: INVOICE_TONES.danger, marginTop: 3, overflowWrap: 'anywhere' }}>{overdue}</div>}
        {paid14 && <div style={{ fontSize: 12, color: C.textSec, marginTop: 2 }}>{paid14}</div>}
        {last && <div style={{ fontSize: 12, color: C.textSec, marginTop: 2, overflowWrap: 'anywhere' }}>{last}</div>}
        <div data-balance-week="" style={{ marginTop: 6, paddingLeft: 8, borderLeft: `2px solid ${C.border}`, fontSize: 12, display: 'grid', gap: 2 }}>
            {balanceWeekLines(club).map(line => <span key={line.key} style={{ color: line.tone === 'warning' || line.tone === 'danger' ? INVOICE_TONES[line.tone] : C.textSec, overflowWrap: 'anywhere' }}>{line.text}</span>)}
        </div>
        {selectable && <div style={{ fontSize: 12, color: C.blue, marginTop: 4 }}>View Invoices</div>}
    </>;
    return <li data-balance-club={club.club_id || 'unassigned'} style={{ ...metalCard(C), listStyle: 'none', borderRadius: 12, padding: '2px 12px', marginTop: 10 }}>
        {selectable
            ? <button type="button" data-balance-select={club.club_id} onClick={() => onSelect(club)} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', color: C.text, padding: '10px 0', cursor: 'pointer', font: 'inherit' }}>{body}</button>
            : <div style={{ padding: '10px 0' }}>{body}</div>}
    </li>;
}

// The union owner's one-screen view: what every club owes the union or is
// owed by it, open counts, oldest overdue week and recent payments. Refreshes
// every 30 seconds while it is on screen and right after any Mark As Paid.
export default function BalanceBoard({ unionId, theme: C, active = true, refreshSignal = 0, onSelectClub = null, onUnavailable = null }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const generation = useRef(0);
    const load = async ({ quiet = false } = {}) => {
        const ticket = ++generation.current;
        if (!quiet) setLoading(true);
        try {
            const { ok, status, data: result } = await receivablesRequest({ action: 'balance_board', unionId });
            if (ticket !== generation.current) return;
            if (status === 403 || status === 400) { if (onUnavailable) onUnavailable(); return; }
            if (!ok || !result?.success) throw new Error('Unavailable');
            setData(result); setError('');
        } catch {
            if (ticket === generation.current) setError('Balance Board Could Not Be Loaded.');
        } finally {
            if (ticket === generation.current) setLoading(false);
        }
    };
    useEffect(() => {
        setData(null); void load();
        return () => { generation.current++; };
    }, [unionId]);
    useEffect(() => { if (refreshSignal) void load({ quiet: true }); }, [refreshSignal]);
    useEffect(() => {
        if (!active || typeof window === 'undefined') return undefined;
        const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
        const timer = window.setInterval(() => { if (visible()) void load({ quiet: true }); }, BALANCE_BOARD_POLL_MS);
        const onVisible = () => { if (visible()) void load({ quiet: true }); };
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
        return () => { window.clearInterval(timer); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible); };
    }, [active, unionId]);
    const clubs = Array.isArray(data?.clubs) ? data.clubs : [];
    const totals = data?.totals || {};
    const updated = balanceUpdatedLabel(data?.as_of);
    const link = { background: 'transparent', border: 'none', color: C.blue, cursor: 'pointer', fontSize: 13, padding: 4 };
    return <section aria-label="Balance Board" data-balance-board="" style={{ padding: '12px 12px 16px', borderBottom: `1px solid ${C.border}`, color: C.text, maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Balance Board</h2>
            <button type="button" style={link} disabled={loading} onClick={() => void load()}>Refresh</button>
        </div>
        <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.45, color: C.textSec }}>
            {[data?.union?.name, updated].filter(Boolean).join(' · ') || 'What Each Club Owes The Union Or Is Owed, Paid And Unpaid.'}
        </p>
        {error && <p role="alert" style={{ margin: '10px 0 0', fontSize: 13 }}>{error} <button type="button" style={link} onClick={() => void load()}>Retry</button></p>}
        {loading && !data && <p role="status" style={{ margin: '10px 0 0', fontSize: 13, color: C.textSec }}>Loading Balance Board...</p>}
        {data && <>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <Total label="Clubs Owe The Union" value={totals.owed_to_union} tone={Number(totals.owed_to_union) > 0 ? INVOICE_TONES.paid : INVOICE_TONES.muted} theme={C} />
                <Total label="Union Owes Clubs" value={totals.union_owes} tone={Number(totals.union_owes) > 0 ? INVOICE_TONES.danger : INVOICE_TONES.muted} theme={C} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginTop: 10 }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{Number(totals.net) < 0 ? 'Union Owes Overall' : 'Net Owed To The Union'}</span>
                <span style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{formatInvoiceChips(finite(totals.net) ? Math.abs(Number(totals.net)) : null)}</span>
            </div>
            <div style={{ fontSize: 12, color: C.textSec, marginTop: 2 }}>
                {[balanceOpenLabel(totals.open_count), Number(totals.overdue_count) > 0 && `${totals.overdue_count} Overdue`,
                    Number(totals.paid_last_14_days) > 0 && `${formatInvoiceAmount(totals.paid_last_14_days)} Paid In The Last 14 Days`].filter(Boolean).join(' · ')}
            </div>
            {invoiceWeekLabel(data?.week?.period_start, data?.week?.period_end) && <h3 style={{ margin: '14px 0 0', fontSize: 14 }}>Week {invoiceWeekLabel(data.week.period_start, data.week.period_end)}</h3>}
            {clubs.length === 0
                ? <div style={{ marginTop: 14, fontSize: 13, color: C.textSec }}>No Member Clubs Yet.</div>
                : <ul style={{ padding: 0, margin: '12px 0 0' }}>{clubs.map(club => <ClubRow key={club.club_id || 'unassigned'} club={club} theme={C} onSelect={onSelectClub} />)}</ul>}
        </>}
    </section>;
}
