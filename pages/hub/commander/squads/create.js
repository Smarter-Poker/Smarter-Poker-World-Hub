/**
 * Create Squad Page
 * Create a new group waitlist entry
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import {
  ChevronLeft,
  Users,
  MapPin,
  Search,
  Plus,
  X,
  Check,
  Loader2
} from 'lucide-react';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { normalizeFriends, filterFriends } from '../../../../src/lib/commander/friendSearch';

const GAME_TYPES = [
  { value: 'nlhe', label: 'No Limit Hold\'em' },
  { value: 'plo', label: 'Pot Limit Omaha' },
  { value: 'mixed', label: 'Mixed Games' },
  { value: 'other', label: 'Other' }
];

export default function CreateSquadPage() {
  const router = useRouter();
  const { t } = usePlayerLocale();
  const queryVenueId = Array.isArray(router.query.venue_id)
    ? router.query.venue_id[0]
    : router.query.venue_id;

  const { checking: authChecking } = useRequireAuth('/hub/commander/squads/create');
  useTrainingBus('squad-create');

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [venues, setVenues] = useState([]);
  const [friends, setFriends] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMessage, setErrorMessage] = useState(null);

  const [formData, setFormData] = useState({
    name: '',
    venue_id: queryVenueId || '',
    game_type: 'nlhe',
    stakes: '',
    prefer_same_table: true,
    accept_split: false,
    members: []
  });

  useEffect(() => {
    if (router.isReady && queryVenueId && !formData.venue_id) {
      setFormData((prev) => ({ ...prev, venue_id: String(queryVenueId) }));
    }
  }, [router.isReady, queryVenueId, formData.venue_id]);

  useEffect(() => {
    if (authChecking) return;
    fetchVenues();
    fetchFriends();
  }, [authChecking]);

  async function fetchVenues() {
    try {
      const res = await fetch('/api/commander/venues?commander_enabled=true');
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      const rows = Array.isArray(data.data?.venues)
        ? data.data.venues
        : (Array.isArray(data?.venues) ? data.venues : null);
      if (data?.success && rows) {
        setVenues(rows);
      }
    } catch (err) {
      console.warn('Failed to fetch venues:', err);
      setVenues([]);
    }
  }

  async function fetchFriends() {
    try {
      const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
      if (!token) return;
      const res = await fetch('/api/friends', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data?.success) {
        setFriends(normalizeFriends(data.data?.friends || data.friends));
      }
    } catch (err) {
      console.warn('Failed to fetch friends:', err);
      setFriends([]);
    }
  }

  function handleAddMember(friend) {
    if (!formData.members.find((m) => String(m.id) === String(friend.id))) {
      setFormData((prev) => ({
        ...prev,
        members: [...prev.members, friend]
      }));
    }
  }

  function handleRemoveMember(friendId) {
    setFormData((prev) => ({
      ...prev,
      members: prev.members.filter((m) => String(m.id) !== String(friendId))
    }));
  }

  async function handleSubmit() {
    if (!formData.venue_id || !formData.stakes.trim() || formData.members.length === 0) {
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
      if (!token) {
        setErrorMessage('Sign In Required To Create A Squad');
        return;
      }

      const res = await fetch('/api/commander/squads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: formData.name.trim() || null,
          venue_id: formData.venue_id,
          game_type: formData.game_type,
          stakes: formData.stakes.trim(),
          prefer_same_table: formData.prefer_same_table,
          accept_split: formData.accept_split,
          member_ids: formData.members.map((m) => m.id)
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Request failed (${res.status})`;
        throw new Error(msg);
      }
      if (data?.success) {
        busEmit.dataMutated('squads');
        const squadId = data.data?.squad?.id || data.data?.group?.id || data.data?.squad_id || data.squad?.id || '';
        if (squadId) {
          router.push(`/hub/commander/squads/${encodeURIComponent(String(squadId))}`);
        } else {
          router.push('/hub/commander/squads');
        }
      } else {
        setErrorMessage(data?.error?.message || 'Failed To Create Squad');
        setTimeout(() => setErrorMessage(null), 4000);
      }
    } catch (err) {
      console.warn('Create failed:', err);
      setErrorMessage(err?.message || 'Failed To Create Squad. Please Try Again.');
      setTimeout(() => setErrorMessage(null), 4000);
    } finally {
      setLoading(false);
    }
  }

  const selectedVenue = venues.find((v) => String(v.id) === String(formData.venue_id));
  const filteredFriends = filterFriends(friends, searchQuery);

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Create Squad"
        description="Smarter.Poker - The Future Of The Game."
        noindex={true}
      />

      <div className="cmd-page">
        {/* Error Banner */}
        {errorMessage && (
          <div role="alert" className="fixed top-0 left-0 right-0 z-50 py-3 px-4 text-center text-white font-medium bg-[#EF4444]">
            {errorMessage}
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
        <header className="cmd-header-bar sticky top-0 z-40">
          <div className="max-w-lg mx-auto px-4 py-4">
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold text-white">{t('squad_create_title')}</h1>
            </div>
          </div>
        </header>

        {/* Progress */}
        <div className="bg-[#0F1C32] border-b border-[#445E77]">
          <div className="max-w-lg mx-auto px-4 py-3">
            <div className="flex gap-2">
              {[1, 2, 3].map(s => (
                <div
                  key={s}
                  className={`flex-1 h-1 rounded-full ${
                    s <= step ? 'bg-[#22D3EE]' : 'bg-[#445E77]'
                  }`}
                />
              ))}
            </div>
            <p className="text-sm text-[#9FB3C8] mt-2">
              Step {step} Of 3: {step === 1 ? 'Choose Venue' : step === 2 ? 'Game Details' : 'Invite Members'}
            </p>
          </div>
        </div>

        <main className="max-w-lg mx-auto px-4 py-6">
          <div className="flex justify-end mb-4">
            <PlayerLocaleSwitcher />
          </div>

          {/* Step 1: Choose Venue */}
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="font-semibold text-white">Where Do You Want To Play?</h2>
              <div className="space-y-2">
                {venues.map(venue => {
                  const isSelected = String(formData.venue_id) === String(venue.id);
                  return (
                    <button
                      key={venue.id}
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, venue_id: venue.id }))}
                      className={`w-full p-4 rounded-xl border text-left transition-colors ${
                        isSelected
                          ? 'border-[#22D3EE] bg-[#22D3EE]/10'
                          : 'border-[#445E77] bg-[#132240] hover:border-[#22D3EE]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-white">{venue.name}</p>
                          <p className="text-sm text-[#9FB3C8] flex items-center gap-1">
                            <MapPin className="w-4 h-4" />
                            {[venue.city, venue.state].filter(Boolean).join(', ') || 'Live Poker Venue'}
                          </p>
                        </div>
                        {isSelected && (
                          <Check className="w-5 h-5 text-[#22D3EE]" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={!formData.venue_id}
                className="cmd-btn cmd-btn-primary w-full h-14 text-lg"
              >
                Continue
              </button>
            </div>
          )}

          {/* Step 2: Game Details */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="cmd-panel p-4">
                <p className="text-sm text-[#9FB3C8]">Playing At</p>
                <p className="font-medium text-white">{selectedVenue?.name || `Venue #${formData.venue_id}`}</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-white mb-2">
                  Squad Name (Optional)
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g., Friday Night Crew"
                  className="w-full h-12 px-4 cmd-input"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-white mb-2">
                  Game Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {GAME_TYPES.map(type => (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, game_type: type.value }))}
                      className={`p-3 rounded-xl border text-sm font-medium transition-colors ${
                        formData.game_type === type.value
                          ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#22D3EE]'
                          : 'border-[#445E77] text-[#9FB3C8] hover:border-[#22D3EE]'
                      }`}
                    >
                      {type.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-white mb-2">
                  Stakes
                </label>
                <input
                  type="text"
                  value={formData.stakes}
                  onChange={(e) => setFormData(prev => ({ ...prev, stakes: e.target.value }))}
                  placeholder="e.g., $1/$3, $2/$5"
                  className="w-full h-12 px-4 cmd-input"
                />
              </div>

              <div className="space-y-3">
                <label className="flex items-center gap-3 p-4 cmd-panel">
                  <input
                    type="checkbox"
                    checked={formData.prefer_same_table}
                    onChange={(e) => setFormData(prev => ({ ...prev, prefer_same_table: e.target.checked }))}
                    className="w-5 h-5 rounded border-[#445E77] text-[#22D3EE] focus:ring-[#22D3EE]"
                  />
                  <div>
                    <p className="font-medium text-white">Prefer Same Table</p>
                    <p className="text-sm text-[#9FB3C8]">Wait Longer To Sit Together</p>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-4 cmd-panel">
                  <input
                    type="checkbox"
                    checked={formData.accept_split}
                    onChange={(e) => setFormData(prev => ({ ...prev, accept_split: e.target.checked }))}
                    className="w-5 h-5 rounded border-[#445E77] text-[#22D3EE] focus:ring-[#22D3EE]"
                  />
                  <div>
                    <p className="font-medium text-white">Accept Split If Needed</p>
                    <p className="text-sm text-[#9FB3C8]">Get Seated Faster At Different Tables</p>
                  </div>
                </label>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="cmd-btn cmd-btn-secondary flex-1 h-14 text-lg"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  disabled={!formData.stakes.trim()}
                  className="cmd-btn cmd-btn-primary flex-1 h-14 text-lg"
                >
                  Continue
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Invite Members */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="cmd-panel p-4">
                <p className="text-sm text-[#9FB3C8]">{selectedVenue?.name || `Venue #${formData.venue_id}`}</p>
                <p className="font-medium text-white">{formData.stakes} {formData.game_type?.toUpperCase()}</p>
              </div>

              {/* Selected Members */}
              {formData.members.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-white mb-2">
                    Squad Members ({formData.members.length + 1})
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <div className="px-3 py-2 bg-[#22D3EE]/10 text-[#22D3EE] rounded-lg text-sm font-medium">
                      You (Leader)
                    </div>
                    {formData.members.map(member => (
                      <div
                        key={member.id}
                        className="flex items-center gap-2 px-3 py-2 bg-[#0D192E] rounded-lg text-sm"
                      >
                        <span className="text-white">{member.name}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(member.id)}
                          className="text-[#9FB3C8] hover:text-[#EF4444]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Search Friends */}
              <div>
                <label className="block text-sm font-medium text-white mb-2">
                  Invite Friends
                </label>
                <div className="relative mb-3">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#8FA6BE]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    onKeyDown={(e) => { if (e.key === 'Escape' && searchQuery) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                    placeholder="Search Friends..."
                    className="w-full h-12 pl-12 pr-4 cmd-input"
                  />
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {filteredFriends.map(friend => {
                    const isSelected = Boolean(formData.members.find((m) => String(m.id) === String(friend.id)));
                    return (
                      <button
                        key={friend.id}
                        type="button"
                        onClick={() => isSelected ? handleRemoveMember(friend.id) : handleAddMember(friend)}
                        className={`w-full flex items-center justify-between p-3 rounded-lg border transition-colors ${
                          isSelected
                            ? 'border-[#22D3EE] bg-[#22D3EE]/10'
                            : 'border-[#445E77] hover:border-[#22D3EE]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-[#0D192E] rounded-full flex items-center justify-center">
                            <Users className="w-5 h-5 text-[#9FB3C8]" />
                          </div>
                          <div className="text-left">
                            <p className="font-medium text-white">{friend.name}</p>
                            {friend.username ? (
                              <p className="text-sm text-[#9FB3C8]">@{friend.username}</p>
                            ) : null}
                          </div>
                        </div>
                        {isSelected ? (
                          <Check className="w-5 h-5 text-[#22D3EE]" />
                        ) : (
                          <Plus className="w-5 h-5 text-[#9FB3C8]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="cmd-btn cmd-btn-secondary flex-1 h-14 text-lg"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={loading || formData.members.length === 0}
                  className="cmd-btn cmd-btn-primary flex-1 h-14 text-lg flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      <Users className="w-5 h-5" />
                      Create Squad
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

CreateSquadPage.getLayout = commanderPageLayout;
