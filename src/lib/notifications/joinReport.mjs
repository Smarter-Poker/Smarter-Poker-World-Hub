const quote = value => {
    const raw = String(value ?? '').replace(/[\r\n\t]/g, ' ');
    return '"' + (/^[\s\u0000-\u001f]*[-+=@]/u.test(raw) ? "'" : '') + raw.replaceAll('"','""') + '"';
};

export function joinReportCsv(report) {
    const rows = [['Admission','Confirmed UTC','Club','Player ID','Player','Entry','Reason','Returning','Recipient','Role',
        'State','Suppression','Push','Queued','Sent','Opened','Welcomed','Device','Route','Outcome','Received','Displayed','Device Opened','Display ms',
        'Read','Dismissed','Attempted','Finished','Transport','Platform','Suppressed Reason','Acknowledgements','Receipt Expected']];
    for (const e of report.rows) {
        for (const d of e.deliveries?.length ? e.deliveries : [{}]) {
            for (const r of d.devices?.length ? d.devices : [{}]) {
                rows.push([e.admission_id,e.confirmed_at,e.club,e.player_number,e.player,e.entry_point,e.reason,e.returning,
                    d.recipient,d.recipient_role,d.state,d.suppression,d.push_status,d.queued_at,d.sent_at,d.opened_at,d.welcome_sent_at,
                    r.registration,r.route,r.outcome,r.received_at,r.displayed_at,r.opened_at,r.display_ms,
                    d.read_at,d.dismissed_at,r.started_at,r.finished_at,r.transport,r.platform,r.suppressed_reason,r.ack_count,r.receipt_expected]);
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
    return formatJoinTime(ms);
}

const msBetween = (from,to) => {
    if (typeof from !== 'string' || typeof to !== 'string') return null;
    const ms = Date.parse(to) - Date.parse(from);
    return Number.isFinite(ms) && ms >= 0 ? ms : null;
};

export function formatJoinTime(ms) {
    if (!Number.isFinite(ms)) return 'Unknown';
    if (ms < 1000) return ms + ' ms';
    if (ms < 60000) return (ms/1000).toFixed(1) + ' s';
    if (ms < 3600000) return (ms/60000).toFixed(1) + ' min';
    return (ms/3600000).toFixed(1) + ' h';
}

export function registrationEvidence(device,delivery,observedAt,confirmedAt) {
    const suppressed = Boolean(device.suppressed_reason);
    const expected = device.transport === 'webpush' && device.receipt_expected === true;
    const accepted = device.outcome === 'accepted' && !suppressed;
    const elapsed = msBetween(device.finished_at,observedAt);
    const displayMs = msBetween(confirmedAt,device.displayed_at);
    const missingReceipt = !device.received_at && !device.displayed_at;
    return {
        suppressed,
        noProof: accepted && missingReceipt && (!expected || elapsed == null),
        missing: accepted && expected && elapsed > 300000 && missingReceipt,
        repeatedAck: Number(device.ack_count) > 1,
        afterRead: msBetween(delivery.read_at,device.displayed_at) > 0,
        afterDismissal: msBetween(delivery.dismissed_at,device.displayed_at) > 0,
        slow: displayMs > 3000,
        stale: displayMs > 60000,
    };
}

// Use nearest-rank percentiles over this bounded page. A single provider
// response can represent several registrations. Count it once per notice.
// OS acknowledgements are server observations, not device-side timestamps.
export const timingLabels = {
    queue: 'Join To Queue',
    post: 'Queue To Sent',
    dispatch: 'Queue To Device Attempt',
    provider: 'Attempt To Provider Response',
    receive: 'Acceptance To Receipt',
    receiptToDisplay: 'Separate Receipt To Display Acknowledgement',
    display: 'Join To Display Acknowledgement',
    deviceOpen: 'Display To Device Open',
    read: 'Join To Read',
    welcome: 'Join To Welcome',
};

export function joinTiming(report) {
    const stages = Object.fromEntries(Object.keys(timingLabels).map(key => [key,[]]));
    const counts = { notices:0, registrations:0, displayed:0, multiDisplay:0, suppressed:0, noProof:0, missing:0,
        repeatedAck:0, afterRead:0, afterDismissal:0, slow:0, stale:0 };
    for (const event of report.rows) {
        for (const d of event.deliveries || []) {
            counts.notices++;
            stages.queue.push(msBetween(event.confirmed_at,d.queued_at));
            stages.post.push(msBetween(d.queued_at,d.sent_at));
            stages.read.push(msBetween(event.confirmed_at,d.read_at));
            stages.welcome.push(msBetween(event.confirmed_at,d.welcome_sent_at));
            const displayed = new Set();
            for (const r of d.devices || []) {
                counts.registrations++;
                if (r.displayed_at && r.registration) displayed.add(r.registration);
                for (const [flag,active] of Object.entries(registrationEvidence(r,d,report.observedAt,event.confirmed_at))) {
                    if (active) counts[flag]++;
                }
                stages.dispatch.push(msBetween(d.queued_at,r.started_at));
                stages.provider.push(msBetween(r.started_at,r.finished_at));
                stages.receive.push(r.outcome === 'accepted' ? msBetween(r.finished_at,r.received_at) : null);
                // A single displayed callback sets both timestamps in one write.
                stages.receiptToDisplay.push(msBetween(r.received_at,r.displayed_at) || null);
                stages.display.push(msBetween(event.confirmed_at,r.displayed_at));
                stages.deviceOpen.push(msBetween(r.displayed_at,r.opened_at));
            }
            counts.displayed += displayed.size;
            if (displayed.size > 1) counts.multiDisplay++;
        }
    }
    for (const [key,values] of Object.entries(stages)) {
        const samples = values.filter(Number.isFinite).sort((a,b) => a-b);
        const percentile = p => samples[Math.ceil(samples.length*p/100)-1] ?? null;
        stages[key] = {count:samples.length,unknown:values.length-samples.length,
            p50:percentile(50),p95:percentile(95),p99:percentile(99),max:percentile(100)};
    }
    return {stages,counts};
}
