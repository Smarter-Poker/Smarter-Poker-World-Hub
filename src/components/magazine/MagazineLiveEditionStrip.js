import Link from 'next/link';
import styles from './MagazineLive.module.css';

/**
 * The newsstand's door into the Live Edition (/hub/magazine/live): the top
 * three stories of this week, the newest Smarter.Poker feature and the first
 * three live series of next week, rebuilt from the magazine vault on every
 * visit (Dan, 2026-12-21). One #SMARTERDESIGN chrome surface (2026-12-22):
 * the shared .sd-panel rim, cobalt primary button, ice and silver inks.
 */
export default function MagazineLiveEditionStrip({ board }) {
    if (!board) return null;
    const news = (board.thisWeek?.news || []).slice(0, 3);
    const series = (board.nextWeek?.series || []).slice(0, 3);
    const feature = (board.thisWeek?.features || [])[0] || null;
    if (!news.length && !series.length && !feature) return null;
    return (
        <section
            aria-label="The Live Edition"
            className={`smarterdesign sd-panel ${styles.panel} ${styles.strip}`}
            data-magazine-live-strip=""
            style={{ marginBottom: '28px' }}
        >
            <div className={styles.stripTop}>
                <div className={styles.brand}>
                    <span className={styles.seal}>
                        <img src="/images/magazine/brain-mark.webp" alt="" width="48" height="48" />
                    </span>
                    <div>
                        <p className={styles.kicker} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span className={styles.dot} aria-hidden="true" />
                            The Live Edition &bull; Updated Daily
                        </p>
                        <h2 className={styles.title}>
                            {board.issue?.periodLabel ? `The ${board.issue.periodLabel} Issue, Live` : 'This Month\u2019s Issue, Live'}
                        </h2>
                        {board.issue?.nextIssueDateLabel ? (
                            <p className={styles.small} style={{ margin: '4px 0 0' }}>
                                Prints {board.issue.nextIssueDateLabel}. Read It As It Comes Together.
                            </p>
                        ) : null}
                    </div>
                </div>
                <Link href="/hub/magazine/live" className="sd-button sd-primary" style={{ display: 'inline-flex', alignItems: 'center', paddingInline: '18px' }}>
                    Open The Live Edition &rarr;
                </Link>
            </div>
            <div className={styles.cols}>
                <div>
                    <h3 className={styles.colHead}>
                        <span>This Week</span>
                        <span>{board.thisWeek?.rangeLabel}</span>
                    </h3>
                    {news.map((n) => (
                        <div key={n.id} className={styles.item}>
                            <Link href="/hub/magazine/live" className={`${styles.link} ${styles.itemTitle}`}>
                                {n.headline}
                            </Link>
                            <span className={styles.small}>{[n.source, n.dayLabel].filter(Boolean).join(' \u2022 ')}</span>
                        </div>
                    ))}
                    {feature ? (
                        <div className={styles.item}>
                            <span className={styles.meta}>New On Smarter.Poker</span>
                            <Link href="/hub/magazine/live" className={`${styles.link} ${styles.itemTitle}`}>
                                {feature.title}
                            </Link>
                        </div>
                    ) : null}
                </div>
                <div>
                    <h3 className={styles.colHead}>
                        <span>Next Week</span>
                        <span>{board.nextWeek?.rangeLabel}</span>
                    </h3>
                    {series.length ? (
                        series.map((s) => (
                            <div key={s.id} className={styles.item}>
                                <span className={styles.meta}>{s.dateLabel}</span>
                                <span className={styles.itemTitle}>{s.name}</span>
                                <span className={styles.small}>{[s.venue, s.place].filter(Boolean).join(' \u2022 ')}</span>
                            </div>
                        ))
                    ) : (
                        <p className={styles.empty}>No Live Series Start In The Next Seven Days.</p>
                    )}
                </div>
            </div>
        </section>
    );
}
