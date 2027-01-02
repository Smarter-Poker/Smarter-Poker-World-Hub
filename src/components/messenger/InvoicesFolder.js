import React, { useState } from 'react';
import OutstandingInvoices from './OutstandingInvoices';
import BalanceBoard from './BalanceBoard';
import PaidHistory from './PaidHistory';
import InvoiceWeek from './InvoiceWeek';
import { invoiceSkin, metalWell, primaryKey } from '../../lib/invoiceSkin.mjs';

// The Messenger Invoices folder. A union workspace whose owner, co-owner or
// admin is reading gets a Balance Board / Outstanding toggle; tapping a club
// on the board opens Outstanding narrowed to that club so it can be marked
// paid there. Weekly shows what was sent and opened, this week so far and the last
// twelve. Paid History sits under the invoices in every workspace.
// onInboxChanged reloads the inbox, which owns the red count on the Invoices tab.
export default function InvoicesFolder({ clubId, clubName = '', userId = null, theme, onInboxChanged = null }) {
    const C = invoiceSkin(theme);
    const [isUnion, setIsUnion] = useState(false);
    const [boardAllowed, setBoardAllowed] = useState(true);
    // The Monday Preview notice opens straight on Weekly.
    const [asked] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location?.search || '').get('view') === 'week');
    const [view, setView] = useState(asked ? 'week' : 'outstanding');
    const [chosen, setChosen] = useState(asked);
    const [clubFilter, setClubFilter] = useState(null);
    const [revision, setRevision] = useState(0);
    const [outstandingSignal, setOutstandingSignal] = useState(0);
    const board = isUnion && boardAllowed;
    const shown = view === 'board' && !board ? 'outstanding' : view;
    const onLoaded = result => {
        const union = result?.club?.is_union === true;
        setIsUnion(union);
        if (union && !chosen) setView('board');
    };
    const pick = next => {
        setChosen(true); setView(next);
        if (next === 'outstanding') setOutstandingSignal(n => n + 1);
        else setRevision(n => n + 1);
    };
    const selectClub = club => { setClubFilter({ id: club.club_id, name: club.club_name }); pick('outstanding'); };
    const tab = active => ({ ...(active ? primaryKey(C) : { background: 'transparent', border: '1px solid transparent', color: C.textSec, borderRadius: 9 }),
        flex: '1 1 auto', padding: '9px 8px', cursor: 'pointer', fontSize: 14, fontWeight: 700 });
    return <div data-invoices-folder="" style={{ paddingTop: 10, maxWidth: '100%', boxSizing: 'border-box', background: C.panel, minHeight: '100%', color: C.text }}>
        <div role="tablist" aria-label="Invoice Views" style={{ display: 'flex', gap: 4, ...metalWell(C), margin: '0 12px', padding: 3, borderRadius: 12 }}>
            {board && <button type="button" role="tab" aria-selected={shown === 'board'} data-invoice-view="board" style={tab(shown === 'board')} onClick={() => pick('board')}>Balance Board</button>}
            <button type="button" role="tab" aria-selected={shown === 'outstanding'} data-invoice-view="outstanding" style={tab(shown === 'outstanding')} onClick={() => pick('outstanding')}>Outstanding</button>
            <button type="button" role="tab" aria-selected={shown === 'week'} data-invoice-view="week" style={tab(shown === 'week')} onClick={() => pick('week')}>Weekly</button>
        </div>
        {board && <div hidden={shown !== 'board'}>
            <BalanceBoard unionId={clubId} theme={C} active={shown === 'board'} refreshSignal={revision}
                onSelectClub={selectClub} onUnavailable={() => setBoardAllowed(false)} />
        </div>}
        <div hidden={shown !== 'outstanding'}>
            <OutstandingInvoices clubId={clubId} clubName={clubName} userId={userId} theme={C} onLoaded={onLoaded}
                clubFilter={board ? clubFilter : null} onClearFilter={() => setClubFilter(null)}
                onChanged={() => { setRevision(n => n + 1); onInboxChanged?.(); }}
                onRefresh={() => { setRevision(n => n + 1); onInboxChanged?.(); }} refreshSignal={outstandingSignal} />
        </div>
        {shown === 'week' && <InvoiceWeek scopeId={clubId} theme={C} />}
        {shown !== 'week' && <PaidHistory clubId={clubId} isUnion={isUnion} theme={C} refreshSignal={revision} onChanged={() => { setRevision(n => n + 1); setOutstandingSignal(n => n + 1); onInboxChanged?.(); }} />}
    </div>;
}
