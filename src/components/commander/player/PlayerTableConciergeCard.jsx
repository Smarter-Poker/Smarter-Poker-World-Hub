/**
 * PlayerTableConciergeCard (P11-15)
 *
 * Table-Side In-Seat Concierge Dispatcher & Live Queue Tracker.
 * - Loads sanitized active table concierge requests via
 *   GET /api/commander/player/table-concierge?venue_id=<int>(&table_number=<int>).
 * - Dispatches Chip Runner ('chip_runner'), Floor Host ('floor_ruling'), or
 *   Table Change ('table_change') requests via
 *   POST /api/commander/player/table-concierge.
 * - #SMARTERDESIGN Cobalt (#1054AE / #0B1426 / #132240), 5-locale support,
 *   >=44px touch targets, minmax(min(100%, ...), 1fr) layout, AbortController
 *   cleanup, and synchronous submittingRef double-tap latch.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { Coins, Hand, ArrowRightLeft, Send, CheckCircle, AlertCircle, Loader2, Clock } from 'lucide-react';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';
import { tPlayer } from '../../../lib/commander/playerLocaleCatalog';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';

function sanitizeAscii(value) {
  return String(value ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-').trim();
}

function parsePositiveInt(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export default function PlayerTableConciergeCard({
  venueId = null,
  venues = [],
  defaultTableNumber = null,
  defaultSeatNumber = null,
  className = '',
}) {
  const { locale, t } = usePlayerLocale();
  const tr = useCallback(
    (key) => {
      const viaHook = typeof t === 'function' ? t(key) : '';
      if (viaHook && viaHook !== key) return viaHook;
      return tPlayer(key, locale);
    },
    [locale, t]
  );

  const venueChoices = Array.isArray(venues)
    ? venues
        .map((v) => {
          const vid = parsePositiveInt(v?.venue_id ?? v?.id);
          if (!vid) return null;
          return {
            id: String(vid),
            name: sanitizeAscii(v?.venue_name || v?.name || `Poker Room ${vid}`),
          };
        })
        .filter(Boolean)
    : [];

  const [selectedVenueId, setSelectedVenueId] = useState(() => {
    const v = parsePositiveInt(venueId);
    return v ? String(v) : venueChoices[0]?.id || '';
  });
  const [tableNumber, setTableNumber] = useState(() => {
    const tbl = parsePositiveInt(defaultTableNumber);
    return tbl ? String(tbl) : '';
  });
  const [seatNumber, setSeatNumber] = useState(() => {
    const seat = parsePositiveInt(defaultSeatNumber);
    return seat && seat <= 10 ? String(seat) : '';
  });
  const [requestType, setRequestType] = useState('chip_runner');
  const [amountUsd, setAmountUsd] = useState('');
  const [notes, setNotes] = useState('');

  const [queueRequests, setQueueRequests] = useState([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);

  const submittingRef = useRef(false);
  const submitAbortRef = useRef(null);

  useEffect(() => {
    const v = parsePositiveInt(venueId);
    if (v) setSelectedVenueId(String(v));
  }, [venueId]);

  useEffect(() => {
    const tbl = parsePositiveInt(defaultTableNumber);
    if (tbl) setTableNumber(String(tbl));
  }, [defaultTableNumber]);

  useEffect(() => {
    const seat = parsePositiveInt(defaultSeatNumber);
    if (seat && seat <= 10) setSeatNumber(String(seat));
  }, [defaultSeatNumber]);

  const resolveBearerToken = useCallback(async () => {
    const fresh =
      typeof getFreshAccessToken === 'function'
        ? await getFreshAccessToken().catch(() => null)
        : null;
    return fresh || (typeof getAccessToken === 'function' ? getAccessToken() : null);
  }, []);

  const loadQueue = useCallback(
    async (signal) => {
      const parsedVenue = parsePositiveInt(selectedVenueId);
      if (!parsedVenue) {
        setQueueRequests([]);
        return;
      }
      setLoadingQueue(true);
      try {
        const token = await resolveBearerToken();
        if (signal?.aborted) return;
        const parsedTable = parsePositiveInt(tableNumber);
        const qs = new URLSearchParams({ venue_id: String(parsedVenue) });
        if (parsedTable && parsedTable <= 500) {
          qs.set('table_number', String(parsedTable));
        }
        const res = await fetch(`/api/commander/player/table-concierge?${qs.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: 'no-store',
          ...(signal instanceof AbortSignal ? { signal } : {}),
        });
        if (signal?.aborted) return;
        if (!res.ok) {
          setQueueRequests([]);
          return;
        }
        const json = await res.json().catch(() => ({}));
        const list = json?.data?.requests || json?.requests || [];
        setQueueRequests(Array.isArray(list) ? list : []);
      } catch (err) {
        if (err?.name !== 'AbortError' && !signal?.aborted) {
          setQueueRequests([]);
        }
      } finally {
        if (!signal?.aborted) {
          setLoadingQueue(false);
        }
      }
    },
    [resolveBearerToken, selectedVenueId, tableNumber]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadQueue(controller.signal);
    return () => controller.abort();
  }, [loadQueue]);

  useEffect(() => {
    return () => {
      submitAbortRef.current?.abort();
    };
  }, []);

  const requestTypes = [
    { key: 'chip_runner', label: tr('concierge_chip_runner'), icon: Coins },
    { key: 'floor_ruling', label: tr('concierge_floor_host'), icon: Hand },
    { key: 'table_change', label: tr('concierge_table_change'), icon: ArrowRightLeft },
  ];

  const handleSubmit = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (submittingRef.current) return;

    const parsedVenue = parsePositiveInt(selectedVenueId);
    const parsedTable = parsePositiveInt(tableNumber);
    const parsedSeat = seatNumber.trim() === '' ? null : parsePositiveInt(seatNumber);

    if (!parsedVenue) {
      setStatusBanner({ kind: 'error', text: 'Valid Venue ID Is Required' });
      return;
    }
    if (!parsedTable || parsedTable > 500) {
      setStatusBanner({ kind: 'error', text: 'Valid Table Number Is Required' });
      return;
    }
    if (seatNumber.trim() !== '' && (!parsedSeat || parsedSeat > 10)) {
      setStatusBanner({ kind: 'error', text: 'Seat Number Must Be Between 1 And 10' });
      return;
    }

    submittingRef.current = true;
    submitAbortRef.current?.abort();
    const controller = new AbortController();
    submitAbortRef.current = controller;

    setSubmitting(true);
    setStatusBanner(null);

    try {
      const token = await resolveBearerToken();
      if (controller.signal.aborted) return;

      const cleanNote = sanitizeAscii(notes).slice(0, 140);
      const parsedAmt = Number(amountUsd);
      const safeAmount =
        requestType === 'chip_runner' && Number.isFinite(parsedAmt) && parsedAmt >= 0
          ? Math.round(parsedAmt * 100) / 100
          : 0;

      const payload = {
        venue_id: parsedVenue,
        table_number: parsedTable,
        ...(parsedSeat ? { seat_number: parsedSeat } : {}),
        request_type: requestType,
        note: cleanNote,
        notes: cleanNote,
        ...(safeAmount > 0 ? { amount_usd: safeAmount } : {}),
      };

      const res = await fetch('/api/commander/player/table-concierge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const json = await res.json().catch(() => ({}));

      if (!res.ok || json?.success === false) {
        const msg =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || `Could Not Dispatch Concierge Request (${res.status})`;
        setStatusBanner({ kind: 'error', text: sanitizeAscii(msg) });
        return;
      }

      const nextList = json?.data?.requests;
      if (Array.isArray(nextList)) {
        setQueueRequests(nextList);
      } else if (json?.data?.request) {
        setQueueRequests((prev) => [json.data.request, ...prev.filter((r) => r?.id !== json.data.request.id)]);
      }

      const eta = Number(json?.data?.eta_minutes || json?.data?.request?.eta_minutes || 0);
      setStatusBanner({
        kind: 'success',
        text: eta > 0 ? `${tr('concierge_submitted_ok')} (ETA ${eta} Min)` : tr('concierge_submitted_ok'),
      });
      setNotes('');
      setAmountUsd('');
    } catch (err) {
      if (err?.name !== 'AbortError' && !controller.signal.aborted) {
        setStatusBanner({ kind: 'error', text: 'Could Not Dispatch Concierge Request' });
      }
    } finally {
      submittingRef.current = false;
      if (!controller.signal.aborted) {
        setSubmitting(false);
      }
    }
  };

  return (
    <section
      data-testid="player-table-concierge-card"
      aria-labelledby="player-table-concierge-heading"
      className={`rounded-2xl bg-[#0B1426] border border-[#1054AE]/60 p-4 sm:p-5 space-y-4 ${className}`.trim()}
    >
      <div className="space-y-1">
        <h2 id="player-table-concierge-heading" className="text-base font-extrabold text-[#F2F7FF]">
          {tr('concierge_card_title')}
        </h2>
        <p className="text-xs text-[#BDD0E2]">
          {tr('concierge_card_subtitle')}
        </p>
      </div>

      <form onSubmit={handleSubmit} data-testid="table-concierge-form" className="space-y-4">
        <div
          role="radiogroup"
          aria-label={tr('concierge_card_title')}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
            gap: '0.5rem',
          }}
        >
          {requestTypes.map((opt) => {
            const Icon = opt.icon;
            const active = requestType === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`concierge-type-btn-${opt.key}`}
                onClick={() => {
                  setRequestType(opt.key);
                  setStatusBanner(null);
                }}
                className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors ${
                  active
                    ? 'bg-[#1054AE] border-[#86DAFF] text-[#F2F7FF]'
                    : 'bg-[#132240] border-[#445E77] text-[#BDD0E2] hover:border-[#86DAFF]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))',
            gap: '0.625rem',
          }}
        >
          {venueChoices.length > 0 ? (
            <label className="space-y-1 text-xs font-bold text-[#BDD0E2]">
              <span>Poker Room</span>
              <select
                aria-label="Concierge Poker Room"
                data-testid="concierge-venue-select"
                value={selectedVenueId}
                onChange={(e) => setSelectedVenueId(e.target.value)}
                className="min-h-[44px] w-full px-3 rounded-xl bg-[#132240] border border-[#445E77] text-sm font-semibold text-[#F2F7FF]"
              >
                <option value="">Select Room</option>
                {venueChoices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="space-y-1 text-xs font-bold text-[#BDD0E2]">
              <span>Venue ID</span>
              <input
                type="number"
                min="1"
                inputMode="numeric"
                value={selectedVenueId}
                onChange={(e) => setSelectedVenueId(e.target.value)}
                placeholder="Venue ID"
                aria-label="Concierge Venue ID"
                data-testid="concierge-venue-input"
                className="min-h-[44px] w-full px-3 rounded-xl bg-[#132240] border border-[#445E77] text-sm text-[#F2F7FF]"
              />
            </label>
          )}

          <label className="space-y-1 text-xs font-bold text-[#BDD0E2]">
            <span>Table Number</span>
            <input
              type="number"
              min="1"
              max="500"
              inputMode="numeric"
              value={tableNumber}
              onChange={(e) => setTableNumber(e.target.value)}
              placeholder="Table 1-500"
              aria-label="Concierge Table Number"
              data-testid="concierge-table-input"
              className="min-h-[44px] w-full px-3 rounded-xl bg-[#132240] border border-[#445E77] text-sm text-[#F2F7FF]"
            />
          </label>

          <label className="space-y-1 text-xs font-bold text-[#BDD0E2]">
            <span>Seat Number (1-10)</span>
            <input
              type="number"
              min="1"
              max="10"
              inputMode="numeric"
              value={seatNumber}
              onChange={(e) => setSeatNumber(e.target.value)}
              placeholder="Seat 1-10"
              aria-label="Concierge Seat Number"
              data-testid="concierge-seat-input"
              className="min-h-[44px] w-full px-3 rounded-xl bg-[#132240] border border-[#445E77] text-sm text-[#F2F7FF]"
            />
          </label>
        </div>

        {requestType === 'chip_runner' && (
          <label className="block space-y-1 text-xs font-bold text-[#BDD0E2]">
            <span>Reload Amount (Optional USD)</span>
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={amountUsd}
              onChange={(e) => setAmountUsd(e.target.value)}
              placeholder="Reload Amount USD"
              aria-label="Chip Runner Reload Amount"
              data-testid="concierge-amount-input"
              className="min-h-[44px] w-full px-3 rounded-xl bg-[#132240] border border-[#445E77] text-sm text-[#F2F7FF]"
            />
          </label>
        )}

        <input
          type="text"
          maxLength={140}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional Notes For Floor Staff"
          aria-label="Optional Notes For Floor Staff"
          data-testid="concierge-notes-input"
          className="min-h-[44px] w-full px-3.5 py-2 rounded-xl bg-[#132240] border border-[#445E77] text-sm text-[#F2F7FF] placeholder-[#9FB3C8]"
        />

        {statusBanner && (
          <div
            role={statusBanner.kind === 'success' ? 'status' : 'alert'}
            data-testid="concierge-status-banner"
            className={`rounded-xl p-3 border text-xs font-bold flex items-center gap-2 ${
              statusBanner.kind === 'success'
                ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                : 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
            }`}
          >
            {statusBanner.kind === 'success' ? (
              <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{statusBanner.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          data-testid="concierge-submit-btn"
          className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#0C55C0] border border-[#86DAFF]/50 text-xs font-extrabold text-[#F2F7FF] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{tr('concierge_submit_btn')}</span>
        </button>
      </form>

      {/* Active Concierge Queue */}
      {loadingQueue ? (
        <div className="text-xs text-[#BDD0E2] flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#86DAFF]" aria-hidden="true" />
          <span>Checking Active Table Queue...</span>
        </div>
      ) : (
        queueRequests.length > 0 && (
          <div data-testid="concierge-active-queue" className="space-y-2 pt-1">
            {queueRequests.slice(0, 5).map((reqItem, idx) => (
              <div
                key={reqItem.id || `concierge-q-${idx}`}
                className="rounded-xl bg-[#132240] border border-[#445E77] px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-bold text-[#F2F7FF]">
                    {sanitizeAscii(reqItem.label || reqItem.request_type || 'Floor Assistance')}
                  </p>
                  <p className="text-[#9FB3C8]">
                    {`Table ${reqItem.table_number || '-'}${reqItem.seat_number ? ` · Seat ${reqItem.seat_number}` : ''}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {Number(reqItem.eta_minutes) > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0B1426] border border-[#1054AE] text-[11px] font-bold text-[#F2F7FF]">
                      <Clock className="w-3 h-3 text-[#86DAFF]" aria-hidden="true" />
                      <span>{`ETA ${reqItem.eta_minutes} Min`}</span>
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-[#1054AE]/30 border border-[#86DAFF]/40 text-[11px] font-bold text-[#F2F7FF] capitalize">
                    {sanitizeAscii(reqItem.status || 'pending')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </section>
  );
}
