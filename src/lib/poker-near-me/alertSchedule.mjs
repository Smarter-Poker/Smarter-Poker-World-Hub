import { usTodayIsoDates } from './pnmToday.mjs';
import { scheduleRows } from './lobbyGames.mjs';
import { toLeafletLatLng } from './mapPoint.mjs';
import { localRows } from './localDiscovery.mjs';

// The day picker and the alerts clock are independent. For example, an alert
// opened Monday at 23:00 Central needs Tuesday's complete local feed too.
// Date-specific reads include sources omitted from the weekly summary.
export function alertDates(now, frequency) {
    const days = frequency === 'weekly' ? 7 : 1;
    const dates = new Set();
    for (let i = 0; i <= days; i++) {
        for (const date of usTodayIsoDates(new Date(now + i * 86400000))) dates.add(date);
    }
    return [...dates].sort();
}

export async function loadAlertSchedule(lat, lng, radius, dates, signal, read = fetch) {
    if (!toLeafletLatLng(lat,lng) || !Number.isInteger(radius) || radius < 1 || radius > 150 ||
        !Array.isArray(dates) || !dates.length || dates.length > 9) throw new Error('Invalid alert area or calendar');
    const readDate = async date => {
        const params = new URLSearchParams({lat,lng,radius,exact_date:date,compact:1,include_groups:0});
        const response = await read('/api/poker/daily-tournaments?' + params,
            {signal,cache:'no-store'});
        if (!response.ok) throw new Error('Schedule unavailable');
        const body = await response.json();
        if (!body?.success || body.meta?.degraded || body.meta?.truncated || body.stats?.hasMore) {
            throw new Error('Incomplete schedule');
        }
        return scheduleRows(body).filter(row => row.event_date === date);
    };
    // A seven-day horizon can span nine local dates across US zones. Keep
    // concurrency at the existing daily peak and publish only complete reads.
    const pages = [];
    for (let i = 0; i < dates.length; i += 3) {
        if (signal?.aborted) throw new Error('Schedule read cancelled');
        pages.push(...await Promise.all(dates.slice(i, i + 3).map(readDate)));
    }
    return localRows(pages.flat(),{lat,lng},radius);
}
