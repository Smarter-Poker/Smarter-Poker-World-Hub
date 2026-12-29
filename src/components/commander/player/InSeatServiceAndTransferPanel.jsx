/**
 * Player In-Seat Mobile Table-Transfer Queue & Live Runner Order Tracker (P3-22, P3-28).
 *
 * Reusable #SMARTERDESIGN collapsible panel mounted on `/hub/commander/venues/[id]`
 * and `/hub/commander/services`. Collapsed behind `"Open In-Seat Transfer & Runner Tracker"`
 * unless `?presence=TBLPRES1` is present in `window.location.search`.
 *
 * Validates rotating 5-minute `TBLPRES1.<venueId>.<tableNumber>.<window>.<sig>` tokens
 * client-side before submitting `POST /api/commander/waitlist/table-transfer`, polls
 * live transfer `queue_order` ranks, and renders a 3-stage `Queued` -> `Dispatched` -> `Delivered`
 * Live Runner Order Tracker for active table service orders.
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowRightLeft,
  CheckCircle,
  AlertCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';
import {
  TABLE_PRESENCE_PREFIX,
  RUNNER_TRACKER_STAGES,
  TRANSFER_GAME_TYPES,
  TRANSFER_STAKES_PRESETS,
  extractPresenceTokenFromSearch,
  parseTablePresenceTokenClient,
  buildTableTransferPayload,
  normalizeTableTransferQueueRows,
  normalizeRunnerOrderTrackerRows,
} from '../../../lib/commander/inSeatPresenceClient.js';

const SEAT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export default function InSeatServiceAndTransferPanel({
  venueId = null,
  venueName = '',
  defaultTableNumber = null,
  defaultSeatNumber = null,
  initialRequests = null,
}) {
  const { t } = usePlayerLocale();
  const tr = (key, fallback) => {
    const res = typeof t === 'function' ? t(key) : '';
    return res && res !== key ? res : fallback;
  };
  const [expanded, setExpanded] = useState(false);
  const [presenceInput, setPresenceInput] = useState('');
  const [seatNumber, setSeatNumber] = useState(defaultSeatNumber ? String(defaultSeatNumber) : '1');
  const [targetGameType, setTargetGameType] = useState('NLH');
  const [targetStakes, setTargetStakes] = useState('$2/$5');
  const [transferNotes, setTransferNotes] = useState('');
  const [transferQueue, setTransferQueue] = useState([]);
  const [runnerOrders, setRunnerOrders] = useState([]);
  const [loadingFeeds, setLoadingFeeds] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (defaultSeatNumber) {
      setSeatNumber(String(defaultSeatNumber));
    }
  }, [defaultSeatNumber]);

  // Auto-read ?presence=TBLPRES1... from window.location.search on client mount
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const search = window.location.search || '';
    const token = extractPresenceTokenFromSearch(search);
    if (token) {
      setPresenceInput(token);
      if (token.startsWith(TABLE_PRESENCE_PREFIX)) {
        setExpanded(true);
      }
    }
    return undefined;
  }, []);

  // Tick every 15s while open & visible so 5-minute presence token expiry stays accurate
  useEffect(() => {
    if (!expanded) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setNowMs(Date.now());
    }, 15_000);
    return () => clearInterval(timer);
  }, [expanded]);

  const parsedPresence = useMemo(
    () =>
      parseTablePresenceTokenClient(presenceInput, {
        expectedVenueId: venueId,
        nowMs,
      }),
    [presenceInput, venueId, nowMs]
  );

  const effectiveVenueId = parsedPresence.valid
    ? parsedPresence.venueId
    : venueId || parsedPresence.venueId || null;

  const effectiveTableNumber = parsedPresence.valid
    ? parsedPresence.tableNumber
    : defaultTableNumber || parsedPresence.tableNumber || null;

  const resolveBearerToken = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback to cached access token */
    }
    return typeof getAccessToken === 'function' ? getAccessToken() : null;
  }, []);

  const refreshLiveState = useCallback(async () => {
    if (!expanded || !effectiveVenueId) return;
    setLoadingFeeds(true);
    try {
      const token = await resolveBearerToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const tableQuery = effectiveTableNumber
        ? `&table_number=${encodeURIComponent(String(effectiveTableNumber))}`
        : '';

      const [transferRes, servicesRes] = await Promise.all([
        fetch(
          `/api/commander/waitlist/table-transfer?venue_id=${encodeURIComponent(String(effectiveVenueId))}${tableQuery}`,
          { headers, cache: 'no-store' }
        ).catch(() => null),
        fetch(
          `/api/commander/services/my?venue_id=${encodeURIComponent(String(effectiveVenueId))}${tableQuery}`,
          { headers, cache: 'no-store' }
        ).catch(() => null),
      ]);

      if (transferRes && transferRes.ok) {
        const transferJson = await transferRes.json().catch(() => ({}));
        setTransferQueue(normalizeTableTransferQueueRows(transferJson));
      }

      if (servicesRes && servicesRes.ok) {
        const servicesJson = await servicesRes.json().catch(() => ({}));
        setRunnerOrders(
          normalizeRunnerOrderTrackerRows(servicesJson, {
            tableNumber: effectiveTableNumber,
          })
        );
      } else if (Array.isArray(initialRequests) && initialRequests.length > 0) {
        setRunnerOrders(
          normalizeRunnerOrderTrackerRows(initialRequests, {
            tableNumber: effectiveTableNumber,
          })
        );
      }
    } finally {
      setLoadingFeeds(false);
    }
  }, [expanded, effectiveVenueId, effectiveTableNumber, initialRequests, resolveBearerToken]);

  useEffect(() => {
    if (!expanded) return undefined;
    if (Array.isArray(initialRequests) && initialRequests.length > 0 && runnerOrders.length === 0) {
      setRunnerOrders(
        normalizeRunnerOrderTrackerRows(initialRequests, {
          tableNumber: effectiveTableNumber,
        })
      );
    }
    void refreshLiveState();
    const pollId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void refreshLiveState();
    }, 20_000);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        setNowMs(Date.now());
        void refreshLiveState();
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      clearInterval(pollId);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [expanded, effectiveVenueId, effectiveTableNumber, initialRequests, refreshLiveState, runnerOrders.length]);

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setBanner(null);

    const built = buildTableTransferPayload({
      venueId: venueId || parsedPresence.venueId,
      fromTableNumber: parsedPresence.valid ? parsedPresence.tableNumber : effectiveTableNumber,
      fromSeatNumber: Number(seatNumber),
      targetGameType,
      targetStakes,
      presenceToken: presenceInput,
      notes: transferNotes,
      nowMs: Date.now(),
    });

    if (!built.ok) {
      setBanner({ kind: 'error', text: built.error });
      return;
    }

    setSubmitting(true);
    try {
      const token = await resolveBearerToken();
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      const res = await fetch('/api/commander/waitlist/table-transfer', {
        method: 'POST',
        headers,
        body: JSON.stringify(built.payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        const errMsg =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || `Table Transfer Request Declined (${res.status})`;
        setBanner({ kind: 'error', text: errMsg });
        return;
      }

      setTransferNotes('');
      setBanner({
        kind: 'success',
        text: `Table Transfer Queued From Table ${built.payload.from_table_number} Seat ${built.payload.from_seat_number} To ${built.payload.target_stakes} ${built.payload.target_game_type}`,
      });
      await refreshLiveState();
    } catch {
      setBanner({
        kind: 'error',
        text: 'Network Error Submitting Table Transfer Request. Please Try Again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      data-testid="in-seat-service-and-transfer-panel"
      aria-labelledby="in-seat-transfer-runner-heading"
      className="rounded-2xl bg-[#111827] border border-[#334155] overflow-hidden"
    >
      <button
        type="button"
        data-testid="toggle-in-seat-transfer-runner-btn"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-left bg-[#0B1120] hover:bg-[#1E293B] transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#1E293B] border border-[#2563EB]/50 flex items-center justify-center shrink-0">
            <ArrowRightLeft className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="in-seat-transfer-runner-heading" className="text-sm font-bold text-[#F8FAFC] truncate">
              {expanded
                ? tr('inseat_panel_title', 'In-Seat Transfer & Runner Tracker')
                : tr('inseat_panel_open_title', 'Open In-Seat Transfer & Runner Tracker')}
            </h2>
            <p className="text-xs text-[#A9BDD1] truncate">
              {parsedPresence.valid
                ? `Table ${parsedPresence.tableNumber} Physical Presence Verified`
                : venueName
                  ? `Table Transfer Queue & Live Runner Progress At ${venueName}`
                  : 'Scan Table Tablet QR For Table Transfers & Runner Delivery Status'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {parsedPresence.valid && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#10B981]/15 border border-[#10B981]/50 text-[#10B981]">
              Verified
            </span>
          )}
          {expanded ? (
            <ChevronUp className="w-5 h-5 text-[#CBD5E1]" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-5 h-5 text-[#CBD5E1]" aria-hidden="true" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="p-4 space-y-5 border-t border-[#1E293B] bg-[#111827]">
          {/* Rotating 5-Minute Table-Presence QR Token Verification */}
          <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label
                htmlFor="table-presence-token-input"
                className="text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5"
              >
                <ShieldCheck className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
                <span>{tr('inseat_presence_label', 'Rotating 5-Minute Table-Presence Code')}</span>
              </label>
              {parsedPresence.valid && (
                <span
                  data-testid="table-presence-verified-pill"
                  className="text-[11px] font-bold text-[#10B981]"
                >
                  {`Table ${parsedPresence.tableNumber} Active (${Math.max(1, Math.ceil(parsedPresence.remainingSeconds / 60))} Min Window)`}
                </span>
              )}
            </div>

            <input
              id="table-presence-token-input"
              data-testid="table-presence-token-input"
              type="text"
              value={presenceInput}
              onChange={(e) => {
                setPresenceInput(e.target.value);
                setBanner(null);
              }}
              placeholder="Paste TBLPRES1 Code From Table Tablet QR"
              aria-label="Table Presence Verification Code"
              className="w-full h-10 px-3 rounded-lg bg-[#111827] border border-[#334155] text-xs font-mono text-[#F8FAFC] placeholder-[#A9BDD1] focus:outline-none focus:border-[#2563EB]"
            />

            {presenceInput.trim() !== '' && !parsedPresence.valid && (
              <p
                role="alert"
                data-testid="table-presence-error"
                className="text-xs font-semibold text-[#EF4444] flex items-center gap-1.5"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{parsedPresence.message}</span>
              </p>
            )}
          </div>

          {banner && (
            <div
              role={banner.kind === 'error' ? 'alert' : 'status'}
              data-testid="table-transfer-banner"
              className={`rounded-xl p-3 flex items-center gap-2 text-xs font-bold border ${
                banner.kind === 'success'
                  ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                  : 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
              }`}
            >
              {banner.kind === 'success' ? (
                <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{banner.text}</span>
            </div>
          )}

          {/* In-Seat Table / Stakes Transfer Request Form */}
          <form onSubmit={handleTransferSubmit} className="space-y-3" data-testid="in-seat-table-transfer-form">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-[#F8FAFC] tracking-wide">
                {tr('inseat_transfer_heading', 'Request In-Seat Table Or Stakes Transfer')}
              </h3>
              {effectiveTableNumber && (
                <span className="text-xs font-semibold text-[#CBD5E1]">
                  {`From Table ${effectiveTableNumber}`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="transfer-seat-select" className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                  Current Seat
                </label>
                <select
                  id="transfer-seat-select"
                  data-testid="transfer-seat-select"
                  value={seatNumber}
                  onChange={(e) => setSeatNumber(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-[#334155] text-xs font-semibold text-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
                >
                  {SEAT_OPTIONS.map((num) => (
                    <option key={num} value={String(num)}>
                      {`Seat ${num}`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="transfer-game-select" className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                  Target Game
                </label>
                <select
                  id="transfer-game-select"
                  data-testid="transfer-game-select"
                  value={targetGameType}
                  onChange={(e) => setTargetGameType(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-[#334155] text-xs font-semibold text-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
                >
                  {TRANSFER_GAME_TYPES.map((gt) => (
                    <option key={gt} value={gt}>
                      {gt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="transfer-stakes-input" className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                  Target Stakes
                </label>
                <input
                  id="transfer-stakes-input"
                  data-testid="transfer-stakes-input"
                  type="text"
                  maxLength={24}
                  value={targetStakes}
                  onChange={(e) => setTargetStakes(e.target.value)}
                  placeholder="$2/$5"
                  aria-label="Target Stakes"
                  className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-[#334155] text-xs font-semibold text-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {TRANSFER_STAKES_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTargetStakes(preset)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-colors ${
                    targetStakes === preset
                      ? 'bg-[#2563EB] border-[#3B82F6] text-[#F8FAFC]'
                      : 'bg-[#0B1120] border-[#334155] text-[#CBD5E1] hover:border-[#3B82F6]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
              maxLength={160}
              placeholder="Optional Floor Note (Main Game Or Must-Move Preference)"
              aria-label="Optional Transfer Floor Note"
              className="w-full h-10 px-3 rounded-lg bg-[#0B1120] border border-[#334155] text-xs text-[#F8FAFC] placeholder-[#A9BDD1] focus:outline-none focus:border-[#2563EB]"
            />

            <button
              type="submit"
              data-testid="submit-table-transfer-btn"
              disabled={submitting || !parsedPresence.valid}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-[#F8FAFC] text-xs font-extrabold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowRightLeft className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{tr('inseat_transfer_submit', 'Submit Verified Table Transfer Request')}</span>
            </button>
          </form>

          {/* Live Transfer Queue Positions */}
          <div className="space-y-2.5" data-testid="live-transfer-queue-section">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-[#F8FAFC] tracking-wide">
                {tr('inseat_transfer_queue_heading', 'Live Table Transfer Queue')}
              </h3>
              <button
                type="button"
                onClick={() => void refreshLiveState()}
                disabled={loadingFeeds}
                className="min-h-[44px] px-2 inline-flex items-center gap-1 text-xs font-bold text-[#3B82F6] hover:text-[#F8FAFC] transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingFeeds ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>

            {transferQueue.length === 0 ? (
              <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3 text-xs text-[#A9BDD1]">
                No Active Table Transfers Queued Right Now.
              </div>
            ) : (
              <div className="space-y-2">
                {transferQueue.map((item) => (
                  <div
                    key={item.id}
                    data-testid={`transfer-queue-row-${item.id}`}
                    className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#F8FAFC] truncate">
                        {`${item.target_stakes} ${item.target_game_type}`.trim()}
                      </p>
                      <p className="text-[11px] text-[#A9BDD1]">
                        {item.from_table_number
                          ? `From Table ${item.from_table_number}${item.from_seat_number ? `, Seat ${item.from_seat_number}` : ''}`
                          : 'Verified Seated Transfer'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        data-testid={`transfer-queue-rank-${item.id}`}
                        className="px-2 py-0.5 rounded bg-[#1E293B] border border-[#334155] text-[11px] font-extrabold text-[#F8FAFC] tabular-nums"
                      >
                        {`Queue #${item.queue_order}`}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                          item.status === 'called'
                            ? 'bg-[#10B981]/20 border-[#10B981] text-[#10B981]'
                            : item.status === 'completed'
                              ? 'bg-[#1E293B] border-[#334155] text-[#CBD5E1]'
                              : 'bg-[#2563EB]/20 border-[#3B82F6] text-[#F8FAFC]'
                        }`}
                      >
                        {item.status_label}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3-Stage Live Runner Order Tracker: Queued -> Dispatched -> Delivered */}
          <div className="space-y-2.5" data-testid="live-runner-order-tracker">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-[#F8FAFC] tracking-wide">
                {tr('inseat_runner_tracker_heading', 'Live Runner Order Tracker')}
              </h3>
              <span className="text-[11px] font-semibold text-[#A9BDD1]">
                Queued To Dispatched To Delivered
              </span>
            </div>

            {runnerOrders.length === 0 ? (
              <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3 text-xs text-[#A9BDD1]">
                No Active Chip Or Food Runner Orders On Your Table Right Now.
              </div>
            ) : (
              <div className="space-y-2.5">
                {runnerOrders.map((order) => (
                  <div
                    key={order.id}
                    data-testid={`runner-order-card-${order.id}`}
                    className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#F8FAFC] truncate">
                          {order.request_label}
                        </p>
                        <p className="text-[11px] text-[#A9BDD1]">
                          {order.table_number
                            ? `Table ${order.table_number}${order.seat_number ? `, Seat ${order.seat_number}` : ''}`
                            : 'In-Seat Delivery'}
                          {order.summary ? ` : ${order.summary}` : ''}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-[#1E293B] border border-[#334155] text-[#F8FAFC] shrink-0">
                        <Clock className="w-3 h-3 text-[#3B82F6]" aria-hidden="true" />
                        <span>{order.stage_label}</span>
                      </span>
                    </div>

                    {/* 3-Stage Step Progress Bar */}
                    <div
                      className="grid grid-cols-3 gap-1.5"
                      role="group"
                      aria-label={`${order.request_label} Runner Delivery Progress`}
                    >
                      {RUNNER_TRACKER_STAGES.map((stage) => {
                        const isCurrent = order.stage_index === stage.stepIndex;
                        const isReached = order.stage_index >= stage.stepIndex;
                        return (
                          <div
                            key={stage.key}
                            data-testid={`runner-stage-${order.id}-${stage.key}`}
                            data-active={isCurrent ? 'true' : 'false'}
                            className={`rounded-lg py-1.5 px-2 text-center text-[11px] font-extrabold border transition-colors ${
                              isCurrent
                                ? 'bg-[#2563EB]/25 border-[#3B82F6] text-[#F8FAFC]'
                                : isReached
                                  ? 'bg-[#10B981]/15 border-[#10B981]/60 text-[#10B981]'
                                  : 'bg-[#111827] border-[#1E293B] text-[#A9BDD1]'
                            }`}
                          >
                            {stage.label}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
