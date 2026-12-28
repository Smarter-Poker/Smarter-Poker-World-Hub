/**
 * ════════════════════════════════════════════════════════════════════════
 *  TournamentEditModal — host CRUD for a single tournament
 * ════════════════════════════════════════════════════════════════════════
 *
 *  Two modes:
 *    mode="create" — collect fields, call rpc_hg_create_tournament
 *    mode="edit"   — preload from `tournament` prop, call rpc_hg_update_tournament
 *
 *  Props:
 *    open               — boolean
 *    mode               — 'create' | 'edit'
 *    groupId            — required for create mode
 *    tournament         — required for edit mode (has id + current values)
 *    onClose()          — close without saving
 *    onSaved(result)    — called after successful save with the RPC result
 *
 *  This component imports supabase lazily so the modal doesn't block first
 *  paint on pages that may never open it.
 */
import { useEffect, useState, useRef } from 'react';
import { X, Trophy } from 'lucide-react';
import useAccessibleDialog from '../../hooks/useAccessibleDialog';
import { hostErrorMessage } from '../../lib/home-games/hostErrors.mjs';

import { addDaysToIsoDate, scheduleTimeZoneForVenue, venueTodayIso } from '../../lib/poker-near-me/pnmToday.mjs';
import { tournamentProblem, startProblem } from '../../lib/home-games/hostSchedule.mjs';

const STRUCTURES = [
  { value: 'standard', label: 'Standard' },
  { value: 'turbo',    label: 'Turbo' },
  { value: 'deep',     label: 'Deep' },
  { value: 'bounty',   label: 'Bounty' },
  { value: 'rebuy',    label: 'Rebuy' },
];

// Use the host's room date even when the browser is in a different zone.
function emptyForm(zone) {
  return {
    name: '',
    buy_in: '',
    starting_stack: '',
    structure: 'standard',
    scheduled_date: addDaysToIsoDate(venueTodayIso({ timezone: zone }), 7),
    scheduled_time: '19:00',
    entries_cap: '',
    description: '',
  };
}

function timeToHHMM(t) {
  if (!t) return '';
  const s = String(t);
  return s.length >= 5 ? s.slice(0, 5) : s;
}

export default function TournamentEditModal({
  open, mode, groupId, group, tournament, onClose, onSaved, onReview,
}) {
  const zone = scheduleTimeZoneForVenue(group);
  const busy = useRef(false);
  const [form, setForm] = useState(() => emptyForm(zone));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [review, setReview] = useState(false);
  const tournamentDialog = useAccessibleDialog({
    open,
    onClose,
    dismissDisabled: submitting,
  });

  // Sync prop → form whenever the modal opens or the target tournament changes
  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && tournament) {
      setForm({
        name:           tournament.name || tournament.title || '',
        buy_in:         String(tournament.buy_in ?? tournament.buyin_min ?? ''),
        starting_stack: tournament.starting_stack != null ? String(tournament.starting_stack) : '',
        structure:      tournament.structure || 'standard',
        scheduled_date: tournament.scheduled_date || addDaysToIsoDate(venueTodayIso({ timezone: zone }), 7),
        scheduled_time: timeToHHMM(tournament.start_time) || '19:00',
        entries_cap:    tournament.entries_cap != null ? String(tournament.entries_cap)
                        : (tournament.max_players != null ? String(tournament.max_players) : ''),
        description:    tournament.description || '',
      });
    } else {
      setForm(emptyForm(zone));
    }
    setError(null);
    setReview(false);
  }, [open, mode, tournament, zone]);

  if (!open) return null;

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (busy.current || review) return;
    setError(null);

    // A name/stack correction must not reschedule an active tournament,
    // overwrite a concurrent time change or discard seconds from its start.
    const reschedule = mode === 'create' || form.scheduled_date !== tournament?.scheduled_date
      || form.scheduled_time !== timeToHHMM(tournament?.start_time);
    const problem = tournamentProblem(form) || (reschedule && startProblem(form.scheduled_date, form.scheduled_time, zone));
    if (problem) return setError(problem);
    const buyIn = Number(form.buy_in);
    const startingStack = form.starting_stack === '' ? null : Number(form.starting_stack);
    const entriesCap = form.entries_cap === '' ? null : Number(form.entries_cap);
    busy.current = true;
    setSubmitting(true);
    try {
      const { supabase: sb } = await import('../../lib/supabase');
      // Normalize time to HH:MM:SS for Postgres `time`
      const timeStr = form.scheduled_time.length === 5
        ? `${form.scheduled_time}:00` : form.scheduled_time;

      let result, err;
      if (mode === 'create') {
        if (!groupId) throw new Error('Group ID Is Required For Create Mode');
        ({ data: result, error: err } = await sb.rpc('rpc_hg_create_tournament', {
          p_group_id:       groupId,
          p_name:           form.name.trim().slice(0, 120),
          p_buy_in:         buyIn,
          p_starting_stack: startingStack == null ? null : startingStack,
          p_structure:      form.structure,
          p_scheduled_date: form.scheduled_date,
          p_scheduled_time: timeStr,
          p_entries_cap:    entriesCap,
          p_description:    form.description || null,
        }));
      } else {
        // edit
        if (!tournament?.id) throw new Error('Tournament ID Is Required For Edit Mode');
        ({ data: result, error: err } = await sb.rpc('rpc_hg_update_tournament', {
          p_tournament_id:  tournament.id,
          p_name:           form.name.trim().slice(0, 120),
          p_buy_in:         buyIn,
          // NULL means "leave as it is" to this function, so an emptied field
          // changed nothing. 0 clears the stack and '' the description.
          p_starting_stack: startingStack == null ? 0 : startingStack,
          p_structure:      form.structure,
          p_scheduled_date: reschedule ? form.scheduled_date : null,
          p_scheduled_time: reschedule ? timeStr : null,
          p_entries_cap:    entriesCap,
          p_description:    form.description.trim(),
          p_clear_entries_cap: entriesCap == null,
        }));
      }

      if (err) throw err;
      const confirmed = mode === 'create'
        ? typeof result === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(result)
        : result?.success === true && result.tournament_id === tournament?.id;
      if (!confirmed) return setReview(true);
      onSaved && onSaved(result);
    } catch (ex) {
      // An explicit PostgreSQL error means the transaction rolled back.
      // A lost response can follow a committed save.
      if (ex?.code) setError(hostErrorMessage(ex, 'Failed To Save Tournament'));
      else setReview(true);
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div
      ref={tournamentDialog.dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tournament-editor-title"
      data-pnm-home-games="true"
      tabIndex={-1}
      className="fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-4"
      style={{ background: 'rgba(0,0,0,0.6)' }}
      onClick={(e) => { if (e.target === e.currentTarget && !submitting) onClose && onClose(); }}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border max-h-[92dvh] overflow-y-auto"
        style={{ background: '#0D192E', borderColor: '#4A5E78' }}
      >
        <div className="sticky top-0 flex items-center justify-between px-4 py-3 border-b"
             style={{ background: '#0D192E', borderColor: '#4A5E78' }}>
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5" style={{ color: '#22D3EE' }} />
            <h2 id="tournament-editor-title" className="text-base font-bold text-white">
              {mode === 'create' ? 'Add Tournament' : 'Edit Tournament'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => !submitting && onClose && onClose()}
            className="p-1 rounded-md hover:bg-[#132240] text-[#94A3B8]"
            disabled={submitting}
            aria-label="Close Tournament Editor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSubmit(e); }}>
          <fieldset disabled={review || submitting} className="min-w-0 p-4 space-y-3">
            <div>
              <label htmlFor="tournament-editor-name" className="block text-sm font-medium text-white mb-1">Tournament Name *</label>
              <input
                ref={tournamentDialog.initialFocusRef}
                id="tournament-editor-name"
                type="text" maxLength={120}
                value={form.name}
                onChange={(e) => update('name', e.target.value)}
                placeholder="Sunday Major"
                className="cmd-input w-full h-11 px-3"
                disabled={submitting}
              />
              <p className="text-xs text-[#64748B] mt-1">{form.name.length} / 120</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="tournament-editor-buyin" className="block text-sm font-medium text-white mb-1">Buy-In (USD) *</label>
                <input
                  id="tournament-editor-buyin"
                  type="number" min="0" step="1"
                  value={form.buy_in}
                  onChange={(e) => update('buy_in', e.target.value)}
                  placeholder="100"
                  className="cmd-input w-full h-11 px-3"
                  disabled={submitting}
                />
              </div>
              <div>
                <label htmlFor="tournament-editor-stack" className="block text-sm font-medium text-white mb-1">Starting Stack</label>
                <input
                  id="tournament-editor-stack"
                  type="number" min="0" step="100"
                  value={form.starting_stack}
                  onChange={(e) => update('starting_stack', e.target.value)}
                  placeholder="20000"
                  className="cmd-input w-full h-11 px-3"
                  disabled={submitting}
                />
              </div>
            </div>

            <div>
              <label htmlFor="tournament-editor-structure" className="block text-sm font-medium text-white mb-1">Structure</label>
              <select
                id="tournament-editor-structure"
                value={form.structure}
                onChange={(e) => update('structure', e.target.value)}
                className="cmd-input w-full h-11 px-3"
                disabled={submitting}
              >
                {STRUCTURES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>

            <p className="text-sm text-[#BDD0E2]">Room Time Zone · {zone}</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="tournament-editor-date" className="block text-sm font-medium text-white mb-1">Date *</label>
                <input
                  id="tournament-editor-date"
                  type="date"
                  value={form.scheduled_date}
                  onChange={(e) => update('scheduled_date', e.target.value)}
                  min={venueTodayIso({ timezone: zone })}
                  className="cmd-input w-full h-11 px-3"
                  disabled={submitting}
                />
              </div>
              <div>
                <label htmlFor="tournament-editor-time" className="block text-sm font-medium text-white mb-1">Start Time *</label>
                <input
                  id="tournament-editor-time"
                  type="time"
                  value={form.scheduled_time}
                  onChange={(e) => update('scheduled_time', e.target.value)}
                  className="cmd-input w-full h-11 px-3"
                  disabled={submitting}
                />
              </div>
            </div>

            <div>
              <label htmlFor="tournament-editor-cap" className="block text-sm font-medium text-white mb-1">
                Entries Cap <span className="text-[#64748B] text-xs">(Leave Blank For Unlimited)</span>
              </label>
              <input
                id="tournament-editor-cap"
                type="number" min="2" step="1"
                value={form.entries_cap}
                onChange={(e) => update('entries_cap', e.target.value)}
                placeholder="Unlimited"
                className="cmd-input w-full h-11 px-3"
                disabled={submitting}
              />
            </div>

            <div>
              <label htmlFor="tournament-editor-description" className="block text-sm font-medium text-white mb-1">Description</label>
              <textarea
                id="tournament-editor-description"
                rows={2}
                value={form.description}
                onChange={(e) => update('description', e.target.value)}
                placeholder="Optional Notes For Players"
                className="cmd-input w-full px-3 py-2 resize-none"
                disabled={submitting}
              />
            </div>

            {error && (
              <div className="text-sm rounded-md px-3 py-2"
                   style={{ background: '#EF444422', color: '#FCA5A5' }}>
                {error}
              </div>
            )}
          </fieldset>
          {review && <p role="alert" className="px-4 py-2 text-sm text-[#D9EEFF]">Saving Is Unconfirmed. Review Your Tournament Schedule Before Trying Again.</p>}

          <div className="sticky bottom-0 flex gap-2 px-4 py-3 border-t"
               style={{ background: '#0D192E', borderColor: '#4A5E78' }}>
            <button
              type="button"
              onClick={() => !submitting && onClose && onClose()}
              className="cmd-btn h-11 flex-1"
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={review ? () => { onClose?.(); onReview?.(); } : handleSubmit}
              className="cmd-btn cmd-btn-primary h-11 flex-1"
              disabled={submitting}
            >
              {review ? 'Review Schedule' : submitting
                ? (mode === 'create' ? 'Creating…' : 'Saving…')
                : (mode === 'create' ? 'Create Tournament' : 'Save Changes')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
