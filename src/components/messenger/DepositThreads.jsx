import React from 'react';
import Link from 'next/link';
import { filteredDeposits } from '../../lib/messenger/depositThreads.mjs';

const button = theme => ({
    minHeight: 40, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    border: '1px solid ' + theme.border, borderRadius: 10, background: theme.bg, cursor: 'pointer',
    color: theme.text, fontSize: 14, fontWeight: 600, padding: '6px 12px', textDecoration: 'none',
});

export function DepositFilter({ inbox, theme }) {
    const count = inbox.index.byThread.size;
    if (!count && !inbox.filtered && !inbox.error) return null;
    const unread = [...inbox.index.byThread.values()].filter(row => row.unread).length;
    if (inbox.error && !inbox.filtered) {
        return <button type="button" onClick={inbox.refresh} style={button(theme)}>Retry Deposits</button>;
    }
    return (
        <button type="button" onClick={inbox.toggle} aria-pressed={inbox.filtered}
            style={{ ...button(theme), background: inbox.filtered ? '#0759af' : theme.bg, color: inbox.filtered ? '#fff' : theme.text }}>
            <span>{inbox.filtered ? 'All Messages' : 'Deposits'}</span>
            {!inbox.filtered && unread > 0 && <span aria-label={unread + ' Unread'} style={{
                background: '#be1635', color: '#fff', marginLeft: 6, padding: '2px 6px', borderRadius: 16,
            }}>{unread}</span>}
        </button>
    );
}

export function DepositList({ inbox, onOpen, onPin, pins, query, unreadOnly, theme }) {
    const rows = filteredDeposits(inbox.index, pins, query, unreadOnly);
    return (
        <section aria-label="First Deposit Requests" style={{ padding: '0 16px', color: theme.text }}>
            <strong>First Deposit Requests</strong>
            {inbox.error
                ? <div role="alert">Requests Unavailable <button type="button" style={button(theme)} onClick={inbox.refresh}>Retry</button></div>
                : !rows.length && <p role="status">No Matching Requests</p>}
            {rows.map(row => (
                <div key={row.conversation_id} style={{ display: 'flex', alignItems: 'center', gap: 6,
                    padding: '8px 0', borderBottom: '1px solid ' + theme.border }}>
                    <button type="button" onClick={() => onOpen(row)} style={{
                        ...button(theme), display: 'block', flex: 1, minWidth: 0, textAlign: 'left',
                        background: row.unread ? '#0759af' : theme.bg, color: row.unread ? '#fff' : theme.text,
                    }}>
                        <span data-user-content style={{ display: 'block', overflowWrap: 'anywhere' }}>
                            {row.username ? '@' + row.username : row.display_name || 'Player'}
                        </span>
                        <span style={{ fontSize: 13 }}>{row.unread ? 'Unread Request' : 'Open Request'}</span>
                    </button>
                    <button type="button" style={button(theme)} aria-pressed={pins.includes(row.conversation_id)}
                        onClick={() => onPin(row.conversation_id)}>
                        {pins.includes(row.conversation_id) ? 'Unpin' : 'Pin'}
                    </button>
                </div>
            ))}
        </section>
    );
}

const replies = [
    ['Acknowledge', 'Thanks for your first deposit request. I’ll check the offer and get back to you here.'],
    ['Next Steps', 'Open Promotions and review the First Deposit Bonus terms. Please keep bank details and passwords out of chat.'],
];

export function DepositCard({ receipt, theme, onDraft }) {
    if (!receipt) return null;
    return (
        <section aria-label="First Deposit Bonus" style={{ margin: '6px 12px 6px 40px', padding: 10,
            border: '1px solid ' + theme.border, borderRadius: 12, background: theme.card, color: theme.text }}>
            <strong style={{ fontSize: 15 }}>First Deposit Bonus</strong>
            <p style={{ margin: '4px 0 8px', fontSize: 13, color: theme.textSec }}>Request Only. Review Your Reply Before Sending.</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {receipt.username && <Link href={'/hub/user/' + encodeURIComponent(receipt.username)} style={button(theme)}>Profile</Link>}
                {replies.map(([label, text]) =>
                    <button key={label} type="button" onClick={() => onDraft(text)} style={button(theme)}>{label}</button>)}
            </div>
        </section>
    );
}
