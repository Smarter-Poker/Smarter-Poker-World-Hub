/**
 * Player Profile Edit Page
 * Edit display name, avatar, contact info
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect, useRef } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { ArrowLeft, Save, User } from 'lucide-react';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
    : getAccessToken();

export default function ProfileEditPage() {
  const router = useRouter();
  const { t } = usePlayerLocale();
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [formData, setFormData] = useState({
    display_name: '', email: '', phone: '', bio: '', avatar_url: ''
  });

  const { checking: authChecking } = useRequireAuth('/hub/commander/profile/edit');
  useTrainingBus('profile-edit-commander');

  const { data: swrData, isLoading: loading } = useSWR(authChecking ? null : 'commander:profile:edit', async () => {
    const token = await resolveToken();
    if (!token) return null;
    return fetch('/api/commander/profile', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json());
  });

  useEffect(() => {
    if (swrData?.success && swrData.data?.profile) {
      const p = swrData.data.profile;
      setFormData({ display_name: p.display_name || '', email: p.email || '', phone: p.phone || '', bio: p.bio || '', avatar_url: p.avatar_url || '' });
    }
  }, [swrData]);

  async function handleSave() {
    if (submittingRef.current) return;
    if (!formData.display_name.trim()) {
      setError('Display Name Is Required');
      return;
    }
    submittingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const token = await resolveToken();
      const res = await fetch('/api/commander/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(formData)
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        busEmit.dataMutated('profile');
        setSuccess(true);
        setTimeout(() => router.push('/hub/commander/profile'), 1000);
      } else {
        setError(data.error || 'Failed To Save');
      }
    } catch (err) {
      setError('Failed To Save Profile');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  if (loading) return <div style={{ padding: 40 }}><SkeletonLoader variant="rows" rows={5} /></div>;

  return (
    <CommanderPageShell>
    <>
      <SEOHead
                title="Edit Profile"
                description="Smarter.Poker - The Future Of The Game."
                noindex={true}
            />
      <div className="cmd-page" style={{ fontFamily: 'Inter, sans-serif' }}>
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link" onClick={() => router.back()}>
            <ArrowLeft size={20} className="text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-bar">
          <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-4">
            <h1 className="text-lg font-bold text-white">{t('profile_edit_title')}</h1>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>
          {/* Avatar */}
          <div className="flex justify-center">
            <div className="w-24 h-24 rounded-full bg-[#132240] border-2 border-[#445E77] flex items-center justify-center overflow-hidden">
              {formData.avatar_url ? (
                <img src={formData.avatar_url} alt="Profile Avatar" className="w-24 h-24 rounded-full object-cover" loading="lazy" />
              ) : (
                <User size={40} className="text-[#9FB3C8]" />
              )}
            </div>
          </div>

          {/* Form */}
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-[#A9BDD1] mb-1.5">
                Display Name <span className="text-[#EF4444]">*</span>
              </label>
              <input
                type="text"
                value={formData.display_name}
                onChange={(e) => setFormData(prev => ({ ...prev, display_name: e.target.value }))}
                className="w-full cmd-input"
                placeholder="Your Display Name"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#A9BDD1] mb-1.5">Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                className="w-full cmd-input"
                placeholder="email@example.com"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#A9BDD1] mb-1.5">Phone</label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                className="w-full cmd-input"
                placeholder="(555) 123-4567"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#A9BDD1] mb-1.5">Bio</label>
              <textarea
                value={formData.bio}
                onChange={(e) => setFormData(prev => ({ ...prev, bio: e.target.value }))}
                className="w-full cmd-input min-h-[80px] resize-none"
                placeholder="Tell Us About Yourself..."
                maxLength={250}
              />
              <p className="text-xs text-[#8FA6BE] mt-1 text-right">{formData.bio.length}/250</p>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-[#EF4444] text-sm">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-lg bg-[#10B981]/10 border border-[#10B981]/30 text-[#10B981] text-sm">
              Profile Saved. Redirecting...
            </div>
          )}

          <button
            onClick={handleSave}
            disabled={saving || !formData.display_name.trim()}
            className="cmd-btn cmd-btn-primary w-full h-12 justify-center font-medium disabled:opacity-50 flex items-center gap-2"
          >
            <Save size={18} />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

ProfileEditPage.getLayout = commanderPageLayout;
