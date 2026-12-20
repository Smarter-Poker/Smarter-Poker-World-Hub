// A visible notification can come from either inbox. Never send synthetic
// poker IDs to the social endpoint, or treat a failed write as a read receipt.
export async function persistNotificationReads(ids, token, request = fetch) {
    const unique = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && id.trim().length > 0))];
    if (!unique.length) return [];
    if (typeof token !== 'string' || !token.trim()) {
        throw Object.assign(new Error('Read Status Could Not Be Saved'), { savedIds: [] });
    }
    const savedIds = [];
    const failures = [];
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const save = async (url, method, body, batch) => {
        try {
            const response = await request(url, { method, headers, body: JSON.stringify(body), keepalive: true });
            const receipt = await response.json();
            if (!response.ok || receipt?.success !== true) throw new Error('Read Status Could Not Be Saved');
            savedIds.push(...batch);
        } catch (error) { failures.push(error); }
    };
    const social = unique.filter(id => !id.startsWith('poker-'));
    for (let start = 0; start < social.length; start += 200) {
        const batch = social.slice(start, start + 200);
        await save('/api/notifications/mark-read', 'POST', { ids: batch }, batch);
    }
    const poker = unique.filter(id => id.startsWith('poker-'));
    for (let start = 0; start < poker.length; start += 4) {
        await Promise.all(poker.slice(start, start + 4).map(id =>
            save('/api/poker/notifications', 'PUT', { notification_id: id.slice(6) }, [id])));
    }
    // Every launched request has settled before reporting the subset acknowledged.
    // A retry remains an explicit user action and cannot replay an unknown batch.
    if (failures.length) throw Object.assign(new Error('Read Status Could Not Be Saved'), { savedIds });
    return savedIds;
}

// Mark ALL unread notifications read across both social and poker/page inboxes
// (not just the 60 rows loaded on page 1) so the header badge actually clears.
export async function persistMarkAllNotificationsRead(token, request = fetch) {
    if (typeof token !== 'string' || !token.trim()) {
        throw Object.assign(new Error('Read Status Could Not Be Saved'), { socialSaved: false, pokerSaved: false });
    }
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const [socialRes, pokerRes] = await Promise.all([
        request('/api/notifications/mark-read', { method: 'POST', headers, body: JSON.stringify({}), keepalive: true }),
        request('/api/poker/notifications', { method: 'PUT', headers, body: JSON.stringify({ mark_all: true }), keepalive: true }),
    ]);
    const socialReceipt = await socialRes.json().catch(() => null);
    const pokerReceipt = await pokerRes.json().catch(() => null);
    const socialSaved = Boolean(socialRes.ok && socialReceipt?.success === true);
    const pokerSaved = Boolean(pokerRes.ok && pokerReceipt?.success === true);
    if (!socialSaved || !pokerSaved) {
        throw Object.assign(new Error('Read Status Could Not Be Saved'), { socialSaved, pokerSaved });
    }
    return true;
}
