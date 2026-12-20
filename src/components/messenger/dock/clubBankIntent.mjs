// Hub's Club Bank subset of Club Arena services/AgentWalletIntent.ts.
// Storage name, digest, lock and acknowledgement must work across both clients.
// Only a hash and an operation UUID are saved. Unknown outcomes keep that ID.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const submissions = new Map();

export function confirmedAgentWalletReceipt(row, amount, kind, destination) {
    return kind === 'club_bank_send' && row?.success === true &&
        UUID.test(row.transaction_id) && row.amount === amount && row.destination === destination &&
        Number.isFinite(row.bank_after) && row.bank_after >= 0 &&
        Number.isFinite(row.recipient_balance_after) && row.recipient_balance_after >= 0;
}

export function runAgentWalletOperation({ userId, clubId, targetId, kind, amount, destination }, submit) {
    if (!['club_bank_send', 'club_bank_claim'].includes(kind) || !Number.isFinite(amount) || amount <= 0 || amount > 1e9 ||
        Math.round(amount * 100) / 100 !== amount) throw new Error('Invalid Club Bank Transfer');
    const scope = JSON.stringify([
        userId.toLowerCase(), clubId.toLowerCase(), targetId.toLowerCase(),
        kind, 'club_chips', amount.toFixed(2), ...(destination === 'player_wallet' ? [] : [destination]),
    ]);
    if (submissions.has(scope)) return submissions.get(scope);
    const request = (async () => {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(scope));
        const key = 'smarter-poker:agent-wallet-operation:v1:' +
            Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
        const operationId = await navigator.locks.request(key, { mode: 'exclusive' }, () => {
            const local = window.localStorage, tab = window.sessionStorage;
            const prior = tab.getItem(key) ?? local.getItem(key);
            const id = prior ?? crypto.randomUUID();
            if (!UUID.test(id)) throw new Error('Invalid Transfer Request');
            if (prior === null) {
                local.setItem(key, id);
                if (local.getItem(key) !== id) throw new Error('Could Not Save Transfer');
            }
            tab.setItem(key, id);
            if (tab.getItem(key) !== id) throw new Error('Could Not Save Transfer');
            return id;
        });
        await submit({ operationId });
        try {
            await navigator.locks.request(key, { mode: 'exclusive' }, () => {
                for (const storage of [window.sessionStorage, window.localStorage]) {
                    if (storage.getItem(key) === operationId) storage.removeItem(key);
                }
            });
        } catch {
            // The confirmed receipt stands. A retained key replays it safely.
        }
        return true;
    })().finally(() => submissions.delete(scope));
    submissions.set(scope, request);
    return request;
}
