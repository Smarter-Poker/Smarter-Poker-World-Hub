import styles from './WorldHubLayout.module.css';
import { hubNightCard } from '../lib/home-games/tonightCard.mjs';
import { cardImage } from '../lib/hub/cardImage.mjs';
import { HubGames } from './HubGames';
import { HubPlaceCard } from './HubPlaceCard';

/** Reuse the complete hub artwork, uniformly scaled into a fixed recent row. */
export function RecentWorldCards({ cards, heading, onOrbSelect, upcoming, games = null, onCustomize = null }) {
    const night = hubNightCard(upcoming);
    return (
        <nav className={styles.recentRail} aria-labelledby="hub-recent-worlds-heading" data-hub-recent-worlds>
            {night && <a className={styles.upcoming} href="/hub/my-poker-nights" data-playing-tonight={night.tonight || undefined}>
                <strong>{night.heading}</strong>
                <span title={night.name}>{night.name}</span>
                <span>{night.when}</span>
                <span>{night.detail}</span>
            </a>}
            {!night && <HubGames strip={games} />}
            <h2 className={styles.recentHeading} id="hub-recent-worlds-heading">{heading}</h2>
            {onCustomize && <button type="button" className={styles.customize} aria-haspopup="dialog" aria-label="Edit My Shortcuts" data-hub-customize onClick={onCustomize}>Edit</button>}
            <ol className={styles.recentCards}>
                {cards.map((card) => (
                    <li key={card.id}>
                        {card.href ? <HubPlaceCard place={card} /> : <button
                            type="button"
                            className={styles.recentCard}
                            data-world-id={card.id}
                            aria-label={`Open ${card.label}`}
                            onClick={() => onOrbSelect(card.id)}
                        >
                            <img
                                className={styles.recentImage}
                                {...cardImage(card.imageUrl, '(max-width: 900px) 80px, 112px', [96, 256, 384])}
                                alt={card.label}
                                width={1024}
                                height={1536}
                                draggable={false}
                            />
                        </button>}
                    </li>
                ))}
            </ol>
        </nav>
    );
}
