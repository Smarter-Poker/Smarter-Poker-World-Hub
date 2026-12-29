/**
 * Player Rewards/Comps Page
 * View comp balance, earn rates, and redeem rewards
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { useState, useEffect, useRef } from 'react';
import useSWR from 'swr';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { Gift, Clock, TrendingUp, History, Star, ChevronRight, Utensils, CreditCard, ShieldCheck, CheckCircle } from 'lucide-react';
import CompBalanceCard from '../../../../src/components/commander/comps/CompBalanceCard';
import CompTransactionList from '../../../../src/components/commander/comps/CompTransactionList';
import { ScannableQrSvg } from '../../../../src/components/commander/player/TournamentExpressAndMysteryBounty';
import { supabase } from '../../../../src/lib/supabase';
// 2026-07-25 audit fix: getAuthUser added as a fallback source for player_id.
import { useRequireAuth, getAccessToken, getFreshAccessToken, getAuthUser } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import FreerollQualificationCard from '../../../../src/components/commander/player/FreerollQualificationCard';
import {
  FLYWHEEL_VIP_TIERS,
  STATUTORY_RING_FENCE_BADGE,
  normalizeArenaLoyaltyFlywheel,
} from '../../../../src/lib/commander/arenaFlywheelHelpers.js';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher.jsx';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale.js';

const REWARD_CATEGORIES = [
  { id: 'food', label: 'Food & Beverage', icon: Utensils, color: '#1054AE' },
  { id: 'merchandise', label: 'Merchandise', icon: Gift, color: '#2563EB' },
  { id: 'freeplay', label: 'Free Play', icon: CreditCard, color: '#10B981' },
  { id: 'tournament', label: 'Tournament Entry', icon: Star, color: '#2563EB' }
];

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
    : getAccessToken();

function readPairedKioskCredential() {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  try {
    const raw =
      window.localStorage.getItem('commander_kiosk_device_credential')
      || window.localStorage.getItem('commander_device_credential')
      || '';
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

function StatCard({ icon: Icon, label, value, subtext, color = '#1054AE' }) {
  return (
    <div className="cmd-panel p-4">
      <div className="flex items-start gap-3">
        <div
          className="w-10 h-10 rounded-lg flex items-center justify-center border-2"
          style={{ backgroundColor: `${color}15`, borderColor: `${color}40` }}
        >
          <Icon className="w-5 h-5" style={{ color }} />
        </div>
        <div>
          <p className="text-2xl font-bold text-white">{value}</p>
          <p className="text-sm text-[#9FB3C8]">{label}</p>
          {subtext && <p className="text-xs text-[#9FB3C8] mt-1">{subtext}</p>}
        </div>
      </div>
    </div>
  );
}

export default function PlayerRewardsPage() {
  const { user, checking } = useRequireAuth('/hub/commander/rewards');
  useTrainingBus('rewards');
  const playerId = !checking && (user?.id || getAuthUser()?.id);
  return playerId ? <Rewards key={playerId} playerId={playerId} /> : <SkeletonLoader variant="rows" rows={6} />;
}

function Rewards({ playerId }) {
  const { t } = usePlayerLocale();
  const [active, setActive] = useState(null);
  const [venue, setVenue] = useState('');
  const [amount, setAmount] = useState('');
  const [notice, setNotice] = useState(null);
  const [cageRedemptionPass, setCageRedemptionPass] = useState(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);

  const { data: swrData, error, isLoading: loading, mutate: refreshRewards } = useSWR(playerId ? ['/api/commander/comps/balances', playerId] : null, async () => {
    const token = await resolveToken();
    if (!token) throw new Error('Sign In Required');
    const authHeaders = { Authorization: `Bearer ${token}` };
    async function read(url) {
      const response = await fetch(url, { headers: authHeaders });
      if (!response.ok) throw new Error('Rewards Unavailable');
      const body = await response.json();
      if (body?.success !== true || body.error || !body.data) throw new Error('Invalid Rewards');
      return body.data;
    }
    const [bal, tx, myPromos] = await Promise.all([
      read('/api/commander/comps/balances'),
      read('/api/commander/comps/transactions?limit=20').catch(() => null),
      read('/api/commander/player/my-promos-comps').catch(() => null),
    ]);
    if (!Array.isArray(bal.balances) || bal.balance == null || !Number.isFinite(Number(bal.balance))) throw new Error('Invalid Balance');
    const seenVenues = new Set((bal.balances || []).map((b) => String(b.venue_id)));
    const mergedBalances = [...(bal.balances || [])];
    let mergedTotal = Number(bal.balance) || 0;
    if (Array.isArray(myPromos?.venues)) {
      for (const v of myPromos.venues) {
        const vid = v?.venue?.id;
        const liveBal = Number(v?.comps?.live_balance);
        if (vid != null && !seenVenues.has(String(vid)) && Number.isFinite(liveBal) && liveBal > 0) {
          seenVenues.add(String(vid));
          mergedBalances.push({
            venue_id: vid,
            current_balance: liveBal,
            lifetime_earned: Number(v?.comps?.lifetime_earned) || 0,
            poker_venues: v.venue,
          });
          mergedTotal = Math.round((mergedTotal + liveBal) * 100) / 100;
        }
      }
    }
    const primaryVenueId = mergedBalances.find((row) => row?.venue_id)?.venue_id || null;
    let rates = null;
    if (primaryVenueId) {
      const rateRes = await fetch(`/api/commander/comps/rates?venue_id=${encodeURIComponent(primaryVenueId)}`, {
        headers: authHeaders,
      }).catch(() => null);
      if (rateRes?.ok) {
        const rateBody = await rateRes.json().catch(() => null);
        rates = rateBody?.success ? rateBody.data : null;
      }
    }
    const promoEarnRate = Array.isArray(myPromos?.venues)
      ? myPromos.venues.map((v) => v?.play_rewards?.rate_per_hour).find((r) => Number.isFinite(Number(r)) && Number(r) > 0) ?? null
      : null;
    return {
      ...bal,
      balance: mergedTotal,
      balances: mergedBalances,
      transactions: Array.isArray(tx?.transactions) ? tx.transactions : null,
      earnRate: rates?.rate_per_hour ?? promoEarnRate ?? null,
    };
  }, { shouldRetryOnError: false });
  const { balance, balances = [], lifetime_earned: lifetimeEarned = 0, total_hours: hoursPlayed = 0, transactions, earnRate } = swrData || {};

  // Unified Online-To-Live Club Arena <-> Club Commander Loyalty Flywheel (P3-24)
  const { data: flywheelRaw } = useSWR(
    playerId ? ['/api/commander/loyalty/arena-flywheel', playerId] : null,
    async () => {
      try {
        const token = await resolveToken();
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch('/api/commander/loyalty/arena-flywheel', {
          headers,
          cache: 'no-store',
        });
        if (!res.ok) return null;
        return await res.json().catch(() => null);
      } catch {
        return null;
      }
    },
    { shouldRetryOnError: false }
  );
  const flywheel = normalizeArenaLoyaltyFlywheel(flywheelRaw, hoursPlayed);
  const options = balances.filter(row => row?.venue_id && Number(row.current_balance) > 0);
  const target = options.find(row => String(row.venue_id) === venue);
  const maximum = Number(target?.current_balance);
  const parsed = Number(amount);
  const valid = /^\d+(?:\.\d{1,2})?$/.test(amount) && parsed > 0 && parsed <= maximum &&
    Number.isSafeInteger(Math.round(parsed * 100)) && Math.round(parsed * 100) / 100 === parsed;

  // Realtime listener - refreshRewards is now initialized above, safe to use here
  useEffect(() => {
    if (!playerId) return;
    const ch = supabase
      .channel(`rewards:${playerId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'commander_comp_balances', filter: `player_id=eq.${playerId}` }, () => {
        refreshRewards();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'commander_comp_transactions', filter: `player_id=eq.${playerId}` }, () => {
        refreshRewards();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [playerId, refreshRewards]);

  function selectCategory(category) {
    if (submitting.current) return;
    setNotice(null);
    setCageRedemptionPass(null);
    setAmount('');
    setVenue(options.length === 1 ? String(options[0].venue_id) : '');
    setActive(category?.id || null);
  }

  async function redeem(category) {
    if (submitting.current || !valid || !target || error || active !== category.id) return;
    submitting.current = true;
    try {
      const token = await resolveToken();
      const authUser = getAuthUser();
      if (!token || (authUser?.id && authUser.id !== playerId)) {
        setNotice({ id: category.id, text: 'Sign In Again To Redeem' });
        return;
      }
      setSaving(true);
      setNotice(null);
      setCageRedemptionPass(null);
      const kioskCred = readPairedKioskCredential();
      const redeemHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(kioskCred ? { 'x-device-credential': kioskCred } : {}),
      };
      const res = await fetch('/api/commander/comps/redeem', {
        method: 'POST',
        headers: redeemHeaders,
        body: JSON.stringify({
          venue_id: target.venue_id, player_id: playerId, amount: parsed,
          redemption_type: category.id, description: `${category.label} redemption`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success === true && !data.error) {
        setNotice({ id: category.id, text: `Redeemed $${parsed.toFixed(2)} For ${category.label}` });
        busEmit.dataMutated('rewards');
      } else if (
        res.status === 403
        && (
          data?.code === 'STAFF_OR_KIOSK_REQUIRED'
          || data?.error?.code === 'STAFF_OR_KIOSK_REQUIRED'
          || /staff|kiosk/i.test(String(data?.error?.message || data?.error || ''))
        )
      ) {
        const venueLabel = target.poker_venues?.name || `Venue ${target.venue_id}`;
        const issuedAt = new Date().toISOString();
        const qrValue = `smarterpoker://comp-redeem?${new URLSearchParams({
          player_id: String(playerId),
          venue_id: String(target.venue_id),
          amount: parsed.toFixed(2),
          category: String(category.id),
          issued_at: issuedAt,
        }).toString()}`;
        setCageRedemptionPass({
          categoryId: category.id,
          categoryLabel: category.label,
          venueId: target.venue_id,
          venueName: venueLabel,
          amount: parsed,
          playerId,
          issuedAt,
          qrValue,
        });
        setNotice({
          id: category.id,
          text: 'Present Pass At Venue Cage Or Paired Kiosk To Complete Comp Redemption',
        });
        return;
      } else if (res.status < 500 && data?.success === false) {
        const reason = data.error?.message || data.error;
        setNotice({ id: category.id, text: typeof reason === 'string' ? reason : 'Redemption Declined' });
        return;
      } else {
        throw new Error('Unconfirmed');
      }
    } catch {
      setNotice({ id: category.id, text: 'Redemption Unconfirmed. Check Recent Activity Before Trying Again.' });
    } finally {
      setSaving(false);
      submitting.current = false;
    }
    setActive(null);
    setAmount('');
    refreshRewards();
  }

  if (loading) return <SkeletonLoader variant="rows" rows={6} />;
  if (error || !swrData) return (
    <CommanderPageShell>
      <main className="cmd-page p-4">
        {notice && <p role="status">{notice.text}</p>}
        <p role="alert">Rewards Unavailable</p>
        <button className="cmd-btn min-h-11" onClick={() => refreshRewards()}>Try Again</button>
      </main>
    </CommanderPageShell>
  );

  return (
    <CommanderPageShell>
    <>
      <SEOHead title="Rewards" description="Smarter.Poker - The Future Of The Game." noindex={true} />
      <div className="cmd-page">
        {/* Header */}
        <header className="cmd-header-full">
          <div className="max-w-lg mx-auto px-4 py-6">
            <div className="flex items-center gap-4 mb-4">
              <div className="cmd-icon-box cmd-icon-box-glow w-14 h-14">
                <Gift className="w-7 h-7" />
              </div>
              <h1 className="text-2xl font-extrabold text-white tracking-wider cmd-text-glow">{t('hub_rewards')}</h1>
            </div>

            {/* Balance Card */}
            <CompBalanceCard
              balance={{
                current_balance: balance,
                lifetime_earned: lifetimeEarned,
                lifetime_redeemed: lifetimeEarned - balance
              }}
              compact={true}
              t={t}
            />
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          {/* Stats */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-4">
            <StatCard
              icon={TrendingUp}
              label="Lifetime Earned"
              value={`$${lifetimeEarned}`}
              color="#10B981"
            />
            <StatCard
              icon={Clock}
              label="Hours Played"
              value={hoursPlayed}
              subtext="All Time"
              color="#2563EB"
            />
          </div>

          {/* Live Freeroll Qualification Progress Tracker */}
          <FreerollQualificationCard />

          {/* Unified Online-To-Live Club Arena <-> Club Commander Loyalty Flywheel */}
          <section
            data-testid="online-to-live-loyalty-flywheel"
            aria-labelledby="loyalty-flywheel-heading"
            className="rounded-2xl bg-[#111827] border border-[#334155] p-4 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h2 id="loyalty-flywheel-heading" className="text-base font-extrabold text-[#F8FAFC]">
                  Online-To-Live Loyalty Flywheel
                </h2>
                <p className="text-xs text-[#A9BDD1] mt-0.5">
                  Combined Club Arena Volume Points &amp; Live Club Commander Table Hours
                </p>
              </div>
              <span
                data-testid="flywheel-current-vip-tier"
                className="px-3 py-1 rounded-full bg-[#2563EB]/25 border border-[#1054AE] text-xs font-extrabold text-[#F8FAFC]"
              >
                {`${flywheel.current_tier} VIP Tier`}
              </span>
            </div>

            {/* Combined Volume Points + Live Table Hours */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3">
                <p className="text-xs font-semibold text-[#A9BDD1]">Online Arena Volume</p>
                <p
                  data-testid="flywheel-online-volume-points"
                  className="text-lg font-extrabold text-[#F8FAFC] tabular-nums mt-0.5"
                >
                  {`${flywheel.online_volume_points.toLocaleString('en-US')} Pts`}
                </p>
              </div>
              <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3">
                <p className="text-xs font-semibold text-[#A9BDD1]">Live Commander Hours</p>
                <p
                  data-testid="flywheel-live-table-hours"
                  className="text-lg font-extrabold text-[#F8FAFC] tabular-nums mt-0.5"
                >
                  {`${flywheel.live_table_hours} Hrs`}
                </p>
              </div>
            </div>

            {/* 5-Stage VIP Tier Progress Bar: Bronze -> Silver -> Gold -> Platinum -> Diamond */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#CBD5E1]">
                <span>{`Tier Score: ${flywheel.combined_tier_score.toLocaleString('en-US')} Pts`}</span>
                <span>
                  {flywheel.next_tier
                    ? `${flywheel.points_to_next_tier.toLocaleString('en-US')} Pts To ${flywheel.next_tier}`
                    : 'Top Diamond Tier Unlocked'}
                </span>
              </div>

              <div
                role="progressbar"
                aria-label="Online-To-Live VIP Tier Progress"
                aria-valuenow={flywheel.progress_pct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="w-full h-2.5 rounded-full bg-[#0B1120] border border-[#1E293B] overflow-hidden"
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${flywheel.progress_pct}%`,
                    background: 'linear-gradient(90deg, #2563EB, #10B981)',
                  }}
                />
              </div>

              <div className="grid grid-cols-5 gap-1 pt-0.5" data-testid="flywheel-vip-tier-ladder">
                {FLYWHEEL_VIP_TIERS.map((tier, idx) => {
                  const isCurrent = idx === flywheel.tier_index;
                  const isUnlocked = idx <= flywheel.tier_index;
                  return (
                    <div
                      key={tier.key}
                      data-testid={`flywheel-tier-pill-${tier.key}`}
                      className={`rounded-md py-1 px-1 text-center text-[10px] font-extrabold border ${
                        isCurrent
                          ? 'bg-[#2563EB]/30 border-[#1054AE] text-[#F8FAFC]'
                          : isUnlocked
                            ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                            : 'bg-[#0B1120] border-[#1E293B] text-[#A9BDD1]'
                      }`}
                    >
                      {tier.label}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Unlocked Cross-Platform Perks */}
            {flywheel.unlocked_perks.length > 0 && (
              <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3 space-y-1.5">
                <p className="text-xs font-extrabold text-[#F8FAFC]">
                  Unlocked Cross-Platform Perks
                </p>
                <ul className="space-y-1">
                  {flywheel.unlocked_perks.map((perk) => (
                    <li key={perk} className="text-xs text-[#CBD5E1] flex items-center gap-1.5">
                      <CheckCircle className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Statutory Real-Money Cage Ring-Fence Invariant Badge */}
            <div
              data-testid="statutory-cage-ring-fence-badge"
              className="rounded-xl bg-[#0B1120] border border-[#10B981]/50 p-3 flex items-start gap-2.5"
            >
              <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs font-bold text-[#F8FAFC] leading-snug">
                {STATUTORY_RING_FENCE_BADGE || 'VIP Tier Progression Only: Real-Money Cage Funds Remain Strictly Ring-Fenced Per Venue'}
              </p>
            </div>
          </section>

          {/* Redeem Options */}
          <div>
            <h2 className="font-bold text-white mb-3 uppercase tracking-wide text-sm">Redeem Rewards</h2>
            <div className="cmd-panel overflow-hidden p-0">
              {REWARD_CATEGORIES.map((category, index) => {
                const Icon = category.icon;
                const isActive = active === category.id;
                return (
                  <div
                    key={category.id}
                    className={index < REWARD_CATEGORIES.length - 1 ? 'border-b border-[#445E77]' : ''}
                  >
                    <button
                      disabled={saving}
                      aria-expanded={isActive}
                      onClick={() => selectCategory(isActive ? null : category)}
                      className="w-full flex items-center justify-between p-4 hover:bg-[#0F1C32] transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className="w-10 h-10 rounded-lg flex items-center justify-center border-2"
                          style={{ backgroundColor: `${category.color}15`, borderColor: `${category.color}40` }}
                        >
                          <Icon className="w-5 h-5" style={{ color: category.color }} />
                        </div>
                        <span className="font-medium text-white">{category.label}</span>
                      </div>
                      <ChevronRight className="w-5 h-5 text-[#9FB3C8]" />
                    </button>
                    {isActive && (options.length ? (
                      <form className="px-4 pb-4 grid gap-3 min-w-0" onSubmit={event => { event.preventDefault(); redeem(category); }}
                        onKeyDown={event => { if (event.key === 'Escape') selectCategory(null); }}>
                        <label className="grid gap-1 min-w-0">Reward Venue
                          <select aria-label="Reward Venue" className="cmd-input w-full min-w-0 min-h-11" disabled={saving}
                            value={target ? venue : ''} onChange={event => { setVenue(event.target.value); setNotice(null); setAmount(''); }}>
                            <option value="">Choose Venue</option>
                            {options.map(row => <option key={row.venue_id} value={row.venue_id}>
                              {row.poker_venues?.name || `Venue ${row.venue_id}`} · ${Number(row.current_balance).toFixed(2)}
                            </option>)}
                          </select>
                        </label>
                        <label className="grid gap-1 min-w-0">Redemption Amount
                          <input aria-label="Redemption Amount" type="text" inputMode="decimal" disabled={saving || !target}
                            value={amount} onChange={event => { setAmount(event.target.value); setNotice(null); }}
                            placeholder="0.00" className="cmd-input min-h-11 px-3 min-w-0 w-full" />
                        </label>
                        {target && <p className="text-sm" role="status">{amount && !valid ? 'Enter A Valid Amount. ' : ''}Maximum ${maximum.toFixed(2)}</p>}
                        <div className="grid grid-cols-2 gap-2">
                          <button type="submit" disabled={!valid || saving} className="cmd-btn cmd-btn-primary min-h-11 disabled:opacity-50">
                            {saving ? 'Sending' : 'Redeem'}
                          </button>
                          <button type="button" disabled={saving} onClick={() => selectCategory(null)} className="cmd-btn min-h-11">Cancel</button>
                        </div>
                      </form>
                    ) : <p className="p-4" role="status">No Balance Available To Redeem</p>)}
                    {notice?.id === category.id && <p className="p-4 break-words" role="status">{notice.text}</p>}
                    {cageRedemptionPass?.categoryId === category.id && (
                      <div
                        data-testid="cage-kiosk-comp-redemption-pass"
                        role="region"
                        aria-label="Cage Or Kiosk Comp Redemption Pass"
                        className="mx-4 mb-4 rounded-xl bg-[#0A1829] border border-[#1054AE] p-4 space-y-3 text-center"
                      >
                        <div className="space-y-1">
                          <p className="text-xs font-extrabold uppercase tracking-wider text-[#F2F7FF]">
                            Cage &amp; Kiosk Comp Redemption Pass
                          </p>
                          <p className="text-sm font-bold text-[#10B981]">
                            {`$${Number(cageRedemptionPass.amount).toFixed(2)} · ${cageRedemptionPass.categoryLabel} · ${cageRedemptionPass.venueName}`}
                          </p>
                          <p className="text-xs text-[#CBD5E1]">
                            Present Pass At Venue Cage Or Paired Kiosk To Complete Comp Redemption
                          </p>
                        </div>
                        <div className="flex justify-center">
                          <ScannableQrSvg
                            value={cageRedemptionPass.qrValue}
                            pixelSize={188}
                            ariaLabel={`Comp Redemption Pass For ${cageRedemptionPass.categoryLabel} At ${cageRedemptionPass.venueName}`}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setCageRedemptionPass(null)}
                          className="cmd-btn min-h-11 min-h-[44px] w-full text-xs font-bold"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Transactions */}
          <div>
            <h2 className="font-bold text-white mb-3 flex items-center gap-2 uppercase tracking-wide text-sm">
              <History className="w-5 h-5 text-[#9FB3C8]" />
              {t('transactions_title')}
            </h2>
            {transactions ? <CompTransactionList
              transactions={transactions.map(tx => ({
                ...tx,
                transaction_type: tx.transaction_type || tx.type || 'earn',
                amount: tx.type === 'earn' ? Math.abs(tx.amount) : -Math.abs(tx.amount)
              }))}
              isLoading={loading}
              t={t}
            /> : <button className="cmd-btn min-h-11" onClick={() => refreshRewards()}>Retry Recent Activity</button>}
          </div>

          {/* Info */}
          <div className="cmd-inset rounded-xl p-5">
            <h3 className="font-bold text-[#F2F7FF] mb-3 uppercase tracking-wide text-sm">How It Works</h3>
            <ul className="text-sm text-[#CBD5E1] space-y-2">
              {earnRate != null && <li>Earn ${earnRate} For Every Hour You Play</li>}
              <li>Bonus Rewards During Promotional Hours</li>
              <li>Redeem Anytime For Food, Merchandise, Or Free Play</li>
              <li>Balance Never Expires</li>
            </ul>
          </div>
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

PlayerRewardsPage.getLayout = commanderPageLayout;
