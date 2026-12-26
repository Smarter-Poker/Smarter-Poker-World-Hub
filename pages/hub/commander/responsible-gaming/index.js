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
import ResponsibleGamingInfo, { HELPLINE } from '../../../../src/components/commander/ResponsibleGamingInfo';
import { normalizeSelfExclusionRequest } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';

function normalizeLimitsPayload(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    daily_limit: src.daily_limit != null ? Number(src.daily_limit) || null : null,
    weekly_limit: src.weekly_limit != null ? Number(src.weekly_limit) || null : null,
    monthly_limit: src.monthly_limit != null ? Number(src.monthly_limit) || null : null,
    session_duration_limit: src.session_duration_limit != null ? Number(src.session_duration_limit) || null : null,
    loss_limit: src.loss_limit != null ? Number(src.loss_limit) || null : null,
    alerts_enabled: src.alerts_enabled !== undefined && src.alerts_enabled !== null ? Boolean(src.alerts_enabled) : true,
  };
}

function extractActiveExclusion(exData) {
  const raw = exData?.data?.exclusion
    || (Array.isArray(exData?.data?.exclusions) ? exData.data.exclusions[0] : null)
    || exData?.exclusion
    || null;
  if (!raw || typeof raw !== 'object') return null;
  const exclusionType = String(raw.exclusion_type || raw.type || '').toLowerCase() || (raw.expires_at ? 'temporary' : 'permanent');
  if (raw.expires_at && exclusionType !== 'permanent') {
    const expMs = Date.parse(raw.expires_at);
    if (Number.isFinite(expMs) && expMs <= Date.now()) return null;
  }
  return {
    ...raw,
    type: exclusionType,
    exclusion_type: exclusionType,
    duration_days: exclusionType === 'permanent' ? null : (raw.duration_days ?? null),
    expires_at: exclusionType === 'permanent' ? null : (raw.expires_at ?? null),
  };
}

/**
 * Derive risk status directly from the player's own exclusion & limits payload
 * without calling the staff-only /api/commander/responsible-gaming/check/[playerId] endpoint.
 */
function computePlayerRiskStatus(activeExclusion, limits, rawData = {}) {
  if (typeof rawData?.risk_level === 'string' && ['low', 'moderate', 'high'].includes(rawData.risk_level)) {
    return rawData.risk_level;
  }
  if (activeExclusion) return 'high';
  const usage = rawData?.usage || {};
  const pairs = [
    [usage.daily_spent, limits?.daily_limit],
    [usage.weekly_spent, limits?.weekly_limit],
    [usage.monthly_spent, limits?.monthly_limit],
    [usage.session_minutes, limits?.session_duration_limit],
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

function LimitCard({ icon: Icon, label, value, onChange, max, unit = '$' }) {
  return (
    <div className="cmd-panel p-4">
      <div className="flex items-center gap-3 mb-3">
        <div className="cmd-icon-box cmd-icon-box-square w-10 h-10">
          <Icon className="w-5 h-5 text-[#22D3EE]" />
        </div>
        <div>
          <p className="font-medium text-white">{label}</p>
          <p className="text-sm text-[#9FB3C8]">
            {value ? `${unit}${value.toLocaleString()}${unit === '' ? ' Minutes' : ''}` : 'No Limit Set'}
          </p>
        </div>
      </div>
      <input
        type="range"
        min="0"
        max={max}
        step={max / 20}
        value={value || 0}
        onChange={(e) => onChange(parseInt(e.target.value, 10) || null)}
        className="w-full h-2 bg-[#1A2E4A] rounded-lg appearance-none cursor-pointer accent-[#86DAFF]"
      />
      <div className="flex justify-between text-xs text-[#9FB3C8] mt-1">
        <span>No Limit</span>
        <span>{unit}{max.toLocaleString()}{unit === '' ? ' Min' : ''}</span>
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

  const [saving, setSaving] = useState(false);
  const [limits, setLimits] = useState({
    daily_limit: null,
    weekly_limit: null,
    monthly_limit: null,
    session_duration_limit: null,
    loss_limit: null,
    alerts_enabled: true,
  });
  const [exclusion, setExclusion] = useState(null);
  const [activeExclusion, setActiveExclusion] = useState(null);
  const [showExclusionConfirm, setShowExclusionConfirm] = useState(false);
  const [saveMessage, setSaveMessage] = useState(null);
  const [riskStatus, setRiskStatus] = useState(null);

  const { checking: authChecking } = useRequireAuth('/hub/commander/responsible-gaming');
  useTrainingBus('responsible-gaming');

  const resolveToken = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fall back to cached token */
    }
    return getAccessToken();
  }, []);

  const showFeedback = useCallback((type, text) => {
    setSaveMessage({ type, text });
    setTimeout(() => setSaveMessage(null), 5000);
  }, []);

  const { data: swrData, isLoading: loading, mutate: refreshSettings } = useSWR(
    authChecking ? null : '/api/commander/responsible-gaming/limits',
    async (url) => {
      const token = await resolveToken();
      if (!token) return null;
      const headers = { Authorization: `Bearer ${token}` };
      const [limRes, exRes] = await Promise.all([
        fetch(url, { headers }).catch(() => ({ ok: false })),
        fetch('/api/commander/responsible-gaming/exclusion', { headers }).catch(() => ({ ok: false })),
      ]);
      if (!limRes.ok) throw new Error(`Request Failed (${limRes.status})`);
      const [limData, exData] = await Promise.all([
        limRes.json().catch(() => ({})),
        exRes.ok ? exRes.json().catch(() => ({})) : {},
      ]);
      return { limData, exData };
    }
  );

  useEffect(() => {
    if (!swrData) return;
    const nextLimits = swrData.limData?.success && swrData.limData.data?.limits
      ? normalizeLimitsPayload(swrData.limData.data.limits)
      : limits;
    if (swrData.limData?.success && swrData.limData.data?.limits) {
      setLimits(nextLimits);
    }
    const nextExclusion = extractActiveExclusion(swrData.exData);
    setActiveExclusion(nextExclusion);
    setRiskStatus(computePlayerRiskStatus(nextExclusion, nextLimits, swrData.limData?.data));
  }, [swrData]);

  async function handleSaveLimits() {
    setSaving(true);
    try {
      const token = await resolveToken();
      if (!token) {
        showFeedback('error', 'Sign In Required To Save Limits');
        return;
      }
      const payload = normalizeLimitsPayload(limits);
      const res = await fetch('/api/commander/responsible-gaming/limits', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || 'Failed To Save Limits';
        showFeedback('error', msg);
        return;
      }
      if (data.data?.limits) {
        setLimits(normalizeLimitsPayload(data.data.limits));
      }
      busEmit.dataMutated('responsible-gaming');
      showFeedback('success', 'Limits Saved Successfully');
      refreshSettings();
    } catch (err) {
      console.warn('Save failed:', err);
      showFeedback('error', 'Failed To Save Limits');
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
      showFeedback('error', normalizedReq.error || 'Invalid Self-Exclusion Selection');
      return;
    }

    setSaving(true);
    try {
      const token = await resolveToken();
      if (!token) {
        showFeedback('error', 'Sign In Required To Activate Self-Exclusion');
        return;
      }
      const res = await fetch('/api/commander/responsible-gaming/exclusion', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          exclusion_type: normalizedReq.exclusion_type,
          duration_days: normalizedReq.duration_days,
          scope: 'network',
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        const serverErr = data?.error?.message
          || (typeof data?.error === 'string' ? data.error : '')
          || `Self-Exclusion Failed (${res.status})`;
        showFeedback('error', serverErr);
        return;
      }

      busEmit.dataMutated('responsible-gaming');
      setShowExclusionConfirm(false);
      const savedExclusion = extractActiveExclusion(data) || {
        type: normalizedReq.exclusion_type,
        exclusion_type: normalizedReq.exclusion_type,
        duration_days: normalizedReq.duration_days,
        expires_at: normalizedReq.expires_at,
      };
      setActiveExclusion(savedExclusion);
      setRiskStatus('high');
      showFeedback('success', 'Self-Exclusion Activated');
      refreshSettings();
    } catch (err) {
      console.warn('Exclusion failed:', err);
      showFeedback('error', err?.message || 'Could Not Activate Self-Exclusion. Please Try Again.');
    } finally {
      setSaving(false);
    }
  }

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
          <ResponsibleGamingInfo as="h1" />
        </div>
      </>
    );
  }

  const isPermanentExclusion = (activeExclusion?.exclusion_type || activeExclusion?.type) === 'permanent' || !activeExclusion?.expires_at;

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
                  Responsible Gaming
                </h1>
              </div>
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          {/* Active Exclusion Warning */}
          {activeExclusion && (
            <div className="cmd-panel border-[#EF4444] shadow-[0_0_15px_rgba(239,68,68,0.3)] p-4">
              <div className="flex items-start gap-3">
                <Lock className="w-6 h-6 text-[#EF4444] flex-shrink-0" />
                <div>
                  <p className="font-semibold text-[#EF4444]">Self-Exclusion Active</p>
                  <p className="text-sm text-[#9FB3C8] mt-1">
                    {isPermanentExclusion
                      ? 'You Have Permanently Self-Excluded From All Poker Activities.'
                      : `Your Exclusion Expires On ${new Date(activeExclusion.expires_at).toLocaleDateString()}`
                    }
                  </p>
                  <p className="text-xs text-[#9FB3C8] mt-2">
                    This Cannot Be Reversed Early. Contact Support For Assistance.
                  </p>
                </div>
              </div>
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
            <h2 className="font-semibold text-white mb-3">Spending Limits</h2>
            <div className="space-y-3">
              <LimitCard
                icon={Calendar}
                label="Daily Buy-In Limit"
                value={limits.daily_limit}
                onChange={(v) => setLimits(prev => ({ ...prev, daily_limit: v }))}
                max={5000}
              />
              <LimitCard
                icon={Calendar}
                label="Weekly Buy-In Limit"
                value={limits.weekly_limit}
                onChange={(v) => setLimits(prev => ({ ...prev, weekly_limit: v }))}
                max={20000}
              />
              <LimitCard
                icon={Calendar}
                label="Monthly Buy-In Limit"
                value={limits.monthly_limit}
                onChange={(v) => setLimits(prev => ({ ...prev, monthly_limit: v }))}
                max={50000}
              />
            </div>
          </section>

          {/* Session Limits */}
          <section>
            <h2 className="font-semibold text-white mb-3">Session Limits</h2>
            <div className="space-y-3">
              <LimitCard
                icon={Clock}
                label="Session Duration Limit"
                value={limits.session_duration_limit}
                onChange={(v) => setLimits(prev => ({ ...prev, session_duration_limit: v }))}
                max={720}
                unit=""
              />
              {limits.session_duration_limit && (
                <p className="text-sm text-[#9FB3C8] px-1">
                  You Will Receive An Alert After {limits.session_duration_limit} Minutes Of Play
                </p>
              )}
              <LimitCard
                icon={DollarSign}
                label="Loss Limit"
                value={limits.loss_limit}
                onChange={(v) => setLimits(prev => ({ ...prev, loss_limit: v }))}
                max={10000}
              />
            </div>
          </section>

          {/* Alerts Toggle */}
          <div className="cmd-panel p-4">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="flex items-center gap-3">
                <Bell className="w-5 h-5 text-[#9FB3C8]" />
                <div>
                  <p className="font-medium text-white">Enable Alerts</p>
                  <p className="text-sm text-[#9FB3C8]">Get Notified When Approaching Limits</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(limits.alerts_enabled)}
                onChange={(e) => setLimits(prev => ({ ...prev, alerts_enabled: e.target.checked }))}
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
            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Save Limits'}
          </button>

          {/* Self-Exclusion Section */}
          {!activeExclusion && (
            <section>
              <h2 className="font-semibold text-white mb-3 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#EF4444]" />
                Self-Exclusion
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
                  onSelect={setExclusion}
                />
                <ExclusionOption
                  duration={7}
                  label="7-Day Break"
                  description="Week-Long Exclusion"
                  selected={exclusion === 7}
                  onSelect={setExclusion}
                />
                <ExclusionOption
                  duration={30}
                  label="30-Day Exclusion"
                  description="Month-Long Break From Poker"
                  selected={exclusion === 30}
                  onSelect={setExclusion}
                />
                <ExclusionOption
                  duration={90}
                  label="90-Day Exclusion"
                  description="Extended Break Period"
                  selected={exclusion === 90}
                  onSelect={setExclusion}
                />
                <ExclusionOption
                  duration="permanent"
                  label="Permanent Self-Exclusion"
                  description="Cannot Be Reversed"
                  selected={exclusion === 'permanent'}
                  onSelect={setExclusion}
                />
              </div>

              {exclusion && (
                <button
                  type="button"
                  onClick={() => setShowExclusionConfirm(true)}
                  className="cmd-btn cmd-btn-danger w-full mt-4"
                >
                  Confirm Self-Exclusion
                </button>
              )}
            </section>
          )}

          {/* Resources */}
          <section className="cmd-panel p-4">
            <h3 className="font-semibold text-white mb-2">Need Help?</h3>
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

        <ResponsibleGamingInfo />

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

              <div className="bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg p-4 mb-6">
                <p className="text-[#EF4444] text-sm">
                  {exclusion === 'permanent'
                    ? 'You Are About To Permanently Exclude Yourself From All Poker Activities. This Cannot Be Reversed.'
                    : `You Are About To Exclude Yourself For ${exclusion} Day${exclusion > 1 ? 's' : ''}. This Cannot Be Reversed Early.`
                  }
                </p>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowExclusionConfirm(false)}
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
