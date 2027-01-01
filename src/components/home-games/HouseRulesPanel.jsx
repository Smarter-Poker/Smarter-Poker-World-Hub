/**
 * HouseRulesPanel — Structured House Rules, Payout Splits & Pre-Game Roll Call settings.
 * Renders both the editable host form (in SettingsTab) and the read-only summary card
 * (on public profiles, TV Companion, and printable table tents).
 */
import { useState } from 'react';
import { HOUSE_RULE_OPTIONS, PAYOUT_PRESETS, normalizeHouseRules, formatHouseRulesLines } from '../../lib/home-games/powerPack.mjs';

export function HouseRulesSummary({ houseRules, title = 'House Rules And Payouts' }) {
  const lines = formatHouseRulesLines(houseRules);
  if (!lines.length) return null;
  return (
    <section aria-label={title} className="p-3 rounded-lg border border-[#456582] bg-[#091a31] text-left">
      <h3 className="text-sm font-bold text-[#9fdcff] mb-2">{title}</h3>
      <ul className="space-y-1 text-sm text-white list-disc pl-5 m-0">
        {lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </section>
  );
}

/** `onSave(rules)` answers true only after the server confirmed the saved rules. */
export default function HouseRulesEditor({ value, onSave, disabled = false }) {
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState({ text: '', failed: false });
  // Only the host's own edits. The rest always shows the saved rules.
  const [edits, setEdits] = useState({});
  const saved = normalizeHouseRules(value);
  const rules = normalizeHouseRules({ ...saved, ...edits });
  const changed = JSON.stringify(rules) !== JSON.stringify(saved);

  const update = (patch) => {
    setNote({ text: '', failed: false });
    setEdits((old) => ({ ...old, ...patch }));
  };
  const save = async () => {
    if (saving || !changed) return;
    setSaving(true);
    const done = await Promise.resolve(onSave(rules)).catch(() => false);
    setSaving(false);
    if (done) setEdits({});
    setNote(done ? { text: 'House Rules Saved.', failed: false }
      : { text: 'House Rules Not Saved. Review The Latest Settings, Then Save Again. Your Choices Are Still Here.', failed: true });
  };

  return (
    <fieldset disabled={disabled || saving} className="space-y-3 p-3 rounded-lg border border-[#456582] bg-[#08172b]">
      <legend className="text-sm font-bold text-white px-1">House Rules, Payouts And Roll Call</legend>
      {note.text && <p role={note.failed ? 'alert' : 'status'} className="text-sm text-[#86DAFF]">{note.text}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {HOUSE_RULE_OPTIONS.map((opt) => (
          <label key={opt.key} className="flex items-center gap-2 min-h-[44px] text-sm text-[#e1f1ff] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(rules[opt.key])}
              onChange={(e) => update({ [opt.key]: e.target.checked })}
              className="w-5 h-5"
            />
            <span>{opt.label}</span>
          </label>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm text-[#b5e3ff]">Payout Split Preset
          <select
            className="cmd-input w-full min-h-[44px] mt-1"
            value={rules.payout_preset}
            onChange={(e) => update({ payout_preset: e.target.value })}
          >
            {PAYOUT_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </label>

        <label className="block text-sm text-[#b5e3ff]">Rebuy Cutoff Level
          <input
            type="number"
            min={0}
            max={20}
            className="cmd-input w-full min-h-[44px] mt-1"
            value={rules.rebuy_cutoff_level}
            onChange={(e) => update({ rebuy_cutoff_level: Number(e.target.value) || 0 })}
          />
        </label>

        <label className="block text-sm text-[#b5e3ff]">Pre-Game Roll Call
          <select
            className="cmd-input w-full min-h-[44px] mt-1"
            value={rules.roll_call_hours}
            onChange={(e) => update({ roll_call_hours: Number(e.target.value) || 0 })}
          >
            <option value={0}>Off</option>
            <option value={3}>3 Hours Before Start</option>
            <option value={24}>24 Hours Before Start</option>
          </select>
        </label>
      </div>
      <button type="button" className="cmd-btn cmd-btn-primary min-h-[44px] px-4" disabled={!changed || saving} onClick={save}>
        {saving ? 'Saving…' : 'Save House Rules'}
      </button>
    </fieldset>
  );
}
