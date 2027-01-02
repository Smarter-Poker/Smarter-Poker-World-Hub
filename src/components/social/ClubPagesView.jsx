/**
 * ClubPagesView — Live Club Pages browser inside Social Media.
 *
 * - Fetches public clubs & Commander venues from /api/social/pages?include_live=true
 * - Persists Follow/Unfollow via POST /api/social/pages/follow with Bearer JWT
 * - Displays live tables running, seated players, open seats, and waitlist counts
 * - Provides direct "Club Page", "Live Look", and instant "Join List" modal actions
 * - Subscribes to Supabase Realtime for live table & waitlist updates
 */
import { useRouter } from 'next/router';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { getAuthUser, getAccessToken } from '../../../src/lib/authUtils';
import { supabase } from '../../../src/lib/supabase';
import ClubWaitlistModal from './ClubWaitlistModal';

const CATEGORY_LABELS = {
  poker_room: 'Poker Room',
  casino: 'Casino',
  card_club: 'Card Club',
  charity: 'Charity Organization',
  league: 'League / Tour',
  home_game: 'Home Game',
  other: 'Other',
};

const TYPE_COLORS = {
  venue: { bg: '#1877F2', light: '#E7F3FF' },
  club: { bg: '#0EA5E9', light: '#F0F9FF' },
  charity: { bg: '#1E3A8A', light: '#EAF1FB' },
  group: { bg: '#475569', light: '#EEF2F6' },
  community: { bg: '#0284C7', light: '#F0F9FF' },
  brand: { bg: '#EA580C', light: '#FFF7ED' },
};

function ClubPagesView({
  C,
  pages,
  setPages,
  loading,
  setLoading,
  category,
  setCategory,
  search,
  setSearch,
  followingIds,
  setFollowingIds,
  onClose,
  onViewLiveGames,
}) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(search);
  const [showFollowedOnly, setShowFollowedOnly] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [waitlistClub, setWaitlistClub] = useState(null);
  const [followBusyId, setFollowBusyId] = useState(null);
  const debounceRef = useRef(null);

  useEffect(() => {
    try {
      setIsStaff(!!JSON.parse(localStorage.getItem('commander_staff') || 'null'));
    } catch (e) {
      console.warn('[ClubPagesView] staff check error:', e);
    }
  }, []);

  const fetchClubPages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const authedUser = getAuthUser();
        const params = new URLSearchParams({
          include_live: 'true',
          limit: '80',
        });
        if (category === 'venues') params.set('page_type', 'venue');
        else if (category === 'clubs') params.set('page_type', 'club');
        else if (category === 'charity') params.set('page_type', 'charity');
        else if (category === 'groups') params.set('page_type', 'group');

        if (search) params.set('search', search);
        if (showFollowedOnly && authedUser?.id) params.set('followed_only', 'true');

        // Follow state is reported for the verified caller: the route reads
        // the viewer from the bearer token, never from the query.
        const listToken = getAccessToken();
        const res = await fetch(`/api/social/pages?${params.toString()}`, {
          cache: 'no-store',
          headers: listToken ? { Authorization: `Bearer ${listToken}` } : {},
        });
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const json = await res.json();
        if (json.success) {
          const rows = (json.data || []).sort((a, b) => {
            const ta = a.live_summary?.tables_running || 0;
            const tb = b.live_summary?.tables_running || 0;
            if (tb !== ta) return tb - ta;
            const wa = a.live_summary?.total_waiting || 0;
            const wb = b.live_summary?.total_waiting || 0;
            if (wb !== wa) return wb - wa;
            return (b.follower_count || 0) - (a.follower_count || 0);
          });
          setPages(rows);
          const fSet = new Set();
          rows.forEach((p) => {
            if (p.is_following) fSet.add(p.id);
          });
          setFollowingIds(fSet);
        }
      } catch (e) {
        console.warn('Club pages fetch error:', e);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [category, search, showFollowedOnly, setLoading, setPages, setFollowingIds]
  );

  const lastClubFetchAtRef = useRef(0);
  useEffect(() => {
    lastClubFetchAtRef.current = Date.now();
    fetchClubPages(false);
  }, [fetchClubPages]);

  // Supabase Realtime refresh for live table & waitlist counts (throttled + hidden-tab gated)
  useEffect(() => {
    const REALTIME_THROTTLE_MS = 15000;
    let dirtyWhileHidden = false;
    const runSilentFetch = () => {
      lastClubFetchAtRef.current = Date.now();
      fetchClubPages(true);
    };
    const schedule = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        dirtyWhileHidden = true;
        if (debounceRef.current) {
          clearTimeout(debounceRef.current);
          debounceRef.current = null;
        }
        return;
      }
      if (debounceRef.current) return;
      const delay = Math.max(1200, REALTIME_THROTTLE_MS - (Date.now() - lastClubFetchAtRef.current));
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          dirtyWhileHidden = true;
          return;
        }
        runSilentFetch();
      }, delay);
    };
    let hiddenAt = 0;
    const onVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        if (!hiddenAt) hiddenAt = Date.now();
        return;
      }
      const wasAway = hiddenAt > 0 && Date.now() - hiddenAt >= 5000;
      hiddenAt = 0;
      if (dirtyWhileHidden || wasAway) {
        dirtyWhileHidden = false;
        if (debounceRef.current) {
          clearTimeout(debounceRef.current);
          debounceRef.current = null;
        }
        runSilentFetch();
      }
    };
    const onPageShow = (e) => {
      if (e?.persisted) {
        dirtyWhileHidden = false;
        hiddenAt = 0;
        if (debounceRef.current) {
          clearTimeout(debounceRef.current);
          debounceRef.current = null;
        }
        runSilentFetch();
      }
    };
    const ch = supabase
      .channel('club-pages-view-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tables' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_table_sessions' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'club_live_games' }, schedule)
      .subscribe();

    const poll = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        dirtyWhileHidden = true;
        return;
      }
      runSilentFetch();
    }, 30000);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', onPageShow);
    }
    return () => {
      clearInterval(poll);
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pageshow', onPageShow);
      }
      supabase.removeChannel(ch);
    };
  }, [fetchClubPages]);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput, setSearch]);

  const handlePageFollow = async (page) => {
    const pageId = page.id || page.page_id;
    const token = getAccessToken();
    const authedUser = getAuthUser();
    if (!token || !authedUser?.id) {
      router.push(`/auth/login?redirect=${encodeURIComponent('/hub/social-media?view=club-pages')}`);
      return;
    }
    if (followBusyId === pageId) return;

    const currentlyFollowing = followingIds.has(pageId);
    const nextFollowing = !currentlyFollowing;
    setFollowBusyId(pageId);

    setFollowingIds((prev) => {
      const next = new Set(prev);
      if (nextFollowing) next.add(pageId);
      else next.delete(pageId);
      return next;
    });
    setPages((prev) =>
      prev.map((p) => {
        if ((p.id || p.page_id) === pageId) {
          return {
            ...p,
            is_following: nextFollowing,
            follower_count: nextFollowing
              ? (p.follower_count || 0) + 1
              : Math.max(0, (p.follower_count || 0) - 1),
          };
        }
        return p;
      })
    );

    try {
      const res = await fetch('/api/social/pages/follow', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          page_id: pageId,
          user_id: authedUser.id,
          action: nextFollowing ? 'follow' : 'unfollow',
        }),
      });
      if (!res.ok) throw new Error(`Follow failed (${res.status})`);
    } catch (e) {
      console.warn('[ClubPagesView] Follow persist error:', e);
      // Roll back optimistic state on real failure
      setFollowingIds((prev) => {
        const next = new Set(prev);
        if (currentlyFollowing) next.add(pageId);
        else next.delete(pageId);
        return next;
      });
      setPages((prev) =>
        prev.map((p) => {
          if ((p.id || p.page_id) === pageId) {
            return {
              ...p,
              is_following: currentlyFollowing,
              follower_count: currentlyFollowing
                ? (p.follower_count || 0) + 1
                : Math.max(0, (p.follower_count || 0) - 1),
            };
          }
          return p;
        })
      );
    } finally {
      setFollowBusyId(null);
    }
  };

  const cats = [
    { key: 'all', label: 'All Clubs & Rooms' },
    { key: 'venues', label: 'Poker Rooms' },
    { key: 'clubs', label: 'Clubs' },
    { key: 'charity', label: 'Charity' },
    { key: 'groups', label: 'Groups' },
  ];

  return (
    <div style={{ paddingBottom: 8 }}>
      {/* Header */}
      <div style={{ background: C.card, borderRadius: 12, padding: '16px 16px 12px', marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.text }}>Live Club Pages</h2>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: C.textSec }}>
              Live Poker Floors, Waitlists &amp; Club Social Pages
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {isStaff && (
              <button
                type="button"
                onClick={() => (window.top.location.href = '/hub/commander')}
                style={{
                  background: '#0F172A',
                  border: '1px solid #22D3EE',
                  borderRadius: 20,
                  padding: '8px 14px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  color: '#22D3EE',
                  textTransform: 'uppercase',
                }}
              >
                Commander
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                background: '#E4E6EB',
                border: 'none',
                borderRadius: 20,
                padding: '8px 16px',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                color: C.text,
                fontFamily: 'inherit',
              }}
            >
              Back To Feed
            </button>
          </div>
        </div>

        {/* Search */}
        <div style={{ position: 'relative', marginBottom: 10 }}>
          <input
            type="text"
            placeholder="Search Clubs & Rooms..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Escape' && (searchInput)) { e.preventDefault(); e.stopPropagation(); setSearchInput(''); } }}
            style={{
              width: '100%',
              padding: '10px 36px 10px 14px',
              border: '1px solid #CCD0D5',
              borderRadius: 20,
              fontSize: 16,
              background: '#F0F2F5',
              color: C.text,
              outline: 'none',
              fontFamily: 'inherit',
              boxSizing: 'border-box',
            }}
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setSearch('');
              }}
              style={{
                position: 'absolute',
                right: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#65676B',
                padding: 4,
              }}
            >
              X
            </button>
          )}
        </div>

        {/* Category Tabs */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => router.push('/hub/home-games')}
            style={{background:'linear-gradient(#164478,#071629)',border:'1px solid #98b8d7',borderRadius:12,padding:'10px 16px',color:'white',fontWeight:700}}>Home Games</button>
          {cats.map((c) => (
            <button
              type="button"
              key={c.key}
              onClick={() => setCategory(c.key)}
              style={{
                padding: '6px 14px',
                borderRadius: 20,
                border: 'none',
                background: category === c.key ? '#1877F2' : '#E4E6EB',
                color: category === c.key ? '#FFFFFF' : C.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Following Filter */}
        <button
          type="button"
          onClick={() => setShowFollowedOnly(!showFollowedOnly)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 14px',
            borderRadius: 20,
            border: showFollowedOnly ? '1px solid #1877F2' : '1px solid #CCD0D5',
            background: showFollowedOnly ? '#E7F3FF' : 'transparent',
            color: showFollowedOnly ? '#1877F2' : C.textSec,
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            fontFamily: 'inherit',
          }}
        >
          {showFollowedOnly ? 'Following Only' : 'Show Following'}
        </button>
      </div>

      {/* Pages List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: C.textSec }}>
          <div
            style={{
              width: 32,
              height: 32,
              border: '3px solid #E4E6EB',
              borderTopColor: '#1877F2',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
              margin: '0 auto 12px',
            }}
          />
          <p>Loading Live Club Pages...</p>
        </div>
      ) : pages.length === 0 ? (
        <div style={{ background: C.card, borderRadius: 12, padding: 40, textAlign: 'center' }}>
          <p style={{ fontSize: 16, fontWeight: 600, color: C.text, margin: '0 0 4px' }}>
            {showFollowedOnly ? 'No followed pages' : 'No club pages found'}
          </p>
          <p style={{ fontSize: 13, color: C.textSec, margin: 0 }}>
            {showFollowedOnly ? 'Follow some clubs to see them here.' : 'Try a different search or category.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {pages.map((page) => {
            const pageId = page.id || page.page_id;
            const tc = TYPE_COLORS[page.page_type] || TYPE_COLORS.club;
            const isFollowing = followingIds.has(pageId);
            const live = page.live_summary || {};
            const tablesRunning = Number(live.tables_running || 0);
            const totalSeated = Number(live.total_seated || 0);
            const openSeats = Number(live.open_seats || 0);
            const totalWaiting = Number(live.total_waiting || 0);
            const pageHref = `/hub/social-pages/${page.slug || pageId}`;

            return (
              <div
                key={pageId}
                style={{
                  background: C.card,
                  borderRadius: 12,
                  border: tablesRunning > 0 ? '1px solid #38BDF8' : '1px solid #E4E6EB',
                  overflow: 'hidden',
                }}
              >
                {/* Top Strip */}
                <div
                  style={{
                    background: tablesRunning > 0 ? '#0F172A' : tc.bg,
                    padding: '6px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#FFFFFF', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    {page.page_type === 'venue' ? 'Poker Room' : page.page_type || 'Club'}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {tablesRunning > 0 && (
                      <span style={{ fontSize: 11, fontWeight: 800, color: '#5CC8FB' }}>
                        ● {tablesRunning} Table{tablesRunning === 1 ? '' : 's'} Live · {totalSeated} Seated
                        {openSeats > 0 ? ` · ${openSeats} Open` : ''}
                      </span>
                    )}
                    {totalWaiting > 0 && (
                      <span style={{ fontSize: 11, fontWeight: 800, color: '#22D3EE' }}>
                        {totalWaiting} Waiting
                      </span>
                    )}
                    {tablesRunning === 0 && totalWaiting === 0 && (
                      <span style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.88)' }}>
                        {page.follower_count || 0} follower{(page.follower_count || 0) === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Body */}
                <div style={{ padding: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                    {page.avatar_url ? (
                      <img
                        src={page.avatar_url}
                        alt={page.name}
                        style={{ width: 42, height: 42, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 10,
                          background: tc.bg,
                          color: '#FFFFFF',
                          fontWeight: 800,
                          fontSize: 16,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {(page.name || 'C')[0].toUpperCase()}
                      </div>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <Link
                        href={pageHref}
                        style={{
                          fontSize: 15,
                          fontWeight: 800,
                          color: C.text,
                          textDecoration: 'none',
                          display: 'block',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {page.name}
                      </Link>
                      <div style={{ fontSize: 12, color: C.textSec }}>
                        {CATEGORY_LABELS[page.category] || page.category || 'Poker Club'}
                        {(page.location_city || page.location_state) &&
                          ` · ${[page.location_city, page.location_state].filter(Boolean).join(', ')}`}
                        {` · ${page.follower_count || 0} followers`}
                      </div>
                    </div>
                  </div>

                  {/* Live Games Summary Chips */}
                  {Array.isArray(live.games_summary) && live.games_summary.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
                      {live.games_summary.slice(0, 4).map((gs) => (
                        <span
                          key={gs.key}
                          style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: 11,
                            fontWeight: 700,
                            background: '#0F172A',
                            color: '#F8FAFC',
                          }}
                        >
                          {gs.label}
                          {gs.tables_running > 0 ? ` (${gs.tables_running}T)` : ' (Forming)'}
                          {gs.waitlist_count > 0 ? ` · ${gs.waitlist_count}W` : ''}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Actions: Follow, Club Page, Live Look, Join List */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      disabled={followBusyId === pageId}
                      onClick={() => handlePageFollow(page)}
                      style={{
                        flex: '1 1 88px',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: 'none',
                        background: isFollowing ? '#E4E6EB' : '#1877F2',
                        color: isFollowing ? C.text : '#FFFFFF',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                    <Link
                      href={pageHref}
                      style={{
                        flex: '1 1 88px',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid #CCD0D5',
                        background: '#FFFFFF',
                        color: C.text,
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: 'none',
                        textAlign: 'center',
                      }}
                    >
                      Club Page
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        if (onViewLiveGames) {
                          onViewLiveGames({ id: pageId, name: page.name });
                        } else {
                          router.push(`${pageHref}?tab=games`);
                        }
                      }}
                      style={{
                        flex: '1 1 88px',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: 'none',
                        background: '#0F172A',
                        color: '#22D3EE',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                    >
                      Live Look
                    </button>
                    <button
                      type="button"
                      onClick={() => setWaitlistClub(page)}
                      style={{
                        flex: '1 1 88px',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: 'none',
                        background: '#0369A1',
                        color: '#FFFFFF',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                    >
                      Join List
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          <div style={{ textAlign: 'center', padding: '14px 0' }}>
            <Link
              href="/hub/social-pages"
              style={{
                display: 'inline-block',
                padding: '10px 24px',
                background: '#E4E6EB',
                borderRadius: 20,
                color: C.text,
                fontSize: 14,
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Browse Full Social Pages Directory
            </Link>
          </div>
        </div>
      )}

      <ClubWaitlistModal
        isOpen={Boolean(waitlistClub)}
        onClose={() => setWaitlistClub(null)}
        club={waitlistClub}
        onUpdated={() => fetchClubPages(true)}
      />

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export default ClubPagesView;
