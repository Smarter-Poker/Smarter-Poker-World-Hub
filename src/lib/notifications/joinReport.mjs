const quote = value => {
    const raw = String(value ?? '').replace(/[\r\n\t]/g, ' ');
    return '"' + (/^[\s\u0000-\u001f]*[-+=@]/u.test(raw) ? "'" : '') + raw.replaceAll('"','""') + '"';
};

export function joinReportCsv(report) {
    const rows = [['Admission','Confirmed UTC','Club','Player ID','Player','Entry','Reason','Returning','Recipient','Role',
        'State','Suppression','Push','Queued','Sent','Opened','Welcomed','Device','Route','Outcome','Received','Displayed','Device Opened','Display ms']];
    for (const e of report.rows) {
        for (const d of e.deliveries?.length ? e.deliveries : [{}]) {
            for (const r of d.devices?.length ? d.devices : [{}]) {
                rows.push([e.admission_id,e.confirmed_at,e.club,e.player_number,e.player,e.entry_point,e.reason,e.returning,
                    d.recipient,d.recipient_role,d.state,d.suppression,d.push_status,d.queued_at,d.sent_at,d.opened_at,d.welcome_sent_at,
                    r.registration,r.route,r.outcome,r.received_at,r.displayed_at,r.opened_at,r.display_ms]);
            }
        }
    }
    return rows.map(row=>row.map(quote).join(',')).join('\r\n');
}

export function joinReportSearch(form, last) {
    const params = new URLSearchParams({ view: 'join-report' });
    for (const key of ['from','through','club','player']) params.set(key,String(form.get(key) || '').trim());
    // PostgreSQL's cursor can carry microseconds. Date would silently drop them.
    if (last) {
        params.set('before',last.confirmed_at);
        params.set('cursor',last.admission_id);
    }
    return params.toString();
}

export function delayFromJoin(confirmed, time) {
    if (!confirmed || !time) return 'Unconfirmed';
    const ms = Date.parse(time) - Date.parse(confirmed);
    if (!Number.isFinite(ms) || ms < 0) return 'Timing Unavailable';
    if (ms < 1000) return ms + ' ms';
    if (ms < 60000) return (ms/1000).toFixed(1) + ' s';
    return Math.round(ms/60000) + ' min';
}
