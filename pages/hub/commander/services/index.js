/**
 * Player In-Seat Service Requests & Structured F&B Menu Ordering Page
 * Browse categorized menu (Beverages, Food, Snacks, Bar), apply comps, track live KDS status,
 * or submit quick floor/chip/table-change/cashout requests.
 * Dark industrial #SMARTERDESIGN theme
 */
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { supabase } from '../../../../src/lib/supabase';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import InSeatServiceAndTransferPanel from '../../../../src/components/commander/player/InSeatServiceAndTransferPanel.jsx';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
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
  ChevronDown,
  ChevronUp,
  AlertCircle,
  MapPin,
  Plus,
  Minus,
  ShoppingBag,
  CheckCircle,
  Utensils,
  Trophy,
  Send,
} from 'lucide-react';

const DINNER_PICKUP_WAVES = [
  { value: 'Wave 1', label: 'Wave 1' },
  { value: 'Wave 2', label: 'Wave 2' },
  { value: 'Wave 3', label: 'Wave 3' },
];

const DINNER_PAYMENT_METHODS = [
  { value: 'comps', label: 'Use Comps' },
  { value: 'prepaid', label: 'Prepaid' },
  { value: 'cash_at_counter', label: 'Cash At Counter' },
];

function buildDinnerPreorderPayload({
  tournamentId,
  venueId,
  pickupWave,
  paymentMethod,
  notes,
  cartEntries,
} = {}) {
  const cleanTournamentId = String(tournamentId || '').trim();
  if (!cleanTournamentId || !/^[A-Za-z0-9_-]{1,64}$/.test(cleanTournamentId)) {
    return { ok: false, error: 'Select Or Enter A Valid Active Tournament ID' };
  }
  if (!DINNER_PICKUP_WAVES.some((w) => w.value === pickupWave)) {
    return { ok: false, error: 'Select A Valid Dinner Pickup Wave' };
  }
  if (!DINNER_PAYMENT_METHODS.some((p) => p.value === paymentMethod)) {
    return { ok: false, error: 'Select A Valid Payment Method' };
  }
  const items = Array.isArray(cartEntries)
    ? cartEntries.filter((e) => e?.item && Number(e.qty) > 0)
    : [];
  if (items.length === 0) {
    return { ok: false, error: 'Select At Least One Menu Item For Dinner Break' };
  }
  const sanitizeAscii = (v) => String(v ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-');
  const formattedItems = items.map(({ item, qty }) => ({
    menu_item_id: item.id,
    id: item.id,
    name: sanitizeAscii(item.name),
    qty: Number(qty),
    quantity: Number(qty),
    price: Number(item.price) || 0,
    price_cents: Math.round((Number(item.price) || 0) * 100),
  }));
  const cleanNotes = notes ? sanitizeAscii(String(notes).trim()).slice(0, 180) : '';
  return {
    ok: true,
    tournamentId: cleanTournamentId,
    endpoint: `/api/commander/tournaments/${encodeURIComponent(cleanTournamentId)}/dinner-preorders`,
    payload: {
      venue_id: venueId != null && String(venueId).trim() !== ''
        ? (Number.isFinite(Number(venueId)) ? Number(venueId) : String(venueId).trim())
        : undefined,
      pickup_wave: pickupWave,
      wave: pickupWave,
      payment_method: paymentMethod,
      notes: cleanNotes || undefined,
      items: formattedItems,
      menu_items: formattedItems,
    },
  };
}

const SERVICE_TYPES = [
  {
    type: 'food',
    label: 'Food & Drinks',
    description: 'Custom Order Note For Staff',
    icon: Coffee,
    color: '#3B82F6',
  },
  {
    type: 'chips',
    label: 'Chips',
    description: 'Request A Chip Runner',
    icon: Coins,
    color: '#2563EB',
  },
  {
    type: 'table_change',
    label: 'Table Change',
    description: 'Request To Move Tables',
    icon: ArrowRightLeft,
    color: '#5AA9FF',
  },
  {
    type: 'cashout',
    label: 'Cash Out',
    description: 'Ready To Leave The Game',
    icon: DollarSign,
    color: '#F4F8FF',
  },
  {
    type: 'floor',
    label: 'Floor Manager',
    description: 'Need Assistance Or Ruling',
    icon: Hand,
    color: '#EF4444',
  },
];

const MENU_CATEGORIES = ['All', 'Beverages', 'Food', 'Snacks', 'Bar'];

const KDS_STAGES = [
  { key: 'queued', label: 'Queued' },
  { key: 'prepping', label: 'Prepping' },
  { key: 'ready', label: 'Ready' },
  { key: 'delivered', label: 'Delivered' },
];

function canonicalMenuCategory(rawCategory) {
  const c = String(rawCategory || '').toLowerCase().trim();
  if (/bar|beer|wine|cocktail|spirit|liquor|alcohol/.test(c)) return 'Bar';
  if (/snack|side|chip|dessert|candy|pastry/.test(c)) return 'Snacks';
  if (/bev|drink|coffee|tea|soda|water|juice|espresso/.test(c)) return 'Beverages';
  if (/food|entree|meal|burger|sandwich|pizza|grill|kitchen|lunch|dinner|breakfast/.test(c)) return 'Food';
  return 'Food';
}

function normalizeMenuItem(raw, idx) {
  if (!raw || typeof raw !== 'object') return null;
  const rawPriceCents = raw.price_cents ?? raw.amount_cents;
  const priceDollars = rawPriceCents != null
    ? Number(rawPriceCents) / 100
    : Number(raw.price ?? raw.unit_price ?? 0);
  const safePrice = Number.isFinite(priceDollars) && priceDollars >= 0 ? priceDollars : 0;
  return {
    id: raw.id || raw.menu_item_id || `item-${idx}`,
    name: String(raw.name || raw.title || 'Menu Item'),
    description: typeof raw.description === 'string' ? raw.description : '',
    category: canonicalMenuCategory(raw.category || raw.menu_category),
    price: safePrice,
    comp_eligible: Boolean(raw.comp_eligible ?? raw.is_comp_eligible ?? true),
    available: raw.available !== false && raw.is_available !== false && raw.in_stock !== false,
  };
}

function resolveKdsStage(normalized) {
  const meta = normalized?.details_meta || {};
  const rawStage = String(
    normalized?.kds_stage
    || normalized?.kds_status
    || meta.kds_stage
    || meta.kds_status
    || ''
  ).toLowerCase().trim();

  if (rawStage === 'delivered' || rawStage === 'completed' || normalized?.status === 'completed') {
    return 'delivered';
  }
  if (rawStage === 'ready' || rawStage === 'pickup') {
    return 'ready';
  }
  if (rawStage === 'prepping' || rawStage === 'preparing' || rawStage === 'cooking' || normalized?.status === 'in_progress') {
    return 'prepping';
  }
  return 'queued';
}

function resolveOrderBilling(normalized) {
  const meta = normalized?.details_meta || {};
  const readMoney = (dollarVal, centsVal) => {
    if (centsVal != null && Number.isFinite(Number(centsVal))) return Number(centsVal) / 100;
    if (dollarVal != null && Number.isFinite(Number(dollarVal))) return Number(dollarVal);
    return null;
  };

  const subtotal = readMoney(
    normalized?.subtotal ?? normalized?.total_amount ?? meta.subtotal ?? meta.total_amount,
    normalized?.subtotal_cents ?? normalized?.total_cents ?? meta.subtotal_cents ?? meta.total_cents
  );
  const compDeducted = readMoney(
    normalized?.comp_deducted ?? normalized?.comps_applied ?? meta.comp_deducted ?? meta.comps_applied,
    normalized?.comp_deducted_cents ?? normalized?.comps_applied_cents ?? meta.comp_deducted_cents
  );
  const cashDue = readMoney(
    normalized?.cash_due ?? normalized?.amount_due ?? meta.cash_due ?? meta.amount_due,
    normalized?.cash_due_cents ?? normalized?.amount_due_cents ?? meta.cash_due_cents
  );

  const rawItems = normalized?.menu_items || normalized?.order_items || meta.menu_items || meta.items || [];
  const lineItems = Array.isArray(rawItems)
    ? rawItems
        .map((it) => {
          if (!it || typeof it !== 'object') return null;
          const qty = Number(it.qty ?? it.quantity ?? 1) || 1;
          const label = String(it.name || it.item_name || it.title || '').trim();
          return label ? `${qty}x ${label}` : null;
        })
        .filter(Boolean)
    : [];

  const hasBilling = subtotal != null || compDeducted != null || cashDue != null;
  return {
    hasBilling,
    subtotal: subtotal ?? ((compDeducted || 0) + (cashDue || 0)),
    compDeducted: compDeducted ?? 0,
    cashDue: cashDue ?? Math.max(0, (subtotal || 0) - (compDeducted || 0)),
    lineItems,
  };
}

function ServiceTypeCard({ service, onSelect, disabled }) {
  const Icon = service.icon;

  return (
    <button
      type="button"
      onClick={() => onSelect(service.type)}
      disabled={disabled}
      className="w-full cmd-panel p-4 text-left hover:border-[#2563EB] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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
    cancelled: 'cmd-badge cmd-badge-chrome',
  };

  const serviceType = SERVICE_TYPES.find((s) => s.type === normalized.request_type);
  const Icon = serviceType?.icon || Coffee;
  const detailText = normalized.detail_text || formatServiceRequestDetails(request);
  const tableNumber = normalized.table_number ?? request.table_number ?? request.details?.table_number ?? '-';
  const seatNumber = normalized.seat_number ?? request.seat_number ?? request.details?.seat_number ?? '-';

  const isFoodOrder =
    normalized.request_type === 'food'
    || Boolean(normalized.kds_stage || normalized.details_meta?.kds_stage)
    || Array.isArray(normalized.menu_items || normalized.details_meta?.menu_items);

  const activeStage = isFoodOrder ? resolveKdsStage(normalized) : null;
  const activeStageIdx = activeStage ? KDS_STAGES.findIndex((s) => s.key === activeStage) : -1;
  const billing = resolveOrderBilling(normalized);

  return (
    <div className="cmd-panel p-4 space-y-3" data-testid={`active-service-request-${normalized.id}`}>
      <div className="flex items-start justify-between">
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

      {isFoodOrder && (
        <div className="grid grid-cols-4 gap-1.5" data-testid="kds-stage-pipeline" aria-label="Kitchen Order Status">
          {KDS_STAGES.map((stage, idx) => {
            const reached = idx <= activeStageIdx;
            const current = idx === activeStageIdx;
            return (
              <div
                key={stage.key}
                data-testid={`kds-stage-pill-${stage.key}`}
                data-active={current ? 'true' : 'false'}
                className="rounded-md py-1.5 px-1 text-center text-[11px] font-bold border transition-colors"
                style={{
                  background: current
                    ? 'rgba(37, 99, 235, 0.22)'
                    : reached
                      ? 'rgba(158, 227, 255, 0.14)'
                      : 'rgba(10, 21, 37, 0.8)',
                  borderColor: current ? '#3B82F6' : reached ? '#9EE3FF' : '#2A4560',
                  color: current ? '#F8FAFC' : reached ? '#9EE3FF' : '#5A7590',
                }}
              >
                {stage.label}
              </div>
            );
          })}
        </div>
      )}

      {billing.lineItems.length > 0 && (
        <div className="text-xs text-[#BDD0E2] bg-[#0A1525] border border-[#2A4560] rounded-lg px-3 py-2">
          {billing.lineItems.join(' · ')}
        </div>
      )}

      {detailText && (
        <p className="text-sm text-[#9FB3C8]">{detailText}</p>
      )}

      {billing.hasBilling && (
        <div
          data-testid="order-billing-breakdown"
          className="cmd-inset rounded-lg p-2.5 grid grid-cols-3 gap-2 text-xs"
        >
          <div>
            <span className="text-[#9FB3C8] block">Subtotal</span>
            <span className="font-bold text-[#F2F7FF] tabular-nums">${billing.subtotal.toFixed(2)}</span>
          </div>
          <div>
            <span className="text-[#9FB3C8] block">Comp Deducted</span>
            <span className="font-bold text-[#9EE3FF] tabular-nums">-${billing.compDeducted.toFixed(2)}</span>
          </div>
          <div>
            <span className="text-[#9FB3C8] block">Cash Due</span>
            <span className="font-bold text-[#F8FAFC] tabular-nums">${billing.cashDue.toFixed(2)}</span>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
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

function InSeatMenuBrowser({
  menuItems,
  menuLoading,
  isSeated,
  onOrderSubmit,
}) {
  const [activeCategory, setActiveCategory] = useState('All');
  const [cart, setCart] = useState({});
  const [applyCompsFirst, setApplyCompsFirst] = useState(true);
  const [specialNote, setSpecialNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const availableItems = useMemo(
    () => menuItems.filter((item) => item.available),
    [menuItems]
  );

  const filteredItems = useMemo(() => {
    if (activeCategory === 'All') return availableItems;
    return availableItems.filter((item) => item.category === activeCategory);
  }, [activeCategory, availableItems]);

  const cartEntries = useMemo(() => {
    return availableItems
      .filter((item) => (cart[item.id] || 0) > 0)
      .map((item) => ({ item, qty: cart[item.id] }));
  }, [availableItems, cart]);

  const totalCount = cartEntries.reduce((sum, e) => sum + e.qty, 0);
  const cartSubtotal = cartEntries.reduce((sum, e) => sum + e.item.price * e.qty, 0);

  const adjustQty = (itemId, delta) => {
    setCart((prev) => {
      const nextQty = Math.max(0, Math.min(20, (prev[itemId] || 0) + delta));
      const copy = { ...prev };
      if (nextQty === 0) delete copy[itemId];
      else copy[itemId] = nextQty;
      return copy;
    });
  };

  const handlePlaceOrder = async () => {
    if (!isSeated || cartEntries.length === 0 || submitting) return;
    setSubmitting(true);
    const summaryNote = cartEntries.map(({ item, qty }) => `${qty}x ${item.name}`).join(', ');
    const combinedNote = specialNote.trim()
      ? `${summaryNote} (${specialNote.trim()})`
      : summaryNote;

    const ok = await onOrderSubmit({
      request_type: 'food',
      details: combinedNote,
      apply_comps_first: applyCompsFirst,
      use_comps: applyCompsFirst,
      menu_items: cartEntries.map(({ item, qty }) => ({
        menu_item_id: item.id,
        qty,
      })),
    });
    setSubmitting(false);
    if (ok) {
      setCart({});
      setSpecialNote('');
    }
  };

  return (
    <section className="cmd-panel overflow-hidden" data-testid="in-seat-fnb-menu" aria-labelledby="fnb-menu-heading">
      <div className="p-4 border-b border-[#445E77] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#0A1525] border border-[#2563EB]/40 flex items-center justify-center">
            <Utensils className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
          </div>
          <div>
            <h2 id="fnb-menu-heading" className="font-semibold text-[#F2F7FF]">
              In-Seat F&amp;B &amp; Table Menu
            </h2>
            <p className="text-xs text-[#9FB3C8]">
              Order Directly To Your Seat With Live Kitchen Status
            </p>
          </div>
        </div>
        {totalCount > 0 && (
          <span className="cmd-badge cmd-badge-primary text-xs tabular-nums">
            {totalCount} In Cart · ${cartSubtotal.toFixed(2)}
          </span>
        )}
      </div>

      {/* Category Tabs */}
      <div className="px-4 pt-3 pb-2 flex gap-2 overflow-x-auto border-b border-[#2A4560]">
        {MENU_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            data-testid={`menu-category-tab-${cat.toLowerCase()}`}
            onClick={() => setActiveCategory(cat)}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
              activeCategory === cat ? 'cmd-tab cmd-tab--active' : 'cmd-tab'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Menu Items */}
      {menuLoading ? (
        <div className="p-6 flex items-center justify-center gap-2 text-sm text-[#9FB3C8]">
          <Loader2 className="w-5 h-5 animate-spin text-[#3B82F6]" aria-hidden="true" />
          <span>Loading Venue Menu...</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-6 text-center text-sm text-[#9FB3C8]">
          {availableItems.length === 0
            ? 'No Structured Menu Items Published For This Venue Yet - Tap Food & Drinks Below To Send A Custom Note.'
            : `No Items Listed Under ${activeCategory}.`}
        </div>
      ) : (
        <div className="divide-y divide-[#445E77]">
          {filteredItems.map((item) => {
            const qty = cart[item.id] || 0;
            return (
              <div
                key={item.id}
                data-testid={`menu-item-row-${item.id}`}
                className="p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-[#F2F7FF] text-sm">{item.name}</span>
                    {item.comp_eligible && (
                      <span
                        data-testid={`comp-eligible-badge-${item.id}`}
                        className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#9EE3FF]/15 border border-[#9EE3FF]/40 text-[#9EE3FF]"
                      >
                        Comp Eligible
                      </span>
                    )}
                  </div>
                  {item.description && (
                    <p className="text-xs text-[#9FB3C8] line-clamp-2">{item.description}</p>
                  )}
                  <div className="text-xs font-extrabold text-[#5AA9FF] tabular-nums">
                    {item.price === 0 ? 'Complimentary' : `$${item.price.toFixed(2)}`}
                  </div>
                </div>

                {/* Quantity +/- Stepper */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label="Decrease Item Quantity"
                    data-testid={`menu-qty-minus-${item.id}`}
                    onClick={() => adjustQty(item.id, -1)}
                    disabled={qty === 0 || !isSeated}
                    className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-lg bg-[#0A1525] border border-[#445E77] flex items-center justify-center text-[#F2F7FF] hover:border-[#3B82F6] disabled:opacity-40"
                  >
                    <Minus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span
                    data-testid={`menu-qty-count-${item.id}`}
                    className="w-6 text-center text-sm font-bold text-[#F2F7FF] tabular-nums"
                  >
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase Item Quantity"
                    data-testid={`menu-qty-plus-${item.id}`}
                    onClick={() => adjustQty(item.id, 1)}
                    disabled={!isSeated}
                    className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-lg bg-[#2563EB] border border-[#3B82F6] flex items-center justify-center text-[#F2F7FF] hover:bg-[#1D4ED8] disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cart Checkout Footer */}
      {totalCount > 0 && isSeated && (
        <div className="p-4 border-t-2 border-[#2563EB]/40 bg-[#0A1525] space-y-3" data-testid="menu-cart-summary">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-[#BDD0E2]">
              Cart Subtotal ({totalCount} {totalCount === 1 ? 'Item' : 'Items'})
            </span>
            <span className="text-lg font-extrabold text-[#F2F7FF] tabular-nums">
              ${cartSubtotal.toFixed(2)}
            </span>
          </div>

          <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#0F1C32] border border-[#445E77] cursor-pointer">
            <span className="text-xs font-bold text-[#F2F7FF]">
              Apply Available Comps First
            </span>
            <input
              type="checkbox"
              data-testid="apply-comps-first-toggle"
              checked={applyCompsFirst}
              onChange={(e) => setApplyCompsFirst(e.target.checked)}
              className="w-4 h-4 accent-[#2563EB]"
            />
          </label>

          <input
            type="text"
            value={specialNote}
            onChange={(e) => setSpecialNote(e.target.value)}
            placeholder="Optional Delivery Or Prep Note"
            aria-label="Optional Delivery Or Prep Note"
            maxLength={140}
            className="cmd-input h-10 w-full text-xs"
          />

          <button
            type="button"
            data-testid="submit-menu-order-btn"
            onClick={handlePlaceOrder}
            disabled={submitting}
            className="cmd-btn cmd-btn-primary w-full h-12 text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Send In-Seat Order · ${cartSubtotal.toFixed(2)}</span>
          </button>
        </div>
      )}
    </section>
  );
}

function TournamentDinnerPreOrderPanel({
  menuItems,
  menuLoading,
  activeVenueId,
  initialTournamentId,
  resolveBearer,
}) {
  const [expanded, setExpanded] = useState(Boolean(initialTournamentId));
  const [tournamentId, setTournamentId] = useState(initialTournamentId || '');
  const [loadedTournaments, setLoadedTournaments] = useState([]);
  const [dinnerCart, setDinnerCart] = useState({});
  const [pickupWave, setPickupWave] = useState('Wave 1');
  const [paymentMethod, setPaymentMethod] = useState('comps');
  const [dinnerNote, setDinnerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [dinnerError, setDinnerError] = useState(null);
  const [confirmation, setConfirmation] = useState(null);

  useEffect(() => {
    if (initialTournamentId) {
      setTournamentId(initialTournamentId);
      setExpanded(true);
    }
  }, [initialTournamentId]);

  useEffect(() => {
    if (!expanded) return undefined;
    let cancelled = false;
    const loadActiveTournaments = async () => {
      try {
        const token = await resolveBearer();
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch('/api/commander/tournaments?status=active', { headers }).catch(() => null);
        if (!res || !res.ok || cancelled) return;
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        const list = json?.data?.tournaments || json?.tournaments || [];
        if (Array.isArray(list)) {
          setLoadedTournaments(list);
        }
      } catch {
        /* fallback to manual tournament ID input */
      }
    };
    void loadActiveTournaments();
    return () => {
      cancelled = true;
    };
  }, [expanded, resolveBearer]);

  const activeTournaments = useMemo(
    () =>
      activeVenueId
        ? loadedTournaments.filter((t) => !t?.venue_id || String(t.venue_id) === String(activeVenueId))
        : loadedTournaments,
    [activeVenueId, loadedTournaments]
  );

  useEffect(() => {
    if (!tournamentId && activeTournaments.length > 0) {
      setTournamentId(String(activeTournaments[0].id));
    }
  }, [activeTournaments, tournamentId]);

  const availableFoodItems = useMemo(
    () => menuItems.filter((item) => item.available),
    [menuItems]
  );

  const dinnerCartEntries = useMemo(
    () =>
      availableFoodItems
        .filter((item) => (dinnerCart[item.id] || 0) > 0)
        .map((item) => ({ item, qty: dinnerCart[item.id] })),
    [availableFoodItems, dinnerCart]
  );

  const itemCount = dinnerCartEntries.reduce((sum, e) => sum + e.qty, 0);
  const subtotal = dinnerCartEntries.reduce((sum, e) => sum + e.item.price * e.qty, 0);

  const adjustDinnerQty = (itemId, delta) => {
    setDinnerCart((prev) => {
      const next = Math.max(0, Math.min(20, (prev[itemId] || 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[itemId];
      else copy[itemId] = next;
      return copy;
    });
  };

  const handleSubmitDinnerPreorder = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setDinnerError(null);

    const built = buildDinnerPreorderPayload({
      tournamentId,
      venueId: activeVenueId,
      pickupWave,
      paymentMethod,
      notes: dinnerNote,
      cartEntries: dinnerCartEntries,
    });
    if (!built.ok) {
      setDinnerError(built.error);
      return;
    }

    setSubmitting(true);
    try {
      const token = await resolveBearer();
      if (!token) {
        setDinnerError('Sign In Required To Place A Tournament Dinner Pre-Order');
        return;
      }

      const res = await fetch(built.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(built.payload),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        throw new Error(
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || `Dinner Pre-Order Failed (${res.status})`
        );
      }

      const orderData = json?.data?.preorder || json?.data?.order || json?.data || {};
      const paymentLabel =
        DINNER_PAYMENT_METHODS.find((p) => p.value === paymentMethod)?.label || paymentMethod;

      setConfirmation({
        orderId: orderData.id || orderData.order_id || `DNR-${Date.now().toString(36).toUpperCase()}`,
        pickupWave: orderData.pickup_wave || orderData.wave || pickupWave,
        paymentLabel,
        subtotal,
        summary: dinnerCartEntries.map(({ item, qty }) => `${qty}x ${item.name}`).join(', '),
      });
      setDinnerCart({});
      setDinnerNote('');
      busEmit.dataMutated('services');
    } catch (err) {
      setDinnerError(err?.message || 'Could Not Submit Tournament Dinner Pre-Order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      className="cmd-panel overflow-hidden"
      data-testid="tournament-dinner-preorder-panel"
      aria-labelledby="dinner-preorder-heading"
    >
      <button
        type="button"
        data-testid="toggle-dinner-preorder-btn"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[#0F1C32] transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#0A1525] border border-[#2563EB]/40 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5 text-[#5AA9FF]" aria-hidden="true" />
          </div>
          <div>
            <h2 id="dinner-preorder-heading" className="font-semibold text-[#F2F7FF]">
              Tournament Dinner Pre-Order
            </h2>
            <p className="text-xs text-[#9FB3C8]">
              Reserve Your Dinner Break Meal By Pickup Wave To Skip The Line
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {confirmation && (
            <span className="cmd-badge cmd-badge-live text-xs">
              {confirmation.pickupWave}
            </span>
          )}
          {expanded ? (
            <ChevronUp className="w-5 h-5 text-[#5AA9FF]" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-5 h-5 text-[#5AA9FF]" aria-hidden="true" />
          )}
        </div>
      </button>

      {expanded && (
        <form onSubmit={handleSubmitDinnerPreorder} className="p-4 border-t border-[#445E77] space-y-4">
          {confirmation && (
            <div
              role="status"
              data-testid="dinner-preorder-confirmation"
              className="rounded-xl p-3.5 bg-[#9EE3FF]/12 border border-[#9EE3FF]/40 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-sm font-extrabold text-[#9EE3FF]">
                  <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Dinner Break Pre-Order Confirmed</span>
                </div>
                <span
                  data-testid="dinner-preorder-wave-badge"
                  className="px-2.5 py-0.5 rounded text-xs font-extrabold bg-[#0A1525] border border-[#2563EB] text-[#F8FAFC]"
                >
                  Pickup {confirmation.pickupWave}
                </span>
              </div>
              <p className="text-xs text-[#F2F7FF] font-semibold">
                {confirmation.summary}
              </p>
              <p className="text-[11px] text-[#9FB3C8]">
                Order Ref: {confirmation.orderId} · Payment: {confirmation.paymentLabel} · Total: ${confirmation.subtotal.toFixed(2)}
              </p>
            </div>
          )}

          {/* Active Tournament Selector / ID Input */}
          <div className="space-y-1.5">
            <label htmlFor="dinner-tournament-select" className="block text-xs font-bold text-[#BDD0E2]">
              Active Tournament
            </label>
            {activeTournaments.length > 0 ? (
              <select
                id="dinner-tournament-select"
                value={tournamentId}
                onChange={(e) => setTournamentId(e.target.value)}
                data-testid="dinner-tournament-select"
                className="cmd-input h-10 w-full text-sm"
              >
                <option value="">Select Active Tournament...</option>
                {activeTournaments.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    {t.name || `Tournament ${t.id}`}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="dinner-tournament-select"
                type="text"
                value={tournamentId}
                onChange={(e) => setTournamentId(e.target.value)}
                placeholder="Enter Active Tournament ID"
                aria-label="Active Tournament ID"
                data-testid="dinner-tournament-input"
                className="cmd-input h-10 w-full text-sm font-mono"
              />
            )}
          </div>

          {/* Menu Items For Dinner Break */}
          <div className="space-y-2">
            <span className="block text-xs font-bold text-[#BDD0E2]">
              Select Dinner Break Menu Items
            </span>
            {menuLoading ? (
              <div className="p-4 flex items-center justify-center gap-2 text-xs text-[#9FB3C8]">
                <Loader2 className="w-4 h-4 animate-spin text-[#3B82F6]" aria-hidden="true" />
                <span>Loading Dinner Break Menu...</span>
              </div>
            ) : availableFoodItems.length === 0 ? (
              <div className="cmd-inset rounded-lg p-3 text-xs text-[#9FB3C8]">
                Select A Venue With Published Menu Items Above To Build Your Dinner Break Pre-Order.
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-[#2A4560] rounded-xl border border-[#2A4560] bg-[#0A1525]">
                {availableFoodItems.map((item) => {
                  const qty = dinnerCart[item.id] || 0;
                  return (
                    <div
                      key={`dinner-${item.id}`}
                      data-testid={`dinner-item-row-${item.id}`}
                      className="px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#F2F7FF] truncate">{item.name}</p>
                        <p className="text-[11px] font-semibold text-[#5AA9FF] tabular-nums">
                          {item.price === 0 ? 'Complimentary' : `$${item.price.toFixed(2)}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label="Decrease Dinner Item Quantity"
                          data-testid={`dinner-qty-minus-${item.id}`}
                          onClick={() => adjustDinnerQty(item.id, -1)}
                          disabled={qty === 0}
                          className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-lg bg-[#0F1C32] border border-[#445E77] flex items-center justify-center text-[#F2F7FF] disabled:opacity-40"
                        >
                          <Minus className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <span className="w-5 text-center text-xs font-bold text-[#F2F7FF] tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label="Increase Dinner Item Quantity"
                          data-testid={`dinner-qty-plus-${item.id}`}
                          onClick={() => adjustDinnerQty(item.id, 1)}
                          className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-lg bg-[#2563EB] border border-[#3B82F6] flex items-center justify-center text-[#F2F7FF]"
                        >
                          <Plus className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Pickup Wave Selector */}
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[#BDD0E2]">
              Select Dinner Break Pickup Wave
            </span>
            <div className="grid grid-cols-3 gap-2">
              {DINNER_PICKUP_WAVES.map((w) => (
                <button
                  key={w.value}
                  type="button"
                  data-testid={`dinner-wave-btn-${w.value.toLowerCase().replace(/\s+/g, '-')}`}
                  onClick={() => setPickupWave(w.value)}
                  className={`py-2 px-2 rounded-lg text-xs font-extrabold border transition-colors ${
                    pickupWave === w.value
                      ? 'bg-[#2563EB]/40 border-[#3B82F6] text-[#F2F7FF]'
                      : 'bg-[#0A1525] border-[#445E77] text-[#9FB3C8] hover:border-[#3B82F6]'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[#BDD0E2]">
              Payment Method
            </span>
            <div className="grid grid-cols-3 gap-2">
              {DINNER_PAYMENT_METHODS.map((pm) => (
                <button
                  key={pm.value}
                  type="button"
                  data-testid={`dinner-payment-btn-${pm.value}`}
                  onClick={() => setPaymentMethod(pm.value)}
                  className={`py-2 px-2 rounded-lg text-[11px] font-bold border transition-colors ${
                    paymentMethod === pm.value
                      ? 'bg-[#2563EB]/25 border-[#3B82F6] text-[#F8FAFC]'
                      : 'bg-[#0A1525] border-[#445E77] text-[#9FB3C8] hover:border-[#3B82F6]'
                  }`}
                >
                  {pm.label}
                </button>
              ))}
            </div>
          </div>

          <input
            type="text"
            value={dinnerNote}
            onChange={(e) => setDinnerNote(e.target.value)}
            placeholder="Optional Allergies Or Prep Instructions"
            aria-label="Optional Dinner Prep Instructions"
            maxLength={140}
            className="cmd-input h-10 w-full text-xs"
          />

          {dinnerError && (
            <div
              role="alert"
              className="rounded-lg p-2.5 flex items-center gap-2 text-xs font-semibold bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#EF4444]"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{dinnerError}</span>
            </div>
          )}

          <button
            type="submit"
            data-testid="submit-dinner-preorder-btn"
            disabled={submitting || itemCount === 0}
            className="cmd-btn cmd-btn-primary w-full h-11 text-xs font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              Reserve Dinner Pre-Order ({pickupWave}) · ${subtotal.toFixed(2)}
            </span>
          </button>
        </form>
      )}
    </section>
  );
}

function RequestModal({ type, session, onSubmit, onClose }) {
  const [details, setDetails] = useState('');
  const [chipAmount, setChipAmount] = useState('');
  const [loading, setLoading] = useState(false);

  const serviceType = SERVICE_TYPES.find((s) => s.type === type);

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
    <div className="fixed inset-0 bg-black/70 flex items-end z-50" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg mx-auto cmd-panel rounded-t-2xl rounded-b-none p-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-white">{serviceType?.label}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Request Modal"
            className="min-h-[44px] min-w-[44px] p-2 flex items-center justify-center hover:bg-[#0A1525] rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-[#9FB3C8]" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="cmd-inset rounded-xl p-4">
            <p className="text-sm text-[#9FB3C8]">Your Location</p>
            <p className="font-medium text-white">
              Table {session.table_number}, Seat {session.seat_number}
            </p>
          </div>

          {type === 'chips' && (
            <div>
              <label className="block text-sm font-medium text-white mb-2">
                Amount
              </label>
              <div className="grid grid-cols-4 gap-2 mb-3">
                {['100', '300', '500', '1000'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setChipAmount(amt)}
                    className={`py-3 rounded-lg border-2 text-sm font-medium transition-colors ${
                      chipAmount === amt
                        ? 'border-[#2563EB] bg-[#2563EB]/15 text-[#F8FAFC]'
                        : 'border-[#445E77] text-[#9FB3C8] hover:border-[#2563EB]'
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
                placeholder="Example: Coffee, Black. Burger With Fries."
                rows={3}
                className="w-full px-4 py-3 bg-[#0A1525] border-2 border-[#445E77] rounded-xl text-white placeholder-[#9FB3C8] focus:outline-none focus:border-[#2563EB] resize-none transition-colors"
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
                placeholder="Example: Prefer Table Near Window, Quieter Table"
                rows={2}
                className="w-full px-4 py-3 bg-[#0A1525] border-2 border-[#445E77] rounded-xl text-white placeholder-[#9FB3C8] focus:outline-none focus:border-[#2563EB] resize-none transition-colors"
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
                className="w-full px-4 py-3 bg-[#0A1525] border-2 border-[#445E77] rounded-xl text-white placeholder-[#9FB3C8] focus:outline-none focus:border-[#2563EB] resize-none transition-colors"
              />
            </div>
          )}

          {type === 'cashout' && (
            <div className="cmd-inset rounded-xl p-4">
              <p className="text-[#9EE3FF] font-medium">Ready To Cash Out?</p>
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

function sanitizeConciergeAscii(value) {
  return String(value ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-').trim();
}

function parseConciergePositiveInt(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export function InSeatTableConciergeSection({
  venueId = null,
  venues = [],
  defaultTableNumber = null,
  defaultSeatNumber = null,
}) {
  const { t } = usePlayerLocale();
  const tr = useCallback(
    (key, fallback) => {
      const val = typeof t === 'function' ? t(key) : '';
      return val && val !== key ? val : fallback;
    },
    [t]
  );

  const venueChoices = Array.isArray(venues)
    ? venues
        .map((v) => {
          const vid = parseConciergePositiveInt(v?.venue_id ?? v?.id);
          return vid
            ? { id: String(vid), name: sanitizeConciergeAscii(v?.venue_name || v?.name || `Poker Room ${vid}`) }
            : null;
        })
        .filter(Boolean)
    : [];

  const [selectedVenueId, setSelectedVenueId] = useState(() => {
    const v = parseConciergePositiveInt(venueId);
    return v ? String(v) : venueChoices[0]?.id || '';
  });
  const [tableNumber, setTableNumber] = useState(() => {
    const tbl = parseConciergePositiveInt(defaultTableNumber);
    return tbl ? String(tbl) : '';
  });
  const [seatNumber, setSeatNumber] = useState(() => {
    const seat = parseConciergePositiveInt(defaultSeatNumber);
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
    const v = parseConciergePositiveInt(venueId);
    if (v) setSelectedVenueId(String(v));
  }, [venueId]);

  useEffect(() => {
    const tbl = parseConciergePositiveInt(defaultTableNumber);
    if (tbl) setTableNumber(String(tbl));
  }, [defaultTableNumber]);

  useEffect(() => {
    const seat = parseConciergePositiveInt(defaultSeatNumber);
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
      const parsedVenue = parseConciergePositiveInt(selectedVenueId);
      if (!parsedVenue) {
        setQueueRequests([]);
        return;
      }
      setLoadingQueue(true);
      try {
        const token = await resolveBearerToken();
        if (signal?.aborted) return;
        const parsedTable = parseConciergePositiveInt(tableNumber);
        const query =
          parsedTable && parsedTable <= 500
            ? `venue_id=${encodeURIComponent(String(parsedVenue))}&table_number=${encodeURIComponent(String(parsedTable))}`
            : `venue_id=${encodeURIComponent(String(parsedVenue))}`;
        const res = await fetch(`/api/commander/player/table-concierge?${query}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: 'no-store',
          ...(signal ? { signal } : {}),
        });
        if (signal?.aborted) return;
        if (!res || !res.ok) {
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
        if (!signal?.aborted) setLoadingQueue(false);
      }
    },
    [resolveBearerToken, selectedVenueId, tableNumber]
  );

  useEffect(() => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    void loadQueue(controller?.signal);
    return () => controller?.abort();
  }, [loadQueue]);

  useEffect(() => () => submitAbortRef.current?.abort(), []);

  const requestTypes = [
    { key: 'chip_runner', label: tr('concierge_chip_runner', 'Chip Runner'), icon: Coins },
    { key: 'floor_ruling', label: tr('concierge_floor_host', 'Floor Host'), icon: Hand },
    { key: 'table_change', label: tr('concierge_table_change', 'Table Change'), icon: ArrowRightLeft },
  ];

  const handleSubmit = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (submittingRef.current) return;

    const parsedVenue = parseConciergePositiveInt(selectedVenueId);
    const parsedTable = parseConciergePositiveInt(tableNumber);
    const parsedSeat = seatNumber.trim() === '' ? null : parseConciergePositiveInt(seatNumber);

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
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    submitAbortRef.current = controller;

    setSubmitting(true);
    setStatusBanner(null);

    try {
      const token = await resolveBearerToken();
      if (controller?.signal?.aborted) return;

      const cleanNote = sanitizeConciergeAscii(notes).slice(0, 140);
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
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (controller?.signal?.aborted) return;
      const json = await res.json().catch(() => ({}));

      if (!res.ok || json?.success === false) {
        const msg =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || `Could Not Dispatch Concierge Request (${res.status})`;
        setStatusBanner({ kind: 'error', text: sanitizeConciergeAscii(msg) });
        return;
      }

      const nextList = json?.data?.requests;
      if (Array.isArray(nextList)) {
        setQueueRequests(nextList);
      } else if (json?.data?.request) {
        setQueueRequests((prev) => [json.data.request, ...prev.filter((r) => r?.id !== json.data.request.id)]);
      }

      const eta = Number(json?.data?.eta_minutes || json?.data?.request?.eta_minutes || 0);
      const okLabel = tr('concierge_submitted_ok', 'Floor Request Sent To Staff');
      setStatusBanner({
        kind: 'success',
        text: eta > 0 ? `${okLabel} (ETA ${eta} Min)` : okLabel,
      });
      setNotes('');
      setAmountUsd('');
    } catch (err) {
      if (err?.name !== 'AbortError' && !controller?.signal?.aborted) {
        setStatusBanner({ kind: 'error', text: 'Could Not Dispatch Concierge Request' });
      }
    } finally {
      submittingRef.current = false;
      if (!controller?.signal?.aborted) setSubmitting(false);
    }
  };

  return (
    <section
      data-testid="player-table-concierge-card"
      aria-labelledby="player-table-concierge-heading"
      className="rounded-2xl bg-[#0B1426] border border-[#1054AE]/60 p-4 sm:p-5 space-y-4"
    >
      <div className="space-y-1">
        <h2 id="player-table-concierge-heading" className="text-base font-extrabold text-[#F2F7FF]">
          {tr('concierge_card_title', 'In-Seat Table Concierge')}
        </h2>
        <p className="text-xs text-[#BDD0E2]">
          {tr('concierge_card_subtitle', 'Summon A Chip Runner, Floor Host, Or Table Change Direct To Your Seat')}
        </p>
      </div>

      <form onSubmit={handleSubmit} data-testid="table-concierge-form" className="space-y-4">
        <div
          role="radiogroup"
          aria-label={tr('concierge_card_title', 'In-Seat Table Concierge')}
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
                    ? 'bg-[#1054AE] border-[#1054AE] text-[#F2F7FF]'
                    : 'bg-[#132240] border-[#445E77] text-[#BDD0E2] hover:border-[#1054AE]'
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
                ? 'bg-[#9EE3FF]/15 border-[#9EE3FF]/50 text-[#9EE3FF]'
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
          className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#0C55C0] border border-[#1054AE] text-xs font-extrabold text-[#F2F7FF] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{tr('concierge_submit_btn', 'Send Floor Request')}</span>
        </button>
      </form>

      {loadingQueue ? (
        <div className="text-xs text-[#BDD0E2] flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F2F7FF]" aria-hidden="true" />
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
                    {sanitizeConciergeAscii(reqItem.label || reqItem.request_type || 'Floor Assistance')}
                  </p>
                  <p className="text-[#9FB3C8]">
                    {`Table ${reqItem.table_number || '-'}${reqItem.seat_number ? ` · Seat ${reqItem.seat_number}` : ''}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {Number(reqItem.eta_minutes) > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0B1426] border border-[#1054AE] text-[11px] font-bold text-[#F2F7FF]">
                      <Clock className="w-3 h-3 text-[#F2F7FF]" aria-hidden="true" />
                      <span>{`ETA ${reqItem.eta_minutes} Min`}</span>
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-[#1054AE]/30 border border-[#1054AE] text-[11px] font-bold text-[#F2F7FF] capitalize">
                    {sanitizeConciergeAscii(reqItem.status || 'pending')}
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

export default function ServicesPage() {
  const router = useRouter();
  const { t } = usePlayerLocale();

  const [selectedType, setSelectedType] = useState(null);
  const [selectedPreviewVenueId, setSelectedPreviewVenueId] = useState('');
  const [queryTournamentId, setQueryTournamentId] = useState('');
  const [errorMessage, setErrorMessage] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const submittingRef = useRef(false);

  const { user, checking: authChecking } = useRequireAuth('/hub/commander/services');
  useTrainingBus('services');

  useEffect(() => {
    if (!router.isReady) return;
    const qVenue = router.query?.venue_id;
    if (typeof qVenue === 'string' && qVenue.trim()) {
      setSelectedPreviewVenueId(qVenue.trim());
    }
    const qTourn = router.query?.tournament_id;
    if (typeof qTourn === 'string' && qTourn.trim()) {
      setQueryTournamentId(qTourn.trim());
    }
  }, [router.isReady, router.query?.venue_id, router.query?.tournament_id]);

  const resolveBearer = async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback below */
    }
    return getAccessToken();
  };

  // useSWR declared BEFORE the useEffect that references refreshServices.
  const { data: swrData, isLoading: loading, mutate: refreshServices } = useSWR(
    authChecking ? null : '/api/commander/sessions/current',
    async () => {
      const token = await resolveBearer();
      if (!token) return null;
      const h = { Authorization: `Bearer ${token}` };
      const [sessRes, reqRes, venuesRes] = await Promise.all([
        fetch('/api/commander/sessions/current', { headers: h }).catch(() => null),
        fetch('/api/commander/services/my', { headers: h }).catch(() => null),
        fetch('/api/commander/venues?limit=40', { headers: h }).catch(() => null),
      ]);
      if (!sessRes || !sessRes.ok) throw new Error(`Request Failed (${sessRes?.status || 'Network'})`);
      const [sd, rd, vd] = await Promise.all([
        sessRes.json().catch(() => ({})),
        reqRes?.ok ? reqRes.json().catch(() => ({})) : Promise.resolve({}),
        venuesRes?.ok ? venuesRes.json().catch(() => ({})) : Promise.resolve({}),
      ]);
      const rawVenues = vd?.data?.venues || vd?.venues || [];
      return {
        session: sd?.success ? sd.data?.session : null,
        requests: rd?.success ? (rd.data?.requests || []).map(normalizeServiceRequestRecord).filter(Boolean) : [],
        venues: Array.isArray(rawVenues) ? rawVenues : [],
      };
    }
  );
  const session = swrData?.session || null;
  const requests = swrData?.requests || [];
  const availableVenues = swrData?.venues || [];

  const activeVenueId = session?.venue_id || selectedPreviewVenueId || null;

  // Hydration-gated F&B Menu fetch with Bearer auth whenever seated or venue selected
  const { data: menuItems = [], isLoading: menuLoading } = useSWR(
    authChecking || !activeVenueId ? null : `commander:services:menu:${activeVenueId}`,
    async () => {
      const token = await resolveBearer();
      if (!token) return [];
      const res = await fetch(
        `/api/commander/services/menu?venue_id=${encodeURIComponent(activeVenueId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );
      if (!res.ok) return [];
      const json = await res.json().catch(() => ({}));
      const rawList =
        json?.data?.menu_items
        || json?.data?.items
        || json?.data?.menu
        || json?.menu_items
        || json?.items
        || (Array.isArray(json?.data) ? json.data : []);
      return Array.isArray(rawList)
        ? rawList.map(normalizeMenuItem).filter(Boolean)
        : [];
    }
  );

  // Realtime listener - live updates for services/index.js
  useEffect(() => {
    if (!user?.id) return undefined;
    const ch = supabase
      .channel(`services:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'commander_service_requests', filter: `player_id=eq.${user.id}` },
        () => {
          refreshServices();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [user?.id, refreshServices]);

  async function handleSubmitRequest(request) {
    if (submittingRef.current) return false;
    submittingRef.current = true;
    try {
      const token = await resolveBearer();
      const res = await fetch('/api/commander/services/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          venue_id: session.venue_id,
          table_id: session.table_id,
          table_number: session.table_number,
          seat_number: session.seat_number,
          ...request,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        busEmit.dataMutated('services');
        setSelectedType(null);
        setSuccessMessage(
          Array.isArray(request.menu_items) && request.menu_items.length > 0
            ? 'In-Seat Menu Order Sent To Kitchen'
            : 'Service Request Sent To Floor Staff'
        );
        setTimeout(() => setSuccessMessage(null), 3500);
        refreshServices();
        return true;
      }
      const msg =
        data.error?.message
        || (typeof data.error === 'string' ? data.error : '')
        || `Request Failed (${res.status})`;
      setErrorMessage(msg);
      setTimeout(() => setErrorMessage(null), 4000);
      return false;
    } catch (err) {
      console.warn('Submit failed:', err);
      setErrorMessage('Could Not Send Request. Please Try Again.');
      setTimeout(() => setErrorMessage(null), 4000);
      return false;
    } finally {
      submittingRef.current = false;
    }
  }

  async function handleCancelRequest(requestId) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    try {
      const token = await resolveBearer();
      const res = await fetch(`/api/commander/services/${requestId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Cancel failed (${res.status})`);
      busEmit.dataMutated('services');
      refreshServices();
    } catch (err) {
      console.warn('Cancel failed:', err);
      setErrorMessage('Could Not Cancel Request. Please Try Again.');
      setTimeout(() => setErrorMessage(null), 4000);
    } finally {
      submittingRef.current = false;
    }
  }

  const activeRequests = requests.filter((r) => ['pending', 'in_progress'].includes(r.status));
  const hasActiveRequest = (type) => type !== 'food' && activeRequests.some((r) => r.request_type === type);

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
      <CommanderPageShell>
        <>
          {pageHead}
          <div className="cmd-page">
            <header className="cmd-header-full text-white">
              <div className="max-w-lg mx-auto px-4 py-6">
                <h1 className="text-xl font-bold">{t('services_title')}</h1>
              </div>
            </header>
            <main className="max-w-lg mx-auto px-4 py-8 space-y-6">
              <div className="flex justify-end">
                <PlayerLocaleSwitcher />
              </div>
              <div className="cmd-panel p-6 text-center">
                <div className="cmd-icon-box mx-auto mb-4">
                  <AlertCircle className="w-7 h-7 text-[#3B82F6]" />
                </div>
                <h2 className="text-xl font-bold text-white mb-2">Not Currently Seated</h2>
                <p className="text-[#9FB3C8] mb-5">
                  Take A Seat At Any Club Commander Table To Send Live Orders To Your Seat, Or Select A Venue Below To Browse Its Menu.
                </p>
                <button
                  type="button"
                  onClick={() => router.push('/hub/commander/venues')}
                  className="cmd-btn cmd-btn-primary"
                >
                  Find A Game
                </button>
              </div>

              <InSeatServiceAndTransferPanel
                venueId={activeVenueId}
                initialRequests={requests}
              />

              <InSeatTableConciergeSection
                venueId={activeVenueId}
                venues={availableVenues}
              />

              {availableVenues.length > 0 && (
                <div className="cmd-panel p-4 space-y-2">
                  <label htmlFor="preview-venue-menu-select" className="block text-xs font-bold text-[#BDD0E2]">
                    Select Venue To Browse Menu
                  </label>
                  <select
                    id="preview-venue-menu-select"
                    value={selectedPreviewVenueId}
                    onChange={(e) => setSelectedPreviewVenueId(e.target.value)}
                    className="cmd-input h-11 w-full text-sm"
                  >
                    <option value="">Choose A Poker Venue...</option>
                    {availableVenues.map((v) => (
                      <option key={v.id} value={String(v.id)}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeVenueId && (
                <InSeatMenuBrowser
                  menuItems={menuItems}
                  menuLoading={menuLoading}
                  isSeated={false}
                  onOrderSubmit={async () => false}
                />
              )}

              {(activeVenueId || queryTournamentId) && (
                <TournamentDinnerPreOrderPanel
                  menuItems={menuItems}
                  menuLoading={menuLoading}
                  activeVenueId={activeVenueId}
                  initialTournamentId={queryTournamentId}
                  resolveBearer={resolveBearer}
                />
              )}
            </main>
          </div>
        </>
      </CommanderPageShell>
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

          {successMessage && (
            <div
              role="status"
              className="fixed top-0 left-0 right-0 z-50 py-3 px-4 text-center font-bold bg-[#9EE3FF]/20 border-b-2 border-[#9EE3FF] text-[#9EE3FF] flex items-center justify-center gap-2"
            >
              <CheckCircle className="w-4 h-4" aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Header */}
          <header className="cmd-header-full text-white">
            <div className="max-w-lg mx-auto px-4 py-6">
              <h1 className="text-xl font-bold">{t('services_title')}</h1>
              <p className="text-white/80 text-sm flex items-center gap-1 mt-1">
                <MapPin className="w-4 h-4" />
                {session.venue_name} - Table {session.table_number}, Seat {session.seat_number}
              </p>
            </div>
          </header>

          <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
            <div className="flex justify-end">
              <PlayerLocaleSwitcher />
            </div>

            {/* In-Seat Mobile Table-Transfer Queue & Live Runner Order Tracker */}
            <InSeatServiceAndTransferPanel
              venueId={session.venue_id}
              venueName={session.venue_name}
              defaultTableNumber={session.table_number}
              defaultSeatNumber={session.seat_number}
              initialRequests={requests}
            />

            <InSeatTableConciergeSection
              venueId={session.venue_id}
              venues={availableVenues}
              defaultTableNumber={session.table_number}
              defaultSeatNumber={session.seat_number}
            />
            {/* Active Requests + Live KDS Pipeline */}
            {activeRequests.length > 0 && (
              <section>
                <h2 className="font-semibold text-white mb-3">Active Orders &amp; Requests</h2>
                <div className="space-y-3">
                  {activeRequests.map((request) => (
                    <ActiveRequestCard
                      key={request.id}
                      request={request}
                      onCancel={handleCancelRequest}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Structured In-Seat F&B & Table Menu */}
            <InSeatMenuBrowser
              menuItems={menuItems}
              menuLoading={menuLoading}
              isSeated={true}
              onOrderSubmit={handleSubmitRequest}
            />

            {/* Tournament Dinner-Break Pre-Order Panel */}
            <TournamentDinnerPreOrderPanel
              menuItems={menuItems}
              menuLoading={menuLoading}
              activeVenueId={activeVenueId}
              initialTournamentId={queryTournamentId}
              resolveBearer={resolveBearer}
            />

            {/* Quick Service Actions */}
            <section>
              <h2 className="font-semibold text-white mb-3">Quick Table Assistance</h2>
              <div className="space-y-3">
                {SERVICE_TYPES.map((service) => (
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
