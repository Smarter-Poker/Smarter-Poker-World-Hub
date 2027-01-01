import React from 'react';

// This week against the week before, from stored figures only.
export default function WeekComparison({ lines, theme: C }) {
    if (!lines?.length) return null;
    const cell = { textAlign: 'right', fontWeight: 400, padding: '6px 0 6px 10px', fontVariantNumeric: 'tabular-nums' };
    return <details data-week-comparison="" style={{ marginTop: 10 }}>
        <summary style={{ cursor: 'pointer', color: C.blue, fontSize: 13 }}>Compared With The Week Before</summary>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginTop: 6 }}>
            <thead><tr style={{ color: C.textSec }}><th scope="col" style={{ textAlign: 'left', fontWeight: 600 }}>Figure</th><th scope="col" style={cell}>This Week</th><th scope="col" style={cell}>Week Before</th></tr></thead>
            <tbody>{lines.map(line => <tr key={line.label} style={{ borderTop: `1px solid ${C.border}` }}>
                <th scope="row" style={{ textAlign: 'left', fontWeight: 400, color: C.textSec }}>{line.label}</th><td style={cell}>{line.now}</td><td style={cell}>{line.before}</td>
            </tr>)}</tbody>
        </table>
    </details>;
}
