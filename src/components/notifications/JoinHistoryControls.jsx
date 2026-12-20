import { useState } from 'react';

const control = {
    background: '#fff', color: '#173455', fontSize: 14, borderRadius: 8, border: '1px solid #c4d0df',
    padding: '6px 10px', minHeight: 40, minWidth: 0, fontWeight: 600, cursor: 'pointer',
};

export default function JoinHistoryControls({ filter, query, compact, grouped, update, toggle, count, more, pending }) {
    const [text, setText] = useState('');
    const layout = (label, name, pressed) => (
        <button type="button" aria-pressed={pressed} onClick={() => toggle(name)}
            style={{ ...control, ...(pressed && { background: '#124ea0', color: '#fff' }) }}>{label}</button>
    );
    const row = { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' };
    return (
        <div role="group" aria-label="Notification Filters" style={{ maxWidth: 680, margin: '0 auto', padding: '10px 12px', background: '#fff', boxSizing: 'border-box' }}>
            <div style={row}>
                <select aria-label="Show Notifications" style={{ ...control, flex: '1 1 148px', maxWidth: '100%' }}
                    value={filter} onChange={e => {
                        const next = e.target.value;
                        if (next === 'all') setText('');
                        update(next, next === 'all' ? '' : query);
                    }}>
                    <option value="all">All Notifications</option>
                    <option value="joins">Club Joins</option>
                    <option value="favorite">Favorite Joins</option>
                    <option value="attention">Action Needed</option>
                    <option value="welcome">Pending Welcomes</option>
                    <option value="ticket">Outstanding Tickets</option>
                    <option value="dismissed">Dismissed Joins</option>
                </select>
                {layout('By Club', 'grouped', grouped)}
                {layout('Compact', 'compact', compact)}
            </div>
            {filter !== 'all' && (
                <>
                    <form role="search" aria-label="Join History" style={{ ...row, marginTop: 8 }}
                        onSubmit={e => { e.preventDefault(); update(filter, text.trim()); }}>
                        <input type="search" maxLength={80} pattern="[^*]*" title="Use The Player Or Club Name Without An Asterisk"
                            style={{ ...control, flex: '1 1 136px', fontSize: 16, fontWeight: 400, cursor: 'text' }}
                            placeholder="Player Or Club At Join" aria-label="Player Or Club At Join" value={text}
                            onChange={e => setText(e.target.value)} />
                        <button style={control} type="submit">Search</button>
                        {query && <button style={control} type="button" onClick={() => { setText(''); update(filter, ''); }}>Clear</button>}
                    </form>
                    <div role="status" style={{ color: '#46566d', fontSize: 13, paddingTop: 8, overflowWrap: 'anywhere' }}>
                        {pending ? 'Loading Join History...' : count + ' Matching Joins' + (query ? ' For “' + query + '”' : '')}
                        {!pending && more && ' · Load More To Check Older Joins'}
                    </div>
                </>
            )}
        </div>
    );
}
