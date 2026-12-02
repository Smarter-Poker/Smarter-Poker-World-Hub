import { authedFetch, getAccessToken } from '../../lib/authUtils';

// One transport for every invoice surface in the full messenger. Resolves
// { ok, status, data } for any HTTP answer and rejects only when no answer
// arrived, which is the case a mark-paid retry with the same operation ids
// is for.
export async function receivablesRequest(body) {
    const response = await authedFetch('/api/messenger/receivables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
        body: JSON.stringify(body),
    });
    let data = null;
    try { data = await response.json(); } catch { data = null; }
    return { ok: response.ok, status: response.status, data };
}
