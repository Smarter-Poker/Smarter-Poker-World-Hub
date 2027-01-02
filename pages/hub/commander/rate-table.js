/**
 * Rate Table - Player Hub
 * /hub/commander/rate-table
 * Players rate table atmosphere after a session, with guided selector when opened directly
 */
import { useState, useEffect } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import CommanderPageShell, { commanderPageLayout } from '../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../src/lib/commander/usePlayerLocale';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../src/lib/authUtils';
import {
  ArrowLeft, Flame, Smile, Zap, Star, Send, CheckCircle2, Loader2, MapPin
} from 'lucide-react';

const LABELS = {
  action_level: { low: 'Tight/Nit', high: 'Wild/Action', icon: Flame, color: '#EF4444' },
  friendliness: { low: 'Serious', high: 'Social/Fun', icon: Smile, color: '#F4F8FF' },
  pace: { low: 'Slow', high: 'Fast', icon: Zap, color: '#3B82F6' },
};

export default function RateTable() {
  const router = useRouter();
  const { venue_id, table_number, game_type, stakes } = router.query;
  const { checking: authChecking } = useRequireAuth('/hub/commander/rate-table');
  const { locale, t } = usePlayerLocale();

  const [selectedVenueId, setSelectedVenueId] = useState('');
  const [selectedTableNumber, setSelectedTableNumber] = useState('');
  const [selectedGameType, setSelectedGameType] = useState('');
  const [selectedStakes, setSelectedStakes] = useState('');
  const [action, setAction] = useState(3);
  const [friendly, setFriendly] = useState(3);
  const [pace, setPace] = useState(3);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!router.isReady) return;
    if (venue_id) setSelectedVenueId(String(venue_id));
    if (table_number) setSelectedTableNumber(String(table_number));
    if (game_type) setSelectedGameType(String(game_type));
    if (stakes) setSelectedStakes(String(stakes));
  }, [router.isReady, venue_id, table_number, game_type, stakes]);

  const needsContext = router.isReady && (!venue_id || !table_number);

  const { data: selectorData } = useSWR(
    !authChecking && needsContext ? 'commander:rate-table:context' : null,
    async () => {
      const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const [sessRes, venuesRes] = await Promise.all([
        token
          ? fetch('/api/commander/sessions?status=all&limit=10', { headers }).catch(() => ({ ok: false }))
          : Promise.resolve({ ok: false }),
        fetch('/api/commander/venues?commander_enabled=true&limit=50').catch(() => ({ ok: false })),
      ]);
      const [sessJson, venuesJson] = await Promise.all([
        sessRes.ok ? sessRes.json().catch(() => ({})) : {},
        venuesRes.ok ? venuesRes.json().catch(() => ({})) : {},
      ]);
      const recentSessions = sessJson?.success
        ? (sessJson.data?.sessions || sessJson.sessions || []).filter((s) => s?.venue_id)
        : [];
      const venues = venuesJson?.success && Array.isArray(venuesJson.data?.venues)
        ? venuesJson.data.venues
        : [];
      return { recentSessions, venues };
    }
  );

  const recentSessions = selectorData?.recentSessions || [];
  const availableVenues = selectorData?.venues || [];

  // Auto-select most recent session if opened queryless and nothing chosen yet
  useEffect(() => {
    if (!selectedVenueId && recentSessions.length > 0) {
      const first = recentSessions[0];
      setSelectedVenueId(String(first.venue_id));
      if (!selectedTableNumber && first.table_number) {
        setSelectedTableNumber(String(first.table_number));
      }
      if (!selectedGameType && first.game_type) setSelectedGameType(String(first.game_type));
      if (!selectedStakes && first.stakes) setSelectedStakes(String(first.stakes));
    }
  }, [recentSessions, selectedVenueId, selectedTableNumber, selectedGameType, selectedStakes]);

  const effectiveVenueId = selectedVenueId || (venue_id ? String(venue_id) : '');
  const effectiveTableNumber = selectedTableNumber || (table_number ? String(table_number) : '');
  const parsedTableNum = parseInt(effectiveTableNumber, 10);
  const validTableNum = Number.isInteger(parsedTableNum) && parsedTableNum >= 1 && parsedTableNum <= 200;

  const handleSelectRecentSession = (sess) => {
    setSelectedVenueId(String(sess.venue_id || ''));
    setSelectedTableNumber(sess.table_number ? String(sess.table_number) : '');
    setSelectedGameType(sess.game_type ? String(sess.game_type) : '');
    setSelectedStakes(sess.stakes ? String(sess.stakes) : '');
    setError(null);
  };

  const handleSubmit = async () => {
    if (!router.isReady) return;
    if (!effectiveVenueId) {
      setError('Select A Poker Venue Before Submitting Your Rating.');
      return;
    }
    if (!validTableNum) {
      setError('Enter A Valid Table Number (1 To 200) Before Submitting.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const token = await getFreshAccessToken();
      if (!token) {
        router.push(`/auth/login?redirect=${encodeURIComponent(router.asPath)}`);
        return;
      }
      const res = await fetch('/api/commander/table-ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          venue_id: effectiveVenueId,
          table_number: parsedTableNum,
          action_level: action,
          friendliness: friendly,
          pace,
          game_type: selectedGameType || game_type || null,
          stakes: selectedStakes || stakes || null,
          comment: comment.trim() || null
        })
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setDone(true);
      } else {
        const msg = json.error?.message || (typeof json.error === 'string' ? json.error : '') || `Failed To Submit Rating (${res.status})`;
        setError(msg);
      }
    } catch (err) {
      console.warn(err);
      setError('Connection Error. Please Try Again.');
    } finally {
      setSubmitting(false);
    }
  };

  const RatingSlider = ({ label, value, onChange, config }) => {
    const Icon = config.icon;
    return (
      <div className="cmd-panel p-4">
        <div className="flex items-center gap-2 mb-2.5">
          <Icon size={18} color={config.color} aria-hidden="true" />
          <span className="font-bold text-[15px] text-[#F2F7FF]">{label}</span>
        </div>
        <div className="flex justify-between mb-1.5">
          <span className="text-[13px] text-[#BDD0E2]">{config.low}</span>
          <span className="text-[13px] text-[#BDD0E2]">{config.high}</span>
        </div>
        <div className="flex gap-1.5" role="group" aria-label={label}>
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" onClick={() => onChange(n)} aria-pressed={value === n}
              style={{ padding: 0, minWidth: 0 }}
              className={`cmd-btn flex-1 h-11 justify-center text-lg font-extrabold ${value === n ? 'cmd-btn-primary' : 'cmd-btn-secondary'}`}>
              {n}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const pageHead = (
    <SEOHead
      title="Rate Table"
      description="Rate Your Poker Table Session On Club Commander."
      noindex={true}
    />
  );

  if (done) {
    return (
      <CommanderPageShell>
        {pageHead}
        <main className="cmd-page min-h-screen flex items-center justify-center px-4">
          <div className="cmd-panel text-center p-8 max-w-md w-full">
            <CheckCircle2 size={56} color="#F4F8FF" className="mx-auto mb-4" aria-hidden="true" />
            <h1 className="text-2xl font-extrabold text-[#F2F7FF] mb-1.5">{t('rate_table_thanks')}</h1>
            <p className="text-sm text-[#BDD0E2] mb-6">{t('rate_table_thanks_sub')}</p>
            <button type="button" onClick={() => router.back()} className="cmd-btn cmd-btn-primary min-h-[44px] h-12 px-8 justify-center font-bold">
              {t('rate_table_done')}
            </button>
          </div>
        </main>
      </CommanderPageShell>
    );
  }

  const defaultHeaderTitle = validTableNum ? `Rate Table ${parsedTableNum}` : 'Rate A Table';
  const headerTitle = locale === 'en'
    ? defaultHeaderTitle
    : validTableNum
      ? t('rate_table_num_title', { num: parsedTableNum })
      : t('rate_table_title');

  return (
    <CommanderPageShell>
      {pageHead}
      <div className="cmd-page min-h-screen">
        <div className="cmd-back-row">
          <button className="cmd-back-link" type="button" onClick={() => router.back()} aria-label="Back">
            <ArrowLeft size={22} aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-full">
          <div className="flex items-center gap-3 px-4 py-4 sm:px-6 sm:py-5">
            <div className="cmd-icon-box w-11 h-11 flex items-center justify-center shrink-0">
              <Star size={22} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1>{headerTitle}</h1>
              {(selectedGameType || game_type) && (
                <p className="text-sm">{selectedGameType || game_type} {selectedStakes || stakes}</p>
              )}
            </div>
          </div>
        </header>

        <main className="px-4 pb-6 max-w-[480px] mx-auto flex flex-col gap-3">
          <div className="flex justify-end pt-2">
            <PlayerLocaleSwitcher />
          </div>
          <p className="text-sm text-[#BDD0E2] text-center">{t('rate_table_prompt')}</p>

          {/* Guided Venue & Table Selector when opened without query params */}
          {(!venue_id || !table_number) && (
            <div className="cmd-panel p-4 space-y-3">
              <div className="flex items-center gap-2">
                <MapPin size={18} color="#86DAFF" aria-hidden="true" />
                <span className="font-bold text-[15px] text-[#F2F7FF]">Select Venue &amp; Table</span>
              </div>

              {recentSessions.length > 0 && (
                <div>
                  <p className="text-xs text-[#9FB3C8] mb-1.5">Recent Sessions</p>
                  <div className="flex flex-col gap-1.5">
                    {recentSessions.slice(0, 3).map((sess) => {
                      const venueLabel = sess.venue_name || sess.poker_venues?.name || `Venue #${sess.venue_id}`;
                      const isPicked = String(sess.venue_id) === String(effectiveVenueId)
                        && (!sess.table_number || String(sess.table_number) === String(effectiveTableNumber));
                      return (
                        <button
                          key={sess.id}
                          type="button"
                          onClick={() => handleSelectRecentSession(sess)}
                          className={`text-left px-3 py-2 rounded-lg border text-sm transition-colors ${
                            isPicked
                              ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-white'
                              : 'border-[#445E77] bg-[#0D192E] text-[#BDD0E2] hover:border-[#22D3EE]'
                          }`}
                        >
                          <span className="font-semibold">{venueLabel}</span>
                          {sess.table_number ? ` • Table ${sess.table_number}` : ''}
                          {sess.stakes ? ` • ${sess.stakes} ${(sess.game_type || 'NLH').toUpperCase()}` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!venue_id && (
                <div>
                  <label htmlFor="rate-table-venue" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
                    Poker Venue
                  </label>
                  <select
                    id="rate-table-venue"
                    value={effectiveVenueId}
                    onChange={(e) => { setSelectedVenueId(e.target.value); setError(null); }}
                    className="cmd-input w-full h-11 px-3 text-sm"
                  >
                    <option value="">Choose A Venue</option>
                    {availableVenues.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}{v.city ? ` (${[v.city, v.state].filter(Boolean).join(', ')})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!table_number && (
                <div>
                  <label htmlFor="rate-table-number" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
                    Table Number
                  </label>
                  <input
                    id="rate-table-number"
                    type="number"
                    min={1}
                    max={200}
                    value={effectiveTableNumber}
                    onChange={(e) => { setSelectedTableNumber(e.target.value); setError(null); }}
                    placeholder="Enter Table Number (1-200)"
                    className="cmd-input w-full h-11 px-3 text-sm"
                  />
                </div>
              )}
            </div>
          )}

          <RatingSlider label={t('rate_table_action_level')} value={action} onChange={setAction} config={LABELS.action_level} />
          <RatingSlider label={t('rate_table_friendliness')} value={friendly} onChange={setFriendly} config={LABELS.friendliness} />
          <RatingSlider label={t('rate_table_pace')} value={pace} onChange={setPace} config={LABELS.pace} />

          <div className="cmd-panel p-4">
            <label htmlFor="rate-table-comment" className="block font-semibold text-sm text-[#F2F7FF] mb-1.5">{t('rate_table_comment_label')}</label>
            <textarea id="rate-table-comment" value={comment} onChange={e => setComment(e.target.value)} rows={2}
              placeholder="How Was The Table?"
              className="cmd-input w-full px-3 py-2.5 text-sm resize-y" />
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-[#EF4444] bg-[#EF44441A] px-3 py-2.5 text-[13px] text-[#FCA5A5] text-center">
              {error}
            </div>
          )}

          <button type="button" onClick={handleSubmit} disabled={submitting}
            className="cmd-btn cmd-btn-primary w-full min-h-[44px] h-12 justify-center gap-2 text-base font-bold disabled:opacity-70 flex items-center">
            {submitting ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Send size={18} aria-hidden="true" />}
            {t('rate_table_submit')}
          </button>
        </main>
      </div>
    </CommanderPageShell>
  );
}

RateTable.getLayout = commanderPageLayout;
