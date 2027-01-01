// Hub's Cashier subset of Club Arena services/AgentWalletIntent.ts.
// Storage name, digest, lock and acknowledgement must work across both clients.
// Only a hash and an operation UUID are saved. Unknown outcomes keep that ID.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const submissions = new Map();

const sendRoutes = {
    club_bank: { kind: 'club_bank_send', rpc: 'fn_club_bank_send', after: 'bank_after' },
    agent_wallet: { kind: 'agent_send', rpc: 'fn_agent_wallet_send', after: 'agent_wallet_after' },
    player_wallet: { kind: 'player_send', rpc: 'fn_cashier_player_wallet_send', after: 'player_wallet_after' },
    promo_wallet: { kind: 'promo_send', rpc: 'fn_promo_wallet_send', after: 'sender_promo_after' },
    club_promo_wallet: { kind: 'club_promo_send', rpc: 'fn_club_promo_wallet_send', after: 'pot_after' },
};

// Promo RPCs interpret legacy 'agent_wallet' as a promo credit. Use the
// explicit Cashier destinations for both the request and its receipt.
function wireDestination(kind, destination) {
    if (kind === 'promo_send' || kind === 'club_promo_send') {
        if (destination === 'agent_wallet') return 'cashier_agent_wallet';
        if (destination === 'promo_wallet') return 'cashier_promo_wallet';
    }
    return destination;
}

export function cashierSendRoute(source, destination) {
    if (!Object.prototype.hasOwnProperty.call(sendRoutes, source) ||
        !['agent_wallet', 'player_wallet', 'promo_wallet'].includes(destination))
        throw new Error('Invalid Cashier Wallet');
    const route = sendRoutes[source];
    return { kind: route.kind, rpc: route.rpc, destination: wireDestination(route.kind, destination) };
}

export function confirmedAgentWalletReceipt(row, amount, kind, destination) {
    const route = Object.values(sendRoutes).find(entry => entry.kind === kind);
    return !!route && row?.success === true && typeof row.transaction_id === 'string' &&
        (kind !== 'player_send' || row.source === 'player_wallet') &&
        UUID.test(row.transaction_id) && row.amount === amount && row.destination === wireDestination(kind, destination) &&
        Number.isFinite(row[route.after]) && row[route.after] >= 0 &&
        Number.isFinite(row.recipient_balance_after) && row.recipient_balance_after >= 0;
}

export function runAgentWalletOperation({ userId, clubId, targetId, kind, amount, destination, claimInto, undoes }, submit) {
    if ((kind !== 'club_bank_claim' && !Object.values(sendRoutes).some(entry => entry.kind === kind)) || !Number.isFinite(amount) || amount <= 0 || amount > 1e9 ||
        Math.round(amount * 100) / 100 !== amount) throw new Error('Invalid Club Bank Transfer');
    // Match Arena. Preserve unresolved old bank claims across upgrades. Tag
    // new destinations so player -> agent never collides with agent -> bank.
    const priorReturn = destination === 'promo_wallet' ? 'club_promo_wallet' : 'club_bank';
    const scope = JSON.stringify([
        userId.toLowerCase(), clubId.toLowerCase(), targetId.toLowerCase(),
        kind, 'club_chips', amount.toFixed(2), ...(destination === 'player_wallet' ? [] : [destination]),
        ...(kind === 'club_bank_claim' && claimInto && claimInto !== priorReturn ? ['claim_into', claimInto] : []),
        // Two sends of one amount are two claims.
        ...(kind === 'club_bank_claim' && undoes ? ['undoes', undoes] : []),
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
        const forget = async () => {
            try {
                await navigator.locks.request(key, { mode: 'exclusive' }, () => {
                    for (const storage of [window.sessionStorage, window.localStorage]) {
                        if (storage.getItem(key) === operationId) storage.removeItem(key);
                    }
                });
            } catch {
                // The server's answer stands. A retained key only replays it.
            }
        };
        try {
            await submit({ operationId });
        } catch (error) {
            if (error?.closed === true) await forget();
            throw error;
        }
        await forget();
        return true;
    })().finally(() => submissions.delete(scope));
    submissions.set(scope, request);
    return request;
}
