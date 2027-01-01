import React, { useState } from 'react';
import { downloadCsv, openDocument } from '../../lib/accountingDocument.mjs';

// Print / Save As PDF and Spreadsheet for one invoice or statement. `load`
// returns the document, now or after reading the full statement.
export default function DocumentActions({ load, theme: C }) {
    const [error, setError] = useState('');
    const style = { background: 'transparent', border: 'none', padding: 0, color: C.textSec, fontSize: 12, cursor: 'pointer' };
    const run = action => async () => {
        setError('');
        try { await action(); } catch (failure) { setError(failure?.message || 'The Document Could Not Be Made. Please Retry.'); }
    };
    if (typeof window === 'undefined') return null;
    return <>
        <button type="button" data-invoice-action="print" style={style} onClick={run(() => openDocument(load))}>Print / Save PDF</button>
        <button type="button" data-invoice-action="csv" style={style} onClick={run(async () => downloadCsv(await load()))}>Spreadsheet</button>
        {error && <span role="alert" style={{ fontSize: 12, width: '100%' }}>{error}</span>}
    </>;
}
