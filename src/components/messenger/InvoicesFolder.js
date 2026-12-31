import React, { useState } from 'react';
import OutstandingInvoices from './OutstandingInvoices';
import BalanceBoard from './BalanceBoard';
import PaidHistory from './PaidHistory';

// The Messenger Invoices folder. A union workspace whose owner, co-owner or
// admin is reading gets a Balance Board / Outstanding toggle; tapping a club
// on the board opens Outstanding narrowed to that club so it can be marked
// paid there. Paid History sits under both views in every workspace.
// onInboxChanged reloads the inbox, which owns the red count on the Invoices tab.
export default function InvoicesFolder({ clubId, clubName = '', userId = null, theme: C, onInboxChanged = null }) {
    const [isUnion, setIsUnion] = useState(false);
    const [boardAllowed, setBoardAllowed] = useState(true);
    const [view, setView] = useState('outstanding');
    const [chosen, setChosen] = useState(false);
    const [clubFilter, setClubFilter] = useState(null);
    const [revision, setRevision] = useState(0);
    const [outstandingSignal, setOutstandingSignal] = useState(0);
    const board = isUnion && boardAllowed;
    const shown = board ? view : 'outstanding';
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
    const tab = active => ({ flex: '1 1 0', padding: '8px 10px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 700,
        background: active ? C.blue : 'transparent', color: active ? '#fff' : C.text });
    return <div data-invoices-folder="" style={{ maxWidth: '100%', boxSizing: 'border-box' }}>
        {board && <div role="tablist" aria-label="Invoice Views" style={{ display: 'flex', gap: 4, margin: '10px 12px 0', padding: 3, border: `1px solid ${C.border}`, borderRadius: 10, background: C.card }}>
            <button type="button" role="tab" aria-selected={shown === 'board'} data-invoice-view="board" style={tab(shown === 'board')} onClick={() => pick('board')}>Balance Board</button>
            <button type="button" role="tab" aria-selected={shown === 'outstanding'} data-invoice-view="outstanding" style={tab(shown === 'outstanding')} onClick={() => pick('outstanding')}>Outstanding</button>
        </div>}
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
        <PaidHistory clubId={clubId} isUnion={isUnion} theme={C} refreshSignal={revision} onChanged={() => { setRevision(n => n + 1); setOutstandingSignal(n => n + 1); onInboxChanged?.(); }} />
    </div>;
}
