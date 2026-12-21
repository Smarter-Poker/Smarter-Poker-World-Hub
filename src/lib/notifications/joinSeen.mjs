// A visible join and the two worker scopes share a bounded origin ledger.
// The server's read bit is authoritative across devices. This also handles
// a push already in transit to the browser as the card enters the viewport.
export async function markJoinSeenInWorker(id, browser = window) {
    if (!/^[a-f0-9-]{36}$/i.test(id) || !browser.navigator?.serviceWorker) return;
    const remember = async () => {
        try {
            const cache = await browser.caches.open('sp-join-display-v1');
            const key = '/push/club-join-receipts';
            const state = await cache.match(key);
            const recent = state ? (await state.json()).filter(r => Date.now() - r.at < 86400000) : [];
            if (!recent.some(r => r.id === id)) {
                recent.push({ id, at: Date.now() });
                await cache.put(key, new Response(JSON.stringify(recent.slice(-256))));
            }
        } catch { /* Some private sessions disable Cache Storage. */ }
        const registrations = await browser.navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map(async reg => {
            const tag = 'club-join:' + id;
            const notices = await reg.getNotifications({ tag });
            for (const notice of notices) if (notice.tag === tag) notice.close();
        }));
    };
    try {
        const locks = browser.navigator.locks;
        if (locks?.request) await locks.request('sp-join-display', remember);
        else await remember();
    } catch { /* These device APIs are optional. Keep the server read. */ }
}

// A read or device handoff must also withdraw banners already displayed
// outside the page. Other notifications on this origin are left intact.
export async function closeJoinBanners(ids, browser = window) {
    const wanted = ids ? new Set(ids.map(id=>'club-join:'+id)) : null;
    try {
        const registrations = await browser.navigator.serviceWorker?.getRegistrations();
        await Promise.allSettled((registrations || []).map(async registration=>{
            for (const notice of await registration.getNotifications()) {
                if (/^club-join:[0-9a-f-]{36}$/i.test(notice.tag) && (!wanted || wanted.has(notice.tag))) notice.close();
            }
        }));
    } catch { /* Browsers may deny access to lock-screen notifications. */ }
}
