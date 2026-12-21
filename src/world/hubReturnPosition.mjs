// The Pages Router rebuilds the top level of history.state on Back, carrying
// forward the entry's options. Preserve the routing fields and don't push a
// second history entry, change the visible URL or use a global "last index".
export function rememberHubCard(section, cardId, accountId, browser = globalThis.window) {
    if (!section || !cardId || !browser) return;
    try {
        const { history, location } = browser;
        const state = history.state;
        if (state?.spModal || location.pathname !== '/hub' ||
            new URLSearchParams(location.search).get('section') !== section) return;
        history.replaceState({
            ...state,
            options: { ...state?.options, spHubReturn: { section, cardId, accountId } },
        }, '');
    } catch {
        // A restricted history API must never keep a player from opening a card.
    }
}

export function hubReturnCard(section, accountId, browser = globalThis.window) {
    if (!section) return null;
    try {
        const saved = browser?.history?.state?.options?.spHubReturn;
        if (saved?.section === section && saved.accountId === accountId && typeof saved.cardId === 'string') {
            return saved.cardId;
        }
    } catch {
        // Use the section's ordinary first card if history is unavailable.
    }
    return null;
}

export function openingCardIndex(orbs, returnCardId, portalLayout, initialIndex = 0) {
    if (portalLayout) return 0;
    if (!returnCardId) return initialIndex;
    return Math.max(0, orbs.findIndex(card => card.id === returnCardId));
}
