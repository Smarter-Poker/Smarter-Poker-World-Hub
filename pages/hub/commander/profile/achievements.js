/**
 * Player Achievements Page
 * View all achievements and progress
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { ArrowLeft, Award, Star, Lock } from 'lucide-react';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';

export default function AchievementsPage() {
  const router = useRouter();
  const [filter, setFilter] = useState('all');
  const { t } = usePlayerLocale();

  const { checking: authChecking } = useRequireAuth('/hub/commander/profile/achievements');
  useTrainingBus('achievements');

  const { data: swrData, isLoading: loading } = useSWR(authChecking ? null : 'commander:profile:achievements', async () => {
    const token =
      (typeof getFreshAccessToken === 'function'
        ? await getFreshAccessToken().catch(() => null)
        : null) || getAccessToken();
    if (!token) return null;
    // 2026-07-25 audit fix: achievements live at data.profile.achievements
    // (not data.achievements) and the API only returns earned ones - mark
    // them unlocked so the unlocked/locked filters and progress bar work.
    return fetch('/api/commander/profile', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => {
        const list = d.success ? (d.data?.profile?.achievements || d.data?.achievements || []) : [];
        return list.map(a => ({ ...a, unlocked: a.unlocked ?? true }));
      });
  });
  const achievements = Array.isArray(swrData) ? swrData : [];

  const unlocked = achievements.filter(a => a.unlocked);
  const locked = achievements.filter(a => !a.unlocked);
  const filtered = filter === 'unlocked' ? unlocked : filter === 'locked' ? locked : achievements;

  if (loading) return <div style={{ padding: 40 }}><SkeletonLoader variant="card" count={4} /></div>;

  return (
    <CommanderPageShell>
    <>
      <SEOHead
                title="Player Achievements"
                description="Smarter.Poker - The Future Of The Game."
                noindex={true}
            />
      <div className="cmd-page" style={{ fontFamily: 'Inter, sans-serif' }}>
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link" onClick={() => router.push('/hub/commander/profile')}>
            <ArrowLeft size={20} className="text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-bar">
          <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-4">
            <div>
              <h1 className="text-lg font-bold text-white">{t('ach_title')}</h1>
              <p className="text-xs text-[#9FB3C8]">{t('ach_unlocked_count', { unlocked: unlocked.length, total: achievements.length })}</p>
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-4">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          {/* Progress Bar */}
          <div className="cmd-panel p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-[#9FB3C8]">{t('ach_progress')}</span>
              <span className="text-sm font-medium text-[#22D3EE]">
                {achievements.length > 0 ? Math.round((unlocked.length / achievements.length) * 100) : 0}%
              </span>
            </div>
            <div className="w-full h-3 bg-[#0B1426] rounded-full overflow-hidden">
              <div
                className="h-full rounded-full bg-[#22D3EE] transition-all"
                style={{ width: `${achievements.length > 0 ? (unlocked.length / achievements.length) * 100 : 0}%` }}
              />
            </div>
          </div>

          {/* Filter */}
          <div className="flex gap-2 flex-wrap">
            {[
              { key: 'all', label: t('ach_filter_all', { count: achievements.length }) },
              { key: 'unlocked', label: t('ach_filter_unlocked', { count: unlocked.length }) },
              { key: 'locked', label: t('ach_filter_locked', { count: locked.length }) }
            ].map(f => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  filter === f.key
                    ? 'bg-[#22D3EE]/20 text-[#22D3EE] border border-[#22D3EE]/30'
                    : 'text-[#9FB3C8] border border-[#445E77] hover:border-[#9FB3C8]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Achievement List */}
          <div className="space-y-2">
            {filtered.map(achievement => {
              const isUnlocked = achievement.unlocked;
              return (
                <div
                  key={achievement.id}
                  className={`cmd-panel p-4 flex items-center gap-4 ${!isUnlocked ? 'opacity-60' : ''}`}
                >
                  <div
                    className={`w-14 h-14 rounded-full flex items-center justify-center border-2 flex-shrink-0 ${
                      isUnlocked
                        ? 'bg-[#22D3EE] border-[#22D3EE]'
                        : 'bg-[#132240] border-[#445E77]'
                    }`}
                  >
                    {isUnlocked ? (
                      <Award size={24} className="text-white" />
                    ) : (
                      <Lock size={20} className="text-[#9FB3C8]" />
                    )}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <p className={`font-medium ${isUnlocked ? 'text-white' : 'text-[#9FB3C8]'}`}>
                        {achievement.name}
                      </p>
                      {isUnlocked && <Star size={14} className="text-[#22D3EE] fill-[#22D3EE]" />}
                    </div>
                    <p className="text-sm text-[#9FB3C8]">{achievement.description}</p>
                    {achievement.progress !== undefined && !isUnlocked && (
                      <div className="mt-2">
                        <div className="w-full h-1.5 bg-[#0B1426] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#445E77]"
                            style={{ width: `${Math.min(achievement.progress, 100)}%` }}
                          />
                        </div>
                        <p className="text-xs text-[#8FA6BE] mt-1">{achievement.progress}% Complete</p>
                      </div>
                    )}
                  </div>
                  {isUnlocked && achievement.unlocked_at && (
                    <p className="text-xs text-[#8FA6BE] flex-shrink-0">
                      {new Date(achievement.unlocked_at).toLocaleDateString()}
                    </p>
                  )}
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="cmd-panel p-8 text-center">
                <Award size={40} className="mx-auto text-[#8FA6BE] mb-2" />
                <p className="text-[#9FB3C8]">{t('ach_empty')}</p>
              </div>
            )}
          </div>
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

AchievementsPage.getLayout = commanderPageLayout;
