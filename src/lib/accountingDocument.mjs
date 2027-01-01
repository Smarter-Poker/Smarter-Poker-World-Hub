// One invoice or statement as a document of its own: a spreadsheet (CSV) and a
// clean page to print or save as PDF. Printing used to print the whole
// messenger screen. Pure builders first; the two browser helpers are at the end.
import { invoiceComparison, invoiceDueLabel, invoiceHeadline, invoiceStatusDisplay, invoiceTimeLabel, invoiceWeekLabel, formatInvoiceAmount,
    receiptActorName, weeklyInvoiceCalculation } from './invoiceDisplay.mjs';
import { statementComparison, statementDocumentLine, statementHeadline, statementWeekLabel } from './statementDisplay.mjs';

const number = value => (value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Math.round(Number(value) * 100) / 100 : null);
const comparison = lines => ({ title: 'Compared With The Week Before', columns: ['Figure', 'This Week', 'Week Before'], rows: lines.map(line => [line.label, line.now, line.before]) });

export function invoiceDocument(row) {
    if (!row) return null;
    const lines = weeklyInvoiceCalculation(row) || (Array.isArray(row.details) ? row.details : []);
    const receipts = Array.isArray(row.receipts) ? row.receipts : [];
    return {
        name: row.number || 'Invoice',
        title: [row.title || 'Invoice', row.number].filter(Boolean).join(' · '),
        headline: invoiceHeadline(row),
        facts: [['Week', invoiceWeekLabel(row.period_start, row.period_end)], ['Due', invoiceDueLabel(row.due_at)], ['Status', invoiceStatusDisplay(row).label],
            ['Owed', number(row.owed)], ['Paid', number(row.paid)], ['Remaining', number(row.remaining)]].filter(([, value]) => value !== null && value !== undefined),
        tables: [
            { title: 'How This Was Calculated', columns: ['Line', 'Chips'], rows: lines.map(line => [line.label, number(line.amount)]) },
            { title: 'Payments', columns: ['Recorded', 'By', 'Chips', 'Reference'], rows: receipts.flatMap(receipt => [
                [invoiceTimeLabel(receipt.received_at), receiptActorName(receipt), number(receipt.original_amount ?? receipt.amount), receipt.reference || ''],
                ...(Array.isArray(receipt.corrections) ? receipt.corrections : []).map(entry => [invoiceTimeLabel(entry.corrected_at), receiptActorName(entry), number(entry.corrected_amount), `Corrected: ${entry.reason || ''}`]),
            ]) },
            comparison(invoiceComparison(row)),
        ].filter(table => table.rows.length > 0),
    };
}

// `statement` must be the full one, with every person under every sub agent.
export function statementDocument(statement) {
    if (statement?.available !== true) return null;
    const t = statement.totals || {};
    const people = (Array.isArray(statement.lines) ? statement.lines : []).flatMap(line => {
        const members = Array.isArray(line.members) ? line.members : [];
        return members.length > 1 ? members.map(member => ({ ...member, under: line.name })) : [{ ...line, under: '' }];
    });
    return {
        name: `Weekly Statement ${statement.agent?.name || 'Agent'}`,
        title: `Weekly Statement · ${statement.agent?.name || 'Agent'} · ${statement.club?.name || 'Club'}`,
        headline: statementHeadline(statement),
        facts: [['Week', statementWeekLabel(statement)], ['Document', statementDocumentLine(statement)]].filter(([, value]) => value),
        tables: [
            { title: 'Totals', columns: ['Figure', 'Chips'], rows: [['Player Result (Won Is Positive)', t.win_loss], ['Cash Rake', t.cash_rake], ['Tournament Rake', t.tournament_rake], ['Total Rake', t.total_rake],
                ['Rakeback On Your Own Play', t.own_play_commission], ['Rakeback On Your Downline', t.downline_commission], ['Your Rakeback Earned', t.rakeback_earned], ['Passed To Sub Agents', t.passed_to_sub_agents],
                ['Players Rakeback Paid', t.players_rakeback_paid], ['Net You Keep', t.net_kept]].map(([label, value]) => [label, number(value)]).filter(([, value]) => value !== null) },
            { title: 'Everyone In Your Downline', columns: ['Name', 'Under', 'Won Or Lost', 'Cash Rake', 'Tournament Rake', 'Total Rake', 'Rakeback', 'Agent Rakeback', 'Hands', 'Tournaments'],
                rows: people.map(p => [p.name || 'Player', p.under, number(p.win_loss), number(p.cash_rake), number(p.tournament_rake), number(p.rake), number(p.rakeback), number(p.agent_rakeback), Number(p.hands) || 0, Number(p.tournaments) || 0]) },
            comparison(statementComparison(statement)),
        ].filter(table => table.rows.length > 0),
    };
}

// Player names are typed by players. A leading = + - @ would run as a formula.
function csvCell(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') return String(value);
    const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function documentCsv(doc) {
    const rows = [[doc.title], ...(doc.headline ? [[doc.headline]] : []), ...doc.facts];
    for (const table of doc.tables) rows.push([], [table.title], table.columns, ...table.rows);
    return `\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const shown = value => (typeof value === 'number' ? (Number.isInteger(value) ? value.toLocaleString('en-US') : formatInvoiceAmount(value)) : value);
const money = column => /Chips|Rake|Won Or Lost|Rakeback/.test(column);

export function documentHtml(doc) {
    const cell = (value, column) => `<td${typeof value === 'number' ? ' class="n"' : ''}>${escape(typeof value === 'number' && money(column) ? formatInvoiceAmount(value) : shown(value))}</td>`;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(doc.name)}</title><style>
body{font:14px/1.45 system-ui,sans-serif;color:#111;background:#fff;margin:24px auto;max-width:900px;padding:0 16px}h1{font-size:20px;margin:0}h2{font-size:15px;margin:24px 0 6px}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:5px 6px;border-bottom:1px solid #ccc;vertical-align:top}th.n,td.n{text-align:right;font-variant-numeric:tabular-nums}
thead{display:table-header-group}tr{break-inside:avoid}button{font:inherit;padding:8px 14px;margin:0 0 16px}@media print{button{display:none}body{margin:0}}</style></head><body>
<button type="button">Print Or Save As PDF</button><h1>${escape(doc.title)}</h1>${doc.headline ? `<p><strong>${escape(doc.headline)}</strong></p>` : ''}
<table><tbody>${doc.facts.map(([label, value]) => `<tr><th scope="row">${escape(label)}</th><td>${escape(typeof value === 'number' ? `${formatInvoiceAmount(value)} Chips` : value)}</td></tr>`).join('')}</tbody></table>
${doc.tables.map(table => `<h2>${escape(table.title)}</h2><table><thead><tr>${table.columns.map(column => `<th scope="col"${money(column) || column === 'Hands' || column === 'Tournaments' ? ' class="n"' : ''}>${escape(column)}</th>`).join('')}</tr></thead><tbody>${table.rows.map(row => `<tr>${row.map((value, i) => cell(value, table.columns[i])).join('')}</tr>`).join('')}</tbody></table>`).join('')}
</body></html>`;
}

export function downloadCsv(doc) {
    const url = URL.createObjectURL(new Blob([documentCsv(doc)], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `${doc.name.replace(/[^A-Za-z0-9._ -]+/g, '-')}.csv` });
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// The window opens inside the tap, before anything is loaded, or the browser
// blocks it. `load` may take a moment for a statement with a big downline.
export async function openDocument(load) {
    const view = window.open('', '_blank');
    if (!view) throw new Error('Your Browser Blocked The New Tab. Allow Pop-Ups To Print Or Save.');
    try {
        view.document.write('<p style="font:14px system-ui">Preparing Your Document...</p>');
        const html = documentHtml(await load());
        view.document.open(); view.document.write(html); view.document.close();
        // Attached here: the site's content policy blocks a handler written in the page.
        view.document.querySelector('button').onclick = () => view.print();
    } catch (failure) { view.close(); throw failure; }
}
