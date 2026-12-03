import { REDDIT_WELCOME_BANNER } from '../../lib/growth/redditWelcome.mjs';

export default function RedditWelcomeBanner({ show }) {
    if (!show) return null;
    return (
        <div
            data-reddit-welcome-banner="true"
            role="status"
            style={{
                background: '#07111c',
                borderBottom: '1px solid var(--sd-ice, #86daff)',
                color: 'var(--sd-white-ink, #f4f8ff)',
                textAlign: 'center',
                padding: '12px 16px',
                fontSize: 14,
                fontWeight: 700,
                lineHeight: 1.35,
            }}
        >
            {REDDIT_WELCOME_BANNER}
        </div>
    );
}
