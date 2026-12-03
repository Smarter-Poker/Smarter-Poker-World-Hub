/**
 * TrendingVenues.jsx — Widget showing venues with the most check-ins today.
 * Rendered in the social media feed to encourage check-in engagement AND
 * provide direct navigation to each venue's Club Social Page / live tables.
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { eventBus, EventType } from '../../engine/EventBus';

const C = {
    card: '#FFFFFF', bg: '#F0F2F5', text: '#050505', textSec: '#65676B',
    border: '#DADDE1', blue: '#1877F2',
};

export default function TrendingVenues({ onCheckIn }) {
    const [venues, setVenues] = useState([]);
    const [loading, setLoading] = useState(true);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => { isMountedRef.current = false; };
    }, []);

    // Fetch trending venues data
    const fetchTrending = useCallback(async () => {
        try {
            const res = await fetch('/api/poker/checkins/trending?limit=5');
            const data = await res.json();
            if (data.success && isMountedRef.current) setVenues(data.venues || []);
        } catch { /* silent */ }
        finally {
            if (isMountedRef.current) setLoading(false);
        }
    }, []);

    // Fetch on mount
    useEffect(() => {
        let cancelled = false;
        (async () => {
            await fetchTrending();
            if (cancelled) return;
        })();
        return () => { cancelled = true; };
    }, [fetchTrending]);

    // Auto-refresh when a check-in is created
    useEffect(() => {
        const unsub = eventBus.on(EventType.VENUE_CHECKIN_CREATED, () => {
            setTimeout(() => fetchTrending(), 1000);
        });
        return unsub;
    }, [fetchTrending]);

    if (loading || venues.length === 0) return null;

    return (
        <div style={{
            background: C.card, borderRadius: 12, border: `1px solid ${C.border}`,
            padding: 16, marginBottom: 12,
        }}>
            {/* Header */}
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                marginBottom: 12,
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#e74c3c" strokeWidth="2">
                        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" />
                        <circle cx="12" cy="10" r="3" />
                    </svg>
                    <span style={{ fontSize: 15, fontWeight: 700, color: C.text }}>
                        Trending Venues
                    </span>
                </div>
                <span style={{
                    fontSize: 11, fontWeight: 700, color: '#059669',
                    padding: '2px 8px', borderRadius: 10, background: '#ECFDF5',
                }}>
                    LIVE
                </span>
            </div>

            {/* Venue List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {venues.map((v, i) => {
                    const clubPageHref = v.social_page_slug
                        ? `/hub/social-pages/${v.social_page_slug}?tab=games`
                        : `/club/${v.venue_id}`;
                    return (
                        <div
                            key={v.venue_id}
                            style={{
                                display: 'flex', alignItems: 'center', gap: 10,
                                padding: '8px 10px', borderRadius: 8,
                                transition: 'background 0.15s',
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = C.bg}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >
                            {/* Rank Badge */}
                            <div style={{
                                width: 26, height: 26, borderRadius: '50%',
                                background: i === 0 ? '#1877F2' : i === 1 ? '#0EA5E9' : i === 2 ? '#10B981' : C.bg,
                                color: i < 3 ? '#FFFFFF' : C.text,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 12, fontWeight: 800, flexShrink: 0,
                            }}>
                                {i + 1}
                            </div>

                            {/* Venue Info — direct link to Club Page & Live Tables */}
                            <Link
                                href={clubPageHref}
                                style={{ flex: 1, minWidth: 0, textDecoration: 'none' }}
                            >
                                <div style={{
                                    fontSize: 13, fontWeight: 700, color: C.text,
                                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                }}>
                                    {v.venue_name}
                                </div>
                                <div style={{ fontSize: 11, color: C.textSec }}>
                                    {[v.city, v.state].filter(Boolean).join(', ')}
                                    {' · '}
                                    <span style={{ color: C.blue, fontWeight: 600 }}>Live Tables &amp; Club Page</span>
                                </div>
                            </Link>

                            {/* Count Badge + Check-In Button */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                                <div style={{
                                    padding: '3px 8px', borderRadius: 12,
                                    background: v.trend === 'rising' ? '#ECFDF5' : '#EFF6FF',
                                    color: v.trend === 'rising' ? '#059669' : '#1877F2',
                                    fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap',
                                }}>
                                    {v.count} {v.count === 1 ? 'check-in' : 'check-ins'}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => onCheckIn?.({
                                        id: v.venue_id,
                                        name: v.venue_name,
                                        city: v.city,
                                        state: v.state,
                                    })}
                                    style={{
                                        padding: '4px 9px', borderRadius: 8, border: `1px solid ${C.border}`,
                                        background: C.card, color: C.text, fontSize: 11, fontWeight: 700,
                                        cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
                                    }}
                                >
                                    Check In
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
