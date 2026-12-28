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
    for (let start = 0; start < poker.length; start += 200) {
        const batch = poker.slice(start, start + 200);
        const body = batch.length === 1
            ? { notification_id: batch[0].slice(6) }
            : { notification_ids: batch.map(id => id.slice(6)) };
        await save('/api/poker/notifications', 'PUT', body, batch);
    }
    // Every launched request has settled before reporting the subset acknowledged.
    // A retry remains an explicit user action and cannot replay an unknown batch.
    if (failures.length) throw Object.assign(new Error('Read Status Could Not Be Saved'), { savedIds });
    return savedIds;
}

export async function changeNotificationCenter(token, change, request=fetch) {
    if (!token) throw new Error('Sign In Required');
    const response = await request('/api/notifications/center', {
        method:change?'POST':'GET',
        headers:{ 'Content-Type':'application/json', Authorization:'Bearer '+token },
        body:change ? JSON.stringify(change) : undefined,
        cache:'no-store', keepalive:!!change, signal:globalThis.AbortSignal?.timeout?.(15000),
    });
    const receipt = await response.json();
    if ((!response.ok && response.status!==409) || !Number.isSafeInteger(receipt?.revision) ||
        receipt.conflict !== (response.status===409) || (change && !receipt.conflict && receipt.revision!==change.revision+1)) {
        throw new Error('Could Not Confirm Notification Changes');
    }
    return receipt;
}

export async function persistMarkAllNotificationsRead(token, request = fetch, revision) {
    if (typeof token !== 'string' || !token.trim()) {
        throw Object.assign(new Error('Read Status Could Not Be Saved'), { socialSaved: false, pokerSaved: false });
    }
    // One atomic write covers both personal and followed-page inboxes.
    // Other bells do not hold a revision. Read it before deciding to mark,
    // and refuse a stale write instead of clearing the badge speculatively.
    const explicit = Number.isSafeInteger(revision);
    const expected = explicit ? revision : (await changeNotificationCenter(token,null,request)).revision;
    const receipt = await changeNotificationCenter(token,{command:'mark',revision:expected},request);
    if (explicit) return receipt;
    if (receipt.conflict) throw new Error('Inbox Changed. Try Again.');
    return true;
}
