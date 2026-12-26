/**
 * Player In-Seat Service Requests Page
 * Request food, chips, table change, floor assistance
 * Dark industrial sci-fi gaming theme
 */
import { useState, useEffect } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { supabase } from '../../../../src/lib/supabase';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import { normalizeServiceRequestRecord } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';
import {
  formatServiceRequestDetails,
  buildServiceRequestPayload,
} from '../../../../src/lib/commander/serviceRequestFormat.mjs';
import {
  Coffee,
  Coins,
  ArrowRightLeft,
  DollarSign,
  Hand,
  Clock,
  X,
  Loader2,
  ChevronRight,
  AlertCircle,
  MapPin
} from 'lucide-react';

const SERVICE_TYPES = [
  {
    type: 'food',
    label: 'Food & Drinks',
    description: 'Order From The Menu',
    icon: Coffee,
    color: '#22D3EE'
  },
  {
    type: 'chips',
    label: 'Chips',
    description: 'Request A Chip Runner',
    icon: Coins,
    color: '#22D3EE'
  },
  {
    type: 'table_change',
    label: 'Table Change',
    description: 'Request To Move Tables',
    icon: ArrowRightLeft,
    color: '#5AA9FF'
  },
  {
    type: 'cashout',
    label: 'Cash Out',
    description: 'Ready To Leave The Game',
    icon: DollarSign,
    color: '#10B981'
  },
  {
    type: 'floor',
    label: 'Floor Manager',
    description: 'Need Assistance Or Ruling',
    icon: Hand,
    color: '#EF4444'
  }
];

function ServiceTypeCard({ service, onSelect, disabled }) {
  const Icon = service.icon;

  return (
    <button
      type="button"
      onClick={() => onSelect(service.type)}
      disabled={disabled}
      className="w-full cmd-panel p-4 text-left hover:border-[#22D3EE] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <div className="flex items-center gap-4">
        <div
          className="w-12 h-12 rounded-xl flex items-center justify-center border-2 bg-[#0A1525]"
          style={{ borderColor: `${service.color}40` }}
        >
          <Icon className="w-6 h-6" style={{ color: service.color }} />
        </div>
        <div className="flex-1">
          <p className="font-medium text-white">{service.label}</p>
          <p className="text-sm text-[#9FB3C8]">{service.description}</p>
        </div>
        <ChevronRight className="w-5 h-5 text-[#9FB3C8]" />
      </div>
    </button>
  );
}

function ActiveRequestCard({ request, onCancel }) {
  const normalized = normalizeServiceRequestRecord(request) || request;
  const statusBadge = {
    pending: 'cmd-badge cmd-badge-warning',
    in_progress: 'cmd-badge cmd-badge-primary',
    completed: 'cmd-badge cmd-badge-live',
    cancelled: 'cmd-badge cmd-badge-chrome'
  };

  const serviceType = SERVICE_TYPES.find(s => s.type === normalized.request_type);
  const Icon = serviceType?.icon || Coffee;
  const detailText = normalized.detail_text || formatServiceRequestDetails(request);
  const tableNumber = normalized.table_number ?? request.table_number ?? request.details?.table_number ?? '-';
  const seatNumber = normalized.seat_number ?? request.seat_number ?? request.details?.seat_number ?? '-';

  return (
    <div className="cmd-panel p-4">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center border-2 bg-[#0A1525]"
            style={{ borderColor: `${serviceType?.color || '#6B7280'}40` }}
          >
            <Icon className="w-5 h-5" style={{ color: serviceType?.color || '#6B7280' }} />
          </div>
          <div>
            <p className="font-medium text-white">{serviceType?.label || 'Request'}</p>
            <p className="text-sm text-[#9FB3C8]">Table {tableNumber}, Seat {seatNumber}</p>
          </div>
        </div>
        <span className={`${statusBadge[normalized.status] || 'cmd-badge cmd-badge-chrome'}`}>
          {String(normalized.status || 'pending').replace('_', ' ')}
        </span>
      </div>

      {detailText && (
        <p className="text-sm text-[#9FB3C8] mb-3">{detailText}</p>
      )}

      <div className="flex items-center justify-between">
        <span className="text-sm text-[#9FB3C8] flex items-center gap-1">
          <Clock className="w-4 h-4" />
          {normalized.created_at
            ? new Date(normalized.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
            : 'Just Now'}
        </span>
        {normalized.status === 'pending' && (
          <button
            type="button"
            onClick={() => onCancel(normalized.id)}
            className="text-sm text-[#EF4444] font-medium hover:underline"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function RequestModal({ type, session, onSubmit, onClose }) {
  const [details, setDetails] = useState('');
  const [chipAmount, setChipAmount] = useState('');
  const [loading, setLoading] = useState(false);

  const serviceType = SERVICE_TYPES.find(s => s.type === type);

  async function handleSubmit() {
    setLoading(true);
    try {
      await onSubmit(buildServiceRequestPayload({
        type,
        details,
        chipAmount,
        session,
      }));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-end z-50">
      <div className="w-full max-w-lg mx-auto cmd-panel rounded-t-2xl rounded-b-none p-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-white">{serviceType?.label}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 hover:bg-[#0A1525] rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-[#9FB3C8]" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Current Location */}
          <div className="cmd-inset rounded-xl p-4">
            <p className="text-sm text-[#9FB3C8]">Your Location</p>
            <p className="font-medium text-white">
              Table {session.table_number}, Seat {session.seat_number}
            </p>
          </div>

          {/* Type-specific inputs */}
          {type === 'chips' && (
            <div>
              <label className="block text-sm font-medium text-white mb-2">
                Amount
              </label>
              <div className="grid grid-cols-4 gap-2 mb-3">
                {['100', '300', '500', '1000'].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setChipAmount(amt)}
                    className={`py-3 rounded-lg border-2 text-sm font-medium transition-colors ${chipAmount === amt
                      ? 'border-[#22D3EE] bg-[#22D3EE]/5 text-[#22D3EE]'
                      : 'border-[#445E77] text-[#9FB3C8] hover:border-[#22D3EE]'
                      }`}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min="1"
                value={chipAmount}
                onChange={(e) => setChipAmount(e.target.value)}
                placeholder="Custom Amount"
                className="cmd-input h-12"
              />
            </div>
          )}

          {type === 'food' && (
            <div>
              <label className="block text-sm font-medium text-white mb-2">
                What Would You Like?
              </label>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="e.g., Coffee, Black. Burger With Fries."
                rows={3}
                className="w-full px-4 py-3 bg-[#0A1525] border-2 border-[#445E77] rounded-xl text-white placeholder-[#9FB3C8] focus:outline-none focus:border-[#22D3EE] resize-none transition-colors"
              />
            </div>
          )}

          {type === 'table_change' && (
            <div>
              <label className="block text-sm font-medium text-white mb-2">
                Preference (Optional)
              </label>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="e.g., Prefer Table Near Window, Quieter Table"
                rows={2}
                className="w-full px-4 py-3 bg-[#0A1525] border-2 border-[#445E77] rounded-xl text-white placeholder-[#9FB3C8] focus:outline-none focus:border-[#22D3EE] resize-none transition-colors"
              />
            </div>
          )}

          {type === 'floor' && (
            <div>
              <label className="block text-sm font-medium text-white mb-2">
                What Do You Need Help With?
              </label>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Briefly Describe The Issue"
                rows={3}
                className="w-full px-4 py-3 bg-[#0A1525] border-2 border-[#445E77] rounded-xl text-white placeholder-[#9FB3C8] focus:outline-none focus:border-[#22D3EE] resize-none transition-colors"
              />
            </div>
          )}

          {type === 'cashout' && (
            <div className="cmd-inset rounded-xl p-4">
              <p className="text-[#10B981] font-medium">Ready To Cash Out?</p>
              <p className="text-sm text-[#9FB3C8] mt-1">
                A Chip Runner Will Come To Collect Your Chips And Bring Your Cash.
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading || (type === 'chips' && !chipAmount) || (type === 'food' && !details.trim())}
            className="cmd-btn cmd-btn-primary w-full h-14 text-lg disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              'Send Request'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ServicesPage() {
  const router = useRouter();

  const [selectedType, setSelectedType] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const { user, checking: authChecking } = useRequireAuth('/hub/commander/services');
  useTrainingBus('services');

  // useSWR declared BEFORE the useEffect that references refreshServices.
  // Turbopack enforces strict TDZ - const bindings cannot be referenced
  // before their declaration line, unlike webpack which masked this.
  const { data: swrData, isLoading: loading, mutate: refreshServices } = useSWR(
    authChecking ? null : '/api/commander/sessions/current',
    async () => {
      const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
      if (!token) return null;
      const h = { Authorization: `Bearer ${token}` };
      const [sessRes, reqRes] = await Promise.all([
        fetch('/api/commander/sessions/current', { headers: h }).catch(() => null),
        fetch('/api/commander/services/my', { headers: h }).catch(() => null)
      ]);
      if (!sessRes || !sessRes.ok) throw new Error(`Request failed (${sessRes?.status || 'network'})`);
      const [sd, rd] = await Promise.all([
        sessRes.json().catch(() => ({})),
        reqRes?.ok ? reqRes.json().catch(() => ({})) : Promise.resolve({}),
      ]);
      return {
        session: sd?.success ? sd.data?.session : null,
        requests: rd?.success ? (rd.data?.requests || []).map(normalizeServiceRequestRecord).filter(Boolean) : []
      };
    }
  );
  const session = swrData?.session || null;
  const requests = swrData?.requests || [];

  // Realtime listener - live updates for services/index.js
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`services:${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_service_requests', filter: `player_id=eq.${user.id}` }, () => {
        refreshServices();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id, refreshServices]);

  async function handleSubmitRequest(request) {
    try {
      const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
      const res = await fetch('/api/commander/services/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          venue_id: session.venue_id,
          ...request
        })
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        busEmit.dataMutated('services');
        setSelectedType(null);
        refreshServices();
      } else {
        const msg = data.error?.message || (typeof data.error === 'string' ? data.error : '') || `Request failed (${res.status})`;
        setErrorMessage(msg);
        setTimeout(() => setErrorMessage(null), 4000);
      }
    } catch (err) {
      console.warn('Submit failed:', err);
      setErrorMessage('Could Not Send Request. Please Try Again.');
      setTimeout(() => setErrorMessage(null), 4000);
    }
  }

  async function handleCancelRequest(requestId) {
    try {
      const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
      const res = await fetch(`/api/commander/services/${requestId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`Cancel failed (${res.status})`);
      busEmit.dataMutated('services');
      refreshServices();
    } catch (err) {
      console.warn('Cancel failed:', err);
      setErrorMessage('Could Not Cancel Request. Please Try Again.');
      setTimeout(() => setErrorMessage(null), 4000);
    }
  }

  const activeRequests = requests.filter(r => ['pending', 'in_progress'].includes(r.status));
  const hasActiveRequest = (type) => activeRequests.some(r => r.request_type === type);

  const pageHead = (
    <SEOHead
      title="Commander Services"
      description="In-Seat Table Services On Club Commander."
      noindex={true}
    />
  );

  if (loading) {
    return (
      <>
        {pageHead}
        <div style={{ padding: 40 }}><SkeletonLoader variant="card" count={4} /></div>
      </>
    );
  }

  if (!session) {
    return (
      <>
        {pageHead}
        <div className="cmd-page">
          <header className="cmd-header-full text-white">
            <div className="max-w-lg mx-auto px-4 py-6">
              <h1 className="text-xl font-bold">In-Seat Services</h1>
            </div>
          </header>
          <main className="max-w-lg mx-auto px-4 py-12 text-center">
            <div className="cmd-icon-box mx-auto mb-4">
              <AlertCircle className="w-7 h-7 text-[#22D3EE]" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">Not Currently Seated</h2>
            <p className="text-[#9FB3C8] mb-6">
              You Need To Be Seated At A Table To Request Services.
            </p>
            <button
              type="button"
              onClick={() => router.push('/hub/commander/venues')}
              className="cmd-btn cmd-btn-primary"
            >
              Find A Game
            </button>
          </main>
        </div>
      </>
    );
  }

  return (
    <CommanderPageShell>
    <>
      {pageHead}

      <div className="cmd-page">
        {errorMessage && (
          <div role="alert" className="fixed top-0 left-0 right-0 z-50 py-3 px-4 text-center font-bold bg-[#EF4444]/20 border-b-2 border-[#EF4444] text-[#EF4444] uppercase tracking-wide">
            {errorMessage}
          </div>
        )}

        {/* Header */}
        <header className="cmd-header-full text-white">
          <div className="max-w-lg mx-auto px-4 py-6">
            <h1 className="text-xl font-bold">In-Seat Services</h1>
            <p className="text-white/80 text-sm flex items-center gap-1 mt-1">
              <MapPin className="w-4 h-4" />
              {session.venue_name} - Table {session.table_number}, Seat {session.seat_number}
            </p>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          {/* Active Requests */}
          {activeRequests.length > 0 && (
            <section>
              <h2 className="font-semibold text-white mb-3">Active Requests</h2>
              <div className="space-y-3">
                {activeRequests.map(request => (
                  <ActiveRequestCard
                    key={request.id}
                    request={request}
                    onCancel={handleCancelRequest}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Service Types */}
          <section>
            <h2 className="font-semibold text-white mb-3">Request Service</h2>
            <div className="space-y-3">
              {SERVICE_TYPES.map(service => (
                <ServiceTypeCard
                  key={service.type}
                  service={service}
                  onSelect={setSelectedType}
                  disabled={hasActiveRequest(service.type)}
                />
              ))}
            </div>
          </section>

          {/* Info */}
          <div className="cmd-inset rounded-xl p-4">
            <p className="text-sm text-[#9FB3C8]">
              Your Requests Will Be Sent To The Poker Room Staff. Average Response Time Is 3-5 Minutes.
            </p>
          </div>
        </main>

        {/* Request Modal */}
        {selectedType && (
          <RequestModal
            type={selectedType}
            session={session}
            onSubmit={handleSubmitRequest}
            onClose={() => setSelectedType(null)}
          />
        )}
      </div>
    </>
    </CommanderPageShell>
  );
}

ServicesPage.getLayout = commanderPageLayout;
