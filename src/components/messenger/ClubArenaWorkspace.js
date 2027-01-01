import React from 'react';

export default function ClubArenaWorkspace({ clubs, open, clubId, folder, onEnter, onExit, onFolder, unreadCounts, attentionCounts, clubUnread, noticeBoardUnread, clubNoticeUnread, theme: C }) {
    if (!clubs.length) return null;
    const club = clubs.find(c => c.id === clubId);
    const activeClubId = club ? club.id : null;
    const button = { background: C.card, color: C.text, border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 8px', cursor: 'pointer', font: 'inherit' };
    const badge = (count, label = 'Unread') => count > 0 ? <span key="tab-badge" aria-label={`${count} ${label}`} style={{ display: 'inline-block', marginLeft: 6, minWidth: 20, padding: '1px 5px', borderRadius: 12, background: C.red || '#E4405F', color: '#fff', fontSize: 12, fontWeight: 700 }}>{count > 99 ? '99+' : count}</span> : null;
    const effectiveClubUnread = activeClubId && unreadCounts !== undefined && unreadCounts !== null
        ? { ...(clubUnread || {}), [activeClubId]: unreadCounts }
        : (clubUnread || {});
    const effectiveClubNoticeUnread = activeClubId && noticeBoardUnread !== undefined && noticeBoardUnread !== null
        ? { ...(clubNoticeUnread || {}), [activeClubId]: Number(noticeBoardUnread || 0) }
        : (clubNoticeUnread || {});
    const clubIds = new Set([...Object.keys(effectiveClubUnread), ...Object.keys(effectiveClubNoticeUnread)]);
    let clubTotal = 0;
    for (const id of clubIds) {
        clubTotal += (effectiveClubUnread[id]?.messages || 0)
            + (effectiveClubUnread[id]?.invoices || 0)
            + (effectiveClubNoticeUnread[id] || 0);
    }
    const activeNoticeUnread = noticeBoardUnread !== undefined && noticeBoardUnread !== null
        ? Number(noticeBoardUnread || 0)
        : Number(effectiveClubNoticeUnread[activeClubId] || 0);
    return <section aria-label="Club Arena" style={{ padding: '8px 16px 12px', borderBottom: `1px solid ${C.border}` }}>
        <button type="button" aria-expanded={open} aria-controls="club-arena-workspace"
            style={{ ...button, width: '100%', textAlign: 'left', fontWeight: 700 }}
            onClick={() => open ? onExit() : onEnter(clubs[0])}>
            <span key="club-arena-label">♠ Club Arena </span>{badge(clubTotal)}<span key="club-arena-chevron" style={{ float: 'right' }}>{open ? '▾' : '▸'}</span>
        </button>
        {open && <div id="club-arena-workspace" style={{ paddingTop: 10 }}>
            <label style={{ display: 'block', color: C.textSec, fontSize: 12 }}>
                Your Club
                <select aria-label="Your Club" value={clubId || ''} onChange={e => onEnter(clubs.find(c => c.id === e.target.value))}
                    style={{ ...button, width: '100%', marginTop: 5 }}>
                    {clubs.map(c => {
                        const count = (effectiveClubUnread[c.id]?.messages || 0) + (effectiveClubUnread[c.id]?.invoices || 0) + (effectiveClubNoticeUnread[c.id] || 0);
                        return <option key={c.id} value={c.id}>{c.name}{c.closed ? ' (Closed)' : ''}{count > 0 ? ` (${count} Unread)` : ''}</option>;
                    })}
                </select>
            </label>
            <div role="tablist" aria-label="Club Arena Inbox" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 10 }}>
                {['messages', 'invoices', 'statements', ...(club?.canAccessNoticeBoard === false ? [] : ['notice-board'])].map(tab => <button key={tab} type="button" role="tab"
                    aria-selected={folder === tab} onClick={() => onFolder(tab)}
                    style={{ ...button, flex: 1, fontSize: 12, color: folder === tab ? C.blue : C.text, borderColor: folder === tab ? C.blue : C.border }}>
                    {tab === 'notice-board' ? 'Notice Board' : tab === 'statements' ? 'Statements' : tab === 'invoices' ? 'Invoices' : 'Messages'}
                    {['messages', 'invoices'].includes(tab) && badge(tab === 'invoices' ? (attentionCounts?.invoices ?? unreadCounts?.invoices) : unreadCounts?.messages,
                        tab === 'invoices' && attentionCounts?.invoices !== undefined ? 'Needs Attention' : 'Unread')}
                    {tab === 'notice-board' && badge(activeNoticeUnread, 'Unread')}
                </button>)}
            </div>
            {folder === 'invoices' && <p style={{ fontSize: 12, lineHeight: 1.5, color: C.textSec, margin: '10px 0 0' }}>
                {club?.canManage ? 'Club Invoices And Invoice Discussions' : 'Your Invoices And Invoice Discussions'}
            </p>}
        </div>}
    </section>;
}
