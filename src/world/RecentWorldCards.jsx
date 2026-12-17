import styles from './WorldHubLayout.module.css';

/** Reuse the complete hub artwork, uniformly scaled into a fixed recent row. */
export function RecentWorldCards({ cards, onOrbSelect, upcoming }) {
    return (
        <nav className={styles.recentRail} aria-labelledby="hub-recent-worlds-heading" data-hub-recent-worlds>
            {upcoming && <a className={styles.upcoming} href="/hub/my-poker-nights">
                <strong>{upcoming.queue==='offered' ? 'Seat Offer' : 'My Poker Nights'}</strong>
                <span title={upcoming.title}>{upcoming.title || upcoming.name}</span>
                <span>{upcoming.status==='in_progress'?'Live':upcoming.scheduled_date?.slice(5)+' · '+upcoming.start_time?.slice(0,5)}
                    {upcoming.spot && ' · Table '+upcoming.spot.table+' · Seat '+upcoming.spot.seat}</span>
                <span>{upcoming.game_type?.toUpperCase()} {upcoming.stakes} · {upcoming.coming} Coming · {upcoming.friends} Friends</span>
            </a>}
            <h2 className={styles.recentHeading} id="hub-recent-worlds-heading">Recently Visited</h2>
            <ol className={styles.recentCards}>
                {cards.map((card) => (
                    <li key={card.id}>
                        <button
                            type="button"
                            className={styles.recentCard}
                            data-world-id={card.id}
                            aria-label={`Open ${card.label}`}
                            onClick={() => onOrbSelect(card.id)}
                        >
                            <img
                                className={styles.recentImage}
                                src={card.imageUrl}
                                alt={card.label}
                                width={1024}
                                height={1536}
                                draggable={false}
                            />
                        </button>
                    </li>
                ))}
            </ol>
        </nav>
    );
}
