/**
 * /hub/home-games/[slug]/dashboard
 * Host-facing dashboard — Overview · Members · Moderation · Settings
 * Gated to group host/co_host/admin. No admin RPCs — host-scoped only.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { resolveAvatarDisplay, handleAvatarImageError } from '../../../../src/lib/resolveAvatarDisplay';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import DeepRouteSignalDeck from '../../../../src/components/poker-near-me/DeepRouteSignalDeck';
import PokerNearMeConsole from '../../../../src/components/poker-near-me/PokerNearMeConsole';
import { getAccessToken } from '../../../../src/lib/authUtils';
import { createClient } from '@supabase/supabase-js';
import { createHardenedSupabaseClient } from '../../../../src/lib/realtimeTransportGuard';
import { safeImageUrl } from '../../../../src/lib/security/imageHosts.js';
import { isoDateToLocalDate } from '../../../../src/lib/poker-near-me/pnmToday.mjs';

let _sb = null;
let _sbToken = null;
// Anon-key client scoped to the caller's session by attaching their bearer
// token to every PostgREST request.
//
// BUG-FIX: this client is created fresh in the browser and never picks up the
// app session (the app stores it under the custom `smarter-poker-auth` key, not
// this client's default storage key). Without the Authorization header every
// query below ran as the `anon` Postgres role, so RLS hid the caller's own
// commander_home_members row, `role` stayed null, and every non-owner co-host
// was rejected by the host guard. Same shape as getUserScopedClient() in
// src/lib/home-games/rpcBridge.js (not imported here — that module pulls in
// server-only helpers).
function getSb(token) {
  const key = token || null;
  if (!_sb || _sbToken !== key) {
    _sb = createHardenedSupabaseClient(
      createClient,
      (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co').trim(),
      (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim(),
      {
        auth: { persistSession: false, autoRefreshToken: false },
        ...(key ? { global: { headers: { Authorization: `Bearer ${key}` } } } : {}),
      }
    );
    _sbToken = key;
  }
  return _sb;
}

const TABS = ['Overview', 'Members', 'Moderation', 'Settings'];
// audit 2026-08-14: aligned with the DB's staff definition.
// fn_home_is_group_staff = owner_id match OR (status='approved' AND role IN
// ('owner','admin','co_host')), and the members CHECK constraint only allows
// roles ('owner','admin','member'). The old list here was
// ['host','co_host','admin']: 'host' is not a legal role (it only worked
// because the owner short-circuit synthesizes it), and 'owner' — a legal,
// staff-granting role — was MISSING, so a non-owner member holding role
// 'owner' was locked out of the dashboard the DB says they may manage.
const HOST_ROLES = ['host', 'owner', 'admin', 'co_host'];

const C = {
  bg: '#050810', card: 'rgba(15,23,42,.65)', border: 'rgba(148,163,184,.12)',
  text: '#e2e8f0', textSec: '#c1d4ea', textMuted: '#a5bbd5',
  teal: '#8bdcff', tealDim: 'rgba(35,124,233,.16)', tealBorder: 'rgba(94,179,253,.5)',
  cyan: '#85dbff', red: '#ff969e',
};

async function apiFetch(path, token, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

// ── Onboarding Checklist ──────────────────────────────────────────────────
/** Month and day of a scheduled calendar date, read in the viewer's zone. */
export function eventDateBadge(scheduledDate) {
  const local = isoDateToLocalDate(scheduledDate);
  if (!local) return { month: '-', day: '-' };
  return { month: local.toLocaleDateString('en-US', { month: 'short' }), day: local.getDate() };
}

function OnboardingChecklist({ group }) {
  const checks = [
    { done: !!group?.name, label: 'Group Created' },
    { done: !!group?.profile_photo_url, label: 'Logo Uploaded' },
    { done: !!group?.city, label: 'Location Set' },
    { done: !!group?.description, label: 'Description Written' },
    { done: (group?.member_count || 0) > 1, label: 'First Member Joined' },
  ];
  const pct = Math.round((checks.filter(c => c.done).length / checks.length) * 100);

  return (
    <div style={{ background: C.card, border: `1px solid ${C.tealBorder}`, borderRadius: 3, padding: 20, marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <span style={{ fontWeight: 700, fontSize: 15, color: C.text }}>Setup Progress</span>
        <span style={{ fontWeight: 800, fontSize: 18, color: C.teal }}>{pct}%</span>
      </div>
      <div style={{ height: 6, borderRadius: 2, background: 'rgba(255,255,255,.07)', marginBottom: 16 }}>
        <div style={{ height: '100%', borderRadius: 2, background: `linear-gradient(90deg,${C.teal},${C.cyan})`, width: `${pct}%`, transition: 'width .4s' }} />
      </div>
      {checks.map((c, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <div style={{ width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, background: c.done ? C.tealDim : 'rgba(255,255,255,.04)', border: `1px solid ${c.done ? C.teal : 'rgba(255,255,255,.1)'}`, color: c.done ? C.teal : C.textMuted }}>
            {c.done ? '✓' : '·'}
          </div>
          <span style={{ fontSize: 13, color: c.done ? C.text : C.textMuted }}>{c.label}</span>
        </div>
      ))}
    </div>
  );
}

// ── Overview Tab ──────────────────────────────────────────────────────────
// The overview list is a preview, not a full page of events. Kept as a
// constant so the tile below can tell "exactly N" from "at least N".
const EVENTS_PREVIEW_LIMIT = 5;

function OverviewTab({ group, token, slug }) {
  const [events, setEvents] = useState([]);
  // Upcoming games in all, or null until they have been read.
  const [eventCount, setEventCount] = useState(null);
  const [eventsFailed, setEventsFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token || !group?.id) return;
    let cancelled = false;
    setEventsFailed(false);
    apiFetch(`/api/commander/home-games/events?group_id=${group.id}&upcoming=true&limit=${EVENTS_PREVIEW_LIMIT}`, token)
      .then(d => {
        if (cancelled) return;
        if (!Array.isArray(d.events)) throw new Error('Unreadable Events');
        setEvents(d.events);
        setEventCount(typeof d.total === 'number' ? d.total : d.events.length);
      })
      // A failed read used to be swallowed, and a host with a full calendar was
      // told to schedule their first game.
      .catch(() => { if (!cancelled) setEventsFailed(true); });
    return () => { cancelled = true; };
  }, [token, group?.id, attempt]);

  // BUG-FIX: the tiles used to read group.event_count / group.post_count, which
  // the group payload never returns, so both rendered 0 forever even when the
  // events fetch above came back with rows. Events is now derived from the
  // events we actually loaded; Posts is only shown when the payload really
  // carries a count instead of advertising a permanent zero.
  const statTiles = [
    { label: 'Members', value: group?.member_count || 0, color: C.teal },
    {
      label: 'Upcoming',
      value: eventCount ?? '-',
      color: C.cyan,
    },
  ];
  if (typeof group?.post_count === 'number') {
    statTiles.push({ label: 'Posts', value: group.post_count, color: '#86daff' });
  }

  return (
    <div>
      <OnboardingChecklist group={group} />

      {/* Quick Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${statTiles.length}, 1fr)`, gap: 12, marginBottom: 20 }}>
        {statTiles.map(s => (
          <div key={s.label} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 3, padding: 16, textAlign: 'center' }}>
            <div style={{ fontSize: 26, fontWeight: 800, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 12, color: C.textSec, marginTop: 4 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Upcoming Events */}
      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 3, padding: 18, marginBottom: 16 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: C.text, marginBottom: 14 }}>Upcoming Events</div>
        {eventsFailed ? (
          <div role="alert" style={{ textAlign: 'center', padding: '24px 0', color: C.text, fontSize: 13 }}>
            <p>Could Not Load Upcoming Events.</p>
            <button type="button" onClick={() => setAttempt(n => n + 1)} style={{ minHeight: 44, padding: '0 16px', borderRadius: 3, border: `1px solid ${C.tealBorder}`, background: C.tealDim, color: C.teal, fontWeight: 700, cursor: 'pointer' }}>Try Again</button>
          </div>
        ) : eventCount === null ? (
          <div role="status" style={{ textAlign: 'center', padding: '24px 0', color: C.textMuted, fontSize: 13 }}>Loading Upcoming Events</div>
        ) : events.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 0', color: C.textMuted, fontSize: 13 }}>No Upcoming Events. Schedule Your First Game!</div>
        ) : (
          events.map(ev => (
            <div key={ev.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: `1px solid ${C.border}` }}>
              <div style={{ width: 44, height: 44, borderRadius: 3, background: C.tealDim, border: `1px solid ${C.tealBorder}`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                {/* scheduled_date is a calendar date: read it at local midnight.
                    new Date('2026-12-05') is UTC midnight and printed Dec 4 in
                    every US zone, so every game showed a day early. */}
                <div style={{ fontSize: 12, fontWeight: 700, color: C.teal }}>{eventDateBadge(ev.scheduled_date).month}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: C.text, lineHeight: 1 }}>{eventDateBadge(ev.scheduled_date).day}</div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.title || 'Game Night'}</div>
                <div style={{ fontSize: 12, color: C.textSec }}>{ev.rsvp_yes || 0} Going</div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Quick Actions */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Link href={`/hub/commander/home-games/${group?.id}/manage`} style={{ background: C.tealDim, border: `1px solid ${C.tealBorder}`, borderRadius: 3, padding: 14, textAlign: 'center', color: C.teal, fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>
          Schedule Game
        </Link>
        {/* audit F-30: `slug` lives on social_pages, not commander_home_groups, so
            group?.slug was undefined and this fell back to the group UUID, which
            /hub/home-games/[slug] 404s. The route param IS the slug. */}
        <Link href={`/hub/home-games/${slug}`} style={{ background: 'rgba(255,255,255,.04)', border: `1px solid ${C.border}`, borderRadius: 3, padding: 14, textAlign: 'center', color: C.textSec, fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>
          View Public Page
        </Link>
      </div>
    </div>
  );
}

// ── Members Tab ───────────────────────────────────────────────────────────
function MembersTab({ group, token }) {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!token || !group?.id) return;
    setLoading(true);
    apiFetch(`/api/commander/home-games/groups/${group.id}/members?limit=100`, token)
      .then(d => { setMembers(d.members || d.data || []); setLoading(false); })
      .catch(e => { setErr(e.message); setLoading(false); });
  }, [token, group?.id]);

  if (loading) return <div style={{ textAlign: 'center', padding: 40, color: C.textMuted }}>Loading Members…</div>;
  if (err) return <div style={{ color: C.red, padding: 16, fontSize: 13 }}>{err}</div>;

  return (
    <div>
      <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 12 }}>{members.length} member{members.length !== 1 ? 's' : ''}</div>
      {members.map(m => (
        <div key={m.user_id || m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: `1px solid ${C.border}` }}>
          <img
            src={resolveAvatarDisplay(safeImageUrl(m.avatar_url || m.profiles?.avatar_url), m.display_name || m.profiles?.display_name || m.username || 'Player')}
            alt=""
            loading="lazy"
            onError={handleAvatarImageError}
            style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: C.text }}>{m.display_name || m.profiles?.display_name || m.username || m.profiles?.username || 'Member'}</div>
            {(m.username || m.profiles?.username) && <div style={{ fontSize: 12, color: C.textSec }}>@{m.username || m.profiles.username}</div>}
          </div>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', padding: '2px 8px', borderRadius: 2, background: HOST_ROLES.includes(m.role) ? C.tealDim : 'rgba(255,255,255,.04)', border: `1px solid ${HOST_ROLES.includes(m.role) ? C.tealBorder : C.border}`, color: HOST_ROLES.includes(m.role) ? C.teal : C.textSec }}>
            {m.role}
          </span>
        </div>
      ))}
    </div>
  );
}

// ── Moderation Tab (host-scoped) ──────────────────────────────────────────
function ModerationTab({ group, token }) {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [acting, setActing] = useState(null);
  const [actionNotice, setActionNotice] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextOffset = useRef(0);
  const loadInFlight = useRef(false);
  const loadGeneration = useRef(0);

  const load = useCallback(async (append = false) => {
    if (!token || !group?.id || loadInFlight.current) return;
    loadInFlight.current = true;
    const generation = loadGeneration.current;
    const offset = append ? nextOffset.current : 0;
    if (append) setLoadingMore(true); else setLoading(true);
    setErr('');
    try {
      const d = await apiFetch(`/api/commander/home-games/groups/${group.id}/posts?moderation=1&limit=50&offset=${offset}`, token);
      if (generation !== loadGeneration.current) return;
      if (!Array.isArray(d.reports) || !Number.isInteger(d.next_offset) || d.next_offset < offset || (d.has_more === true && d.next_offset <= offset)) throw new Error('Moderation Queue Continuation Unavailable. Please Retry.');
      setReports(prev => [...new Map((append ? [...prev, ...d.reports] : d.reports).map(report => [report.id, report])).values()]);
      nextOffset.current = d.next_offset;
      setHasMore(d.has_more === true);
    } catch (e) { if (generation === loadGeneration.current) setErr(e.message); }
    finally {
      if (generation === loadGeneration.current) {
        loadInFlight.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [token, group?.id]);

  useEffect(() => {
    loadGeneration.current += 1;
    loadInFlight.current = false;
    nextOffset.current = 0;
    setReports([]); setHasMore(false); setLoadingMore(false);
    load();
    return () => { loadGeneration.current += 1; };
  }, [load]);

  const handleHide = async (postId) => {
    setActing(postId);
    setActionNotice('');
    try {
      await apiFetch(`/api/commander/home-games/groups/${group.id}/posts`, token, {
        method: 'PATCH',
        body: { report_id: postId, action: 'hide' },
      });
      setReports(prev => prev.map(r => r.id === postId ? { ...r, is_hidden: true } : r));
      setActionNotice('Content Hidden. The Report Remains Pending Review.');
    } catch (e) {
      // REPORT_ALREADY_RESOLVED: another moderator already actioned this report (409)
      const msg = e.message || '';
      if (msg.includes('ESCALATION_REQUIRED') || msg.includes('409') || msg.includes('already')) {
        setActionNotice('This Report Has Already Been Actioned By Another Moderator. The Queue Has Been Refreshed.');
      } else {
        setActionNotice(msg || 'Failed To Hide Post. Please Try Again.');
      }
      // Refresh the list to reflect current server state
      load();
    }
    setActing(null);
  };

  if (loading) return <div style={{ textAlign: 'center', padding: 40, color: C.textMuted }}>Loading…</div>;

  return (
    <div>
      {err && <div style={{ color: C.red, fontSize: 13, marginBottom: 12 }}>{err}</div>}
      {actionNotice && (
        <div
          role="alert"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
            minHeight: 46, marginBottom: 12, padding: '8px 10px 8px 14px',
            border: '1px solid #526071', borderRadius: 3, background: '#090e16',
            boxShadow: 'inset 2px 0 0 #38bdf8, inset 0 0 0 1px rgba(255,255,255,.035)',
            color: '#cbd5e1', fontSize: 13, lineHeight: 1.45,
          }}
        >
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice('')}
            style={{
              minHeight: 40, flex: '0 0 auto', padding: '0 12px', border: '1px solid #526071',
              borderRadius: 2, background: '#0d131c', color: '#bae6fd', fontSize: 12,
              fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', cursor: 'pointer',
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      <div style={{ background: 'rgba(6,182,212,.07)', border: '1px solid rgba(6,182,212,.2)', borderRadius: 3, padding: 12, marginBottom: 16, fontSize: 12, color: '#67e8f9' }}>
        Host Moderation - Hide Reported Posts Within Your Group. Reports Remain Pending Platform Review. High-Severity Reports (Illegal, Self-Harm, Doxxing) Are Automatically Escalated To Platform Staff.
      </div>
      {reports.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '40px 0', color: C.textMuted, fontSize: 14 }}>{hasMore ? 'No Pending Items In This Slice. More Reports Are Available.' : err ? 'Moderation Queue Unavailable. Please Retry.' : 'No Pending Moderation Items.'}</div>
      ) : (
        reports.map(r => (
          <div key={r.id} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 3, padding: 16, marginBottom: 10 }}>
            <div style={{ fontSize: 13, color: C.text, marginBottom: 8 }}>{r.content || r.text || '(No Text)'}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: C.textMuted }}>{r.author_display || r.author_name}</span>
              <span style={{ flex: 1 }} />
              {r.reported_type === 'post' ? (
                <button onClick={() => handleHide(r.id)} disabled={acting === r.id || r.is_hidden === true} style={{ minHeight: 44, padding: '5px 14px', borderRadius: 2, border: `1px solid ${C.border}`, background: 'rgba(239,68,68,.1)', color: '#f87171', fontSize: 12, fontWeight: 700, cursor: acting === r.id ? 'wait' : 'pointer' }}>
                  {acting === r.id ? '…' : r.is_hidden ? 'Hidden / Awaiting Review' : 'Hide'}
                </button>
              ) : <span style={{ color: C.textSec, fontSize: 12 }}>Platform Review Required</span>}
            </div>
          </div>
        ))
      )}
      {(hasMore || err) && <button type="button" onClick={() => load(hasMore)} disabled={loadingMore} style={{ minHeight: 44, width: '100%', padding: '10px 16px', border: `1px solid ${C.border}`, borderRadius: 2, background: C.card, color: C.text, fontWeight: 700, cursor: loadingMore ? 'wait' : 'pointer' }}>
        {loadingMore ? 'Loading More Reports…' : hasMore ? 'Load More Reports' : 'Retry Queue'}
      </button>}
    </div>
  );
}

// ── Settings Tab ──────────────────────────────────────────────────────────
function SettingsTab({ group }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Link href={`/hub/commander/home-games/${group?.id}/manage?tab=settings`} style={{ display: 'block', background: C.card, border: `1px solid ${C.border}`, borderRadius: 3, padding: 16, color: C.text, textDecoration: 'none', fontWeight: 600, fontSize: 14 }}>
        Edit Group Details →
      </Link>
      <Link href={`/hub/commander/home-games/${group?.id}/roster`} style={{ display: 'block', background: C.card, border: `1px solid ${C.border}`, borderRadius: 3, padding: 16, color: C.text, textDecoration: 'none', fontWeight: 600, fontSize: 14 }}>
        Manage Roster →
      </Link>
      <Link href={`/hub/commander/home-games/${group?.id}`} style={{ display: 'block', background: C.card, border: `1px solid ${C.border}`, borderRadius: 3, padding: 16, color: C.text, textDecoration: 'none', fontWeight: 600, fontSize: 14 }}>
        Full Commander View →
      </Link>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function HomeGameDashboard() {
  const router = useRouter();
  const { slug } = router.query;
  const [tab, setTab] = useState(0);
  const [group, setGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [token, setToken] = useState(null);
  // Distinguishes "haven't looked for a token yet" from "looked, found none".
  // Without it a signed-out visitor sits on the loading screen forever because
  // the data effect below bails on !token and never reaches the redirect.
  const [authChecked, setAuthChecked] = useState(false);
  const tabRefs = useRef([]);

  const handleTabKeyDown = useCallback((event, index) => {
    let next = null;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = TABS.length - 1;
    if (next === null) return;
    event.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    // getAccessToken may be sync or promise-returning depending on the auth
    // path — normalize both.
    Promise.resolve(getAccessToken())
      .then((t) => { if (!cancelled) { setToken(t || null); setAuthChecked(true); } })
      .catch(() => { if (!cancelled) { setToken(null); setAuthChecked(true); } });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!slug || !authChecked) return;

    // Fully signed out — bounce to login instead of spinning forever.
    if (!token) {
      router.replace(`/auth/login?redirect=${encodeURIComponent(`/hub/home-games/${slug}/dashboard`)}`);
      return;
    }

    setLoading(true); setErr('');

    (async () => {
      try {
        // Auth check
        const { data: { user } } = await getSb(token).auth.getUser(token);
        if (!user) { router.replace(`/auth/login?redirect=${encodeURIComponent(`/hub/home-games/${slug}/dashboard`)}`); return; }

        // Load group.
        //
        // The route param here is the social_pages slug, but every other
        // caller of /api/commander/home-games/groups/[id] passes the
        // commander_home_groups UUID, so passing the slug straight through
        // rendered 'Failed to load group' for every host. Resolve the UUID
        // first via the public page payload (which already carries
        // data.group.id) unless the param is already a UUID.
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(slug));
        let groupId = isUuid ? String(slug) : null;
        if (!groupId) {
          const pubRes = await fetch(`/api/public/home-games/${encodeURIComponent(slug)}`);
          const pubJson = await pubRes.json().catch(() => ({}));
          groupId = pubJson?.data?.group?.id || null;
          if (!groupId) throw new Error('Group Not Found');
        }

        const d = await apiFetch(`/api/commander/home-games/groups/${groupId}`, token);
        const g = d.group || d;
        if (!g?.id) throw new Error('Group Not Found');

        // Role check — the canonical membership table is commander_home_members
        // (see the same BUG-FIX note in ../[slug].js). The old query hit the
        // legacy `home_game_members` security-invoker view, which does not
        // reliably surface the caller's own role row under RLS and locked
        // legitimate hosts out. The group owner is always treated as host, in
        // case no membership row was ever written for them.
        let role = g.owner_id && g.owner_id === user.id ? 'host' : null;
        if (!role) {
          const { data: mem } = await getSb(token)
            .from('commander_home_members')
            // audit 2026-08-14: status must be checked with role. Without it,
            // a PENDING, DECLINED or even BANNED row carrying role 'admin'
            // passed this gate — manage.js and the DB helper both require
            // status='approved' for staff-ness.
            .select('role, status')
            .eq('group_id', g.id)
            .eq('user_id', user.id)
            .maybeSingle();
          role = mem?.status === 'approved' ? (mem?.role || null) : null;
        }

        if (!role || !HOST_ROLES.includes(role)) {
          setErr('You Must Be A Host Or Co-Host To Open This Dashboard.');
          setLoading(false);
          return;
        }

        setGroup({ ...g, userRole: role });
        setLoading(false);
      } catch (e) {
        setErr(e.message || 'Failed To Load Group');
        setLoading(false);
      }
    })();
  }, [slug, token, authChecked, router]);

  // Both pre-content states are printed into the painted Poker Near Me chassis
  // and both carry the route's single <main>. Before this they were bare divs:
  // the route rendered ZERO <main> elements while it was loading, while the
  // caller was being bounced to login, and on the host/co-host refusal, which
  // left the landmark missing on every state a non-host ever reaches.
  if (loading) return (
    <div className="hgd-page hgd-state">
      <Head>
        <title>Host Dashboard | Smarter.Poker</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <main data-pnm-secondary-foundation="interaction-v1">
        <PokerNearMeConsole
          crest="locator"
          eyebrow="Host Operations"
          title="Loading Dashboard"
          titleAs="h1"
          titleId="hgd-state-title"
          pill="Host"
          pillInk="blue"
          foot="foot"
          aria-busy="true"
        >
          <p className="pnc-copy pnc-copy--center" role="status" aria-live="polite">
            Checking Your Host Access For This Home Game.
          </p>
        </PokerNearMeConsole>
      </main>
    </div>
  );

  if (err) return (
    <div className="hgd-page hgd-state">
      <Head>
        <title>Host Dashboard | Smarter.Poker</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <main data-pnm-secondary-foundation="interaction-v1">
        <PokerNearMeConsole
          crest="locator"
          eyebrow="Host Operations"
          title="Dashboard Unavailable"
          titleAs="h1"
          titleId="hgd-state-title"
          pill="Host"
          pillInk="blue"
          plates={{
            secondary: {
              label: 'My Clubs',
              ink: 'silver',
              onClick: () => router.push('/hub/social-pages?tab=managed'),
              'aria-label': 'Go To My Clubs',
            },
            primary: {
              label: 'Public Page',
              ink: 'blue',
              onClick: () => router.push(`/hub/home-games/${slug}`),
              'aria-label': 'Open The Public Page For This Home Game',
            },
          }}
        >
          <p className="pnc-copy pnc-copy--center pnc-ink--red" role="alert">{err}</p>
        </PokerNearMeConsole>
      </main>
    </div>
  );

  return (
    <>
      <Head>
        <title>{group?.name ? `${group.name} Dashboard` : 'Host Dashboard'} | Smarter.Poker</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <div className="hgd-page">
        <UniversalHeader pageDepth={2} />
        <PokerNearMeFamilyNav />

        <DeepRouteSignalDeck
          compact
          kind="dashboard"
          eyebrow="Host Operations"
          title={`${group?.name || 'Home Game'} Command Deck`}
          description="Manage The Room, Members, Upcoming Sessions, Moderation And Host Settings From One Protected Surface."
          image={group?.cover_photo_url || group?.profile_photo_url}
          imageAlt="Home Game Host Command Deck"
          breadcrumbs={[
            { label: 'Poker Near Me', href: '/hub/poker-near-me/lobby' },
            { label: group?.name || 'Home Game', href: `/hub/home-games/${slug}` },
            { label: 'Dashboard' },
          ]}
          status="Host Access Verified"
          statusTone="live"
          freshness={{ label: 'Protected Live Workspace' }}
          metrics={[
            { label: 'Role', value: group?.userRole || 'Host' },
            { label: 'Members', value: group?.member_count || 0 },
            { label: 'Location', value: [group?.city, group?.state].filter(Boolean).join(', ') || 'Private' },
          ]}
          actions={<Link href={`/hub/home-games/${slug}`}>View Public Profile</Link>}
        />

        <main
          className="hgd-main"
          data-pnm-realism="machined-v2"
          data-pnm-secondary-foundation="interaction-v1"
        >
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 24 }}>
            {safeImageUrl(group?.profile_photo_url) ? (
              <img src={safeImageUrl(group.profile_photo_url)} alt="" style={{ width: 56, height: 56, borderRadius: 3, objectFit: 'cover', border: `2px solid ${C.tealBorder}` }} />
            ) : (
              <div style={{ width: 56, height: 56, borderRadius: 3, background: '#0b2630', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 24, fontWeight: 700, border: `2px solid ${C.tealBorder}` }}>
                {(group?.name || 'H')[0].toUpperCase()}
              </div>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{group?.name}</h2>
              <div style={{ fontSize: 12, color: C.textSec, marginTop: 2 }}>
                {[group?.city, group?.state].filter(Boolean).join(', ')}
                <span style={{ margin: '0 6px', color: C.textMuted }}>·</span>
                <span style={{ color: C.teal, fontWeight: 700 }}>{group?.userRole}</span>
              </div>
            </div>
          </div>

          {/* Tab Bar */}
          <div className="hgd-tabs" role="tablist" aria-label="Host Dashboard Sections">
            {TABS.map((t, i) => (
              <button
                key={t}
                ref={(node) => { tabRefs.current[i] = node; }}
                id={`hgd-tab-${i}`}
                role="tab"
                aria-selected={tab === i}
                aria-controls="hgd-tabpanel"
                tabIndex={tab === i ? 0 : -1}
                className="hgd-tab"
                onClick={() => setTab(i)}
                onKeyDown={(event) => handleTabKeyDown(event, i)}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <section id="hgd-tabpanel" role="tabpanel" aria-labelledby={`hgd-tab-${tab}`} tabIndex={0}>
            {tab === 0 && <OverviewTab slug={slug} group={group} token={token} />}
            {tab === 1 && <MembersTab group={group} token={token} />}
            {tab === 2 && <ModerationTab group={group} token={token} />}
            {tab === 3 && <SettingsTab group={group} />}
          </section>
        </main>

      </div>
    </>
  );
}
