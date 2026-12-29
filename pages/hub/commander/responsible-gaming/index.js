/**
 * Responsible Gaming Page
 * Self-exclusion and spending limits
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 * Per DATABASE_SCHEMA.sql: commander_self_exclusions, commander_spending_limits
 */
import { useState, useEffect, useCallback } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { commanderBreadcrumbs } from '../../../../src/lib/seo/commanderBreadcrumbs';
import {
  Shield,
  Clock,
  DollarSign,
  AlertTriangle,
  Check,
  ChevronLeft,
  Loader2,
  Bell,
  Lock,
  Calendar
} from 'lucide-react';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import ResponsibleGamingInfo, { HELPLINE } from '../../../../src/components/commander/ResponsibleGamingInfo';
import {
  normalizeLimitsFromApi,
  buildLimitsSavePayload,
  extractApiErrorMessage,
  normalizeActiveExclusions,
} from '../../../../src/lib/commander/responsibleGamingHelpers.mjs';
import { normalizeSelfExclusionRequest } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';

/**
 * Derive risk status directly from the player's own exclusion & limits payload
 * without calling the staff-only responsible-gaming check endpoint.
 */
function computePlayerRiskStatus(primaryExclusion, limits, rawData = {}) {
  if (typeof rawData?.risk_level === 'string' && ['low', 'moderate', 'high'].includes(rawData.risk_level)) {
    return rawData.risk_level;
  }
  if (primaryExclusion) return 'high';
  const usage = rawData?.usage || {};
  const pairs = [
    [usage.daily_spent, limits?.daily_limit],
    [usage.weekly_spent, limits?.weekly_limit],
    [usage.monthly_spent, limits?.monthly_limit],
    [usage.session_minutes, limits?.session_duration_limit ? Number(limits.session_duration_limit) * 60 : null],
    [usage.net_loss, limits?.loss_limit],
  ];
  let highestRatio = 0;
  for (const [used, cap] of pairs) {
    const u = Number(used);
    const c = Number(cap);
    if (Number.isFinite(u) && Number.isFinite(c) && c > 0) {
      highestRatio = Math.max(highestRatio, u / c);
    }
  }
  if (highestRatio >= 1) return 'high';
  if (highestRatio >= 0.8) return 'moderate';
  return 'low';
}

function LimitCard({ icon: Icon, label, value, onChange, max, step, unit = '$', suffix = '', noLimitLabel = 'No Limit Set' }) {
  const effectiveStep = step || Math.max(1, Math.round(max / 20));
  const formattedValue = value
    ? `${unit}${Number(value).toLocaleString()}${suffix}`
    : noLimitLabel;
  const formattedMax = `${unit}${Number(max).toLocaleString()}${suffix}`;

  return (
    <div className="cmd-panel p-4">
      <div className="flex items-center gap-3 mb-3">
        <div className="cmd-icon-box cmd-icon-box-square w-10 h-10">
          <Icon className="w-5 h-5 text-[#22D3EE]" />
        </div>
        <div>
          <p className="font-medium text-white">{label}</p>
          <p className="text-sm text-[#9FB3C8]">{formattedValue}</p>
        </div>
      </div>
      <input
        type="range"
        min="0"
        max={max}
        step={effectiveStep}
        value={value || 0}
        onChange={(e) => {
          const parsed = parseInt(e.target.value, 10);
          onChange(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
        }}
        className="w-full h-2 bg-[#1A2E4A] rounded-lg appearance-none cursor-pointer accent-[#86DAFF]"
      />
      <div className="flex justify-between text-xs text-[#9FB3C8] mt-1">
        <span>No Limit</span>
        <span>{formattedMax}</span>
      </div>
    </div>
  );
}

function ExclusionOption({ duration, label, description, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(duration)}
      className={`w-full text-left transition-all ${
        selected
          ? 'cmd-panel border-[#EF4444] shadow-[0_0_15px_rgba(239,68,68,0.3)]'
          : 'cmd-panel hover:border-[#EF4444]'
      }`}
    >
      <div className="flex items-center justify-between p-4">
        <div>
          <p className="font-medium text-white">{label}</p>
          <p className="text-sm text-[#9FB3C8]">{description}</p>
        </div>
        {selected && <Check className="w-5 h-5 text-[#EF4444]" />}
      </div>
    </button>
  );
}

export default function ResponsibleGamingPage() {
  const router = useRouter();
  const { t } = usePlayerLocale();

  const [saving, setSaving] = useState(false);
  const [limits, setLimits] = useState(() => normalizeLimitsFromApi({}));
  // Holds the selected exclusion duration: 1 | 7 | 30 | 90 | 'permanent' | null.
  const [exclusion, setExclusion] = useState(null);
  const [activeExclusions, setActiveExclusions] = useState([]);
  const [riskStatus, setRiskStatus] = useState('low');
  const [showExclusionConfirm, setShowExclusionConfirm] = useState(false);
  const [saveMessage, setSaveMessage] = useState(null);
  const [exclusionError, setExclusionError] = useState(null);

  const { checking: authChecking } = useRequireAuth('/hub/commander/responsible-gaming');
  useTrainingBus('responsible-gaming');

  const resolveBearerToken = useCallback(async () => {
    const fresh = await getFreshAccessToken().catch(() => null);
    return fresh || getAccessToken() || null;
  }, []);

  const showFeedback = useCallback((type, text) => {
    setSaveMessage({ type, text });
    setTimeout(() => {
      setSaveMessage((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  const reloadExclusions = useCallback(async (existingToken) => {
    const token = existingToken || (await resolveBearerToken());
    if (!token) return null;
    const res = await fetch('/api/commander/responsible-gaming/exclusion', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const body = await res.json().catch(() => null);
    if (res.ok && body) {
      const normalized = normalizeActiveExclusions(body);
      setActiveExclusions(normalized);
      return normalized;
    }
    return null;
  }, [resolveBearerToken]);

  const { data: swrData, isLoading: loading, mutate: refreshSettings } = useSWR(
    authChecking ? null : 'commander:responsible-gaming:state',
    async () => {
      const token = await resolveBearerToken();
      if (!token) return null;
      const headers = { Authorization: `Bearer ${token}` };
      const [limRes, exRes] = await Promise.all([
        fetch('/api/commander/responsible-gaming/limits', { headers, cache: 'no-store' }).catch(() => null),
        fetch('/api/commander/responsible-gaming/exclusion', { headers, cache: 'no-store' }).catch(() => null),
      ]);

      const limData = limRes ? await limRes.json().catch(() => null) : null;
      const exData = exRes ? await exRes.json().catch(() => null) : null;

      return {
        limOk: Boolean(limRes?.ok),
        limData,
        exOk: Boolean(exRes?.ok),
        exData,
      };
    }
  );

  useEffect(() => {
    if (!swrData) return;
    const rawLimits = swrData.limData?.data?.limits || swrData.limData?.limits;
    const nextLimits = swrData.limOk && rawLimits
      ? normalizeLimitsFromApi(rawLimits)
      : limits;
    if (swrData.limOk && rawLimits) {
      setLimits(nextLimits);
    }
    const nextExclusions = swrData.exOk && swrData.exData
      ? normalizeActiveExclusions(swrData.exData)
      : [];
    if (swrData.exOk && swrData.exData) {
      setActiveExclusions(nextExclusions);
    }
    setRiskStatus(computePlayerRiskStatus(nextExclusions[0] || null, nextLimits, swrData.limData?.data));
  }, [swrData]);

  async function handleSaveLimits() {
    setSaving(true);
    setSaveMessage(null);
    try {
      const token = await resolveBearerToken();
      if (!token) {
        showFeedback('error', 'Sign In Required To Save Limits');
        return;
      }
      const payload = buildLimitsSavePayload(limits);
      const res = await fetch('/api/commander/responsible-gaming/limits', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        const refusalText = extractApiErrorMessage(data, `Failed To Save Limits (${res.status})`);
        showFeedback('error', refusalText);
        return;
      }

      const savedLimits = data.data?.limits || data.limits;
      if (savedLimits) {
        setLimits(normalizeLimitsFromApi(savedLimits));
      }
      busEmit.dataMutated('responsible-gaming');
      showFeedback('success', 'Limits Saved Successfully');
      refreshSettings();
    } catch (err) {
      console.warn('Save failed:', err);
      showFeedback('error', 'Could Not Reach Server To Save Limits. Please Try Again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSelfExclude() {
    if (!exclusion) return;

    const normalizedReq = normalizeSelfExclusionRequest({
      exclusion_type: exclusion === 'permanent' ? 'permanent' : 'temporary',
      duration_days: exclusion === 'permanent' ? null : exclusion,
    });
    if (!normalizedReq.ok) {
      const validationMsg = normalizedReq.error || 'Invalid Self-Exclusion Selection';
      setExclusionError(validationMsg);
      showFeedback('error', validationMsg);
      return;
    }

    setSaving(true);
    setExclusionError(null);
    setSaveMessage(null);
    try {
      const token = await resolveBearerToken();
      if (!token) {
        const authMsg = 'Sign In Required To Submit Self-Exclusion';
        setExclusionError(authMsg);
        showFeedback('error', authMsg);
        return;
      }

      const isPermanent = normalizedReq.exclusion_type === 'permanent';
      const res = await fetch('/api/commander/responsible-gaming/exclusion', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          exclusion_type: isPermanent ? 'permanent' : 'self',
          duration_days: normalizedReq.duration_days,
          scope: 'network',
        }),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        const errMsg = extractApiErrorMessage(
          json,
          `Self-Exclusion Could Not Be Activated (${res.status}). Please Try Again.`
        );
        setExclusionError(errMsg);
        showFeedback('error', errMsg);
        return;
      }

      busEmit.dataMutated('responsible-gaming');
      setShowExclusionConfirm(false);
      setExclusion(null);

      // Update immediately from response if returned, then reload authoritative
      // state from GET /api/commander/responsible-gaming/exclusion with Bearer token.
      const created = normalizeActiveExclusions(json);
      if (created.length > 0) {
        setActiveExclusions(created);
      } else {
        setActiveExclusions([
          {
            id: json?.data?.exclusion?.id || 'pending-reload',
            exclusion_type: isPermanent ? 'permanent' : 'self',
            scope: 'network',
            venue_id: null,
            venue_name: null,
            duration_days: normalizedReq.duration_days,
            expires_at: normalizedReq.expires_at,
            is_permanent: isPermanent,
            expiry_label: isPermanent
              ? 'Permanent'
              : new Date(normalizedReq.expires_at || Date.now()).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                }),
            can_self_lift: false,
          },
        ]);
      }

      setRiskStatus('high');
      await reloadExclusions(token).catch(() => null);
      refreshSettings();
      showFeedback('success', 'Self-Exclusion Activated');
    } catch (err) {
      console.warn('Exclusion failed:', err);
      const netMsg = 'Could Not Reach Server To Activate Self-Exclusion. Please Try Again.';
      setExclusionError(netMsg);
      showFeedback('error', netMsg);
    } finally {
      setSaving(false);
    }
  }

  const primaryExclusion = activeExclusions[0] || null;
  const effectiveTimeHours = limits.time_limit_hours ?? limits.session_duration_limit ?? null;
  const effectiveEnabled = limits.enabled ?? limits.alerts_enabled ?? true;

  // Rendered in both loading and loaded branches so crawlers always receive full metadata
  const head = (
    <SEOHead
      title="Responsible Gaming"
      description="Responsible Gaming Tools On Club Commander: Session Limits, Cooling Off Periods, Self Exclusion And Support Resources For Live Poker Players."
      canonical="/hub/commander/responsible-gaming"
      jsonLd={commanderBreadcrumbs('Responsible Gaming', '/hub/commander/responsible-gaming')}
    />
  );

  if (loading) {
    return (
      <>
        {head}
        <div className="cmd-page">
          <div className="flex items-center justify-center py-10">
            <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE]" />
          </div>
          <ResponsibleGamingInfo as="h1" t={t} />
        </div>
      </>
    );
  }

  return (
    <CommanderPageShell>
    <>
      {head}

      <div className="cmd-page">
        {/* Save / Error Feedback Banner */}
        {saveMessage && (
          <div
            role={saveMessage.type === 'error' ? 'alert' : 'status'}
            className={`fixed top-0 left-0 right-0 z-50 py-3 px-4 text-center text-white font-medium border-b ${
              saveMessage.type === 'success'
                ? 'bg-[#0A1929] border-[#10B981] shadow-[0_0_15px_rgba(16,185,129,0.3)]'
                : 'bg-[#0A1929] border-[#EF4444] shadow-[0_0_15px_rgba(239,68,68,0.3)]'
            }`}
          >
            {saveMessage.text}
          </div>
        )}

        {/* Header */}
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link" onClick={() => router.back()}>
            <ChevronLeft className="w-5 h-5 text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-full sticky top-0 z-40">
          <div className="max-w-lg mx-auto px-4 py-4">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-xl font-bold text-white flex items-center gap-2">
                  <Shield className="w-6 h-6 text-[#22D3EE]" />
                  {t('rg_title')}
                </h1>
              </div>
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>
          {/* Active Self-Exclusion Status */}
          {activeExclusions.length > 0 && (
            <div className="space-y-3" data-testid="active-exclusions-panel">
              {activeExclusions.map((ex, idx) => (
                <div
                  key={ex.id || idx}
                  className="cmd-panel border-[#EF4444] shadow-[0_0_15px_rgba(239,68,68,0.3)] p-4"
                >
                  <div className="flex items-start gap-3">
                    <Lock className="w-6 h-6 text-[#EF4444] flex-shrink-0" />
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[#EF4444]">
                          {ex.scope === 'venue' && ex.venue_name
                            ? `Venue Exclusion Active (${ex.venue_name})`
                            : 'Network Self-Exclusion Active'}
                        </p>
                        <span className="text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-[#EF4444]/15 text-[#FCA5A5]">
                          {ex.is_permanent ? 'Permanent' : ex.expiry_label}
                        </span>
                      </div>
                      <p className="text-sm text-[#9FB3C8] mt-1">
                        {ex.is_permanent
                          ? 'Duration: Permanent - You Have Permanently Excluded Yourself From Poker Activities.'
                          : `Expires On ${ex.expiry_label}`}
                      </p>
                      <p className="text-xs text-[#9FB3C8] mt-2">
                        {ex.is_permanent
                          ? 'Permanent Self-Exclusions Cannot Be Lifted Online. Contact Support For Assistance.'
                          : 'Active Self-Exclusions Cannot Be Lifted Before Their Expiration Date.'}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Inline Error / Cooling-Off Refusal Notice */}
          {saveMessage?.type === 'error' && (
            <div
              role="alert"
              className="cmd-panel border-[#EF4444] bg-[#EF4444]/10 p-4 flex items-start gap-3"
            >
              <AlertTriangle className="w-5 h-5 text-[#EF4444] flex-shrink-0 mt-0.5" />
              <p className="text-sm text-[#FCA5A5] font-medium">{saveMessage.text}</p>
            </div>
          )}

          {/* Risk Status Alert */}
          {riskStatus && riskStatus !== 'low' && (
            <div className={`cmd-panel p-4 ${
              riskStatus === 'high' ? 'border-[#EF4444]' : 'border-[#22D3EE]'
            }`}>
              <div className="flex items-start gap-3">
                <AlertTriangle className={`w-5 h-5 flex-shrink-0 ${
                  riskStatus === 'high' ? 'text-[#EF4444]' : 'text-[#22D3EE]'
                }`} />
                <div>
                  <p className={`font-medium ${
                    riskStatus === 'high' ? 'text-[#EF4444]' : 'text-[#22D3EE]'
                  }`}>
                    {riskStatus === 'high' ? 'High Risk Detected' : 'Moderate Risk Detected'}
                  </p>
                  <p className="text-sm text-[#9FB3C8] mt-1">
                    {riskStatus === 'high'
                      ? 'Your Recent Activity Or Exclusion Status Suggests Elevated Risk. Review Your Limits Or Support Options Below.'
                      : 'Your Spending Patterns Are Approaching Your Configured Limits. Review Your Limits Below.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Spending Limits */}
          <section>
            <h2 className="font-semibold text-white mb-3">{t('rg_spending_limits')}</h2>
            <div className="space-y-3">
              <LimitCard
                icon={Calendar}
                label={t('rg_daily_buyin_limit')}
                noLimitLabel={t('rg_no_limit_set')}
                value={limits.daily_limit}
                onChange={(v) => setLimits((prev) => ({ ...prev, daily_limit: v }))}
                max={5000}
              />
              <LimitCard
                icon={Calendar}
                label={t('rg_weekly_buyin_limit')}
                noLimitLabel={t('rg_no_limit_set')}
                value={limits.weekly_limit}
                onChange={(v) => setLimits((prev) => ({ ...prev, weekly_limit: v }))}
                max={20000}
              />
              <LimitCard
                icon={Calendar}
                label={t('rg_monthly_buyin_limit')}
                noLimitLabel={t('rg_no_limit_set')}
                value={limits.monthly_limit}
                onChange={(v) => setLimits((prev) => ({ ...prev, monthly_limit: v }))}
                max={50000}
              />
            </div>
          </section>

          {/* Session Limits */}
          <section>
            <h2 className="font-semibold text-white mb-3">{t('rg_session_limits')}</h2>
            <div className="space-y-3">
              <LimitCard
                icon={Clock}
                label={t('rg_session_time_limit')}
                noLimitLabel={t('rg_no_limit_set')}
                value={effectiveTimeHours}
                onChange={(v) =>
                  setLimits((prev) => ({
                    ...prev,
                    time_limit_hours: v,
                    session_duration_limit: v,
                  }))
                }
                max={24}
                step={1}
                unit=""
                suffix=" Hours"
              />
              {effectiveTimeHours && (
                <p className="text-sm text-[#9FB3C8] px-1">
                  Session Play Is Capped At {effectiveTimeHours} {effectiveTimeHours === 1 ? 'Hour' : 'Hours'} Per Day
                </p>
              )}
              <LimitCard
                icon={DollarSign}
                label={t('rg_loss_limit')}
                noLimitLabel={t('rg_no_limit_set')}
                value={limits.loss_limit}
                onChange={(v) => setLimits((prev) => ({ ...prev, loss_limit: v }))}
                max={10000}
              />
            </div>
          </section>

          {/* Limits & Alerts Toggle */}
          <div className="cmd-panel p-4">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="flex items-center gap-3">
                <Bell className="w-5 h-5 text-[#9FB3C8]" />
                <div>
                  <p className="font-medium text-white">{t('rg_enable_alerts')}</p>
                  <p className="text-sm text-[#9FB3C8]">Enforce Active Limits And Notify When Approaching Thresholds (24-Hour Cooling-Off Applies To Relaxations)</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(effectiveEnabled)}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setLimits((prev) => ({
                    ...prev,
                    enabled: checked,
                    alerts_enabled: checked,
                  }));
                }}
                className="w-5 h-5 rounded border-[#1A2E4A] accent-[#22D3EE]"
              />
            </label>
          </div>

          {/* Save Limits Button */}
          <button
            type="button"
            onClick={handleSaveLimits}
            disabled={saving}
            className="cmd-btn cmd-btn-primary w-full flex items-center justify-center gap-2"
          >
            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : t('rg_save_limits')}
          </button>

          {/* Self-Exclusion Section */}
          {!primaryExclusion && (
            <section>
              <h2 className="font-semibold text-white mb-3 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#EF4444]" />
                {t('rg_self_exclusion')}
              </h2>
              <p className="text-sm text-[#9FB3C8] mb-4">
                If You Need A Break From Poker, You Can Temporarily Or Permanently Exclude Yourself From All Club Commander Venues.
              </p>
              <div className="space-y-2">
                <ExclusionOption
                  duration={1}
                  label="24-Hour Cool-Off"
                  description="Take A Day To Reset"
                  selected={exclusion === 1}
                  onSelect={(val) => { setExclusionError(null); setExclusion(val); }}
                />
                <ExclusionOption
                  duration={7}
                  label="7-Day Break"
                  description="Week-Long Exclusion"
                  selected={exclusion === 7}
                  onSelect={(val) => { setExclusionError(null); setExclusion(val); }}
                />
                <ExclusionOption
                  duration={30}
                  label="30-Day Exclusion"
                  description="Month-Long Break From Poker"
                  selected={exclusion === 30}
                  onSelect={(val) => { setExclusionError(null); setExclusion(val); }}
                />
                <ExclusionOption
                  duration={90}
                  label="90-Day Exclusion"
                  description="Extended Break Period"
                  selected={exclusion === 90}
                  onSelect={(val) => { setExclusionError(null); setExclusion(val); }}
                />
                <ExclusionOption
                  duration="permanent"
                  label="Permanent Self-Exclusion"
                  description="Cannot Be Reversed"
                  selected={exclusion === 'permanent'}
                  onSelect={(val) => { setExclusionError(null); setExclusion(val); }}
                />
              </div>

              {exclusion && (
                <button
                  type="button"
                  onClick={() => {
                    setExclusionError(null);
                    setShowExclusionConfirm(true);
                  }}
                  className="cmd-btn cmd-btn-danger w-full mt-4"
                >
                  {t('rg_confirm_exclusion')}
                </button>
              )}
            </section>
          )}

          {/* Resources */}
          <section className="cmd-panel p-4">
            <h3 className="font-semibold text-white mb-2">{t('rg_need_help')}</h3>
            <p className="text-sm text-[#9FB3C8] mb-3">
              If You Or Someone You Know Has A Gambling Problem, Help Is Available.
            </p>
            <div className="space-y-2 text-sm">
              <p className="text-[#22D3EE] font-medium">{HELPLINE.name}</p>
              <p className="text-white">
                {HELPLINE.phone} ({HELPLINE.phoneDigits}), 24/7
              </p>
              <p className="text-[#9FB3C8]">
                Also Reachable On {HELPLINE.alternate}, Or By Chat At {HELPLINE.chatLabel}
              </p>
            </div>
          </section>
        </main>

        <ResponsibleGamingInfo t={t} />

        {/* Exclusion Confirmation Modal */}
        {showExclusionConfirm && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-labelledby="rg-exclusion-confirm-title">
            <div className="w-full max-w-md cmd-panel cmd-corner-lights p-6 relative">
              <span className="cmd-light cmd-light-tl" />
              <span className="cmd-light cmd-light-tr" />
              <span className="cmd-light cmd-light-bl" />
              <span className="cmd-light cmd-light-br" />
              <div className="cmd-rivets">
                <div className="cmd-rivet cmd-rivet-tl" />
                <div className="cmd-rivet cmd-rivet-tr" />
                <div className="cmd-rivet cmd-rivet-bl" />
                <div className="cmd-rivet cmd-rivet-br" />
              </div>

              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 bg-[#EF4444]/10 rounded-full flex items-center justify-center">
                  <AlertTriangle className="w-6 h-6 text-[#EF4444]" />
                </div>
                <div>
                  <h2 id="rg-exclusion-confirm-title" className="text-xl font-bold text-white">Confirm Self-Exclusion</h2>
                  <p className="text-sm text-[#9FB3C8]">This Action Cannot Be Undone Early</p>
                </div>
              </div>

              <div className="bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg p-4 mb-4">
                <p className="text-[#EF4444] text-sm">
                  {exclusion === 'permanent'
                    ? 'You Are About To Permanently Exclude Yourself From All Poker Activities. This Cannot Be Reversed.'
                    : `You Are About To Exclude Yourself For ${exclusion} Day${exclusion > 1 ? 's' : ''}. This Cannot Be Reversed Early.`
                  }
                </p>
              </div>

              {exclusionError && (
                <div role="alert" className="bg-[#EF4444]/20 border border-[#EF4444] rounded-lg p-3 mb-4">
                  <p className="text-sm text-[#FCA5A5] font-medium">{exclusionError}</p>
                </div>
              )}

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setExclusionError(null);
                    setShowExclusionConfirm(false);
                  }}
                  className="flex-1 h-12 border border-[#1A2E4A] text-[#9FB3C8] font-semibold rounded-lg hover:bg-[#1A2E4A] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSelfExclude}
                  disabled={saving}
                  className="cmd-btn cmd-btn-danger flex-1 flex items-center justify-center gap-2"
                >
                  {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : 'I Understand, Proceed'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
    </CommanderPageShell>
  );
}

ResponsibleGamingPage.getLayout = commanderPageLayout;
