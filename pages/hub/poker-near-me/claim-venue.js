import OrganizerInvite from '../../../src/components/poker-near-me/OrganizerInvite';
import PokerNearMeFamilyNav from '../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import React, { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import SkipToMainLink from '../../../src/components/poker-near-me/SkipToMainLink';
import { getSessionToken, getFreshAccessToken } from '../../../src/lib/authUtils';
import { sendContributionRequest } from '../../../src/components/poker-near-me/venueContributionClient.mjs';
import { captureInboundPnmReferral, trackPnmAttribution } from '../../../src/lib/poker-near-me/attribution';
import { venueClaimHoldsTheForm, venueClaimWords } from '../../../src/lib/poker-near-me/venueClaimWords.mjs';
import ReverseDemandClaimBanner from '../../../src/components/growth/ReverseDemandClaimBanner';

const INITIAL_FORM = {
  contact_name: '',
  contact_email: '',
  contact_phone: '',
  role: 'owner',
  source_url: '',
  verification_notes: '',
};

function recommendedTierForVenue(venue) {
  const vt = String(venue?.venue_type || '').toLowerCase();
  if (vt.includes('charity')) return 'charity';
  return 'club';
}

function formatVenueTypeLabel(venueType) {
  const vt = String(venueType || '').toLowerCase();
  if (vt.includes('charity')) return 'Charity Poker';
  if (vt.includes('casino')) return 'Casino Poker Room';
  if (vt.includes('card_room') || vt.includes('poker_club')) return 'Poker Club';
  return 'Poker Venue';
}

export default function CommanderClaimVenuePage() {
  const router = useRouter();
  const organizer = router.query.organizer;
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [selectedVenue, setSelectedVenue] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [ownClaim, setOwnClaim] = useState(null);
  const [ownClaimUnread, setOwnClaimUnread] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [preloadingVenue, setPreloadingVenue] = useState(false);
  const [preloadNotice, setPreloadNotice] = useState('');

  useEffect(() => {
    setSignedIn(Boolean(getSessionToken()));
    const onStorage = (ev) => {
      if (!ev.key || ev.key === 'smarter-poker-auth') {
        setSignedIn(Boolean(getSessionToken()));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Pre-select venue if ?venue_id=... is supplied
  useEffect(() => {
    if (!router.isReady || organizer !== undefined) return;
    const rawId = Array.isArray(router.query.venue_id) ? router.query.venue_id[0] : router.query.venue_id;
    const vid = rawId && /^\d+$/.test(String(rawId).trim()) ? String(rawId).trim() : null;
    if (!vid) return;

    let cancelled = false;
    setPreloadingVenue(true);
    setPreloadNotice('');
    captureInboundPnmReferral({ surface: 'claim_venue', venueId: vid });
    (async () => {
      try {
        const res = await fetch(`/api/poker/venues?id=${encodeURIComponent(vid)}`, { cache: 'no-store' });
        if (!res.ok) {
          if (!cancelled) setPreloadNotice('We Could Not Pre-Load That Venue Listing. Search By Name Below.');
          return;
        }
        const json = await res.json();
        const found = json?.venue || (Array.isArray(json?.data) ? json.data[0] : (json?.data && typeof json.data === 'object' ? json.data : null));
        if (!cancelled && found && found.id) {
          setSelectedVenue(found);
          setSearchQuery(found.name || '');
        } else if (!cancelled) {
          setPreloadNotice('We Could Not Find That Venue ID. Search By Name Below.');
        }
      } catch {
        if (!cancelled) setPreloadNotice('We Could Not Pre-Load That Venue Listing. Search By Name Below.');
      } finally {
        if (!cancelled) setPreloadingVenue(false);
      }
    })();
    return () => { cancelled = true; };
  }, [router.isReady, router.query.venue_id, organizer]);

  // A claim already sent is shown, never asked for again.
  const selectedVenueId = selectedVenue?.id || null;
  const readOwnClaim = useCallback(async (isCurrent = () => true) => {
    setOwnClaim(null);
    setOwnClaimUnread(false);
    if (!selectedVenueId || !signedIn) return;
    try {
      const token = await getFreshAccessToken();
      const res = await fetch(`/api/poker/venue-contributions?venue_id=${encodeURIComponent(selectedVenueId)}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || json?.success !== true) throw new Error('unread');
      if (isCurrent()) setOwnClaim(json.access?.claim || null);
    } catch {
      if (isCurrent()) setOwnClaimUnread(true);
    }
  }, [selectedVenueId, signedIn]);

  useEffect(() => {
    let current = true;
    readOwnClaim(() => current);
    return () => { current = false; };
  }, [readOwnClaim]);

  const handleSearch = useCallback(async (ev) => {
    if (ev) ev.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchError('Enter At Least 2 Characters To Search Existing Poker Near Me Listings.');
      return;
    }
    setSearching(true);
    setSearchError('');
    try {
      const res = await fetch(`/api/poker/venues?search=${encodeURIComponent(q)}&limit=20`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || json.success === false) {
        throw new Error(json.error || 'Could Not Search Venues Right Now.');
      }
      const list = Array.isArray(json.data) ? json.data : (Array.isArray(json.venues) ? json.venues : []);
      setSearchResults(list.filter((v) => v && v.venue_type !== 'home_game'));
      setHasSearched(true);
    } catch (err) {
      setSearchError(err?.message || 'Venue Search Failed. Please Try Again.');
    } finally {
      setSearching(false);
    }
  }, [searchQuery]);

  const handleClaimSubmit = async (ev) => {
    ev.preventDefault();
    if (!selectedVenue || !selectedVenue.id) return;
    const token = await getFreshAccessToken();
    if (!token) {
      setSubmitError('Please Sign In To Your Smarter.Poker Account Before Claiming A Venue.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const opId = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
        ? crypto.randomUUID()
        : `claim-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const receipt = await sendContributionRequest(
        {
          url: '/api/poker/venue-contributions',
          body: {
            operation_id: opId,
            kind: 'claim',
            venue_id: Number(selectedVenue.id),
            payload: {
              contact_name: form.contact_name.trim(),
              contact_email: form.contact_email.trim(),
              contact_phone: form.contact_phone.trim(),
              role: form.role || 'owner',
              source_url: form.source_url.trim(),
              verification_notes: form.verification_notes.trim(),
            },
          },
        },
        token,
      );
      setOwnClaimUnread(false);
      setOwnClaim({ id: opId, status: receipt?.status || 'under_review', ...receipt?.claim });
      setForm(INITIAL_FORM);
    } catch (err) {
      setSubmitError(err?.message || 'Claim Request Could Not Be Submitted.');
    } finally {
      setSubmitting(false);
    }
  };

  const inboundFrom = typeof router.query.from === 'string' ? router.query.from : '';
  const inboundRef = typeof router.query.ref === 'string' ? router.query.ref : '';
  const returnParams = new URLSearchParams();
  if (selectedVenue?.id) returnParams.set('venue_id', String(selectedVenue.id));
  if (inboundFrom) returnParams.set('from', inboundFrom);
  if (inboundRef) returnParams.set('ref', inboundRef);
  const returnPath = returnParams.toString()
    ? `/hub/poker-near-me/claim-venue?${returnParams.toString()}`
    : '/hub/poker-near-me/claim-venue';
  const loginUrl = `/auth/login?redirect=${encodeURIComponent(returnPath)}`;

  const selectedTier = recommendedTierForVenue(selectedVenue);
  const commanderLaunchUrl = selectedVenue?.id
    ? `/commander/register?venue_id=${encodeURIComponent(String(selectedVenue.id))}&tier=${selectedTier}&from=pnm_claim`
    : '/commander/register?from=pnm_claim';

  return (
    <>
      <Head>
        <title>Claim Your Poker Listing | Club Commander</title>
        <meta name="robots" content={organizer !== undefined ? 'noindex,nofollow' : 'index,follow'} />
        <meta
          name="description"
          content="Connect your existing Poker Near Me casino, poker club, or charity listing to Club Commander so live cash tables, waitlists, and tournaments sync automatically."
        />
        <link rel="canonical" href="https://smarter.poker/hub/poker-near-me/claim-venue" />
      </Head>

      <SkipToMainLink />
      <UniversalHeader pageDepth={2} />
      <PokerNearMeFamilyNav />

      <main
        className="pnm-claim-page"
        id="main-content"
        tabIndex={-1}
        style={{
          minHeight: 'calc(100vh - 64px)',
          background: '#0b1120',
          color: '#f8fafc',
          padding: '28px 16px 16px',
        }}
      >
        <div style={{ maxWidth: '860px', margin: '0 auto' }}>
          <div style={{ marginBottom: '18px' }}>
            <Link
              href={selectedVenue?.id ? `/hub/venues/${encodeURIComponent(String(selectedVenue.id))}` : '/hub/poker-near-me/lobby'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                color: '#38bdf8',
                fontSize: '14px',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              {selectedVenue?.id ? `Back To ${selectedVenue.name || 'Venue Listing'}` : 'Back To Poker Near Me'}
            </Link>
            {preloadingVenue && (
              <div style={{ fontSize: '13px', color: '#94a3b8', marginTop: '4px' }}>Loading Venue Listing...</div>
            )}
            {preloadNotice && (
              <div role="status" style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '4px' }}>{preloadNotice}</div>
            )}
          </div>

          {organizer !== undefined ? <OrganizerInvite invitationId={organizer} /> : <>
          <header style={{ marginBottom: '24px' }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#38bdf8', marginBottom: '6px' }}>
              Club Commander Venue Bridge
            </div>
            <h1 style={{ margin: '0 0 10px', fontSize: '28px', fontWeight: 800, color: '#ffffff', lineHeight: 1.2 }}>
              Claim Your Existing Poker Near Me Listing
            </h1>
            <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.6, color: '#cbd5e1' }}>
              Find Your Casino, Poker Club, Or Charity Room Below To Link It Directly To Your Club Commander Account.
              Claiming Your Existing Listing Prevents Duplicate Pages And Syncs Your Live Cash Games, Waitlists,
              Promotions, And Scheduled Tournaments Directly To Poker Near Me.
            </p>
          </header>

          <ReverseDemandClaimBanner
            venueSlug={selectedVenue?.slug || ''}
            venueName={selectedVenue?.name || ''}
            city={selectedVenue?.city || ''}
          />

          {/* Step 1: Search Existing PNM Listings */}
          <section
            aria-label="Search Existing Listings"
            style={{
              background: '#111827',
              border: '1px solid #1e293b',
              borderRadius: '12px',
              padding: '20px',
              marginBottom: '20px',
            }}
          >
            <h2 style={{ margin: '0 0 12px', fontSize: '18px', fontWeight: 700, color: '#ffffff' }}>
              Step 1: Find Your Existing Room On Poker Near Me
            </h2>
            <form onSubmit={handleSearch} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <label htmlFor="pnm-claim-search" className="sr-only" style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden' }}>
                Search Venue Name Or City
              </label>
              <input
                id="pnm-claim-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                placeholder="Search Casino, Club, Or Charity Name..."
                style={{
                  flex: '1 1 260px',
                  minHeight: '44px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #334155',
                  background: '#0f172a',
                  color: '#f8fafc',
                  fontSize: '16px',
                }}
              />
              <button
                type="submit"
                disabled={searching}
                style={{
                  minHeight: '44px',
                  padding: '10px 20px',
                  borderRadius: '8px',
                  border: '1px solid #38bdf8',
                  background: '#0369a1',
                  color: '#ffffff',
                  fontSize: '15px',
                  fontWeight: 700,
                  cursor: searching ? 'wait' : 'pointer',
                }}
              >
                {searching ? 'Searching...' : 'Search Listings'}
              </button>
            </form>

            {searchError && (
              <p role="alert" style={{ margin: '12px 0 0', fontSize: '14px', color: '#fca5a5' }}>
                {searchError}
              </p>
            )}

            {hasSearched && !searching && !searchError && searchResults.length === 0 && (
              <div role="status" style={{ marginTop: '14px', padding: '12px 14px', borderRadius: '8px', background: '#0f172a', border: '1px solid #334155', fontSize: '14px', color: '#cbd5e1' }}>
                No Matching Poker Near Me Listings Found For &ldquo;{searchQuery.trim()}&rdquo;.{' '}
                <a
                  href="https://commander.smarter.poker/commander/register?from=pnm_claim"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackPnmAttribution('commander_register_click', { surface: 'claim_venue_empty_search' })}
                  style={{ color: '#38bdf8', fontWeight: 600, textDecoration: 'underline' }}
                >
                  Register A New Room On Club Commander
                </a>
              </div>
            )}

            {searchResults.length > 0 && (
              <ul style={{ listStyle: 'none', padding: 0, margin: '16px 0 0', display: 'grid', gap: '10px' }}>
                {searchResults.map((v) => {
                  const isSelected = selectedVenue && Number(selectedVenue.id) === Number(v.id);
                  return (
                    <li
                      key={v.id}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        padding: '12px 14px',
                        borderRadius: '10px',
                        border: isSelected ? '1px solid #38bdf8' : '1px solid #1e293b',
                        background: isSelected ? 'rgba(14, 165, 233, 0.14)' : '#0f172a',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '15px', fontWeight: 700, color: '#ffffff' }}>
                          {v.name}
                        </div>
                        <div style={{ fontSize: '13px', color: '#94a3b8', marginTop: '2px' }}>
                          {[v.city, v.state].filter(Boolean).join(', ')} · {formatVenueTypeLabel(v.venue_type)}
                          {v.is_claimed ? ' · Claimed' : ' · Unclaimed'}
                          {v.commander_enabled ? ' · Club Commander Active' : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedVenue(v);
                          setSubmitError('');
                        }}
                        style={{
                          minHeight: '44px',
                          padding: '8px 16px',
                          borderRadius: '8px',
                          border: isSelected ? '1px solid #38bdf8' : '1px solid #334155',
                          background: isSelected ? '#0284c7' : '#1e293b',
                          color: '#ffffff',
                          fontSize: '14px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {isSelected ? 'Selected' : 'Select Venue'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Step 2: Claim Selected Listing */}
          {selectedVenue && (
            <section
              aria-label="Submit Ownership Claim"
              style={{
                background: '#111827',
                border: '1px solid #1e293b',
                borderRadius: '12px',
                padding: '20px',
                marginBottom: '20px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <h2 style={{ margin: '0 0 4px', fontSize: '18px', fontWeight: 700, color: '#ffffff' }}>
                    Step 2: Claim {selectedVenue.name}
                  </h2>
                  <p style={{ margin: 0, fontSize: '14px', color: '#94a3b8' }}>
                    {[selectedVenue.city, selectedVenue.state].filter(Boolean).join(', ')} · {formatVenueTypeLabel(selectedVenue.venue_type)}
                  </p>
                </div>
                <Link
                  href={`/hub/venues/${encodeURIComponent(String(selectedVenue.id))}`}
                  style={{
                    minHeight: '44px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    color: '#7dd3fc',
                    fontSize: '14px',
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  View Public Listing
                </Link>
              </div>

              {(selectedVenue.is_claimed === true || selectedVenue.commander_enabled === true) && (
                <div
                  role="status"
                  data-testid="claim-venue-already-claimed-banner"
                  style={{
                    marginBottom: '14px',
                    padding: '12px 14px',
                    borderRadius: '8px',
                    background: 'rgba(14, 165, 233, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.5)',
                    color: '#e0f2fe',
                    fontSize: '14px',
                    lineHeight: 1.5,
                  }}
                >
                  <strong>This Listing Is Already Claimed Or Connected To Club Commander.</strong>{' '}
                  If You Are An Authorized Owner Or Manager Requesting Access Or An Ownership Transfer, Submit Your
                  Verification Details Below For Admin Review Or{' '}
                  <a href="https://commander.smarter.poker/commander/login" target="_blank" rel="noopener noreferrer" style={{ color: '#7dd3fc', fontWeight: 700, textDecoration: 'underline' }}>
                    Sign In To Club Commander
                  </a>
                  .
                </div>
              )}

              {signedIn && ownClaim && (
                <div role="status" style={{ marginBottom: '14px', padding: '12px 14px', borderRadius: '8px', background: 'rgba(20, 57, 83, 0.35)', border: '1px solid #0369a1', color: '#bae6fd', fontSize: '14px', overflowWrap: 'anywhere' }}>
                  <strong>{venueClaimWords(ownClaim)?.title}</strong>
                  <div>{venueClaimWords(ownClaim)?.detail}</div>
                  {ownClaim.rejection_reason && <div>Review Note: {ownClaim.rejection_reason}</div>}
                  <div>Receipt ID: {ownClaim.id}</div>
                </div>
              )}
              {signedIn && ownClaimUnread && (
                <p role="status" style={{ margin: '0 0 14px', fontSize: '14px', color: '#cbd5e1' }}>
                  We Could Not Read Whether You Already Sent A Claim For This Venue.{' '}
                  <button type="button" onClick={() => readOwnClaim()} style={{ minHeight: '44px', padding: '8px 14px', borderRadius: '8px', border: '1px solid #38bdf8', background: 'transparent', color: '#bae6fd', cursor: 'pointer' }}>Try Again</button>
                </p>
              )}

              {!signedIn ? (
                <div style={{ padding: '14px', borderRadius: '8px', background: '#0f172a', border: '1px solid #334155' }}>
                  <p style={{ margin: '0 0 12px', fontSize: '14px', color: '#cbd5e1' }}>
                    Sign In With Your Smarter.Poker Account To Submit Your Verified Ownership Claim For This Listing.
                  </p>
                  <Link
                    href={loginUrl}
                    style={{
                      minHeight: '44px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '10px 18px',
                      borderRadius: '8px',
                      background: '#0369a1',
                      color: '#ffffff',
                      fontSize: '14px',
                      fontWeight: 700,
                      textDecoration: 'none',
                    }}
                  >
                    Sign In To Claim Venue
                  </Link>
                </div>
              ) : venueClaimHoldsTheForm(ownClaim) ? null : (
                <form onSubmit={handleClaimSubmit} style={{ display: 'grid', gap: '14px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <label style={{ display: 'grid', gap: '6px', fontSize: '14px', color: '#e2e8f0' }}>
                      <span>Your Full Name</span>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        value={form.contact_name}
                        onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                        style={{ minHeight: '44px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: '16px' }}
                      />
                    </label>
                    <label style={{ display: 'grid', gap: '6px', fontSize: '14px', color: '#e2e8f0' }}>
                      <span>Work Email</span>
                      <input
                        type="email"
                        required
                        maxLength={254}
                        value={form.contact_email}
                        onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                        style={{ minHeight: '44px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: '16px' }}
                      />
                    </label>
                    <label style={{ display: 'grid', gap: '6px', fontSize: '14px', color: '#e2e8f0' }}>
                      <span>Phone Number (Optional)</span>
                      <input
                        type="tel"
                        maxLength={40}
                        value={form.contact_phone}
                        onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                        style={{ minHeight: '44px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: '16px' }}
                      />
                    </label>
                    <label style={{ display: 'grid', gap: '6px', fontSize: '14px', color: '#e2e8f0' }}>
                      <span>Role At Venue</span>
                      <select
                        value={form.role}
                        onChange={(e) => setForm({ ...form, role: e.target.value })}
                        style={{ minHeight: '44px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: '16px' }}
                      >
                        <option value="owner">Owner</option>
                        <option value="manager">Manager</option>
                        <option value="staff">Staff</option>
                      </select>
                    </label>
                  </div>

                  <label style={{ display: 'grid', gap: '6px', fontSize: '14px', color: '#e2e8f0' }}>
                    <span>Official Website Or Verification Link</span>
                    <input
                      type="url"
                      required
                      maxLength={1000}
                      placeholder="https://yourpokerroom.com"
                      value={form.source_url}
                      onChange={(e) => setForm({ ...form, source_url: e.target.value })}
                      style={{ minHeight: '44px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: '16px' }}
                    />
                  </label>

                  <label style={{ display: 'grid', gap: '6px', fontSize: '14px', color: '#e2e8f0' }}>
                    <span>Verification Notes (Include Your Club Commander Account Email Or Room Details)</span>
                    <textarea
                      required
                      rows={3}
                      maxLength={2000}
                      value={form.verification_notes}
                      onChange={(e) => setForm({ ...form, verification_notes: e.target.value })}
                      style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: '16px', resize: 'vertical' }}
                    />
                  </label>

                  {submitError && (
                    <p role="alert" style={{ margin: 0, fontSize: '14px', color: '#fca5a5' }}>
                      {submitError}
                    </p>
                  )}

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                    <button
                      type="submit"
                      disabled={submitting}
                      style={{
                        minHeight: '44px',
                        padding: '10px 20px',
                        borderRadius: '8px',
                        border: '1px solid #38bdf8',
                        background: '#0369a1',
                        color: '#ffffff',
                        fontSize: '15px',
                        fontWeight: 700,
                        cursor: submitting ? 'wait' : 'pointer',
                      }}
                    >
                      {submitting ? 'Submitting Claim...' : 'Submit Ownership Claim'}
                    </button>
                    <a
                      href={`https://commander.smarter.poker${commanderLaunchUrl}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackPnmAttribution('commander_register_click', { surface: 'claim_venue', venueId: selectedVenue?.id || null, target: selectedTier })}
                      style={{
                        minHeight: '44px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '10px 18px',
                        borderRadius: '8px',
                        border: '1px solid #334155',
                        background: '#1e293b',
                        color: '#e2e8f0',
                        fontSize: '14px',
                        fontWeight: 600,
                        textDecoration: 'none',
                      }}
                    >
                      Need A Club Commander Account? Register Linked Room
                    </a>
                  </div>
                </form>
              )}
            </section>
          )}
          </>}
        </div>
      </main>
    </>
  );
}
