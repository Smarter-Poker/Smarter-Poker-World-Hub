import { authedFetch } from '../authUtils';

// A tracking outage must never block following a reward link.
export function trackClick(messageId, action) {
    if (!messageId) return;
    void authedFetch('/api/onboarding/events', {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId, action }),
    }).then(response => {
        if (!response.ok) console.warn('[Onboarding] Click was not recorded', response.status);
    }).catch(() => console.warn('[Onboarding] Click tracking unavailable'));
}
