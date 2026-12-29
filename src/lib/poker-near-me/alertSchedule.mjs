import { usTodayIsoDates } from './pnmToday.mjs';
import { scheduleRows } from './lobbyGames.mjs';
import { toLeafletLatLng } from './mapPoint.mjs';
import { localRows } from './localDiscovery.mjs';

// The day picker and the alerts clock are independent. For example, an alert
// opened Monday at 23:00 Central needs Tuesday's complete local feed too.
// Date-specific reads include sources omitted from the weekly summary.
export function alertDates(now) {
    return [...new Set([...usTodayIsoDates(new Date(now)), ...usTodayIsoDates(new Date(now + 86400000))])].sort();
}

export async function loadAlertSchedule(lat, lng, radius, dates, signal, read = fetch) {
    if (!toLeafletLatLng(lat,lng) || !Number.isInteger(radius) || radius < 1 || radius > 150 ||
        !dates.length || dates.length > 4) throw new Error('Invalid alert area or calendar');
    const pages = await Promise.all(dates.map(async date => {
        const params = new URLSearchParams({lat,lng,radius,exact_date:date,compact:1,include_groups:0});
        const response = await read('/api/poker/daily-tournaments?' + params,
            {signal,cache:'no-store'});
        if (!response.ok) throw new Error('Schedule unavailable');
        const body = await response.json();
        if (!body?.success || body.meta?.degraded || body.meta?.truncated || body.stats?.hasMore) {
            throw new Error('Incomplete schedule');
        }
        return scheduleRows(body).filter(row => row.event_date === date);
    }));
    return localRows(pages.flat(),{lat,lng},radius);
}
