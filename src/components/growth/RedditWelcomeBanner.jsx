import { REDDIT_WELCOME_BANNER } from '../../lib/growth/redditWelcome.mjs';

export default function RedditWelcomeBanner({ show }) {
    if (!show) return null;
    return (
        <p
            data-reddit-welcome-banner="true"
            className="bridge-reddit-offer"
            role="status"
        >
            {REDDIT_WELCOME_BANNER}
        </p>
    );
}
