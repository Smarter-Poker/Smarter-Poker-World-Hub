/**
 * TournamentSatisfactionPulseCard (P11-15)
 *
 * Player Post-Tournament & Live Floor Experience Pulse Card.
 * - Submits 1-5 ratings (rating, structure_rating, dealers_rating, room_rating)
 *   plus optional comment (<=300 chars) to
 *   POST /api/commander/tournaments/${encodeURIComponent(tournamentId)}/satisfaction-pulse.
 * - #SMARTERDESIGN Cobalt (#1054AE / #0B1426 / #132240), 5-locale support,
 *   >=44px touch targets, minmax(min(100%, ...), 1fr) layout, AbortController
 *   cleanup, and synchronous submittingRef double-tap latch.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { Star, Send, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';
import { tPlayer } from '../../../lib/commander/playerLocaleCatalog';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';

const RATING_STEPS = Object.freeze([1, 2, 3, 4, 5]);

function sanitizeAscii(value) {
  return String(value ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-').trim();
}

export default function TournamentSatisfactionPulseCard({
  tournamentId,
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

  const [rating, setRating] = useState(5);
  const [structureRating, setStructureRating] = useState(5);
  const [dealersRating, setDealersRating] = useState(5);
  const [roomRating, setRoomRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedOk, setSubmittedOk] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const submittingRef = useRef(false);
  const abortRef = useRef(null);

  useEffect(() => {
    setSubmittedOk(false);
    setErrorMessage('');
    return () => {
      abortRef.current?.abort();
    };
  }, [tournamentId]);

  const resolveBearerToken = useCallback(async () => {
    const fresh =
      typeof getFreshAccessToken === 'function'
        ? await getFreshAccessToken().catch(() => null)
        : null;
    return fresh || (typeof getAccessToken === 'function' ? getAccessToken() : null);
  }, []);

  if (!tournamentId) return null;

  const handleSelectOverallRating = (value) => {
    setRating(value);
    setStructureRating(value);
    setDealersRating(value);
    setRoomRating(value);
    setSubmittedOk(false);
    setErrorMessage('');
  };

  const handleSubmit = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSubmitting(true);
    setSubmittedOk(false);
    setErrorMessage('');

    try {
      const token = await resolveBearerToken();
      if (controller.signal.aborted) return;

      const cleanComment = sanitizeAscii(comment).slice(0, 300);
      const payload = {
        rating: Number(rating),
        structure_rating: Number(structureRating),
        dealers_rating: Number(dealersRating),
        room_rating: Number(roomRating),
        ...(cleanComment ? { comment: cleanComment } : {}),
      };

      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      const res = await fetch(
        `/api/commander/tournaments/${encodeURIComponent(String(tournamentId))}/satisfaction-pulse`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        }
      );
      if (controller.signal.aborted) return;
      const json = await res.json().catch(() => ({}));

      if (!res.ok || json?.success === false) {
        const msg =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || `Could Not Submit Tournament Rating (${res.status})`;
        setErrorMessage(sanitizeAscii(msg));
        return;
      }

      setSubmittedOk(true);
      setComment('');
    } catch (err) {
      if (err?.name !== 'AbortError' && !controller.signal.aborted) {
        setErrorMessage('Could Not Submit Tournament Rating');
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
      data-testid="tournament-satisfaction-pulse-card"
      aria-labelledby="tournament-satisfaction-pulse-heading"
      className={`rounded-2xl bg-[#0B1426] border border-[#1054AE]/60 p-4 sm:p-5 space-y-4 ${className}`.trim()}
    >
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-[#132240] border border-[#1054AE] flex items-center justify-center shrink-0">
          <Star className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 id="tournament-satisfaction-pulse-heading" className="text-base font-extrabold text-[#F2F7FF]">
            {tr('pulse_card_title')}
          </h2>
          <p className="text-xs text-[#BDD0E2] mt-0.5">
            {tr('pulse_card_subtitle')}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} data-testid="tournament-pulse-form" className="space-y-4">
        <div
          role="radiogroup"
          aria-label={tr('pulse_card_title')}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, minmax(min(100%, 48px), 1fr))',
            gap: '0.5rem',
          }}
        >
          {RATING_STEPS.map((score) => {
            const selected = rating === score;
            const filled = score <= rating;
            return (
              <button
                key={score}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`Rate ${score} Out Of 5`}
                data-testid={`pulse-rating-btn-${score}`}
                onClick={() => handleSelectOverallRating(score)}
                className={`min-h-[44px] rounded-xl border text-sm font-extrabold inline-flex items-center justify-center gap-1 transition-colors ${
                  filled
                    ? 'bg-[#1054AE] border-[#86DAFF] text-[#F2F7FF]'
                    : 'bg-[#132240] border-[#445E77] text-[#9FB3C8] hover:border-[#86DAFF]'
                }`}
              >
                <Star className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{score}</span>
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
            gap: '0.625rem',
          }}
        >
          {[
            { id: 'structure', label: 'Blind Structure', value: structureRating, setter: setStructureRating },
            { id: 'dealers', label: 'Dealers', value: dealersRating, setter: setDealersRating },
            { id: 'room', label: 'Floor Execution', value: roomRating, setter: setRoomRating },
          ].map((cat) => (
            <label
              key={cat.id}
              className="rounded-xl bg-[#132240] border border-[#445E77] p-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[#F2F7FF]"
            >
              <span>{cat.label}</span>
              <select
                aria-label={`${cat.label} Rating`}
                data-testid={`pulse-subrating-${cat.id}`}
                value={cat.value}
                onChange={(e) => cat.setter(Number(e.target.value) || 5)}
                className="min-h-[44px] px-2.5 rounded-lg bg-[#0B1426] border border-[#445E77] text-xs font-extrabold text-[#F2F7FF]"
              >
                {RATING_STEPS.map((n) => (
                  <option key={n} value={n}>
                    {`${n} / 5`}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>

        <textarea
          rows={2}
          maxLength={300}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Optional Notes For The Tournament Director"
          aria-label="Optional Notes For The Tournament Director"
          data-testid="pulse-comment-input"
          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#132240] border border-[#445E77] text-sm text-[#F2F7FF] placeholder-[#9FB3C8] resize-none"
        />

        {submittedOk && (
          <div
            role="status"
            data-testid="pulse-submitted-status"
            className="rounded-xl p-3 bg-[#10B981]/15 border border-[#10B981]/50 text-xs font-bold text-[#10B981] flex items-center gap-2"
          >
            <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{tr('pulse_submitted_ok')}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            data-testid="pulse-error-alert"
            className="rounded-xl p-3 bg-[#EF4444]/15 border border-[#EF4444]/50 text-xs font-bold text-[#EF4444] flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          data-testid="pulse-submit-btn"
          className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#0C55C0] border border-[#86DAFF]/50 text-xs font-extrabold text-[#F2F7FF] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{tr('pulse_submit_btn')}</span>
        </button>
      </form>
    </section>
  );
}
