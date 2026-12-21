import Link from 'next/link';

/**
 * The newsstand's door into the Live Edition (/hub/magazine/live): the top
 * three stories of this week and the first three live series of next week,
 * rebuilt from the magazine vault on every visit (Dan, 2026-12-21).
 */
const C = {
    ink: '#05070a',
    navy: '#0b1520',
    rim: '#1b2c3d',
    teal: '#4fc1b3',
    blue: '#60a5fa',
    soft: '#9fb3c8',
    white: '#ffffff',
};

const PANEL = {
    background: `linear-gradient(160deg, #13283b 0%, ${C.navy} 46%, #08111a 100%)`,
    border: `1px solid ${C.rim}`,
    boxShadow: '0 1px 0 rgba(255,255,255,0.06) inset, 0 -1px 0 rgba(0,0,0,0.6) inset, 0 18px 40px rgba(0,0,0,0.55)',
    borderRadius: 0,
};

const COLUMN_HEAD = {
    margin: '0 0 10px 0',
    fontSize: '12.5px',
    fontWeight: 900,
    letterSpacing: '2px',
    textTransform: 'uppercase',
    color: C.blue,
    display: 'flex',
    justifyContent: 'space-between',
    gap: '8px',
    borderBottom: `1px solid ${C.rim}`,
    paddingBottom: '8px',
};

export default function MagazineLiveEditionStrip({ board }) {
    if (!board) return null;
    const news = (board.thisWeek?.news || []).slice(0, 3);
    const series = (board.nextWeek?.series || []).slice(0, 3);
    const feature = (board.thisWeek?.features || [])[0] || null;
    if (!news.length && !series.length && !feature) return null;
    return (
        <section aria-label="The Live Edition" style={{ ...PANEL, padding: '24px 26px', marginBottom: '28px', position: 'relative', overflow: 'hidden' }}>
            <div
                aria-hidden="true"
                style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: 0,
                    height: '3px',
                    background: `linear-gradient(90deg, transparent, ${C.teal}, ${C.blue}, transparent)`,
                    boxShadow: `0 0 18px ${C.teal}`,
                }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: C.teal, fontSize: '11.5px', fontWeight: 900, letterSpacing: '2.2px', textTransform: 'uppercase' }}>
                        <span aria-hidden="true" style={{ width: '8px', height: '8px', borderRadius: '50%', background: C.teal, boxShadow: `0 0 10px ${C.teal}` }} />
                        The Live Edition &bull; Updated Daily
                    </div>
                    <h2 style={{ margin: '6px 0 0 0', fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 'clamp(22px, 3vw, 28px)', fontWeight: 900, color: C.white }}>
                        {board.issue?.periodLabel ? `The ${board.issue.periodLabel} Issue, Live` : 'This Month\u2019s Issue, Live'}
                    </h2>
                    {board.issue?.nextIssueDateLabel ? (
                        <p style={{ margin: '4px 0 0 0', color: C.soft, fontSize: '14px' }}>Prints {board.issue.nextIssueDateLabel}. Read It As It Comes Together.</p>
                    ) : null}
                </div>
                <Link
                    href="/hub/magazine/live"
                    style={{
                        background: `linear-gradient(180deg, #5fd3c4 0%, ${C.teal} 55%, #2f9c8f 100%)`,
                        color: C.ink,
                        fontWeight: 900,
                        fontSize: '14px',
                        padding: '10px 18px',
                        textDecoration: 'none',
                        boxShadow: '0 1px 0 rgba(255,255,255,0.5) inset, 0 8px 20px rgba(79,193,179,0.35)',
                    }}
                >
                    Open The Live Edition &rarr;
                </Link>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '22px' }}>
                <div>
                    <h3 style={COLUMN_HEAD}>
                        <span>This Week</span>
                        <span style={{ color: C.soft, letterSpacing: '0.4px' }}>{board.thisWeek?.rangeLabel}</span>
                    </h3>
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                        {news.map((n) => (
                            <li key={n.id} style={{ padding: '8px 0', borderBottom: `1px solid ${C.rim}` }}>
                                <Link href="/hub/magazine/live" style={{ color: C.white, fontWeight: 800, fontSize: '14.5px', textDecoration: 'none', lineHeight: 1.4 }}>
                                    {n.headline}
                                </Link>
                                <div style={{ color: C.soft, fontSize: '12.5px', marginTop: '2px' }}>{[n.source, n.dayLabel].filter(Boolean).join(' \u2022 ')}</div>
                            </li>
                        ))}
                        {feature ? (
                            <li style={{ padding: '8px 0' }}>
                                <span style={{ color: C.teal, fontSize: '11px', fontWeight: 900, letterSpacing: '1.2px', textTransform: 'uppercase' }}>New On Smarter.Poker</span>
                                <div style={{ color: C.white, fontWeight: 800, fontSize: '14.5px', marginTop: '2px' }}>{feature.title}</div>
                            </li>
                        ) : null}
                    </ul>
                </div>
                <div>
                    <h3 style={COLUMN_HEAD}>
                        <span>Next Week</span>
                        <span style={{ color: C.soft, letterSpacing: '0.4px' }}>{board.nextWeek?.rangeLabel}</span>
                    </h3>
                    {series.length ? (
                        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                            {series.map((s) => (
                                <li key={s.id} style={{ padding: '8px 0', borderBottom: `1px solid ${C.rim}` }}>
                                    <div style={{ color: C.teal, fontSize: '12px', fontWeight: 900 }}>{s.dateLabel}</div>
                                    <div style={{ color: C.white, fontWeight: 800, fontSize: '14.5px', marginTop: '2px' }}>{s.name}</div>
                                    <div style={{ color: C.soft, fontSize: '12.5px', marginTop: '2px' }}>{[s.venue, s.place].filter(Boolean).join(' \u2022 ')}</div>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p style={{ margin: 0, color: C.soft, fontSize: '14px' }}>No Live Series Start In The Next Seven Days.</p>
                    )}
                </div>
            </div>
        </section>
    );
}
