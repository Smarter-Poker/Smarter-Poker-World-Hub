/**
 * Responsible Gaming Page
 * Self-exclusion and spending limits
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 * Per DATABASE_SCHEMA.sql: commander_self_exclusions, commander_spending_limits
 */
import { useState, useEffect } from 'react';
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
import { useRequireAuth, getAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import ResponsibleGamingInfo, { HELPLINE } from '../../../../src/components/commander/ResponsibleGamingInfo';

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
            {value ? `${unit}${value.toLocaleString()}` : 'No Limit Set'}
          </p>
        </div>
      </div>
      <input
        type="range"
        min="0"
        max={max}
        step={max / 20}
        value={value || 0}
        onChange={(e) => onChange(parseInt(e.target.value) || null)}
        className="w-full h-2 bg-[#1A2E4A] rounded-lg appearance-none cursor-pointer accent-[#86DAFF]"
      />
      <div className="flex justify-between text-xs text-[#9FB3C8] mt-1">
        <span>No Limit</span>
        <span>{unit}{max.toLocaleString()}</span>
      </div>
    </div>
  );
}

function ExclusionOption({ duration, label, description, selected, onSelect }) {
  return (
    <button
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
    daily_limit: null, weekly_limit: null, monthly_limit: null,
    session_duration_limit: null, loss_limit: null, alerts_enabled: true
  });
  // 2026-07-25 audit fix: exclusion/setExclusion were used throughout the render
  // and handleSelfExclude but never declared (ReferenceError on mount).
  // Holds the selected exclusion duration: 1 | 7 | 30 | 90 | 'permanent' | null.
  const [exclusion, setExclusion] = useState(null);
  const [activeExclusion, setActiveExclusion] = useState(null);
  const [showExclusionConfirm, setShowExclusionConfirm] = useState(false);
  const [saveMessage, setSaveMessage] = useState(null);
  const [riskStatus, setRiskStatus] = useState(null);

  const { checking: authChecking } = useRequireAuth('/hub/commander/responsible-gaming');
  useTrainingBus('responsible-gaming');

  const { data: swrData, isLoading: loading, mutate: refreshSettings } = useSWR(
    authChecking ? null : '/api/commander/responsible-gaming/limits',
    async (url) => {
      const token = getAccessToken();
      if (!token) return null;
      const h = { Authorization: `Bearer ${token}` };
      const [limRes, exRes] = await Promise.all([
        fetch(url, { headers: h }).catch(() => ({ ok: false })),
        fetch('/api/commander/responsible-gaming/exclusion', { headers: h }).catch(() => ({ ok: false }))
      ]);
      if (!limRes.ok) throw new Error(`Request failed (${limRes.status})`);
      const [limData, exData] = await Promise.all([limRes.json(), exRes.json()]);
      // Background risk check
      if (limData.data?.player_id) {
        fetch(`/api/commander/responsible-gaming/check/${limData.data.player_id}`, { headers: h })
          .then(r => r.json()).then(cd => { if (cd.success) setRiskStatus(cd.data?.risk_level || null); })
          .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
      }
      return { limData, exData };
    }
  );

  useEffect(() => {
    if (swrData?.limData?.success && swrData.limData.data?.limits) {
      setLimits(swrData.limData.data.limits);
    }
    if (swrData?.exData?.success && swrData.exData.data?.exclusion) {
      setActiveExclusion(swrData.exData.data.exclusion);
    }
  }, [swrData]);

  async function handleSaveLimits(signal) {
    setSaving(true);
    try {
      const token = getAccessToken();
      const res = await fetch('/api/commander/responsible-gaming/limits', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(limits)
      });

      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        busEmit.dataMutated('responsible-gaming');
        setSaveMessage({ type: 'success', text: 'Limits Saved Successfully' });
      } else {
        setSaveMessage({ type: 'error', text: 'Failed To Save Limits' });
      }
    } catch (err) {
      console.warn('Save failed:', err);
      setSaveMessage({ type: 'error', text: 'Failed To Save Limits' });
    } finally {
      setSaving(false);
      setTimeout(() => setSaveMessage(null), 4000);
    }
  }

  async function handleSelfExclude(signal) {
    if (!exclusion) return;

    setSaving(true);
    try {
      const token = getAccessToken();
      const res = await fetch('/api/commander/responsible-gaming/exclusion', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          exclusion_type: exclusion === 'permanent' ? 'permanent' : 'temporary',
          duration_days: exclusion === 'permanent' ? null : exclusion,
          scope: 'network'
        })
      });

      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        busEmit.dataMutated('responsible-gaming');
        setShowExclusionConfirm(false);
        setActiveExclusion({
          type: exclusion === 'permanent' ? 'permanent' : 'temporary',
          duration_days: exclusion,
          expires_at: exclusion !== 'permanent'
            ? new Date(Date.now() + exclusion * 24 * 60 * 60 * 1000).toISOString()
            : null
        });
      }
    } catch (err) {
      console.warn('Exclusion failed:', err);
    } finally {
      setSaving(false);
    }
  }

  // The head is rendered in BOTH branches (2026-09-17): this page is public
  // and indexed, and a crawler that reads the server HTML met the loading
  // spinner with the app's default head - no title, description, canonical or
  // schema of its own - because SEOHead sat below this early return.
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
          {/* The informational half needs no account, so it renders here too.
              A signed-out visitor used to meet a spinner and nothing else, and
              a crawler measured 0 words on a page the sitemap promotes and
              /about links under Policies (AEO phase 3, 2026-09-17). */}
          <ResponsibleGamingInfo as="h1" />
        </div>
      </>
    );
  }

  return (
    <CommanderPageShell>
    <>
      {head}

      <div className="cmd-page">
        {/* Save Message */}
        {saveMessage && (
          <div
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
          <button type="button" className="cmd-back-link"
            onClick={() => router.back()}
            >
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
                    {activeExclusion.type === 'permanent'
                      ? 'You Have Permanently Self-Excluded From All Poker Activities.'
                      : `Your exclusion expires on ${new Date(activeExclusion.expires_at).toLocaleDateString()}`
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
                      ? 'Your recent activity suggests you may be at risk. Consider setting lower limits or taking a break.'
                      : 'Your Spending Patterns Have Increased Recently. Review Your Limits Below.'}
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
                checked={limits.alerts_enabled}
                onChange={(e) => setLimits(prev => ({ ...prev, alerts_enabled: e.target.checked }))}
                className="w-5 h-5 rounded border-[#1A2E4A] accent-[#22D3EE]"
              />
            </label>
          </div>

          {/* Save Limits Button */}
          <button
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
                  description="Week-long Exclusion"
                  selected={exclusion === 7}
                  onSelect={setExclusion}
                />
                <ExclusionOption
                  duration={30}
                  label="30-Day Exclusion"
                  description="Month-long Break From Poker"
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
                  onClick={() => setShowExclusionConfirm(true)}
                  className="cmd-btn cmd-btn-danger w-full mt-4"
                >
                  Confirm Self-Exclusion
                </button>
              )}
            </section>
          )}

          {/* Resources. The number comes from the shared constant, which
              carries the source it was checked against: NCPG moved the
              National Problem Gambling Helpline to 1-800-MY-RESET on
              29 January 2026 and this page still printed the old one. */}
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
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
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
                  <h2 className="text-xl font-bold text-white">Confirm Self-Exclusion</h2>
                  <p className="text-sm text-[#9FB3C8]">This Action Cannot Be Undone Early</p>
                </div>
              </div>

              <div className="bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg p-4 mb-6">
                <p className="text-[#EF4444] text-sm">
                  {exclusion === 'permanent'
                    ? 'You are about to permanently exclude yourself from all poker activities. This cannot be reversed.'
                    : `You are about to exclude yourself for ${exclusion} day${exclusion > 1 ? 's' : ''}. This cannot be reversed early.`
                  }
                </p>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setShowExclusionConfirm(false)}
                  className="flex-1 h-12 border border-[#1A2E4A] text-[#9FB3C8] font-semibold rounded-lg hover:bg-[#1A2E4A] transition-colors"
                >
                  Cancel
                </button>
                <button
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
